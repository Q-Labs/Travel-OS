import { onlineManager } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { INBOX, INSIGHTS, TRAVELERS, TRIPS, TRIP_DETAILS } from '../lib/data';
import { createMemoryPort } from '../lib/memoryPort';
import { fail, ok, type Result } from '../lib/result';
import type { Expense, InboxItem, Settlement, Trip } from '../lib/types';
import { useAccountData, type Account, type AccountPort } from './useAccountData';

const seed = { trips: TRIPS, tripDetails: TRIP_DETAILS, insights: INSIGHTS, inbox: INBOX, travelers: TRAVELERS };
const local: Account = { trips: [], tripDetails: {}, insights: [], inbox: [], inboxToken: null, travelers: [], lockedDetails: [], expenses: [], settlements: [], ledgerError: null, unreadableLedger: 0 };
/** How a test's changes are saved. Tests replace it to make a save wait or fail. */
let upsert: (userId: string, trip: Trip) => Promise<Result<void>>;
const rename = (id: string, destination: string) => (a: Account) => {
  const t = a.trips.find((x) => x.id === id);
  if (!t) return null;
  const next: Trip = { ...t, destination };
  return {
    run: (uid: string) => upsert(uid, next),
    apply: (acct: Account) => ({ ...acct, trips: acct.trips.map((x) => (x.id === id ? next : x)) }),
  };
};
let port: AccountPort & ReturnType<typeof createMemoryPort>;
const signedIn = (overrides: Partial<AccountPort> = {}, userId: string | null = 'u1') => {
  port = createMemoryPort({ ...seed, inboxToken: 'tok' });
  upsert = (uid, trip) => port.upsertTrip(uid, trip);
  return renderHook(
    (props: { userId: string | null }) =>
      useAccountData({ userId: props.userId, port: { ...port, ...overrides } as AccountPort, initial: local }),
    { initialProps: { userId } },
  );
};
const expense: Expense = {
  id: '00000000-0000-4000-8000-000000000001', trip_id: 'tr-lisbon', kind: 'expense', description: 'Dinner',
  amount: 40, currency: 'USD', spent_on: '2026-09-13', category: 'Food', payer_id: 't1',
  split: { type: 'equal', among: ['t1', 't2'] }, home_amount: 40, home_currency: 'USD',
  rate: null, rate_date: null, from_booking: false,
};
const settlement: Settlement = {
  id: '00000000-0000-4000-8000-000000000002', trip_id: 'tr-lisbon', from_traveler: 't2', to_traveler: 't1',
  amount: 20, currency: 'USD', paid_on: '2026-09-14',
};
const newItem: InboxItem = {
  id: 'in-new', source: 'email', vendor: 'AA', subject: 'Flight', from: 'a@a.com',
  received_ago: '1h', status: 'parsing', parsed: null,
};

describe('with nobody signed in', () => {
  it('starts on what it is given and applies a change at once, with no port call', () => {
    const { result } = signedIn({}, null);
    const upsert = vi.spyOn(port, 'upsertTrip');
    expect(result.current.account).toEqual(local);
    act(() => {
      void result.current.commit(() => ({ run: () => port.upsertTrip('x', TRIPS[0]), apply: (a) => ({ ...a, trips: [TRIPS[0]] }) }));
    });
    expect(result.current.account.trips).toEqual([TRIPS[0]]);
    expect(upsert).not.toHaveBeenCalled();
  });

  it('ignores a change that has nothing to do, and reload is harmless', () => {
    const { result } = signedIn({}, null);
    act(() => { void result.current.commit(() => null); result.current.reload(); });
    expect(result.current.account).toEqual(local);
  });
});

