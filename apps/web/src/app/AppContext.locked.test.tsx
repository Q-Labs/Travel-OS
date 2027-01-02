import { useState } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/db', () => ({
  subscribeAuthChange: vi.fn(),
  subscribeInbox: vi.fn().mockReturnValue({ unsubscribe: vi.fn() }),
  fetchTrips: vi.fn(),
  fetchTripDetails: vi.fn(),
  fetchInsights: vi.fn(),
  fetchInboxItems: vi.fn(),
  fetchTravelers: vi.fn(),
  fetchExpenses: vi.fn(),
  fetchSettlements: vi.fn(),
  upsertExpense: vi.fn(),
  deleteExpense: vi.fn(),
  upsertSettlement: vi.fn(),
  deleteSettlement: vi.fn(),
  upsertTraveler: vi.fn(),
  deleteTraveler: vi.fn(),
  fetchInboxToken: vi.fn().mockResolvedValue(null),
  upsertTrip: vi.fn(),
  upsertTripDetail: vi.fn(),
  deleteInsight: vi.fn(),
  deleteInboxItem: vi.fn(),
}));

import * as db from '../lib/db';
import type { Booking, Traveler, Trip, TripDetail } from '../lib/types';
import { TRIPS } from '../lib/data';
import { AppProvider, useApp } from './AppContext';

const booking = (id: string): Booking => ({ id, category: 'flight', title: 'EWR to LIS', status: 'todo', cost: 0 });
const detail: TripDetail = {
  itinerary: [], bookings: [booking('bk-1'), booking('bk-2')], budget_breakdown: [], documents: [],
  packing: [{ category: 'clothing', item: 'Boots', qty: 1, packed: false }],
};
const trip = (id: string): Trip => ({ ...TRIPS[0], id });
type Unreadable = { table: string; id: string | null; path: string; message: string };
const read = <T,>(value: T, unreadable: Unreadable[] = []) => ({ ok: true as const, data: { value, unreadable } });

function LoadError() {
  const { loadError, trips } = useApp();
  return <p>{loadError ? `${loadError.code}: ${loadError.message}` : `loaded ${trips.length}`}</p>;
}

function PackedToggle({ tripId }: { tripId: string }) {
  const { tripDetails, togglePacked } = useApp();
  return (
    <button onClick={() => togglePacked(tripId, 0)}>
      {tripId}: {String(tripDetails[tripId]?.packing[0]?.packed)}
    </button>
  );
}

function FinishSecondBooking() {
  const { tripDetails, toggleBookingStatus } = useApp();
  return (
    <button onClick={() => toggleBookingStatus('tr-b', 'bk-2', 'done')}>
      bookings: {tripDetails['tr-b']?.bookings.map((b) => b.status).join(' ')}
    </button>
  );
}

function AddFlight({ tripId }: { tripId: string }) {
  const { saveBookings } = useApp();
  const [message, setMessage] = useState(`add to ${tripId}`);
  return <button onClick={() => void saveBookings(tripId, [booking('bk-2'), booking('bk-3')]).then((r) => setMessage(r.ok ? 'added' : r.error.message))}>{message}</button>;
}

function AddToDay({ tripId, date }: { tripId: string; date: string }) {
  const { addActivity } = useApp();
  const [message, setMessage] = useState(`plan ${date} of ${tripId}`);
  return <button onClick={() => void addActivity(tripId, date, { title: 'Walk' }).then((r) => setMessage(r.ok ? 'planned' : r.error.message))}>{message}</button>;
}

function MoveWalk() {
  const { tripDetails, changeActivity } = useApp();
  const [message, setMessage] = useState('');
  const change = (title: string) => void changeActivity('tr-b', '2027-03-02', { title }, { title: 'Walk', time: '10:00' }).then((r) => setMessage(r.ok ? 'changed' : r.error.message));
  return <><button onClick={() => change('Walk')}>time the walk</button><button onClick={() => change('Swim')}>time the swim</button>{message} {JSON.stringify(tripDetails['tr-b']?.itinerary)}</>;
}

function RemoveTv9() {
  const { removeTraveler } = useApp();
  const [message, setMessage] = useState('not tried');
  return <button onClick={() => void removeTraveler('tv-9').then((r) => setMessage(r.ok ? 'removed' : r.error.message))}>{message}</button>;
}

