import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/db', () => ({
  subscribeAuthChange: vi.fn(),
  subscribeInbox: vi.fn().mockReturnValue({ unsubscribe: vi.fn() }),
  hasSeededData: vi.fn().mockResolvedValue(true),
  seedFromFixtures: vi.fn(),
  fetchTrips: vi.fn(),
  fetchTripDetails: vi.fn(),
  fetchInsights: vi.fn(),
  fetchInboxItems: vi.fn(),
  fetchInboxToken: vi.fn().mockResolvedValue(null),
  upsertTrip: vi.fn(),
  upsertTripDetail: vi.fn(),
  deleteInsight: vi.fn(),
  deleteInboxItem: vi.fn(),
}));

import * as db from '../lib/db';
import type { Trip, TripDetail } from '../lib/types';
import { TRIPS } from '../lib/data';
import { AppProvider, useApp } from './AppContext';

const detail: TripDetail = {
  itinerary: [], bookings: [], budget_breakdown: [], documents: [],
  packing: [{ category: 'clothing', item: 'Boots', qty: 1, packed: false }],
};
const trip = (id: string): Trip => ({ ...TRIPS[0], id });
const read = <T,>(value: T, unreadable: Awaited<ReturnType<typeof db.fetchTrips>>['unreadable'] = []) =>
  ({ value, unreadable });

function PackedToggle({ tripId }: { tripId: string }) {
  const { tripDetails, togglePacked } = useApp();
  return (
    <button onClick={() => togglePacked(tripId, 0)}>
      {tripId}: {String(tripDetails[tripId]?.packing[0]?.packed)}
    </button>
  );
}

async function signIn(unreadable: Parameters<typeof read>[1]) {
  // The provider only listens for sign-in when a Supabase project is configured.
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
  vi.mocked(db.fetchTrips).mockResolvedValue(read([trip('tr-a'), trip('tr-b')]));
  vi.mocked(db.fetchTripDetails).mockResolvedValue(read({ 'tr-a': detail, 'tr-b': detail }, unreadable));
  vi.mocked(db.fetchInsights).mockResolvedValue(read([]));
  vi.mocked(db.fetchInboxItems).mockResolvedValue(read([]));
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
    </AppProvider>,
  );
  await act(async () => { await onAuth({ user: { id: 'u1' } }); });
  await waitFor(() => expect(screen.getByText('tr-a: false')).toBeInTheDocument());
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
    expect(screen.getByText('tr-b: true')).toBeInTheDocument();
    expect(db.upsertTripDetail).toHaveBeenCalledWith('u1', 'tr-b', expect.anything());
  });
});
