import { z } from 'zod';
import { flightState } from '../../../apps/web/src/lib/flights.ts';
import { bookingCategorySchema, scheduledTimeSchema, segmentSchema } from '../../../apps/web/src/lib/schemas.ts';
import { fail, ok, type Result } from '../../../apps/web/src/lib/result.ts';

/** A reading with at least this confidence is filed as parsed; below it, the item waits for review. */
export const REVIEW_THRESHOLD = 0.5;

/** One flight as the email gives it. Times are the ticket's own, with no zone: the zone comes from the airport list, never from the model (decision 0008). Null is what the email did not say. */
export interface ReadSegment {
  carrier: string | null;
  number: string | null;
  from: string | null;
  to: string | null;
  departs: string | null;
  arrives: string | null;
}

/** What the model read out of a forwarded email, checked. A missing optional field is already its default. */
export interface ParsedEmail {
  vendor: string;
  type: z.infer<typeof bookingCategorySchema>;
  title: string;
  dates: string;
  /** Null when the email carries no price. */
  cost: number | null;
  /** The currency of `cost`, or null when the email does not name one. */
  currency: string | null;
  confirmation: string | null;
  /** The names on the ticket, as printed. */
  passengers: string[];
  /** A flight's segments in the order they are flown; empty for anything else. */
  segments: ReadSegment[];
  /** Null, or the id of one of the trips the model was shown. */
  suggested_trip: string | null;
  /** From 0 to 1; 0 when the model gave none. */
  suggested_confidence: number;
}

/** Null for a field the model left out, as for one it says is not in the email. */
const orNull = <T extends z.ZodType>(schema: T) => schema.nullish().transform((v) => v ?? null);

/** The days that exist: the stored pattern accepts 30 February, which a misread ticket can produce. */
function isRealDay(local: string): boolean {
  const day = local.slice(0, 10);
  const at = Date.parse(`${day}T00:00Z`);
  return !Number.isNaN(at) && new Date(at).toISOString().startsWith(day);
}
const readTime = orNull(scheduledTimeSchema.shape.local.min(1).refine(isRealDay, 'is not a day that exists'));
const readCode = orNull(segmentSchema.shape.from);

const readSegmentSchema = z.object({
  carrier: orNull(z.string().regex(/^[A-Z0-9]{2}$/, 'Expected an airline code such as LH')),
  number: orNull(z.string().regex(/^\d{1,4}[A-Z]?$/, 'Expected the digits of the flight number')),
  from: readCode,
  to: readCode,
  departs: readTime,
  arrives: readTime,
});

/** The schema for one reply. It needs the trips the model was shown: a suggestion outside them is refused. */
function replySchema(tripIds: readonly string[]) {
  return z.object({
    vendor: z.string(),
    type: bookingCategorySchema,
    title: z.string(),
    dates: z.string(),
    cost: z.number().nullable(),
    currency: orNull(z.string().regex(/^[A-Z]{3}$/, 'Expected a currency code such as EUR')),
    confirmation: orNull(z.string()),
    passengers: z.array(z.string()).nullish().transform((v) => v ?? []),
    segments: z.array(readSegmentSchema).nullish().transform((v) => v ?? []),
    suggested_trip: orNull(z.string())
      .refine((v) => v === null || tripIds.includes(v), 'is not one of the trips offered'),
    // Refused, not clamped: a confidence of 1.5 is a model that ignored the instructions.
    suggested_confidence: z.number().min(0).max(1).nullish().transform((v) => v ?? 0),
  });
}

/** Models sometimes wrap JSON in a code fence the prompt asked them not to add, or lose the closing one at the token limit. */
function stripFence(text: string): string {
  return text.replace(/^\s*```[a-zA-Z]*\s*/, '').replace(/\s*```\s*$/, '').trim();
}

/**
 * Checks the model's reply before anything is written. A reply that does not
 * check is a failure whose message names the fields at fault and nothing the
 * model wrote, so it can be shown on the inbox item without carrying the
 * email's text (or an injected instruction) along with it.
 */
export function parseModelReply(text: string, tripIds: readonly string[]): Result<ParsedEmail> {
  let json: unknown;
  try {
    json = JSON.parse(stripFence(text));
  } catch {
    // The parser's own message quotes the text, so it is not passed on.
    return fail('invalid', 'The reply was not valid JSON');
  }
  const checked = replySchema(tripIds).safeParse(json);
  if (checked.success) return ok(checked.data);
  const fields = checked.error.issues
    .map((issue) => `${issue.path.join('.') || 'reply'}: ${issue.message}`)
    .join('; ');
  return fail('invalid', `The reply did not match the expected shape: ${fields}`);
}

/** A segment whose two airports were both read, which is the least the app can store. */
export type LocatedSegment = ReadSegment & { from: string; to: string };

/** The flights of a reading, or none when an airport is missing from any: a route with a gap would look like one that is complete. */
export function locatedSegments({ type, segments }: ParsedEmail): LocatedSegment[] {
  if (type !== 'flight') return [];
  const located = segments.filter((s): s is LocatedSegment => s.from !== null && s.to !== null);
  return located.length === segments.length ? located : [];
}

/**
 * Whether a reading can be filed as it is, or a person has to look at it first
 * and why. A flight with a time missing always waits, however sure the model was:
 * the time is left empty, not guessed (#83).
 */
export function reviewReading(data: ParsedEmail): { status: 'parsed' | 'needs_review'; note?: string } {
  if (data.type === 'flight') {
    const time = (local: string | null) => ({ local: local ?? '', zone: null });
    const state = flightState({
      segments: locatedSegments(data).map(({ from, to, departs, arrives }) => ({ id: '-', from, to, departs: time(departs), arrives: time(arrives) })),
    });
    if (state === 'no-segments') return { status: 'needs_review', note: 'We couldn’t read the flights in this email. Check it, and add them by hand.' };
    if (state === 'time-unknown') return { status: 'needs_review', note: 'The email doesn’t give every departure and arrival time. We didn’t guess.' };
  }
  return { status: data.suggested_confidence >= REVIEW_THRESHOLD ? 'parsed' : 'needs_review' };
}
