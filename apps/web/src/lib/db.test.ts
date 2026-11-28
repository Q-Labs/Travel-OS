import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Trip, TripDetail, Insight, InboxItem, Traveler } from './types';

vi.mock('./supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(),
      signInWithOtp: vi.fn(),
      signInWithPassword: vi.fn(),
      signInWithOAuth: vi.fn(),
      signOut: vi.fn(),
      onAuthStateChange: vi.fn(),
    },
    from: vi.fn(),
    channel: vi.fn(),
    removeChannel: vi.fn(),
  },
}));

import { supabase } from './supabase';
import {
  getSession,
  signInWithMagicLink,
  signInWithPassword,
  signInWithOAuth,
  signOut,
  subscribeAuthChange,
  hasSeededData,
  fetchTrips,
  fetchTripDetails,
  fetchInsights,
  fetchInboxItems,
  fetchTravelers,
  fetchInboxToken,
  upsertTrip,
  upsertTripDetail,
  deleteInsight,
  deleteInboxItem,
  insertInboxItem,
  subscribeInbox,
  seedFromFixtures,
} from './db';

function makeChain(result: { data: unknown; error: unknown; count?: number }) {
  const c = {
    select: vi.fn(),
    maybeSingle: vi.fn(),
    eq: vi.fn(),
    order: vi.fn(),
    upsert: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    is: vi.fn(),
    then: (cb: (v: { data: unknown; error: unknown; count?: number }) => void) =>
      Promise.resolve(cb(result)),
  };
  c.select.mockReturnValue(c);
  c.update.mockReturnValue(c);
  c.is.mockReturnValue(c);
  c.maybeSingle.mockResolvedValue(result);
  c.eq.mockReturnValue(c);
  c.order.mockReturnValue(c);
  c.upsert.mockReturnValue(c);
  c.insert.mockReturnValue(c);
  c.delete.mockReturnValue(c);
  return c;
}

const mockFrom = supabase.from as ReturnType<typeof vi.fn>;
const mockAuth = supabase.auth as unknown as {
  getSession: ReturnType<typeof vi.fn>;
  signInWithOtp: ReturnType<typeof vi.fn>;
  signInWithPassword: ReturnType<typeof vi.fn>;
  signInWithOAuth: ReturnType<typeof vi.fn>;
  signOut: ReturnType<typeof vi.fn>;
  onAuthStateChange: ReturnType<typeof vi.fn>;
};
const mockSupabase = supabase as unknown as {
  channel: ReturnType<typeof vi.fn>;
  removeChannel: ReturnType<typeof vi.fn>;
};

beforeEach(() => vi.clearAllMocks());

// ── Auth ──────────────────────────────────────────────────────────────────────

describe('getSession', () => {
  it('returns session when one exists', async () => {
    const session = { user: { id: 'u1' } };
    mockAuth.getSession.mockResolvedValue({ data: { session } });
    expect(await getSession()).toBe(session);
  });

  it('returns null when no session', async () => {
    mockAuth.getSession.mockResolvedValue({ data: { session: null } });
    expect(await getSession()).toBeNull();
  });
});

describe('signInWithMagicLink', () => {
  it('returns error: null on success', async () => {
    mockAuth.signInWithOtp.mockResolvedValue({ error: null });
    expect(await signInWithMagicLink('a@b.com')).toEqual({ error: null });
  });

  it('returns error on failure', async () => {
    const err = new Error('rate limited');
    mockAuth.signInWithOtp.mockResolvedValue({ error: err });
    expect(await signInWithMagicLink('a@b.com')).toEqual({ error: err });
  });
});

describe('signInWithMagicLink redirect', () => {
  it('sends the user back into the app, not the Supabase site URL', async () => {
    mockAuth.signInWithOtp.mockResolvedValue({ error: null });
    await signInWithMagicLink('a@b.com');
    expect(mockAuth.signInWithOtp).toHaveBeenCalledWith({
      email: 'a@b.com',
      options: { emailRedirectTo: `${window.location.origin}/app/pipeline` },
    });
  });
});

describe('signInWithPassword', () => {
  it('signs in with the email and password and returns error: null', async () => {
    mockAuth.signInWithPassword.mockResolvedValue({ error: null });
    expect(await signInWithPassword('a@b.com', 'hunter2')).toEqual({ error: null });
    expect(mockAuth.signInWithPassword).toHaveBeenCalledWith({ email: 'a@b.com', password: 'hunter2' });
  });

  it('returns the error when the credentials are rejected', async () => {
    const err = new Error('Invalid login credentials');
    mockAuth.signInWithPassword.mockResolvedValue({ error: err });
    expect(await signInWithPassword('a@b.com', 'nope')).toEqual({ error: err });
  });
});

