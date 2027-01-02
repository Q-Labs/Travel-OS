// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createIngestHandler,
  normalizeReceivedAt,
  type InboxStore,
  type ItemUpdate,
  type NewInboxItem,
} from './inboxIngest.ts';
import { mockModelProvider } from './mockModelProvider.ts';
import { ok, fail } from '../../../apps/web/src/lib/result.ts';
import { parsedInboxSchema } from '../../../apps/web/src/lib/schemas.ts';

const SECRET = 'test-secret';
const NOW = new Date('2026-08-24T12:00:00Z');
const TRIP = {
  id: 'tr-oaxaca', destination: 'Oaxaca', country: 'Mexico', start_date: '2026-05-02',
  end_date: '2026-05-09', date_approx: null, stage: 'upcoming',
};

const REPLY = {
  vendor: 'American Airlines', type: 'flight', title: 'AA123 JFK→LAX', dates: '2026-05-02',
  cost: 350, confirmation: 'ABC123', suggested_trip: 'tr-oaxaca', suggested_confidence: 0.92,
  segments: [{ carrier: 'AA', number: '123', from: 'JFK', to: 'LAX', departs: '2026-05-02T08:15', arrives: '2026-05-02T11:40' }],
};

const VALID_BODY = {
  userId: 'user-1',
  source: 'email',
  raw: { subject: 'Your flight confirmation', from: 'aa@aa.com', receivedAt: '2026-04-25', text: 'Flight AA123 confirmed.' },
};

const POSTMARK = {
  From: 'automated@airbnb.com',
  OriginalRecipient: 'quincy+a1b2c3@travelos.app',
  Subject: 'Reservation confirmed',
  TextBody: 'Riad Dar Anika, 4 nights.',
  Date: 'Mon, 20 Apr 2026 12:00:00 -0400',
};

/** A store that remembers what it was asked, keyed the way the table is: by user and id. */
function makeStore(opts: { trips?: typeof TRIP[]; token?: string | null; startFails?: boolean; finishFails?: boolean; claimLost?: 'finished' | 'in_progress' } = {}) {
  const items = new Map<string, { item: NewInboxItem; updates: ItemUpdate[] }>();
  const store: InboxStore = {
    userIdForToken: vi.fn(async () => ('token' in opts ? opts.token ?? null : 'user-9')),
    activeTrips: vi.fn(async () => opts.trips ?? [TRIP]),
    startItem: vi.fn(async (item) => {
      if (opts.startFails) return fail('write_failed', 'insert failed');
      // Another delivery of the same email holds the claim: it is reading it, or has.
      if (opts.claimLost) return ok({ claimed: false as const, finished: opts.claimLost === 'finished' });
      const key = `${item.userId}/${item.id}`;
      const existing = items.get(key);
      // As the table does: a row that already holds a reading is not handed out again.
      if (existing?.updates.some((u) => 'parsed' in u)) return ok({ claimed: false as const, finished: true });
      items.set(key, { item, updates: [] });
      return ok({ claimed: true as const });
    }),
    finishItem: vi.fn(async (userId, id, update) => {
      if (opts.finishFails) return fail('write_failed', 'update failed');
      items.get(`${userId}/${id}`)?.updates.push(update);
      return ok(null);
    }),
  };
  return { store, items };
}

function setup(opts: Parameters<typeof makeStore>[0] & { reply?: unknown; provider?: ReturnType<typeof mockModelProvider>; clock?: () => Date } = {}) {
  const { store, items } = makeStore(opts);
  const provider = opts.provider ?? mockModelProvider(JSON.stringify('reply' in opts ? opts.reply : REPLY));
  const handler = createIngestHandler({ store, provider, secret: SECRET, now: opts.clock ?? (() => NOW) });
  return { handler, store, items, provider };
}