async function signIn(unreadable: Unreadable[], opts: { tripsFail?: boolean; travelers?: Traveler[]; ledgerFails?: boolean; unreadableExpenses?: Unreadable[] } = {}) {
  // The provider only listens for sign-in when a Supabase project is configured.
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
  vi.mocked(db.fetchTrips).mockResolvedValue(
    opts.tripsFail
      ? { ok: false, error: { code: 'read_failed', message: 'offline' } }
      : read([trip('tr-a'), trip('tr-b')]),
  );
  vi.mocked(db.fetchTripDetails).mockResolvedValue(read({ 'tr-a': detail, 'tr-b': detail }, unreadable));
  vi.mocked(db.fetchInsights).mockResolvedValue(read([]));
  vi.mocked(db.fetchInboxItems).mockResolvedValue(read([]));
  vi.mocked(db.fetchTravelers).mockResolvedValue(read(opts.travelers ?? []));
  vi.mocked(db.fetchExpenses).mockResolvedValue(
    opts.ledgerFails ? { ok: false, error: { code: 'read_failed', message: 'down' } } : read([], opts.unreadableExpenses),
  );
  vi.mocked(db.fetchSettlements).mockResolvedValue(read([]));
  vi.mocked(db.fetchInboxToken).mockResolvedValue({ ok: true, data: null });
  vi.mocked(db.upsertTripDetail).mockResolvedValue({ ok: true, data: undefined });
  let onAuth: (s: { user: { id: string } } | null) => Promise<void> = async () => {};
  vi.mocked(db.subscribeAuthChange).mockImplementation((cb) => {
    onAuth = cb as typeof onAuth;
    return { unsubscribe: vi.fn() };
  });
  render(
    <AppProvider initial={{ trips: [], tripDetails: {} }}>
      <PackedToggle tripId="tr-a" />
      <PackedToggle tripId="tr-b" />
      <FinishSecondBooking />
      <AddFlight tripId="tr-a" />
      <AddFlight tripId="tr-b" />
      <AddToDay tripId="tr-a" date="2027-03-02" />
      <AddToDay tripId="tr-b" date="2027-03-02" />
      <MoveWalk />
      <LoadError />
      <RemoveTv9 />
    </AppProvider>,
  );
  await act(async () => { await onAuth({ user: { id: 'u1' } }); });
  await waitFor(() =>
    expect(screen.getByText(opts.tripsFail ? 'read_failed: offline' : 'tr-a: false')).toBeInTheDocument(),
  );
}

/** Signs in when the trips read fails, so there is nothing to wait for but the error. */
async function signInWithFailedRead() {
  await signIn([], { tripsFail: true });
}

describe('editing a trip whose stored detail had something left out', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('does not change or save it, so the unreadable item is never overwritten', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await signIn([{ table: 'trip_details', id: 'tr-a', path: 'bookings[1].cost', message: 'bad' }]);
    await userEvent.click(screen.getByText('tr-a: false'));
    expect(screen.getByText('tr-a: false')).toBeInTheDocument();
    expect(db.upsertTripDetail).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('tr-a'));
  });

  it('still saves an edit to a trip whose detail read in full', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await signIn([{ table: 'trip_details', id: 'tr-a', path: 'bookings[1].cost', message: 'bad' }]);
    await userEvent.click(screen.getByText('tr-b: false'));
    expect(await screen.findByText('tr-b: true')).toBeInTheDocument();
    expect(db.upsertTripDetail).toHaveBeenCalledWith('u1', 'tr-b', { packing: [{ ...detail.packing[0], packed: true }] });
  });

  it('adds to a day the itinerary does not have yet, and never to a trip that could not be read in full (#82)', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await signIn([{ table: 'trip_details', id: 'tr-a', path: 'bookings[1].cost', message: 'bad' }]);
    await userEvent.click(screen.getByText('plan 2027-03-02 of tr-a'));
    expect(await screen.findByText(/could not be read/)).toBeInTheDocument();
    expect(db.upsertTripDetail).not.toHaveBeenCalled();
    await userEvent.click(screen.getByText('plan 2027-03-02 of tr-b'));
    expect(await screen.findByText('planned')).toBeInTheDocument();
    expect(db.upsertTripDetail).toHaveBeenCalledWith('u1', 'tr-b', { itinerary: [{ day: 1, date: '2027-03-02', summary: '', activities: [{ title: 'Walk' }] }] });
  });

  it('changes what is on a day, and never saves over something that is no longer there (#262)', async () => {
    await signIn([]);
    await userEvent.click(screen.getByText('plan 2027-03-02 of tr-b'));
    await screen.findByText('planned');
    await userEvent.click(screen.getByText('time the swim'));
    expect(await screen.findByText(/It has changed since you opened it/)).toBeInTheDocument();
    expect(db.upsertTripDetail).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByText('time the walk'));
    expect(await screen.findByText(/^changed/)).toBeInTheDocument();
    expect(db.upsertTripDetail).toHaveBeenLastCalledWith('u1', 'tr-b', { itinerary: [{ day: 1, date: '2027-03-02', summary: '', activities: [{ title: 'Walk', time: '10:00' }] }] });
  });

  it('changes the booking with that id, not one that looks the same, and sends the bookings alone (#76)', async () => {
    await signIn([]);
    await userEvent.click(screen.getByText('bookings: todo todo'));
    expect(await screen.findByText('bookings: todo done')).toBeInTheDocument();
    expect(db.upsertTripDetail).toHaveBeenCalledWith('u1', 'tr-b', { bookings: [booking('bk-1'), { ...booking('bk-2'), status: 'done' }] });
  });
});

