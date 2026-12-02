// @vitest-environment node
import { describe, expect, it, vi, type Mock } from 'vitest';
import { createInsightsHandler, type InsightsStore } from './insightsRefresh.ts';

const SECRET = 'cron-shh';
const TODAY = new Date('2026-04-20T00:00:00Z');
const now = () => TODAY;

const TRIP_ROW = {
  id: 'tr-lisbon', user_id: 'u1', destination: 'Lisbon', region: 'Estremadura',
  country: 'Portugal', stage: 'booked', categories: ['couple'],
  start_date: '2026-04-25', end_date: '2026-04-30', date_approx: null,
  budget_total: 6800, budget_spent: 1200, budget_currency: 'USD',
  travelers: ['t1'], cover_hue: 30, cover_label: 'azulejo', notes: '', nights: 5,
};

const DETAIL_ROW = {
  trip_id: 'tr-lisbon', user_id: 'u1',
  itinerary: [], bookings: [], budget_breakdown: [],
  packing: [{ category: 'clothing', item: 'Boots', qty: 1, packed: false }],
  documents: [], splits: null,
};

type MockStore = { [K in keyof InsightsStore]: Mock<InsightsStore[K]> };

/** A store answering for one user, `u1`, with every call remembered. Pass overrides to break one call. */
function makeStore(overrides: Partial<InsightsStore> = {}): MockStore {
  const store: MockStore = {
    userIds: vi.fn(async () => ['u1'] as string[] | null),
    trips: vi.fn(async () => [TRIP_ROW] as unknown[]),
    tripDetails: vi.fn(async () => [DETAIL_ROW] as unknown[]),
    saveInsights: vi.fn(async () => {}),
    pruneGenerated: vi.fn(async () => {}),
  };
  return { ...store, ...overrides } as MockStore;
}

function okForecast() {
  return vi.fn(async (url: string) => {
    if (url.includes('geocoding-api')) {
      return {
        ok: true,
        json: async () => ({ results: [{ latitude: 38.7, longitude: -9.1, country: 'Portugal', admin1: 'Lisbon', timezone: 'Europe/Lisbon' }] }),
      } as Response;
    }
    return {
      ok: true,
      json: async () => ({ daily: { time: ['2026-04-25'], temperature_2m_max: [21], temperature_2m_min: [13], precipitation_probability_max: [10] } }),
    } as Response;
  });
}

const failing = () => vi.fn(async () => ({ ok: false, json: async () => ({}) }) as Response);

function handlerFor(store: MockStore, fetchFn = okForecast(), secret = SECRET) {
  return createInsightsHandler({ store, fetchFn, now, secret });
}

function post(body?: unknown, headers: Record<string, string> = { 'x-cron-secret': SECRET }) {
  return new Request('https://x.test/insights-refresh', {
    method: 'POST',
    headers,
    ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  });
}

describe('who may trigger a refresh', () => {
  it('rejects methods other than POST', async () => {
    const res = await handlerFor(makeStore())(new Request('https://x.test/', { method: 'GET', headers: { 'x-cron-secret': SECRET } }));
    expect(res.status).toBe(405);
  });

  it('answers Unauthorized, and reads and writes nothing, without the right secret header', async () => {
    const store = makeStore();
    const handler = handlerFor(store);
    for (const headers of [{} as Record<string, string>, { 'x-cron-secret': 'nope' }, { authorization: `Bearer ${SECRET}` }, { 'x-ingest-secret': SECRET }]) {
      const res = await handler(post(undefined, headers));
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: 'Unauthorized' });
    }
    expect(store.userIds).not.toHaveBeenCalled();
    expect(store.saveInsights).not.toHaveBeenCalled();
    expect(store.pruneGenerated).not.toHaveBeenCalled();
  });

  it('refuses everyone when no secret is configured', async () => {
    const res = await handlerFor(makeStore(), okForecast(), '')(post(undefined, { 'x-cron-secret': '' }));
    expect(res.status).toBe(401);
  });
});