describe('signing in', () => {
  // #137: nothing produces a price-drop alert, and a made-up alert about money is harmful.
  it('never shows a price-drop insight, even when one is stored', async () => {
    const drop = { id: 'i-drop', trip_id: 'tr-lisbon', type: 'price_drop' as const, severity: 'urgent' as const, title: 'Flights dropped $180', body: 'Rebook now.' };
    const { result } = signedIn({ fetchInsights: async () => ok({ value: [...INSIGHTS, drop], unreadable: [] }) });
    await waitFor(() => expect(result.current.account.insights.length).toBeGreaterThan(0));
    expect(result.current.account.insights.map((i) => i.type)).not.toContain('price_drop');
    expect(result.current.account.insights).toHaveLength(INSIGHTS.filter((i) => i.type !== 'price_drop').length);
  });

  it('loads the account, with the inbox token and no error', async () => {
    const { result } = signedIn();
    await waitFor(() => expect(result.current.account.trips).toEqual(TRIPS));
    expect(result.current.account.inboxToken).toBe('tok');
    expect(result.current.account.travelers).toEqual(TRAVELERS);
    expect(result.current.account.tripDetails).toEqual(TRIP_DETAILS);
    expect(result.current.loadError).toBeNull();
    expect(result.current.loading).toBe(false);
  });

  it('is empty, not sample data, while it loads', () => {
    const { result } = signedIn();
    expect(result.current.account.trips).toEqual([]);
    expect(result.current.loading).toBe(true);
  });

  it('shows why a read failed, and an empty account rather than a made-up one', async () => {
    const { result } = signedIn({ fetchTrips: async () => ({ ok: false, error: { code: 'read_failed', message: 'offline' } }) });
    await waitFor(() => expect(result.current.loadError).toEqual({ code: 'read_failed', message: 'offline' }));
    expect(result.current.account.trips).toEqual([]);
  });

  it.each(['fetchTripDetails', 'fetchInsights', 'fetchInboxItems', 'fetchTravelers', 'fetchInboxToken'] as const)(
    'fails the whole load when %s fails, rather than showing part of an account',
    async (name) => {
      const failure = { ok: false, error: { code: 'read_failed', message: `${name} down` } } as const;
      const { result } = signedIn({ [name]: async () => failure });
      await waitFor(() => expect(result.current.loadError).toEqual(failure.error));
      expect(result.current.account.trips).toEqual([]);
    },
  );

  it('tries again when asked, and the error goes when the read works', async () => {
    let failing = true;
    const real = createMemoryPort({ ...seed });
    const { result } = signedIn({
      fetchTrips: async (u) => (failing ? { ok: false, error: { code: 'read_failed', message: 'offline' } } : real.fetchTrips(u)),
    });
    await waitFor(() => expect(result.current.loadError).not.toBeNull());
    failing = false;
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.loadError).toBeNull());
    expect(result.current.account.trips).toEqual(TRIPS);
  });

  it('warns about rows it could not read and locks the trip whose detail lost something', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { result } = signedIn({
      fetchTripDetails: async () => ({ ok: true, data: { value: {}, unreadable: [{ table: 'trip_details', id: 'tr-a', path: 'bookings[1].cost', message: 'bad' }] } }),
    });
    await waitFor(() => expect(result.current.account.lockedDetails).toEqual(['tr-a']));
    expect(warn).toHaveBeenCalledWith('[app] unreadable rows:', expect.any(Array));
  });

  it('leaves an empty account empty, and writes nothing into it', async () => {
    const empty = createMemoryPort();
    const { result } = renderHook(() => useAccountData({ userId: 'u1', port: empty as AccountPort, initial: local }));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.account.trips).toEqual([]);
    expect(result.current.loadError).toBeNull();
    const stored = await empty.fetchTrips('u1');
    expect(stored.ok && stored.data.value).toEqual([]);
  });
});