describe('signInWithOAuth', () => {
  it.each(['google', 'apple'] as const)('starts the %s flow and returns to the app afterwards', async (provider) => {
    mockAuth.signInWithOAuth.mockResolvedValue({ error: null });
    expect(await signInWithOAuth(provider)).toEqual({ error: null });
    expect(mockAuth.signInWithOAuth).toHaveBeenCalledWith({
      provider,
      options: { redirectTo: `${window.location.origin}/app/pipeline` },
    });
  });

  it('returns the error when the provider cannot be started', async () => {
    const err = new Error('Unsupported provider: provider is not enabled');
    mockAuth.signInWithOAuth.mockResolvedValue({ error: err });
    expect(await signInWithOAuth('apple')).toEqual({ error: err });
  });
});

describe('signOut', () => {
  it('calls supabase.auth.signOut', async () => {
    mockAuth.signOut.mockResolvedValue({});
    await signOut();
    expect(mockAuth.signOut).toHaveBeenCalledOnce();
  });
});

describe('subscribeAuthChange', () => {
  it('registers a listener and returns unsubscribe', () => {
    const unsubscribeFn = vi.fn();
    mockAuth.onAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: unsubscribeFn } },
    });
    const callback = vi.fn();
    const sub = subscribeAuthChange(callback);
    expect(mockAuth.onAuthStateChange).toHaveBeenCalledOnce();
    sub.unsubscribe();
    expect(unsubscribeFn).toHaveBeenCalledOnce();
  });

  it('passes each new session on to the listener', () => {
    mockAuth.onAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
    const callback = vi.fn();
    subscribeAuthChange(callback);

    const handler = mockAuth.onAuthStateChange.mock.calls[0]?.[0] as (event: string, session: unknown) => void;
    handler('SIGNED_IN', { user: { id: 'u1' } });
    expect(callback).toHaveBeenCalledWith({ user: { id: 'u1' } });
  });
});

// ── Seed detection ────────────────────────────────────────────────────────────

describe('hasSeededData', () => {
  it('returns true when trips exist', async () => {
    mockFrom.mockReturnValue(makeChain({ data: null, error: null, count: 3 }));
    expect(await hasSeededData('u1')).toBe(true);
  });

  it('returns false when no trips', async () => {
    mockFrom.mockReturnValue(makeChain({ data: null, error: null, count: 0 }));
    expect(await hasSeededData('u1')).toBe(false);
  });

  it('returns false when count is null (nullish coalescing fallback)', async () => {
    mockFrom.mockReturnValue(makeChain({ data: null, error: null, count: undefined }));
    expect(await hasSeededData('u1')).toBe(false);
  });
});

// ── Fetch ─────────────────────────────────────────────────────────────────────

describe('fetchTrips', () => {
  it('maps cover_hue/cover_label back to cover object', async () => {
    const row = {
      id: 'tr-1', destination: 'Rome', region: 'Lazio', country: 'Italy',
      stage: 'dreaming', categories: ['couple'], start_date: null, end_date: null,
      date_approx: null, budget_total: 5000, budget_spent: 0, budget_currency: 'USD',
      travelers: ['t1'], cover_hue: 30, cover_label: 'terra', notes: '', nights: 7,
      created_days_ago: 10, days_in_stage: 10,
    };
    mockFrom.mockReturnValue(makeChain({ data: [row], error: null }));
    const { value: trips, unreadable } = await fetchTrips('u1');
    expect(trips[0].cover).toEqual({ hue: 30, label: 'terra' });
    expect(trips[0].destination).toBe('Rome');
    expect(unreadable).toEqual([]);
  });

  it('leaves out a row it cannot read and reports it', async () => {
    const row = {
      id: 'tr-bad', destination: 'Rome', region: '', country: 'Italy',
      stage: 'someday', categories: [], start_date: null, end_date: null,
      date_approx: null, budget_total: 0, budget_spent: 0, budget_currency: 'USD',
      travelers: [], cover_hue: 30, cover_label: '', notes: '', nights: 0,
    };
    mockFrom.mockReturnValue(makeChain({ data: [row], error: null }));
    const { value, unreadable } = await fetchTrips('u1');
    expect(value).toEqual([]);
    expect(unreadable).toMatchObject([{ table: 'trips', id: 'tr-bad', path: 'stage' }]);
  });

  it('returns empty array on error', async () => {
    mockFrom.mockReturnValue(makeChain({ data: null, error: new Error('db error') }));
    expect(await fetchTrips('u1')).toEqual({ value: [], unreadable: [] });
  });
});