function post(body: unknown, { secret = SECRET as string | null, query = '', headers = {} as Record<string, string> } = {}) {
  const h: Record<string, string> = { 'content-type': 'application/json', ...headers };
  if (secret !== null) h['x-ingest-secret'] = secret;
  return new Request(`http://localhost/inbox-ingest${query}`, {
    method: 'POST',
    headers: h,
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
}

const lastUpdate = (items: ReturnType<typeof makeStore>['items']) =>
  [...items.values()][0]?.updates.slice(-1)[0];

beforeEach(() => vi.restoreAllMocks());

describe('who may post', () => {
  it('refuses methods other than POST', async () => {
    const { handler } = setup();
    for (const method of ['GET', 'PUT']) {
      const res = await handler(new Request('http://localhost/inbox-ingest', { method, headers: { 'x-ingest-secret': SECRET } }));
      expect(res.status).toBe(405);
    }
  });

  it('answers Unauthorized, and writes nothing, for a missing or wrong credential', async () => {
    const { handler, store } = setup();
    for (const secret of [null, 'wrong']) {
      const res = await handler(post(VALID_BODY, { secret }));
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: 'Unauthorized' });
    }
    expect(store.startItem).not.toHaveBeenCalled();
    expect(store.userIdForToken).not.toHaveBeenCalled();
  });

  it('checks the credential before it reads the body', async () => {
    const { handler } = setup();
    expect((await handler(post('not json', { secret: null }))).status).toBe(401);
  });

  it('accepts the secret as a query parameter, since Postmark cannot send headers', async () => {
    const { handler } = setup();
    expect((await handler(post(VALID_BODY, { secret: null, query: `?secret=${SECRET}` }))).status).toBe(200);
    expect((await handler(post(VALID_BODY, { secret: null, query: '?secret=nope' }))).status).toBe(401);
  });

  it('accepts the secret as HTTP basic auth, in either half', async () => {
    const { handler } = setup();
    for (const pair of [`${SECRET}:x`, `x:${SECRET}`]) {
      const authorization = `Basic ${btoa(pair)}`;
      expect((await handler(post(VALID_BODY, { secret: null, headers: { authorization } }))).status).toBe(200);
    }
  });

  it('refuses malformed or wrong basic auth', async () => {
    const { handler } = setup();
    for (const authorization of ['Basic !!!not-base64!!!', `Basic ${btoa('a:b')}`, 'Bearer abc']) {
      expect((await handler(post(VALID_BODY, { secret: null, headers: { authorization } }))).status).toBe(401);
    }
  });

  it('refuses everything when no secret is configured', async () => {
    const { store } = makeStore();
    const handler = createIngestHandler({ store, provider: mockModelProvider('{}'), secret: '', now: () => NOW });
    expect((await handler(post(VALID_BODY, { secret: '' }))).status).toBe(401);
  });
});

describe('reading the request', () => {
  it('returns 400 for malformed JSON', async () => {
    const { handler } = setup();
    const res = await handler(post('{not json'));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Invalid JSON' });
  });

  it('returns 400 for a body without the required fields', async () => {
    const { handler, store } = setup();
    const raw = VALID_BODY.raw;
    for (const body of [null, {}, { ...VALID_BODY, userId: 7 }, { userId: 'u' }, { ...VALID_BODY, raw: { ...raw, from: undefined } },
      { ...VALID_BODY, raw: { ...raw, receivedAt: undefined } }, { ...VALID_BODY, raw: { ...raw, text: 1 } },
      { ...VALID_BODY, source: 'carrier-pigeon' }]) {
      const res = await handler(post(body));
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'Invalid body' });
    }
    expect(store.startItem).not.toHaveBeenCalled();
  });

  it('reads a SendGrid multipart post and a urlencoded one', async () => {
    const { handler, items } = setup();
    const fields = { from: 'a@b.c', to: 'q+tok@x.app', subject: 'Hi', text: 'Body' };
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.set(k, v);
    const multipart = await handler(new Request('http://localhost/inbox-ingest?provider=sendgrid', { method: 'POST', headers: { 'x-ingest-secret': SECRET }, body: form }));
    expect(multipart.status).toBe(200);
    const urlencoded = await handler(new Request('http://localhost/inbox-ingest?provider=sendgrid', {
      method: 'POST',
      headers: { 'x-ingest-secret': SECRET, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ ...fields, text: 'Other body' }),
    }));
    expect(urlencoded.status).toBe(200);
    expect(items.size).toBe(2);
  });

  it('returns 400 for a post with no body and no content type', async () => {
    const { handler } = setup();
    const res = await handler(new Request('http://localhost/inbox-ingest', { method: 'POST', headers: { 'x-ingest-secret': SECRET } }));
    expect(res.status).toBe(400);
  });

  it('files a direct post that names no source as an email', async () => {
    const { handler, items } = setup();
    const { source: _source, ...withoutSource } = VALID_BODY;
    await handler(post(withoutSource));
    expect([...items.values()][0]?.item.source).toBe('email');
  });

  it('treats a post with no content type as JSON', async () => {
    const { handler } = setup();
    const res = await handler(new Request('http://localhost/inbox-ingest', {
      method: 'POST', headers: { 'x-ingest-secret': SECRET }, body: JSON.stringify(VALID_BODY),
    }));
    expect(res.status).toBe(200);
  });

  describe('inbound email webhooks', () => {
    it('resolves the user from the recipient token and ingests the mail as an email', async () => {
      const { handler, store, items } = setup();
      const res = await handler(post(POSTMARK, { query: '?provider=postmark' }));
      expect(res.status).toBe(200);
      expect(store.userIdForToken).toHaveBeenCalledWith('a1b2c3');
      const { item } = [...items.values()][0]!;
      expect(item).toMatchObject({ userId: 'user-9', source: 'email', subject: 'Reservation confirmed', from: 'automated@airbnb.com' });
      expect(item.receivedAt).toBe('2026-04-20T16:00:00.000Z');
    });

    it('rejects an unknown provider and a malformed payload without creating an item', async () => {
      const { handler, store } = setup();
      for (const [provider, payload] of [['fax', POSTMARK], ['postmark', { From: 'a@b.c' }]] as const) {
        const res = await handler(post(payload, { query: `?provider=${provider}` }));
        expect(res.status).toBe(400);
        expect(await res.json()).toEqual({ error: 'Unsupported or malformed inbound payload' });
      }
      expect(store.startItem).not.toHaveBeenCalled();
    });

    it('rejects a recipient with no plus-tag token', async () => {
      const { handler, store } = setup();
      const res = await handler(post({ ...POSTMARK, OriginalRecipient: 'quincy@travelos.app' }, { query: '?provider=postmark' }));
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'Recipient carries no inbox token' });
      expect(store.startItem).not.toHaveBeenCalled();
    });

    it('rejects an unrecognised inbox token', async () => {
      const { handler, store } = setup({ token: null });
      const res = await handler(post(POSTMARK, { query: '?provider=postmark' }));
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: 'Unknown inbox token' });
      expect(store.startItem).not.toHaveBeenCalled();
    });
  });
});