describe('saving', () => {
  it('shows a change only after the server confirms it', async () => {
    let release!: (r: Result<void>) => void;
    const { result } = signedIn();
    upsert = () => new Promise((resolve) => { release = resolve; });
    await waitFor(() => expect(result.current.account.trips).toEqual(TRIPS));
    const first = TRIPS[0].id;
    let saved!: Promise<Result<void>>;
    act(() => { saved = result.current.commit(rename(first, 'Elsewhere')); });
    expect(result.current.account.trips[0].destination).toBe(TRIPS[0].destination);
    await waitFor(() => expect(result.current.saving).toBe(true));
    await act(async () => { release(ok(undefined)); await saved; });
    expect(result.current.account.trips[0].destination).toBe('Elsewhere');
    await waitFor(() => expect(result.current.saving).toBe(false));
  });

  it('hands the caller ok: false with a code, and shows nothing as saved', async () => {
    const { result } = signedIn();
    upsert = async () => ({ ok: false, error: { code: 'write_failed', message: 'no connection' } });
    await waitFor(() => expect(result.current.account.trips).toEqual(TRIPS));
    let outcome!: Result<void>;
    await act(async () => { outcome = await result.current.commit(rename(TRIPS[0].id, 'Elsewhere')); });
    expect(outcome).toEqual({ ok: false, error: { code: 'write_failed', message: 'no connection' } });
    expect(result.current.account.trips[0].destination).toBe(TRIPS[0].destination);
    await waitFor(() => expect(result.current.saveError).toEqual({ code: 'write_failed', message: 'no connection' }));
  });

  it('runs the save that failed again on retrySave, and shows it once the server confirms', async () => {
    let failing = true;
    const { result } = signedIn();
    upsert = async (u, t) => (failing ? { ok: false, error: { code: 'offline', message: "There's no connection." } } : port.upsertTrip(u, t));
    await waitFor(() => expect(result.current.account.trips).toEqual(TRIPS));
    await act(async () => { await result.current.commit(rename(TRIPS[0].id, 'Elsewhere')); });
    await waitFor(() => expect(result.current.saveError?.code).toBe('offline'));
    expect(result.current.account.trips[0].destination).toBe(TRIPS[0].destination);
    failing = false;
    act(() => { result.current.retrySave(); });
    await waitFor(() => expect(result.current.account.trips[0].destination).toBe('Elsewhere'));
    expect(result.current.saveError).toBeNull();
    // Nothing is left to retry: a second press does nothing.
    const calls = vi.spyOn(port, 'upsertTrip');
    act(() => { result.current.retrySave(); });
    expect(calls).not.toHaveBeenCalled();
  });

  it('drops a failed save, and its banner, when the user changes, so Try again cannot reach another account', async () => {
    const { result, rerender } = signedIn();
    upsert = async () => ({ ok: false, error: { code: 'offline', message: "There's no connection." } });
    await waitFor(() => expect(result.current.account.trips).toEqual(TRIPS));
    await act(async () => { await result.current.commit(rename(TRIPS[0].id, 'Elsewhere')); });
    await waitFor(() => expect(result.current.saveError).not.toBeNull());
    rerender({ userId: 'u2' });
    await waitFor(() => expect(result.current.saveError).toBeNull());
    const calls = vi.spyOn(port, 'upsertTrip');
    act(() => { result.current.retrySave(); });
    expect(calls).not.toHaveBeenCalled();
  });

  it('does not retry a save that was dismissed', async () => {
    const { result } = signedIn();
    upsert = async () => ({ ok: false, error: { code: 'offline', message: "There's no connection." } });
    await waitFor(() => expect(result.current.account.trips).toEqual(TRIPS));
    await act(async () => { await result.current.commit(rename(TRIPS[0].id, 'Elsewhere')); });
    await waitFor(() => expect(result.current.saveError).not.toBeNull());
    act(() => { result.current.dismissSaveError(); });
    expect(result.current.saveError).toBeNull();
    const calls = vi.spyOn(port, 'upsertTrip');
    act(() => { result.current.retrySave(); });
    expect(calls).not.toHaveBeenCalled();
  });

  it('hands a quiet save its failure but leaves saveError for the form to show', async () => {
    const { result } = signedIn();
    upsert = async () => ({ ok: false, error: { code: 'offline', message: "There's no connection." } });
    await waitFor(() => expect(result.current.account.trips).toEqual(TRIPS));
    let outcome!: Result<void>;
    await act(async () => { outcome = await result.current.commit(rename(TRIPS[0].id, 'Elsewhere'), { quiet: true }); });
    expect(outcome).toEqual({ ok: false, error: { code: 'offline', message: "There's no connection." } });
    expect(result.current.saveError).toBeNull();
  });

  it('clears the error when the same change is tried again and works', async () => {
    let failing = true;
    const { result } = signedIn();
    upsert = async (u, t) => (failing ? { ok: false, error: { code: 'write_failed', message: 'no connection' } } : port.upsertTrip(u, t));
    await waitFor(() => expect(result.current.account.trips).toEqual(TRIPS));
    await act(async () => { await result.current.commit(rename(TRIPS[0].id, 'Elsewhere')); });
    await waitFor(() => expect(result.current.saveError).not.toBeNull());
    failing = false;
    await act(async () => { await result.current.commit(rename(TRIPS[0].id, 'Elsewhere')); });
    await waitFor(() => expect(result.current.saveError).toBeNull());
    expect(result.current.account.trips[0].destination).toBe('Elsewhere');
  });

  it('keeps a failure from an earlier save when a later one works', async () => {
    const { result } = signedIn();
    await waitFor(() => expect(result.current.account.trips).toEqual(TRIPS));
    let calls = 0;
    upsert = async (u, t) => (++calls === 1 ? { ok: false, error: { code: 'write_failed', message: 'first one lost' } } : port.upsertTrip(u, t));
    await act(async () => {
      await Promise.all([result.current.commit(rename(TRIPS[0].id, 'One')), result.current.commit(rename(TRIPS[1].id, 'Two'))]);
    });
    await waitFor(() => expect(result.current.saveError).toEqual({ code: 'write_failed', message: 'first one lost' }));
    expect(result.current.account.trips.slice(0, 2).map((t) => t.destination)).toEqual([TRIPS[0].destination, 'Two']);
  });

  it('lets the error be dismissed', async () => {
    const { result } = signedIn();
    upsert = async () => ({ ok: false, error: { code: 'write_failed', message: 'x' } });
    await waitFor(() => expect(result.current.account.trips).toEqual(TRIPS));
    await act(async () => { await result.current.commit(rename(TRIPS[0].id, 'E')); });
    await waitFor(() => expect(result.current.saveError).not.toBeNull());
    act(() => result.current.dismissSaveError());
    await waitFor(() => expect(result.current.saveError).toBeNull());
  });

  it('runs changes one after another, each working from the account the last one left', async () => {
    const { result } = signedIn();
    await waitFor(() => expect(result.current.account.trips).toEqual(TRIPS));
    const [a, b] = [TRIPS[0].id, TRIPS[1].id];
    await act(async () => {
      await Promise.all([result.current.commit(rename(a, 'One')), result.current.commit(rename(b, 'Two'))]);
    });
    expect(result.current.account.trips.slice(0, 2).map((t) => t.destination)).toEqual(['One', 'Two']);
    const stored = await port.fetchTrips('u1');
    expect(stored.ok && stored.data.value.slice(0, 2).map((t) => t.destination)).toEqual(['One', 'Two']);
  });

  it('does nothing, and says ok, when a change has nothing to do', async () => {
    const { result } = signedIn();
    await waitFor(() => expect(result.current.account.trips).toEqual(TRIPS));
    let outcome!: Result<void>;
    await act(async () => { outcome = await result.current.commit(() => null); });
    expect(outcome).toEqual({ ok: true, data: undefined });
  });
});