describe('fetchTripDetails', () => {
  it('returns a Record keyed by trip_id', async () => {
    const row = {
      trip_id: 'tr-1', itinerary: [], bookings: [],
      budget_breakdown: [], packing: [], documents: [], splits: null,
    };
    mockFrom.mockReturnValue(makeChain({ data: [row], error: null }));
    const { value: details } = await fetchTripDetails('u1');
    expect(details['tr-1']).toBeDefined();
    expect(details['tr-1'].bookings).toEqual([]);
  });

  it('loads the trip when one booking is the wrong type, and reports that booking', async () => {
    const good = { category: 'flight', title: 'LIS', status: 'done', cost: 100 };
    const row = {
      trip_id: 'tr-1', itinerary: [], bookings: [good, { ...good, cost: 'lots' }],
      budget_breakdown: [], packing: [], documents: [], splits: null,
    };
    mockFrom.mockReturnValue(makeChain({ data: [row], error: null }));
    const { value, unreadable } = await fetchTripDetails('u1');
    expect(value['tr-1'].bookings).toEqual([good]);
    expect(unreadable).toMatchObject([{ table: 'trip_details', id: 'tr-1', path: 'bookings[1].cost' }]);
  });

  it('includes splits when present in DB row', async () => {
    const splits = [{ travelerId: 't1', paid: 1000, share: 500 }];
    const row = {
      trip_id: 'tr-1', itinerary: [], bookings: [],
      budget_breakdown: [], packing: [], documents: [], splits,
    };
    mockFrom.mockReturnValue(makeChain({ data: [row], error: null }));
    const { value: details } = await fetchTripDetails('u1');
    expect(details['tr-1'].splits).toEqual(splits);
  });

  it('returns undefined splits when DB row has null splits', async () => {
    const row = {
      trip_id: 'tr-1', itinerary: [], bookings: [],
      budget_breakdown: [], packing: [], documents: [], splits: null,
    };
    mockFrom.mockReturnValue(makeChain({ data: [row], error: null }));
    const { value: details } = await fetchTripDetails('u1');
    expect(details['tr-1'].splits).toBeUndefined();
  });

  it('returns empty object on error', async () => {
    mockFrom.mockReturnValue(makeChain({ data: null, error: new Error('db error') }));
    expect(await fetchTripDetails('u1')).toEqual({ value: {}, unreadable: [] });
  });
});

describe('fetchInsights', () => {
  it('returns insights array', async () => {
    const row: Insight = {
      id: 'i1', trip_id: 'tr-1', type: 'weather',
      severity: 'info', title: 'Rain likely', body: 'Pack a jacket',
    };
    const chain = makeChain({ data: [row], error: null });
    mockFrom.mockReturnValue(chain);
    const { value: insights } = await fetchInsights('u1');
    expect(insights[0].id).toBe('i1');
    expect(chain.is).toHaveBeenCalledWith('dismissed_at', null);
  });

  it('returns empty array on error', async () => {
    mockFrom.mockReturnValue(makeChain({ data: null, error: new Error('db error') }));
    expect(await fetchInsights('u1')).toEqual({ value: [], unreadable: [] });
  });
});

describe('fetchInboxItems', () => {
  it('maps from_address to from field', async () => {
    const row = {
      id: 'ib1', source: 'email', vendor: 'AA', subject: 'Your flight',
      from_address: 'aa@aa.com', received_ago: '2h ago', status: 'parsed',
      parsed: null, suggested_trip: null, suggested_confidence: null, note: null,
    };
    mockFrom.mockReturnValue(makeChain({ data: [row], error: null }));
    const { value: items } = await fetchInboxItems('u1');
    expect(items[0].from).toBe('aa@aa.com');
    expect(items[0].id).toBe('ib1');
  });

  it('returns empty array on error', async () => {
    mockFrom.mockReturnValue(makeChain({ data: null, error: new Error('db error') }));
    expect(await fetchInboxItems('u1')).toEqual({ value: [], unreadable: [] });
  });
});