describe('one inbox item per email', () => {
  it('creates, parses and updates an item, as before', async () => {
    const { handler, items, provider } = setup();
    const res = await handler(post(VALID_BODY));
    expect(res.status).toBe(200);
    const { id } = (await res.json()) as { id: string };
    const entry = items.get(`user-1/${id}`)!;
    expect(entry.item).toMatchObject({ userId: 'user-1', source: 'email', subject: 'Your flight confirmation', from: 'aa@aa.com', receivedAt: '2026-04-25T00:00:00.000Z' });
    expect(entry.updates).toEqual([{
      status: 'parsed',
      vendor: 'American Airlines',
      parsed: { type: 'flight', title: 'AA123 JFK→LAX', dates: '2026-05-02', cost: 350, confirmation: 'ABC123' },
      suggested_trip: 'tr-oaxaca',
      suggested_confidence: 0.92,
    }]);
    expect(provider.requests).toHaveLength(1);
  });

  it('shows the model the active trips and the email', async () => {
    const { handler, provider, store } = setup();
    await handler(post(VALID_BODY));
    expect(store.activeTrips).toHaveBeenCalledWith('user-1');
    const [request] = provider.requests;
    expect(request?.user).toContain('Your flight confirmation');
    expect(request?.user).toContain('Flight AA123 confirmed.');
    expect(request?.user).toContain('tr-oaxaca');
  });

  it('gives the same email the same item, so a repeated delivery updates it instead of adding another', async () => {
    const { handler, items } = setup();
    const first = (await (await handler(post(VALID_BODY))).json()) as { id: string };
    const second = (await (await handler(post(VALID_BODY))).json()) as { id: string };
    expect(second.id).toBe(first.id);
    expect(items.size).toBe(1);
  });

  it('answers a repeated delivery of an email already read with its id, and does not ask the model again', async () => {
    const { handler, items, provider } = setup();
    const first = (await (await handler(post(VALID_BODY))).json()) as { id: string };
    const second = await handler(post(VALID_BODY));
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual({ id: first.id });
    expect(provider.requests).toHaveLength(1);
    // The reading the first delivery produced is untouched.
    expect([...items.values()][0]?.updates).toHaveLength(1);
  });

  it('answers a delivery that lost the claim to a finished one with the item id, and neither asks the model nor writes', async () => {
    const { handler, store, provider } = setup({ claimLost: 'finished' });
    const res = await handler(post(VALID_BODY));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: expect.stringMatching(/^msg-[0-9a-f]{32}$/) });
    expect(provider.requests).toHaveLength(0);
    expect(store.finishItem).not.toHaveBeenCalled();
  });

  it('asks the provider to deliver again, later, when the claim is held by one still being read', async () => {
    // A 200 would stop the provider's retries, and if the first delivery then fails the item is never read.
    const { handler, store, provider } = setup({ claimLost: 'in_progress' });
    const res = await handler(post(VALID_BODY));
    expect(res.status).toBe(503);
    expect(res.headers.get('retry-after')).toBe('600');
    expect(await res.json()).toEqual({ error: 'Still being processed', id: expect.any(String) });
    expect(provider.requests).toHaveLength(0);
    expect(store.finishItem).not.toHaveBeenCalled();
  });

  it('keeps the first reading even when a second delivery would have failed', async () => {
    const { store, items } = makeStore();
    const good = createIngestHandler({ store, provider: mockModelProvider(JSON.stringify(REPLY)), secret: SECRET, now: () => NOW });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const failing = createIngestHandler({ store, provider: mockModelProvider(() => { throw new Error('down'); }), secret: SECRET, now: () => NOW });
    await good(post(VALID_BODY));
    expect((await failing(post(VALID_BODY))).status).toBe(200);
    expect([...items.values()][0]?.updates).toEqual([expect.objectContaining({ status: 'parsed', vendor: 'American Airlines' })]);
  });

  it('reads again an email that was delivered but never read, as when the model was down the first time', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { store, items } = makeStore();
    const down = createIngestHandler({ store, provider: mockModelProvider(() => { throw new Error('down'); }), secret: SECRET, now: () => NOW });
    const up = createIngestHandler({ store, provider: mockModelProvider(JSON.stringify(REPLY)), secret: SECRET, now: () => NOW });
    await down(post(VALID_BODY));
    await up(post(VALID_BODY));
    expect([...items.values()][0]?.updates).toEqual([expect.objectContaining({ status: 'parsed' })]);
  });

  it('gives a different email, or the same email for another user, its own item', async () => {
    const { handler, items } = setup();
    await handler(post(VALID_BODY));
    await handler(post({ ...VALID_BODY, raw: { ...VALID_BODY.raw, text: 'Another booking.' } }));
    await handler(post({ ...VALID_BODY, userId: 'user-2' }));
    expect(items.size).toBe(3);
  });

  it('keeps the same id when the provider sent no date, since the fallback is the ingest time', async () => {
    const { handler } = setup();
    const noDate = { ...POSTMARK, Date: '' };
    const a = (await (await handler(post(noDate, { query: '?provider=postmark' }))).json()) as { id: string };
    const b = (await (await handler(post(noDate, { query: '?provider=postmark' }))).json()) as { id: string };
    expect(a.id).toBe(b.id);
  });

  it('returns 500 and never calls the model when the item cannot be created', async () => {
    const { handler, provider } = setup({ startFails: true });
    const res = await handler(post(VALID_BODY));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Failed to create inbox item' });
    expect(provider.requests).toHaveLength(0);
  });

  it('returns 500, with the id, when the parsed item cannot be saved', async () => {
    const { handler } = setup({ finishFails: true });
    const res = await handler(post(VALID_BODY));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Failed to persist parsed item', id: expect.any(String) });
  });
});