describe('a refresh', () => {
  it('writes weather and packing insights for a user and reports how many', async () => {
    const store = makeStore();
    const res = await handlerFor(store)(post({ userId: 'u1' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ users: 1, insights: 2, failed: 0 });
    const [userId, insights] = store.saveInsights.mock.calls[0] as [string, { id: string }[]];
    expect(userId).toBe('u1');
    expect(insights.map((i) => i.id).sort()).toEqual(['pack-tr-lisbon', 'wx-tr-lisbon']);
  });

  it('prunes generated insights that no longer apply, keeping the ones it just wrote', async () => {
    const store = makeStore();
    await handlerFor(store)(post({ userId: 'u1' }));
    const [userId, keep] = store.pruneGenerated.mock.calls[0] as [string, string[]];
    expect(userId).toBe('u1');
    expect([...keep].sort()).toEqual(['pack-tr-lisbon', 'wx-tr-lisbon']);
  });

  it('refreshes one user when the body names one, and every user otherwise', async () => {
    const scoped = makeStore();
    await handlerFor(scoped)(post({ userId: 'u7' }));
    expect(scoped.userIds).not.toHaveBeenCalled();
    expect(scoped.trips).toHaveBeenCalledWith('u7');

    for (const body of [undefined, {}, 'not json', { userId: 7 }]) {
      const all = makeStore();
      const res = await handlerFor(all)(post(body));
      expect(res.status).toBe(200);
      expect(all.userIds).toHaveBeenCalled();
    }
  });

  it('visits each user once', async () => {
    const store = makeStore({ userIds: vi.fn(async () => ['u1', 'u2']) });
    const res = await handlerFor(store)(post());
    expect(await res.json()).toMatchObject({ users: 2 });
    expect(store.trips).toHaveBeenCalledTimes(2);
  });

  it('returns 500 when the users cannot be listed', async () => {
    const res = await handlerFor(makeStore({ userIds: async () => null }))(post());
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Failed to list users' });
  });

  it('still writes non-weather insights when geocoding fails or the forecast comes back empty', async () => {
    const forecastFails = vi.fn(async (url: string) => (url.includes('geocoding-api') ? okForecast()(url) : ({ ok: false, json: async () => ({}) }) as Response));
    for (const fetchFn of [failing(), forecastFails]) {
      const store = makeStore();
      const res = await handlerFor(store, fetchFn)(post({ userId: 'u1' }));
      expect(res.status).toBe(200);
      const [, insights] = store.saveInsights.mock.calls[0] as [string, { id: string }[]];
      expect(insights.map((i) => i.id)).toEqual(['pack-tr-lisbon']);
    }
  });

  it('skips the write when nothing is worth reporting, but still prunes what is stale', async () => {
    const store = makeStore({
      trips: async () => [{ ...TRIP_ROW, start_date: '2027-01-01', end_date: '2027-01-10' }],
      tripDetails: async () => [],
    });
    const res = await handlerFor(store)(post({ userId: 'u1' }));
    expect(res.status).toBe(200);
    expect(store.saveInsights).not.toHaveBeenCalled();
    expect(store.pruneGenerated).toHaveBeenCalledWith('u1', []);
  });

  it('writes nothing for an archived trip', async () => {
    const store = makeStore({ trips: async () => [{ ...TRIP_ROW, stage: 'archived' }] });
    await handlerFor(store)(post({ userId: 'u1' }));
    expect(store.saveInsights).not.toHaveBeenCalled();
  });

  it('tolerates a user with trips and no details', async () => {
    const res = await handlerFor(makeStore({ tripDetails: async () => [] }))(post({ userId: 'u1' }));
    expect(res.status).toBe(200);
  });
});

describe('a refresh that cannot see the whole picture', () => {
  /** Nothing may be pruned on the strength of an incomplete read, or valid insights would be deleted while the run reports success. */
  async function expectAborted(store: MockStore) {
    const res = await handlerFor(store)(post({ userId: 'u1' }));
    expect(res.status).toBe(500);
    expect(store.pruneGenerated).not.toHaveBeenCalled();
  }

  it('aborts the user when trips cannot be loaded', async () => {
    await expectAborted(makeStore({ trips: async () => { throw new Error('boom'); } }));
  });

  it('aborts the user when trip details cannot be loaded', async () => {
    await expectAborted(makeStore({ tripDetails: async () => { throw new Error('boom'); } }));
  });

  it('aborts the user when a stored row cannot be read', async () => {
    await expectAborted(makeStore({
      tripDetails: async () => [{ ...DETAIL_ROW, packing: [{ category: 'clothing', item: 'Boots', qty: 'one', packed: false }] }],
    }));
  });

  it('aborts the user when a trip row cannot be read', async () => {
    await expectAborted(makeStore({ trips: async () => [{ ...TRIP_ROW, stage: 'someday' }] }));
  });

  it('aborts the user, naming the row in the log, when a detail row has no trip id', async () => {
    const { trip_id: _tripId, ...noId } = DETAIL_ROW;
    await expectAborted(makeStore({ tripDetails: async () => [noId] }));
  });

  it('logs why a user failed, without writing it into the response', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const store = makeStore({ saveInsights: async () => { throw new Error('Failed to persist insights'); } });
    const res = await handlerFor(store)(post({ userId: 'u1' }));
    expect(await res.json()).toEqual({ error: 'Every user failed to refresh' });
    expect(error).toHaveBeenCalledWith('[insights] refresh failed for user', 'u1', expect.any(Error));
  });

  it('surfaces a failed write or a failed prune rather than reporting success', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const broken of [{ saveInsights: async () => { throw new Error('x'); } }, { pruneGenerated: async () => { throw new Error('x'); } }]) {
      expect((await handlerFor(makeStore(broken))(post({ userId: 'u1' }))).status).toBe(500);
    }
  });

  it('keeps going when one user fails, and reports it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const store = makeStore({
      userIds: async () => ['bad', 'u1'],
      trips: vi.fn(async (userId: string) => {
        if (userId === 'bad') throw new Error('boom');
        return [TRIP_ROW];
      }),
    });
    const res = await handlerFor(store)(post());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ users: 2, insights: 2, failed: 1 });
  });
});