describe('fetchTravelers', () => {
  it('returns travelers array', async () => {
    const row: Traveler = { id: 't1', name: 'Quincy', relationship: 'self', initials: 'Q' };
    mockFrom.mockReturnValue(makeChain({ data: [row], error: null }));
    const { value: travelers } = await fetchTravelers('u1');
    expect(travelers[0].name).toBe('Quincy');
  });

  it('returns empty array on error', async () => {
    mockFrom.mockReturnValue(makeChain({ data: null, error: new Error('db error') }));
    expect(await fetchTravelers('u1')).toEqual({ value: [], unreadable: [] });
  });
});

// ── Mutations ─────────────────────────────────────────────────────────────────

const tripFixture = {
  id: 'tr-1', destination: 'Rome', region: '', country: 'Italy',
  stage: 'dreaming' as const, categories: [] as import('./types').TripCategory[],
  start_date: null, end_date: null, date_approx: null,
  budget_total: 0, budget_spent: 0, budget_currency: 'USD', travelers: [],
  cover: { hue: 42, label: 'terracotta' }, notes: '', nights: 0,
};

describe('upsertTrip', () => {
  it('flattens cover into cover_hue and cover_label', async () => {
    const chain = makeChain({ data: null, error: null });
    mockFrom.mockReturnValue(chain);
    const trip = {
      id: 'tr-1', destination: 'Rome', region: '', country: 'Italy',
      stage: 'dreaming' as const, categories: [] as import('./types').TripCategory[], start_date: null,
      end_date: null, date_approx: null, budget_total: 0, budget_spent: 0,
      budget_currency: 'USD', travelers: [], cover: { hue: 42, label: 'terracotta' },
      notes: '', nights: 0,
    };
    await upsertTrip('u1', trip);
    expect(chain.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ cover_hue: 42, cover_label: 'terracotta' }),
      expect.any(Object),
    );
  });

  it('persists the stage timestamp when the trip carries one', async () => {
    const chain = makeChain({ data: null, error: null });
    mockFrom.mockReturnValue(chain);
    await upsertTrip('u1', { ...tripFixture, stage_changed_at: '2026-04-01T00:00:00Z' });
    expect(chain.upsert.mock.calls[0]?.[0]).toMatchObject({
      stage_changed_at: '2026-04-01T00:00:00Z',
    });
  });

  it('omits the stage timestamp entirely when the trip has none', async () => {
    const chain = makeChain({ data: null, error: null });
    mockFrom.mockReturnValue(chain);
    await upsertTrip('u1', tripFixture);
    // Absent rather than null, so the column default applies on insert.
    expect(chain.upsert.mock.calls[0]?.[0]).not.toHaveProperty('stage_changed_at');
  });

  it('returns ok when the write goes through', async () => {
    mockFrom.mockReturnValue(makeChain({ data: null, error: null }));
    expect(await upsertTrip('u1', tripFixture)).toEqual({ ok: true, data: undefined });
  });

  it('returns a write_failed result, and logs, when the server refuses', async () => {
    mockFrom.mockReturnValue(makeChain({ data: null, error: new Error('fail') }));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await upsertTrip('u1', tripFixture)).toEqual({
      ok: false, error: { code: 'write_failed', message: 'fail' },
    });
    expect(warn).toHaveBeenCalledWith('[db] upsertTrip:', 'fail');
  });

  it('refuses a trip with no destination before any network call', async () => {
    const bad = { ...tripFixture, destination: undefined } as unknown as Trip;
    expect(await upsertTrip('u1', bad)).toMatchObject({
      ok: false, error: { code: 'invalid', message: expect.stringContaining('destination') },
    });
    expect(mockFrom).not.toHaveBeenCalled();
  });
});

