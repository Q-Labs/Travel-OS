import { describe, expect, it, vi } from 'vitest';
import { INBOX, INSIGHTS, TRAVELERS, TRIPS, TRIP_DETAILS } from './data';
import { createMemoryPort } from './memoryPort';
import type { Result } from './result';
import type { InboxItem } from './types';

/** The data of a result that must have succeeded. */
function unwrap<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(r.error.message);
  return r.data;
}

const seed = { trips: TRIPS, tripDetails: TRIP_DETAILS, insights: INSIGHTS, inbox: INBOX, travelers: TRAVELERS };
const newItem: InboxItem = {
  id: 'in-new', source: 'email', vendor: 'AA', subject: 'Flight', from: 'a@a.com',
  received_ago: '1h', status: 'parsing', parsed: null,
};

describe('the in-memory port reads what it was given', () => {
  it('starts empty, so a new account has no trips and no token', async () => {
    const port = createMemoryPort();
    expect(unwrap(await port.fetchTrips('u1')).value).toEqual([]);
    expect(unwrap(await port.fetchTripDetails('u1')).value).toEqual({});
    expect(unwrap(await port.fetchInsights('u1')).value).toEqual([]);
    expect(unwrap(await port.fetchInboxItems('u1')).value).toEqual([]);
    expect(unwrap(await port.fetchTravelers('u1')).value).toEqual([]);
    expect(await port.fetchInboxToken('u1')).toEqual({ ok: true, data: null });
  });

  it('serves a starting seed, without any unreadable rows', async () => {
    const port = createMemoryPort({ ...seed, inboxToken: 'tok' });
    const trips = unwrap(await port.fetchTrips('u1'));
    expect(trips.value).toEqual(TRIPS);
    expect(trips.unreadable).toEqual([]);
    expect(unwrap(await port.fetchTripDetails('u1')).value).toEqual(TRIP_DETAILS);
    expect(unwrap(await port.fetchTravelers('u1')).value).toEqual(TRAVELERS);
    expect(await port.fetchInboxToken('u1')).toEqual({ ok: true, data: 'tok' });
  });

  it('does not let a caller change what it holds by changing what it got', async () => {
    const port = createMemoryPort(seed);
    unwrap(await port.fetchTrips('u1')).value[0].destination = 'Changed';
    expect(unwrap(await port.fetchTrips('u1')).value[0].destination).toBe(TRIPS[0].destination);
  });
});

describe('the in-memory port writes', () => {
  it('saves a new trip and replaces one that has the same id', async () => {
    const port = createMemoryPort();
    expect(await port.upsertTrip('u1', TRIPS[0])).toEqual({ ok: true, data: undefined });
    await port.upsertTrip('u1', { ...TRIPS[0], destination: 'Elsewhere' });
    const { value } = unwrap(await port.fetchTrips('u1'));
    expect(value).toHaveLength(1);
    expect(value[0].destination).toBe('Elsewhere');
  });

  it('keeps a trip where it was when it is saved again, as the database does', async () => {
    const port = createMemoryPort({ trips: TRIPS });
    await port.upsertTrip('u1', { ...TRIPS[0], destination: 'Elsewhere' });
    const { value } = unwrap(await port.fetchTrips('u1'));
    expect(value.map((t) => t.id)).toEqual(TRIPS.map((t) => t.id));
    expect(value[0].destination).toBe('Elsewhere');
  });

  it('refuses a trip that does not pass its schema, as the Supabase port does', async () => {
    const port = createMemoryPort();
    const result = await port.upsertTrip('u1', { ...TRIPS[0], destination: undefined } as never);
    expect(result).toMatchObject({ ok: false, error: { code: 'invalid' } });
    expect(unwrap(await port.fetchTrips('u1')).value).toEqual([]);
  });

  it('saves a trip detail, and refuses a bad one', async () => {
    const port = createMemoryPort();
    expect((await port.upsertTripDetail('u1', 'tr-1', TRIP_DETAILS['tr-lisbon'])).ok).toBe(true);
    expect(unwrap(await port.fetchTripDetails('u1')).value['tr-1']).toEqual(TRIP_DETAILS['tr-lisbon']);
    const bad = { ...TRIP_DETAILS['tr-lisbon'], bookings: [{ cost: 1 }] } as never;
    expect(await port.upsertTripDetail('u1', 'tr-1', bad)).toMatchObject({ ok: false, error: { code: 'invalid' } });
  });

  it('keeps the documents a save leaves out, and starts the others empty on a trip with none (#76)', async () => {
    const port = createMemoryPort({ tripDetails: { 'tr-1': TRIP_DETAILS['tr-lisbon'] } });
    await port.upsertTripDetail('u1', 'tr-1', { packing: [] });
    await port.upsertTripDetail('u1', 'tr-2', { packing: [] });
    const { value } = unwrap(await port.fetchTripDetails('u1'));
    expect(value['tr-1']).toEqual({ ...TRIP_DETAILS['tr-lisbon'], packing: [] });
    expect(value['tr-2']).toEqual({ itinerary: [], bookings: [], budget_breakdown: [], packing: [], documents: [] });
  });

  it('dismisses an insight so it is no longer fetched', async () => {
    const port = createMemoryPort(seed);
    expect((await port.deleteInsight('u1', INSIGHTS[0].id)).ok).toBe(true);
    expect(unwrap(await port.fetchInsights('u1')).value.map((i) => i.id)).not.toContain(INSIGHTS[0].id);
  });

  it('adds and removes inbox items, and refuses a bad one', async () => {
    const port = createMemoryPort();
    expect((await port.insertInboxItem('u1', newItem)).ok).toBe(true);
    expect(unwrap(await port.fetchInboxItems('u1')).value).toEqual([newItem]);
    expect((await port.deleteInboxItem('u1', 'in-new')).ok).toBe(true);
    expect(unwrap(await port.fetchInboxItems('u1')).value).toEqual([]);
    expect(await port.insertInboxItem('u1', { ...newItem, subject: undefined } as never)).toMatchObject({
      ok: false, error: { code: 'invalid' },
    });
  });
});