describe('what the model returned', () => {
  it('sends a low-confidence reading to review', async () => {
    const { handler, items } = setup({ reply: { ...REPLY, suggested_trip: null, suggested_confidence: 0.3 } });
    await handler(post(VALID_BODY));
    expect(lastUpdate(items)).toMatchObject({ status: 'needs_review', suggested_confidence: 0.3 });
  });

  it('reads a missing confidence as 0 and so sends it to review', async () => {
    const { handler, items } = setup({ reply: { ...REPLY, suggested_trip: null, suggested_confidence: null } });
    await handler(post(VALID_BODY));
    expect(lastUpdate(items)).toMatchObject({ status: 'needs_review', suggested_confidence: 0 });
  });

  it('stores a missing cost as 0, the only number the stored shape allows', async () => {
    const { handler, items } = setup({ reply: { ...REPLY, cost: null } });
    await handler(post(VALID_BODY));
    expect(lastUpdate(items)).toMatchObject({ status: 'parsed', parsed: { cost: 0 } });
  });

  it('goes to needs_review with a note naming the field when the reply has the wrong shape', async () => {
    const { handler, items } = setup({ reply: { ...REPLY, type: 'cruise' } });
    const res = await handler(post(VALID_BODY));
    expect(res.status).toBe(200);
    expect(lastUpdate(items)).toEqual({ status: 'needs_review', note: expect.stringMatching(/\btype\b/) });
  });

  it('does not file a suggestion for a trip the user does not have, even at full confidence', async () => {
    const { handler, items } = setup({ reply: { ...REPLY, suggested_trip: 'tr-attacker', suggested_confidence: 1 } });
    await handler(post(VALID_BODY));
    expect(lastUpdate(items)).toEqual({ status: 'needs_review', note: expect.stringMatching(/suggested_trip/) });
  });

  it('accepts a reply wrapped in a code fence', async () => {
    const { handler, items } = setup({ provider: mockModelProvider('```json\n' + JSON.stringify(REPLY) + '\n```') });
    await handler(post(VALID_BODY));
    expect(lastUpdate(items)).toMatchObject({ status: 'parsed' });
  });

  it('goes to needs_review when the reply is not JSON, or there is none', async () => {
    for (const reply of ['this is not json', '']) {
      const { handler, items } = setup({ provider: mockModelProvider(reply) });
      expect((await handler(post(VALID_BODY))).status).toBe(200);
      expect(lastUpdate(items)).toMatchObject({ status: 'needs_review' });
    }
  });

  it('offers the model no trips when the trips cannot be read, so it cannot suggest one', async () => {
    const { handler, items } = setup({ trips: [] });
    await handler(post(VALID_BODY));
    expect(lastUpdate(items)).toMatchObject({ status: 'needs_review', note: expect.stringMatching(/suggested_trip/) });
  });

  it('keeps the raw provider error out of the item, and logs it instead', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failing = mockModelProvider(() => { throw new Error('401 invalid x-api-key sk-ant-secret-123'); });
    const { handler, items } = setup({ provider: failing });
    const res = await handler(post(VALID_BODY));
    expect(res.status).toBe(200);
    const update = lastUpdate(items);
    expect(update).toEqual({ status: 'needs_review', note: expect.any(String) });
    expect(JSON.stringify(update)).not.toMatch(/sk-ant|x-api-key|401/);
    expect(error).toHaveBeenCalledWith('[ingest] model call failed', expect.any(Error));
  });

  it('copes with a provider that throws something that is not an Error', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { handler, items } = setup({ provider: mockModelProvider(() => { throw 'down'; }) });
    expect((await handler(post(VALID_BODY))).status).toBe(200);
    expect(lastUpdate(items)).toMatchObject({ status: 'needs_review' });
  });
});