describe('upsertTripDetail', () => {
  it('calls upsert with jsonb fields', async () => {
    const chain = makeChain({ data: null, error: null });
    mockFrom.mockReturnValue(chain);
    const detail: TripDetail = { itinerary: [], bookings: [], budget_breakdown: [], packing: [], documents: [] };
    await upsertTripDetail('u1', 'tr-1', detail);
    expect(chain.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ trip_id: 'tr-1', user_id: 'u1' }),
      expect.any(Object),
    );
  });

  it('includes splits in upsert payload when present', async () => {
    const chain = makeChain({ data: null, error: null });
    mockFrom.mockReturnValue(chain);
    const splits = [{ travelerId: 't1', paid: 500, share: 500 }];
    const detail: TripDetail = { itinerary: [], bookings: [], budget_breakdown: [], packing: [], documents: [], splits };
    await upsertTripDetail('u1', 'tr-1', detail);
    expect(chain.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ splits }),
      expect.any(Object),
    );
  });

  it('returns a write_failed result, and logs, when the server refuses', async () => {
    mockFrom.mockReturnValue(makeChain({ data: null, error: new Error('fail') }));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const detail: TripDetail = { itinerary: [], bookings: [], budget_breakdown: [], packing: [], documents: [] };
    expect(await upsertTripDetail('u1', 'tr-1', detail)).toEqual({
      ok: false, error: { code: 'write_failed', message: 'fail' },
    });
    expect(warn).toHaveBeenCalledWith('[db] upsertTripDetail:', 'fail');
  });

  it('returns ok when the write goes through', async () => {
    mockFrom.mockReturnValue(makeChain({ data: null, error: null }));
    const detail: TripDetail = { itinerary: [], bookings: [], budget_breakdown: [], packing: [], documents: [] };
    expect(await upsertTripDetail('u1', 'tr-1', detail)).toEqual({ ok: true, data: undefined });
  });

  it('refuses a booking with a missing required field before any network call', async () => {
    const badBooking = { category: 'flight', status: 'done', cost: 10 } as unknown as TripDetail['bookings'][number];
    const detail: TripDetail = { itinerary: [], bookings: [badBooking], budget_breakdown: [], packing: [], documents: [] };
    expect(await upsertTripDetail('u1', 'tr-1', detail)).toMatchObject({
      ok: false,
      error: { code: 'invalid', message: expect.stringContaining('bookings[0].title') },
    });
    expect(mockFrom).not.toHaveBeenCalled();
  });
});

describe('deleteInsight', () => {
  it('records a dismissal instead of deleting, so the cron cannot resurrect it', async () => {
    const chain = makeChain({ data: null, error: null });
    mockFrom.mockReturnValue(chain);
    await deleteInsight('u1', 'i1');
    expect(chain.delete).not.toHaveBeenCalled();
    expect(chain.update).toHaveBeenCalledWith(
      expect.objectContaining({ dismissed_at: expect.any(String) }),
    );
    expect(chain.eq).toHaveBeenCalledWith('id', 'i1');
    expect(chain.eq).toHaveBeenCalledWith('user_id', 'u1');
  });

  it('returns ok on success', async () => {
    mockFrom.mockReturnValue(makeChain({ data: null, error: null }));
    expect(await deleteInsight('u1', 'i1')).toEqual({ ok: true, data: undefined });
  });

  it('returns a write_failed result, and logs, when the server refuses', async () => {
    mockFrom.mockReturnValue(makeChain({ data: null, error: new Error('fail') }));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await deleteInsight('u1', 'i1')).toEqual({
      ok: false, error: { code: 'write_failed', message: 'fail' },
    });
    expect(warn).toHaveBeenCalledWith('[db] deleteInsight:', 'fail');
  });
});

describe('deleteInboxItem', () => {
  it('calls delete with matching id and user_id', async () => {
    const chain = makeChain({ data: null, error: null });
    mockFrom.mockReturnValue(chain);
    await deleteInboxItem('u1', 'ib1');
    expect(chain.delete).toHaveBeenCalled();
    expect(chain.eq).toHaveBeenCalledWith('id', 'ib1');
    expect(chain.eq).toHaveBeenCalledWith('user_id', 'u1');
  });

  it('returns ok on success', async () => {
    mockFrom.mockReturnValue(makeChain({ data: null, error: null }));
    expect(await deleteInboxItem('u1', 'ib1')).toEqual({ ok: true, data: undefined });
  });

  it('returns a write_failed result, and logs, when the server refuses', async () => {
    mockFrom.mockReturnValue(makeChain({ data: null, error: new Error('fail') }));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await deleteInboxItem('u1', 'ib1')).toEqual({
      ok: false, error: { code: 'write_failed', message: 'fail' },
    });
    expect(warn).toHaveBeenCalledWith('[db] deleteInboxItem:', 'fail');
  });
});

