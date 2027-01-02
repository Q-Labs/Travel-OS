import { z } from 'zod';
import { extractInboxToken, normalizeInboundEmail } from '../../../apps/web/src/lib/inboundEmail.ts';
import { loadAirports } from '../../../apps/web/src/lib/airports.ts';
import { bookingSourceSchema } from '../../../apps/web/src/lib/schemas.ts';
import type { Result } from '../../../apps/web/src/lib/result.ts';
import type { ParsedInbox, Segment } from '../../../apps/web/src/lib/types.ts';
import { buildPrompt, type TripOffer } from './emailPrompt.ts';
import type { ModelProvider, ModelReply } from './modelProvider.ts';
import { locatedSegments, parseModelReply, reviewReading, type LocatedSegment } from './parseModelReply.ts';
import { secretsMatch } from './secret.ts';

/** An inbox item as it is first written: the email, not yet read. */
export interface NewInboxItem {
  id: string;
  userId: string;
  source: string;
  subject: string;
  from: string;
  /** An ISO timestamp, the one the inbox shows as "received". */
  receivedAt: string;
}

/** What is written to an item once the model has been asked: a reading, or a note saying why there is none. */
export type ItemUpdate =
  | { status: 'needs_review'; note: string }
  | {
      status: 'parsed' | 'needs_review';
      /** Why it waits for review, when it is more than the model not being sure. */
      note?: string;
      vendor: string;
      parsed: ParsedInbox;
      suggested_trip: string | null;
      suggested_confidence: number;
    };

/** What ingest needs from the database; the Supabase adapter and the tests each provide one. */
export interface InboxStore {
  /** The user a routing token belongs to, or null. */
  userIdForToken(token: string): Promise<string | null>;
  /** The user's trips that are not archived: the only ones the model may suggest. Empty when they cannot be read. */
  activeTrips(userId: string): Promise<TripOffer[]>;
  /**
   * Claims the item for reading: writes it as "parsing" and says `claimed: true`. When the
   * same email has been claimed already it says `claimed: false`, and whether that claim is
   * `finished` (the row holds a reading) or still in progress. The claim is atomic, so two
   * overlapping deliveries of one email cannot both win it, and a row that holds a reading is
   * never reset. A row whose earlier attempt ended without a reading (the model was down), or
   * that has sat "parsing" for ten minutes (a crash), can be claimed again.
   */
  startItem(item: NewInboxItem): Promise<Result<{ claimed: true } | { claimed: false; finished: boolean }>>;
  /** Writes what the model made of it, to that user's item only. */
  finishItem(userId: string, id: string, update: ItemUpdate): Promise<Result<null>>;
}

/** What a direct (non-webhook) post must carry. */
const directBodySchema = z.object({
  userId: z.string(),
  source: bookingSourceSchema.optional(),
  raw: z.object({ subject: z.string(), from: z.string(), receivedAt: z.string(), text: z.string() }),
});

/** How long a provider is asked to wait before it delivers an email that is still being read. About the time after which an unfinished item can be taken over. */
const RETRY_AFTER_SECONDS = 600;

/** The note an item gets when the model could not be reached. The provider's own error is logged, not stored: the browser can read the note. */
const MODEL_UNAVAILABLE_NOTE = 'The email could not be read automatically. Review it by hand.';

/**
 * Whether the request presents the shared secret. Inbound-email providers
 * configure a URL and nothing else (Postmark's webhook settings have no field
 * for a custom header), so it is also accepted as a query parameter or as HTTP
 * basic auth, in either half of the pair.
 */
function isAuthorized(req: Request, url: URL, secret: string): boolean {
  if (secretsMatch(secret, req.headers.get('x-ingest-secret') ?? '')) return true;
  if (secretsMatch(secret, url.searchParams.get('secret') ?? '')) return true;
  const auth = req.headers.get('authorization') ?? '';
  if (!auth.startsWith('Basic ')) return false;
  let decoded: string;
  try {
    decoded = atob(auth.slice(6));
  } catch {
    // A malformed header is a failed credential, not a server error.
    return false;
  }
  // Either half may carry the secret, depending on how the provider is set up.
  return decoded.split(':').some((half) => secretsMatch(secret, half));
}