describe('the inbox stays live', () => {
  it('adds, updates and removes items as the port reports them, and stops on unmount', async () => {
    const { result, unmount } = signedIn();
    await waitFor(() => expect(result.current.account.inbox).toEqual(INBOX));
    await act(async () => { await port.insertInboxItem('u1', newItem); });
    expect(result.current.account.inbox.map((i) => i.id)).toContain('in-new');
    await act(async () => { await port.insertInboxItem('u1', { ...newItem, status: 'parsed' }); });
    expect(result.current.account.inbox.find((i) => i.id === 'in-new')?.status).toBe('parsed');
    await act(async () => { await port.deleteInboxItem('u1', 'in-new'); });
    expect(result.current.account.inbox.map((i) => i.id)).not.toContain('in-new');
    unmount();
    await act(async () => { await port.insertInboxItem('u1', newItem); });
  });
});

describe('with no connection', () => {
  it('reads and saves anyway, so a failure comes back as a result instead of waiting forever', async () => {
    // decision 0010: no offline queue. TanStack's default would pause both until
    // the browser says it is back online, which nothing here would ever resume.
    onlineManager.setOnline(false);
    try {
      const { result } = signedIn();
      await waitFor(() => expect(result.current.account.trips).toEqual(TRIPS));
      let outcome!: Result<void>;
      await act(async () => { outcome = await result.current.commit(rename(TRIPS[0].id, 'Elsewhere')); });
      expect(outcome).toEqual({ ok: true, data: undefined });
    } finally {
      onlineManager.setOnline(true);
    }
  });
});

describe('signing out and back in', () => {
  it('reads the account again, so a change saved earlier is still there', async () => {
    const { result, rerender } = signedIn();
    await waitFor(() => expect(result.current.account.trips).toEqual(TRIPS));
    await act(async () => { await result.current.commit(rename(TRIPS[0].id, 'Elsewhere')); });
    rerender({ userId: null });
    rerender({ userId: 'u1' });
    await waitFor(() => expect(result.current.account.trips[0]?.destination).toBe('Elsewhere'));
  });

  it('is not changed by a save that was still running for the user who signed out', async () => {
    let release!: (r: Result<void>) => void;
    const { result, rerender } = signedIn();
    await waitFor(() => expect(result.current.account.trips).toEqual(TRIPS));
    upsert = () => new Promise((resolve) => { release = resolve; });
    let pending!: Promise<Result<void>>;
    act(() => { pending = result.current.commit(rename(TRIPS[0].id, 'Elsewhere')); });
    await waitFor(() => expect(release).toBeDefined());
    rerender({ userId: 'u2' });
    await waitFor(() => expect(result.current.account.trips).toEqual(TRIPS));
    await act(async () => { release(ok(undefined)); await pending; });
    expect(result.current.account.trips).toEqual(TRIPS);
  });
});