describe('a flight confirmation (#83)', () => {
  const READ = {
    ...REPLY, currency: 'USD', passengers: ['QUINCY E'],
    segments: [
      { carrier: 'LH', number: '411', from: 'EWR', to: 'FRA', departs: '2026-05-02T17:55', arrives: '2026-05-03T07:25' },
      { carrier: 'LH', number: '1166', from: 'FRA', to: 'ZZX', departs: '2026-05-03T09:20', arrives: null },
    ],
  };
  const stored = async (reply: unknown) => {
    const { handler, items } = setup({ reply });
    const { id } = (await (await handler(post(VALID_BODY))).json()) as { id: string };
    return { id, update: lastUpdate(items) as Extract<ItemUpdate, { parsed: unknown }> };
  };

  it('stores each segment as the app holds one: the time on the ticket, and the zone from the airport list', async () => {
    const { id, update } = await stored(READ);
    expect(update.parsed).toMatchObject({ currency: 'USD', passengers: ['QUINCY E'] });
    expect(update.parsed.segments).toEqual([
      {
        id: `${id}-1`, carrier: 'LH', number: '411', from: 'EWR', to: 'FRA',
        departs: { local: '2026-05-02T17:55', zone: 'America/New_York' }, arrives: { local: '2026-05-03T07:25', zone: 'Europe/Berlin' },
      },
      {
        id: `${id}-2`, carrier: 'LH', number: '1166', from: 'FRA', to: 'ZZX',
        // An airport the list does not know has no zone, and a time that was not given is empty.
        departs: { local: '2026-05-03T09:20', zone: 'Europe/Berlin' }, arrives: { local: '', zone: null },
      },
    ]);
    expect(parsedInboxSchema.parse(update.parsed)).toEqual(update.parsed);
  });

  it('sends a flight with a time missing to review with the time empty and a note', async () => {
    expect((await stored(READ)).update).toMatchObject({ status: 'needs_review', note: expect.stringMatching(/time/) });
  });

  it('leaves the note off a flight with nothing missing', async () => {
    const { update } = await stored(REPLY);
    expect(update.status).toBe('parsed');
    expect(update).not.toHaveProperty('note');
  });

  it('leaves out an airline and number the email did not give, and every segment when an airport is missing', async () => {
    const [one, two] = READ.segments;
    const { update } = await stored({ ...READ, segments: [{ ...one, carrier: null, number: null }] });
    expect(update.parsed.segments?.[0]).not.toHaveProperty('carrier');
    expect(update.parsed.segments?.[0]).not.toHaveProperty('number');
    const missing = (await stored({ ...READ, segments: [one, { ...two, to: null }] })).update;
    expect(missing.status).toBe('needs_review');
    expect(missing.parsed).not.toHaveProperty('segments');
  });

  it('stores a hotel as it did before, whatever the model says of flights', async () => {
    const hotel = { vendor: 'Hotel Azul', type: 'lodging', title: 'Hotel Azul, 7 nights', dates: '2–9 May 2026', cost: 900, confirmation: 'HZ1' };
    const { update } = await stored({ ...READ, ...hotel, currency: null });
    const { vendor: _vendor, ...parsed } = hotel;
    expect(update).toMatchObject({ status: 'parsed', vendor: 'Hotel Azul' });
    expect(update.parsed).toEqual(parsed);
  });
});