/**
 * `received_ago` is rendered directly in the inbox, so a raw provider value
 * ("Mon, 20 Apr 2026 12:00:00 -0400", or '' from Cloudflare) would leak into
 * the UI. Anything parseable becomes an ISO timestamp the UI can render as a
 * relative time; anything else falls back to the ingest time.
 */
export function normalizeReceivedAt(value: string, fallback: Date): string {
  const parsed = value ? new Date(value) : null;
  if (parsed && !Number.isNaN(parsed.getTime())) return parsed.toISOString();
  return fallback.toISOString();
}

/**
 * The item's id comes from the email itself, so the same email delivered twice
 * (a provider retries when it gets no answer) is one inbox item. The provider's
 * own date is hashed as it arrived: the fallback to the ingest time differs on
 * every delivery.
 */
async function itemId(userId: string, email: { from: string; subject: string; receivedAt: string; text: string }): Promise<string> {
  const bytes = new TextEncoder().encode(
    JSON.stringify([userId, email.from, email.subject, email.receivedAt, email.text]),
  );
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return 'msg-' + [...digest.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Reads the body as JSON, or as a form, which is what SendGrid's Inbound Parse posts. */
async function readPayload(req: Request): Promise<unknown> {
  const contentType = req.headers.get('content-type') ?? '';
  if (contentType.includes('multipart/form-data') || contentType.includes('x-www-form-urlencoded')) {
    return Object.fromEntries(await req.formData());
  }
  return await req.json();
}

/**
 * Builds the ingest handler. The credential is checked before the body is read
 * (JWT verification is off for this function, so this is the only gate), and a
 * request that fails any check writes nothing.
 */
export function createIngestHandler({
  store,
  provider,
  secret,
  now,
}: {
  store: InboxStore;
  provider: ModelProvider;
  secret: string;
  now: () => Date;
}) {
  return async (req: Request): Promise<Response> => {
    if (req.method !== 'POST') {
      return Response.json({ error: 'Method not allowed' }, { status: 405 });
    }
    const url = new URL(req.url);
    if (!isAuthorized(req, url, secret)) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let payload: unknown;
    try {
      payload = await readPayload(req);
    } catch {
      return Response.json({ error: 'Invalid JSON' }, { status: 400 });
    }

    // `?provider=postmark|sendgrid|cloudflare` marks an inbound-email webhook.
    // Those callers can't supply a userId — they only know the address the mail
    // was sent to — so the user is resolved from the recipient's plus-tag token.
    const providerName = url.searchParams.get('provider');
    let userId: string;
    let source: string;
    let email: { from: string; subject: string; receivedAt: string; text: string };

    if (providerName !== null) {
      const normalized = normalizeInboundEmail(providerName, payload);
      if (!normalized) {
        return Response.json({ error: 'Unsupported or malformed inbound payload' }, { status: 400 });
      }
      const token = extractInboxToken(normalized.to);
      if (!token) {
        return Response.json({ error: 'Recipient carries no inbox token' }, { status: 400 });
      }
      const resolved = await store.userIdForToken(token);
      if (!resolved) {
        return Response.json({ error: 'Unknown inbox token' }, { status: 404 });
      }
      userId = resolved;
      // Provider names are not members of BookingSource; storing one makes the
      // UI's SourceChip fall back to "Manual". Everything arriving by mail is 'email'.
      source = 'email';
      email = normalized;
    } else {
      const direct = directBodySchema.safeParse(payload);
      if (!direct.success) {
        return Response.json({ error: 'Invalid body' }, { status: 400 });
      }
      userId = direct.data.userId;
      source = direct.data.source ?? 'email';
      email = direct.data.raw;
    }

    const id = await itemId(userId, email);
    const started = await store.startItem({
      id,
      userId,
      source,
      subject: email.subject,
      from: email.from,
      receivedAt: normalizeReceivedAt(email.receivedAt, now()),
    });
    if (!started.ok) {
      return Response.json({ error: 'Failed to create inbox item' }, { status: 500 });
    }
    if (!started.data.claimed) {
      // Read already: the answer is the item it already is.
      if (started.data.finished) return Response.json({ id }, { status: 200 });
      // Being read by another delivery. A 200 would stop the provider's retries, and if that
      // delivery then fails the email would never be read; so ask for it again later. By then
      // it is finished (200), or it failed and the stale window lets this one take it over.
      return Response.json(
        { error: 'Still being processed', id },
        { status: 503, headers: { 'retry-after': String(RETRY_AFTER_SECONDS) } },
      );
    }

    const trips = await store.activeTrips(userId);
    const update = await readEmail({ provider, email, trips, id, now });
    const finished = await store.finishItem(userId, id, update);
    if (!finished.ok) {
      return Response.json({ error: 'Failed to persist parsed item', id }, { status: 500 });
    }
    return Response.json({ id }, { status: 200 });
  };
}

/**
 * Asks the model and checks the answer. Anything that goes wrong becomes a note
 * on the item, not an error to the caller. How long the call took and what it
 * cost in tokens is logged either way (#44), without a word of the email.
 */
async function readEmail({
  provider,
  email,
  trips,
  id,
  now,
}: {
  provider: ModelProvider;
  email: { from: string; subject: string; text: string };
  trips: TripOffer[];
  id: string;
  now: () => Date;
}): Promise<ItemUpdate> {
  const started = now().getTime();
  let reply: ModelReply;
  try {
    reply = await provider.complete(buildPrompt(email, trips));
  } catch (err) {
    console.error('[ingest] model call failed', err);
    console.info('[ingest] parse', {
      id, latencyMs: now().getTime() - started, inputTokens: null, outputTokens: null,
      attempts: null, stopReason: null, failed: true,
    });
    return { status: 'needs_review', note: MODEL_UNAVAILABLE_NOTE };
  }
  console.info('[ingest] parse', {
    id,
    latencyMs: now().getTime() - started,
    inputTokens: reply.usage?.inputTokens ?? null,
    outputTokens: reply.usage?.outputTokens ?? null,
    attempts: reply.attempts ?? 1,
    stopReason: reply.stopReason ?? null,
  });

  // A reply cut off at the token limit is not JSON, and "not valid JSON" would send
  // whoever reads the note looking for the wrong thing.
  if (reply.stopReason === 'max_tokens') {
    return { status: 'needs_review', note: 'The reply was cut off at the length limit. Review the email by hand.' };
  }

  // Checked before anything is written (#41): a reply that does not match goes to
  // review with a note naming the field, instead of being filed as it is.
  const checked = parseModelReply(reply.text, trips.map((trip) => trip.id));
  if (!checked.ok) return { status: 'needs_review', note: checked.error.message };

  const { data } = checked;
  const segments = await storedSegments(locatedSegments(data), id);
  return {
    ...reviewReading(data),
    vendor: data.vendor,
    parsed: {
      type: data.type,
      title: data.title,
      dates: data.dates,
      // The stored shape has no "unknown" cost; an email without a price is 0 for the person to fix on review.
      cost: data.cost ?? 0,
      ...(data.currency && { currency: data.currency }),
      confirmation: data.confirmation,
      ...(data.type === 'flight' && data.passengers.length > 0 && { passengers: data.passengers }),
      ...(segments.length > 0 && { segments }),
    },
    suggested_trip: data.suggested_trip,
    suggested_confidence: data.suggested_confidence,
  };
}

/**
 * The flights as the app stores them: each time as the ticket prints it, with the
 * zone of its airport from the same list the app uses (decision 0008). An airport
 * the list does not know has no zone. The ids come from the item's, so they are
 * the same whoever reads the item.
 */
async function storedSegments(read: LocatedSegment[], id: string): Promise<Segment[]> {
  if (!read.length) return [];
  const airports = await loadAirports();
  const time = (local: string | null, code: string) => ({ local: local ?? '', zone: airports.byCode.get(code)?.zone ?? null });
  return read.map(({ carrier, number, from, to, departs, arrives }, i) => ({
    id: `${id}-${i + 1}`,
    ...(carrier && { carrier }),
    ...(number && { number }),
    from,
    to,
    departs: time(departs, from),
    arrives: time(arrives, to),
  }));
}