describe('signing out', () => {
  it('lets a change made afterwards start from an empty account, not the last user\'s', async () => {
    const { result, rerender } = signedIn();
    await waitFor(() => expect(result.current.account.trips).toEqual(TRIPS));
    rerender({ userId: null });
    act(() => {
      void result.current.commit(() => ({ run: () => Promise.resolve(ok(undefined)), apply: (a) => ({ ...a, trips: [TRIPS[0]] }) }));
    });
    expect(result.current.account.trips).toEqual([TRIPS[0]]);
    expect(result.current.account.inbox).toEqual([]);
  });

  it('empties the account instead of showing the sample data again', async () => {
    const { result, rerender } = signedIn();
    await waitFor(() => expect(result.current.account.trips).toEqual(TRIPS));
    rerender({ userId: null });
    expect(result.current.account.trips).toEqual([]);
    expect(result.current.account.lockedDetails).toEqual([]);
  });
});

describe('the expense ledger (#93)', () => {
  const down = async () => fail('read_failed', 'ledger down');
  const loaded = { fetchExpenses: async () => ok({ value: [expense], unreadable: [] }), fetchSettlements: async () => ok({ value: [settlement], unreadable: [] }) };

  it('loads with the account', async () => {
    const { result } = signedIn(loaded);
    await waitFor(() => expect(result.current.account.expenses).toEqual([expense]));
    expect(result.current.account.settlements).toEqual([settlement]);
    expect(result.current.account.ledgerError).toBeNull();
  });

  it.each(['fetchExpenses', 'fetchSettlements'] as const)(
    'when %s fails, leaves the rest of the account usable and says why, with no half of a ledger',
    async (name) => {
      const { result } = signedIn({ ...loaded, [name]: down });
      await waitFor(() => expect(result.current.account.trips).toEqual(TRIPS));
      expect(result.current.loadError).toBeNull();
      expect(result.current.account.ledgerError).toEqual({ code: 'read_failed', message: 'ledger down' });
      expect(result.current.account.expenses).toEqual([]);
      expect(result.current.account.settlements).toEqual([]);
    },
  );

  it('reads only the ledger again when asked, and says so while it does', async () => {
    let failing = true;
    let release = () => {};
    const { result } = signedIn({
      ...loaded,
      fetchExpenses: async () => {
        if (failing) return fail('offline', 'no');
        await new Promise<void>((resolve) => { release = resolve; });
        return ok({ value: [expense], unreadable: [] });
      },
    });
    await waitFor(() => expect(result.current.account.ledgerError).not.toBeNull());
    const trips = vi.spyOn(port, 'fetchTrips');
    failing = false;
    act(() => { void result.current.reloadLedger(); });
    expect(result.current.ledgerLoading).toBe(true);
    await act(async () => { release(); });
    await waitFor(() => expect(result.current.ledgerLoading).toBe(false));
    expect(result.current.account.expenses).toEqual([expense]);
    expect(result.current.account.ledgerError).toBeNull();
    expect(trips).not.toHaveBeenCalled();
  });

  it('drops a ledger that arrives after its user signed out', async () => {
    let release = () => {};
    let calls = 0;
    const { result, rerender } = signedIn({
      ...loaded,
      fetchExpenses: async () => {
        calls += 1;
        if (calls === 1) return fail('offline', 'no');
        await new Promise<void>((resolve) => { release = resolve; });
        return ok({ value: [expense], unreadable: [] });
      },
    });
    await waitFor(() => expect(result.current.account.ledgerError).not.toBeNull());
    let done: Promise<void> = Promise.resolve();
    act(() => { done = result.current.reloadLedger(); });
    rerender({ userId: null });
    await act(async () => { release(); await done; });
    expect(result.current.account.expenses).toEqual([]);
  });

  it('has nothing to read again with nobody signed in', async () => {
    const { result } = signedIn({ fetchExpenses: down }, null);
    await act(async () => { await result.current.reloadLedger(); });
    expect(result.current.account).toEqual(local);
  });

  it('counts the rows it could not read', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const bad = { table: 'expenses', id: 'x', path: 'amount', message: 'bad' };
    const { result } = signedIn({ ...loaded, fetchExpenses: async () => ok({ value: [expense], unreadable: [bad, bad] }) });
    await waitFor(() => expect(result.current.account.unreadableLedger).toBe(2));
  });
});