describe('what is recorded about each parse (#44)', () => {
  /** A clock that moves by `stepMs` each time it is read. */
  const steppingClock = (stepMs: number) => {
    let t = NOW.getTime();
    return () => new Date((t += stepMs));
  };

  it('logs how long the parse took and what it cost in tokens, and nothing from the email', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const provider = mockModelProvider(JSON.stringify(REPLY), { usage: { inputTokens: 812, outputTokens: 96 }, stopReason: 'end_turn', attempts: 2 });
    const { handler } = setup({ provider, clock: steppingClock(40) });
    const { id } = (await (await handler(post(VALID_BODY))).json()) as { id: string };
    expect(info).toHaveBeenCalledTimes(1);
    const [label, record] = info.mock.calls[0] as [string, Record<string, unknown>];
    expect(label).toBe('[ingest] parse');
    expect(record).toEqual({ id, latencyMs: expect.any(Number), inputTokens: 812, outputTokens: 96, attempts: 2, stopReason: 'end_turn' });
    expect(record['latencyMs']).toBeGreaterThan(0);
    expect(JSON.stringify(record)).not.toContain('Flight AA123');
  });

  it('logs a parse whose provider reports no usage, with the fields it has', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const { handler } = setup();
    await handler(post(VALID_BODY));
    const [, record] = info.mock.calls[0] as [string, Record<string, unknown>];
    expect(record).toMatchObject({ latencyMs: 0, inputTokens: null, outputTokens: null, attempts: 1, stopReason: null });
  });

  it('sends a reply that was cut off at the length limit to review, and says why', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const cut = mockModelProvider('{"vendor": "AA", "type"', { stopReason: 'max_tokens' });
    const { handler, items } = setup({ provider: cut });
    expect((await handler(post(VALID_BODY))).status).toBe(200);
    expect(lastUpdate(items)).toEqual({ status: 'needs_review', note: expect.stringMatching(/cut off/i) });
  });

  it('still logs when the model call fails, with no usage', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const { handler } = setup({ provider: mockModelProvider(() => { throw new Error('down'); }), clock: steppingClock(5) });
    await handler(post(VALID_BODY));
    expect(info.mock.calls[0]?.[1]).toMatchObject({ outputTokens: null, failed: true });
  });
});

describe('normalizeReceivedAt', () => {
  it('turns a provider date header into an ISO timestamp', () => {
    expect(normalizeReceivedAt('Mon, 20 Apr 2026 12:00:00 -0400', NOW)).toBe('2026-04-20T16:00:00.000Z');
  });

  it('falls back to the ingest time when the provider sends nothing, or something unreadable', () => {
    expect(normalizeReceivedAt('', NOW)).toBe(NOW.toISOString());
    expect(normalizeReceivedAt('not a date', NOW)).toBe(NOW.toISOString());
  });
});