describe('insertInboxItem', () => {
  it('inserts a row mapping from → from_address', async () => {
    const chain = makeChain({ data: null, error: null });
    mockFrom.mockReturnValue(chain);
    const item: InboxItem = {
      id: 'ib-new', source: 'email', vendor: 'AA', subject: 'Your flight',
      from: 'aa@aa.com', received_ago: '1h ago', status: 'parsing', parsed: null,
    };
    await insertInboxItem('u1', item);
    expect(chain.insert).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'ib-new', user_id: 'u1', from_address: 'aa@aa.com', status: 'parsing' }),
    );
  });

  it('returns ok on success', async () => {
    mockFrom.mockReturnValue(makeChain({ data: null, error: null }));
    const item: InboxItem = {
      id: 'ib-ok', source: 'email', vendor: 'X', subject: 'X',
      from: 'x@x.com', received_ago: '1h', status: 'parsing', parsed: null,
    };
    expect(await insertInboxItem('u1', item)).toEqual({ ok: true, data: undefined });
  });

  it('returns a write_failed result, and logs a warning, on error', async () => {
    mockFrom.mockReturnValue(makeChain({ data: null, error: new Error('fail') }));
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const item: InboxItem = {
      id: 'ib-x', source: 'email', vendor: 'X', subject: 'X',
      from: 'x@x.com', received_ago: '1h', status: 'parsing', parsed: null,
    };
    expect(await insertInboxItem('u1', item)).toEqual({
      ok: false, error: { code: 'write_failed', message: 'fail' },
    });
    expect(warnSpy).toHaveBeenCalledWith('[db] insertInboxItem:', 'fail');
  });

  it('refuses an item with no subject before any network call', async () => {
    const bad = { id: 'ib-bad', source: 'email', vendor: 'X', from: 'x@x.com', received_ago: '1h', status: 'parsing', parsed: null } as unknown as InboxItem;
    expect(await insertInboxItem('u1', bad)).toMatchObject({
      ok: false, error: { code: 'invalid', message: expect.stringContaining('subject') },
    });
    expect(mockFrom).not.toHaveBeenCalled();
  });
});

describe('subscribeInbox', () => {
  function makeChannelObj() {
    let capturedCb: ((payload: unknown) => void) | undefined;
    const subscribe = vi.fn();
    const on = vi.fn().mockImplementation((_event: string, _filter: unknown, cb: (payload: unknown) => void) => {
      capturedCb = cb;
      return channelObj;
    });
    const channelObj = { on, subscribe };
    subscribe.mockReturnValue(channelObj);
    return { channelObj, getCapturedCb: () => capturedCb };
  }

  it('subscribes with correct table, event, and filter', () => {
    const { channelObj } = makeChannelObj();
    mockSupabase.channel.mockReturnValue(channelObj);
    subscribeInbox('u1', vi.fn());
    expect(mockSupabase.channel).toHaveBeenCalledWith(expect.any(String));
    expect(channelObj.on).toHaveBeenCalledWith(
      'postgres_changes',
      expect.objectContaining({ event: '*', schema: 'public', table: 'inbox_items', filter: 'user_id=eq.u1' }),
      expect.any(Function),
    );
  });

  it('unsubscribe calls removeChannel with the channel object', () => {
    const { channelObj } = makeChannelObj();
    mockSupabase.channel.mockReturnValue(channelObj);
    const sub = subscribeInbox('u1', vi.fn());
    sub.unsubscribe();
    expect(mockSupabase.removeChannel).toHaveBeenCalledWith(channelObj);
  });

  it('maps INSERT payload row to InboxItem and calls onChange', () => {
    const { channelObj, getCapturedCb } = makeChannelObj();
    mockSupabase.channel.mockReturnValue(channelObj);
    const handler = vi.fn();
    subscribeInbox('u1', handler);
    const row = {
      id: 'ib1', source: 'email', vendor: 'AA', subject: 'Flight',
      from_address: 'aa@aa.com', received_ago: '1h', status: 'parsed',
      parsed: null, suggested_trip: 'tr-1', suggested_confidence: 0.9, note: 'auto',
    };
    getCapturedCb()!({ eventType: 'INSERT', new: row, old: {} });
    expect(handler).toHaveBeenCalledWith({
      eventType: 'INSERT',
      item: expect.objectContaining({ id: 'ib1', from: 'aa@aa.com', vendor: 'AA', status: 'parsed' }),
    });
  });

  it('maps UPDATE payload row to InboxItem and calls onChange', () => {
    const { channelObj, getCapturedCb } = makeChannelObj();
    mockSupabase.channel.mockReturnValue(channelObj);
    const handler = vi.fn();
    subscribeInbox('u1', handler);
    const row = {
      id: 'ib2', source: 'gmail', vendor: 'UA', subject: 'Updated',
      from_address: 'ua@ua.com', received_ago: '2h', status: 'needs_review',
      parsed: null, suggested_trip: undefined, suggested_confidence: undefined, note: undefined,
    };
    getCapturedCb()!({ eventType: 'UPDATE', new: row, old: {} });
    expect(handler).toHaveBeenCalledWith({
      eventType: 'UPDATE',
      item: expect.objectContaining({ id: 'ib2', from: 'ua@ua.com', status: 'needs_review' }),
    });
  });

  it('skips a change whose row it cannot read, and says so', () => {
    const { channelObj, getCapturedCb } = makeChannelObj();
    mockSupabase.channel.mockReturnValue(channelObj);
    const handler = vi.fn();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    subscribeInbox('u1', handler);
    getCapturedCb()!({ eventType: 'INSERT', new: { id: 'ib9', status: 'garbled' }, old: {} });
    expect(handler).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith('[db] unreadable inbox change:', expect.objectContaining({ id: 'ib9' }));
  });

  it('maps DELETE payload to id-only change and calls onChange', () => {
    const { channelObj, getCapturedCb } = makeChannelObj();
    mockSupabase.channel.mockReturnValue(channelObj);
    const handler = vi.fn();
    subscribeInbox('u1', handler);
    getCapturedCb()!({ eventType: 'DELETE', new: {}, old: { id: 'ib3' } });
    expect(handler).toHaveBeenCalledWith({ eventType: 'DELETE', id: 'ib3' });
  });
});