describe('saving a flight (#80)', () => {
  it('replaces the booking with the same id and adds the others, leaving the rest as they were', async () => {
    await signIn([]);
    await userEvent.click(screen.getByText('add to tr-b'));
    expect(await screen.findByText('added')).toBeInTheDocument();
    expect(db.upsertTripDetail).toHaveBeenCalledWith('u1', 'tr-b', { bookings: [booking('bk-1'), booking('bk-2'), booking('bk-3')] });
  });

  it('says why it was not saved when part of the trip could not be read', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await signIn([{ table: 'trip_details', id: 'tr-a', path: 'bookings[1].cost', message: 'bad' }]);
    await userEvent.click(screen.getByText('add to tr-a'));
    expect(await screen.findByText(/could not be read/)).toBeInTheDocument();
    expect(db.upsertTripDetail).not.toHaveBeenCalled();
  });
});

describe('signing in when a read fails', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('keeps why, instead of passing for an empty account', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await signInWithFailedRead();
    expect(screen.getByText('read_failed: offline')).toBeInTheDocument();
  });

  it('shows no trips from the account, not even the ones that did load', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await signInWithFailedRead();
    expect(screen.getByText('tr-a: undefined')).toBeInTheDocument();
  });

  it('has no error when every read works', async () => {
    await signIn([]);
    expect(screen.getByText('loaded 2')).toBeInTheDocument();
  });
});

describe('removing a traveler when a trip detail had something left out (#135)', () => {
  afterEach(() => vi.unstubAllEnvs());
  const tv9: Traveler = { id: 'tv-9', name: 'Nia', relationship: 'friend', initials: 'N' };

  it('is refused, because an unreadable booking or expense may still use them', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await signIn([{ table: 'trip_details', id: 'tr-a', path: 'bookings[1].cost', message: 'bad' }], { travelers: [tv9] });
    await userEvent.click(screen.getByText('not tried'));
    expect(await screen.findByText(/could not be read/)).toBeInTheDocument();
    expect(db.deleteTraveler).not.toHaveBeenCalled();
  });

  it.each([
    ['the expenses did not load', { ledgerFails: true }],
    ['one expense could not be read', { unreadableExpenses: [{ table: 'expenses', id: 'e', path: 'amount', message: 'bad' }] }],
  ])('is refused when %s', async (_why, opts) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.mocked(db.deleteTraveler).mockClear();
    await signIn([], { travelers: [tv9], ...opts });
    await userEvent.click(screen.getByText('not tried'));
    expect(await screen.findByText(/could not be read/)).toBeInTheDocument();
    expect(db.deleteTraveler).not.toHaveBeenCalled();
  });

  it('goes ahead when every detail read in full', async () => {
    vi.mocked(db.deleteTraveler).mockResolvedValue({ ok: true, data: undefined });
    await signIn([], { travelers: [tv9] });
    await userEvent.click(screen.getByText('not tried'));
    expect(await screen.findByText('removed')).toBeInTheDocument();
    expect(db.deleteTraveler).toHaveBeenCalledWith('u1', 'tv-9');
  });
});