describe('the in-memory port saves travelers', () => {
  it('adds a traveler, changes one that has the same id, and removes one', async () => {
    const port = createMemoryPort({ travelers: [TRAVELERS[0]] });
    unwrap(await port.upsertTraveler('u1', { id: 'tv-new', name: 'Nia', relationship: 'friend', initials: 'N' }));
    unwrap(await port.upsertTraveler('u1', { ...TRAVELERS[0], name: 'Quin' }));
    const after = unwrap(await port.fetchTravelers('u1')).value;
    expect(after.map((t) => t.name)).toEqual(['Quin', 'Nia']);
    unwrap(await port.deleteTraveler('u1', 'tv-new'));
    expect(unwrap(await port.fetchTravelers('u1')).value.map((t) => t.id)).toEqual([TRAVELERS[0].id]);
  });

  it('refuses a traveler that does not pass its schema', async () => {
    const port = createMemoryPort();
    expect(await port.upsertTraveler('u1', { id: 'x', name: 'N', relationship: 'cousin', initials: 'N' } as never))
      .toMatchObject({ ok: false, error: { code: 'invalid' } });
  });
});

describe('the in-memory port tells a listener what changes in the inbox', () => {
  it('reports an insert, an update and a delete, and stops when unsubscribed', async () => {
    const port = createMemoryPort();
    const onChange = vi.fn();
    const sub = port.subscribeInbox('u1', onChange);
    await port.insertInboxItem('u1', newItem);
    await port.insertInboxItem('u1', { ...newItem, status: 'parsed' });
    await port.deleteInboxItem('u1', 'in-new');
    expect(onChange.mock.calls.map(([c]) => c.eventType)).toEqual(['INSERT', 'UPDATE', 'DELETE']);
    expect(onChange).toHaveBeenLastCalledWith({ eventType: 'DELETE', id: 'in-new' });
    sub.unsubscribe();
    await port.insertInboxItem('u1', newItem);
    expect(onChange).toHaveBeenCalledTimes(3);
  });

  it('says nothing about deleting an item that was not there', async () => {
    const port = createMemoryPort();
    const onChange = vi.fn();
    port.subscribeInbox('u1', onChange);
    await port.deleteInboxItem('u1', 'nope');
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('the in-memory port can be told to fail, so a screen can show its error state', () => {
  it('fails reads and writes with the code and message it is given', async () => {
    const port = createMemoryPort({ ...seed, failWith: { code: 'read_failed', message: 'offline' } });
    expect(await port.fetchTrips('u1')).toEqual({ ok: false, error: { code: 'read_failed', message: 'offline' } });
    expect(await port.fetchInboxToken('u1')).toMatchObject({ ok: false });
    expect(await port.upsertTrip('u1', TRIPS[0])).toMatchObject({ ok: false, error: { message: 'offline' } });
  });

  it('fails every call, and changes nothing', async () => {
    const failing = createMemoryPort({ ...seed, failWith: { code: 'write_failed', message: 'offline' } });
    const calls = await Promise.all([
      failing.fetchTripDetails('u1'), failing.fetchInsights('u1'), failing.fetchInboxItems('u1'),
      failing.fetchTravelers('u1'),
      failing.upsertTripDetail('u1', 'tr-1', TRIP_DETAILS['tr-lisbon']),
      failing.deleteInsight('u1', 'i'), failing.deleteInboxItem('u1', 'in-new'),
      failing.insertInboxItem('u1', newItem),
      failing.upsertTraveler('u1', TRAVELERS[0]), failing.deleteTraveler('u1', 't1'),
    ]);
    for (const result of calls) expect(result).toEqual({ ok: false, error: { code: 'write_failed', message: 'offline' } });
  });
});