// ── Seed ──────────────────────────────────────────────────────────────────────

describe('seedFromFixtures', () => {
  const sampleTrip: Trip = {
    id: 'tr-1', destination: 'Rome', region: 'Lazio', country: 'Italy',
    stage: 'dreaming', categories: ['couple'], start_date: null, end_date: null,
    date_approx: null, budget_total: 5000, budget_spent: 0, budget_currency: 'USD',
    travelers: ['t1'], cover: { hue: 30, label: 'terra' }, notes: '', nights: 7,
  };
  const sampleDetail: TripDetail = {
    itinerary: [], bookings: [], budget_breakdown: [], packing: [], documents: [],
  };
  const sampleInsight: Insight = {
    id: 'i1', trip_id: 'tr-1', type: 'weather', severity: 'info', title: 'Rain', body: 'Pack coat',
  };
  const sampleInboxItem: InboxItem = {
    id: 'ib1', source: 'email', vendor: 'AA', subject: 'Flight', from: 'aa@aa.com',
    received_ago: '1h', status: 'parsed', parsed: null,
    suggested_trip: 'tr-1', suggested_confidence: 0.9, note: 'auto-parsed',
  };
  const sampleTraveler: Traveler = { id: 't1', name: 'Quincy', relationship: 'self', initials: 'Q' };

  const seedData = {
    trips: [sampleTrip],
    tripDetails: { 'tr-1': sampleDetail },
    insights: [sampleInsight],
    inbox: [sampleInboxItem],
    travelers: [sampleTraveler],
  };

  it('upserts all tables when no seed data exists', async () => {
    // hasSeededData returns false (count=0), then upserts succeed
    const chain = makeChain({ data: null, error: null, count: 0 });
    mockFrom.mockReturnValue(chain);
    await seedFromFixtures('u1', seedData);
    // from() called multiple times: once for hasSeededData check + once per table
    expect(mockFrom).toHaveBeenCalled();
    expect(chain.upsert).toHaveBeenCalled();
  });

  it('skips upserts when data already seeded', async () => {
    // hasSeededData returns true (count=3)
    const chain = makeChain({ data: null, error: null, count: 3 });
    mockFrom.mockReturnValue(chain);
    await seedFromFixtures('u1', seedData);
    // from() only called once (the hasSeededData check) — no upserts
    expect(mockFrom).toHaveBeenCalledTimes(1);
  });

  it('seeds splits when present in tripDetails', async () => {
    const chain = makeChain({ data: null, error: null, count: 0 });
    mockFrom.mockReturnValue(chain);
    const splits = [{ travelerId: 't1', paid: 1200, share: 710 }];
    const detailWithSplits: TripDetail = { itinerary: [], bookings: [], budget_breakdown: [], packing: [], documents: [], splits };
    await seedFromFixtures('u1', { ...seedData, tripDetails: { 'tr-1': detailWithSplits } });
    expect(chain.upsert).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ splits })]),
      expect.any(Object),
    );
  });
});

describe('seedFromFixtures writes and failures', () => {
  const trip: Trip = {
    id: 'tr-1', destination: 'Rome', region: 'Lazio', country: 'Italy',
    stage: 'dreaming', categories: ['couple'], start_date: null, end_date: null,
    date_approx: null, budget_total: 5000, budget_spent: 0, budget_currency: 'USD',
    travelers: ['t1'], cover: { hue: 30, label: 'terra' }, notes: '', nights: 7,
  };
  const data = {
    trips: [trip],
    tripDetails: { 'tr-1': { itinerary: [], bookings: [], budget_breakdown: [], packing: [], documents: [] } as TripDetail },
    insights: [] as Insight[],
    inbox: [] as InboxItem[],
    travelers: [{ id: 't1', name: 'Quincy', relationship: 'self', initials: 'Q' }] as Traveler[],
  };

  // A client for a user with no trips. Each upsert takes a moment and records
  // when it starts and finishes, so the order of the writes can be checked, and
  // a table named in `failures` answers with that error.
  function seedingClient(failures: Record<string, string> = {}) {
    const events: string[] = [];
    mockFrom.mockImplementation((table: string) => ({
      select: () => ({ eq: () => Promise.resolve({ count: 0 }) }),
      upsert: async () => {
        events.push(`start:${table}`);
        await new Promise((resolve) => setTimeout(resolve, 5));
        events.push(`done:${table}`);
        const message = failures[table];
        return { error: message ? { message } : null };
      },
    }));
    return events;
  }

  it('writes the trips before the details that point at them', async () => {
    // trip_details has a foreign key to trips, so a details write that starts
    // before the trips are in can be rejected.
    const events = seedingClient();
    await seedFromFixtures('u1', data);
    expect(events.indexOf('done:trips')).toBeGreaterThanOrEqual(0);
    expect(events.indexOf('done:trips')).toBeLessThan(events.indexOf('start:trip_details'));
  });

  it('writes every table when nothing fails', async () => {
    const events = seedingClient();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await seedFromFixtures('u1', data);
    expect(events.filter((e) => e.startsWith('done:')).sort()).toEqual(
      ['done:inbox_items', 'done:insights', 'done:travelers', 'done:trip_details', 'done:trips'],
    );
    expect(warn).not.toHaveBeenCalled();
  });

  it('reports a failed write, naming the table and the message', async () => {
    seedingClient({ trip_details: 'violates foreign key constraint' });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await seedFromFixtures('u1', data);
    expect(warn).toHaveBeenCalledWith('[db] seedFromFixtures trip_details:', 'violates foreign key constraint');
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('reports every failed write, not just the first', async () => {
    seedingClient({ insights: 'denied by policy', inbox_items: 'timeout' });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await seedFromFixtures('u1', data);
    expect(warn).toHaveBeenCalledWith('[db] seedFromFixtures insights:', 'denied by policy');
    expect(warn).toHaveBeenCalledWith('[db] seedFromFixtures inbox_items:', 'timeout');
  });

  it('stops after a failed trips write, so nothing is left pointing at trips that are not there', async () => {
    const events = seedingClient({ trips: 'connection reset' });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await seedFromFixtures('u1', data);
    expect(warn).toHaveBeenCalledWith('[db] seedFromFixtures trips:', 'connection reset');
    expect(events).not.toContain('start:trip_details');
    expect(events).not.toContain('start:insights');
    expect(events).not.toContain('start:inbox_items');
  });
});

describe('fetchInboxToken', () => {
  it('returns the token for a user', async () => {
    mockFrom.mockReturnValue(makeChain({ data: { token: 'a1b2c3' }, error: null }));
    expect(await fetchInboxToken('u1')).toBe('a1b2c3');
    expect(mockFrom).toHaveBeenCalledWith('user_inbox_tokens');
  });

  it('returns null when the user has no token yet', async () => {
    mockFrom.mockReturnValue(makeChain({ data: null, error: null }));
    expect(await fetchInboxToken('u1')).toBeNull();
  });

  it('returns null when the query errors', async () => {
    mockFrom.mockReturnValue(makeChain({ data: null, error: { message: 'boom' } }));
    expect(await fetchInboxToken('u1')).toBeNull();
  });
});
