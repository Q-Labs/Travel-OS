import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadAirports } from '../../lib/airports';
import { TRAVELERS, TRIPS, TRIP_DETAILS } from '../../lib/data';
import type { Booking, Trip } from '../../lib/types';
import { BookingsPanel } from './BookingsPanel';

vi.mock('../../lib/airports', async (original) => {
  const real = await original<typeof import('../../lib/airports')>();
  return { ...real, loadAirports: vi.fn(real.loadAirports) };
});

const trip: Trip = { ...TRIPS.find((t) => t.id === 'tr-lisbon')!, travelers: ['t1', 't2', 't5'] };
const toPorto: Booking = {
  id: 'bk-9', category: 'flight', title: 'Lisbon to Porto', status: 'done', cost: 0, travelers: ['t1', 't5'],
  segments: [{ id: 'sg-9', carrier: 'TP', number: '1952', from: 'LIS', to: 'OPO', departs: { local: '2026-09-16', zone: 'Europe/Lisbon' } }],
};
const onToggleStatus = vi.fn();
const show = (bookings: Booking[]) =>
  render(<BookingsPanel bookings={bookings} trip={trip} travelers={TRAVELERS} onToggleStatus={onToggleStatus} />, { wrapper: MemoryRouter });
const card = (name: string) => screen.getByRole('article', { name });

beforeEach(() => onToggleStatus.mockReset());

describe('BookingsPanel (#77)', () => {
  it('shows flights by leg, each with who is on it and its cost, and the other bookings underneath', async () => {
    show([...TRIP_DETAILS['tr-lisbon'].bookings, toPorto]);
    expect(await screen.findByRole('heading', { name: 'Lisbon to Porto · Wed, Sep 16' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent)).toEqual([
      'Getting there · Sat, Sep 12', 'Lisbon to Porto · Wed, Sep 16', 'Getting home · Mon, Sep 21', 'Other bookings (5)',
    ]);
    const out = card('EWR → LIS');
    expect(out).toHaveTextContent('TAP Portugal · TAPX8QZ2 · Sep 12');
    expect(out).toHaveTextContent('TP 202');
    expect(out).toHaveTextContent('Everyone');
    expect(out).toHaveTextContent('$1,420');
    const porto = card('Lisbon to Porto');
    expect(porto).toHaveTextContent('Airline not set · Sep 16');
    expect(porto).toHaveTextContent('Quincy, Dev');
    expect(porto).toHaveTextContent('No cost');
    expect(screen.getByText('Memmo Alfama (6 nights)')).toBeInTheDocument();
  });

  it('steps a flight’s status, but a flight with a time missing needs review until it has one', () => {
    show([...TRIP_DETAILS['tr-lisbon'].bookings, toPorto]);
    const status = within(card('EWR → LIS')).getByRole('button', { name: 'Set EWR → LIS to todo' });
    expect(status).toHaveTextContent('Confirmed');
    fireEvent.click(status);
    expect(onToggleStatus).toHaveBeenCalledWith('tr-lisbon', 'bk-lisbon-1', 'todo');
    expect(within(card('Lisbon to Porto')).getByText('Needs review')).toBeInTheDocument();
    expect(within(card('Lisbon to Porto')).queryByRole('button', { name: /^Set/ })).not.toBeInTheDocument();
  });

  it('steps the status of the other bookings', () => {
    show([...TRIP_DETAILS['tr-lisbon'].bookings, { id: 'bk-9', category: 'dining', title: 'Ramiro', status: 'done', cost: 0 }]);
    expect(screen.getByRole('button', { name: 'Set Ramiro to todo' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Set Airport transfer to pending' }));
    expect(onToggleStatus).toHaveBeenCalledWith('tr-lisbon', 'bk-lisbon-7', 'pending');
  });

  it('shows a flight added with no segments or date', () => {
    show([{ id: 'bk-1', category: 'flight', title: 'Porto to Lisbon', status: 'todo', cost: 0 }]);
    expect(screen.getByRole('heading', { name: 'Date not known' })).toBeInTheDocument();
    expect(card('Porto to Lisbon')).toHaveTextContent('No flight details yet.');
    expect(card('Porto to Lisbon')).toHaveTextContent('To book');
  });

  it('keeps airport codes when the airport list does not load', async () => {
    vi.mocked(loadAirports).mockRejectedValueOnce(new Error('offline'));
    show([toPorto]);
    expect(await screen.findByRole('heading', { name: 'LIS to OPO · Wed, Sep 16' })).toBeInTheDocument();
  });

  it('does not fetch the airport list for a trip with no flight segments', () => {
    vi.mocked(loadAirports).mockClear();
    show(TRIP_DETAILS['tr-lisbon'].bookings.filter((b) => b.category !== 'flight'));
    expect(loadAirports).not.toHaveBeenCalled();
  });

  it('says when nothing is booked, and when the filters leave nothing', () => {
    const { unmount } = show([]);
    expect(screen.getByText('No bookings yet')).toBeInTheDocument();
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Add a flight']);
    unmount();
    show(TRIP_DETAILS['tr-lisbon'].bookings);
    fireEvent.click(screen.getByRole('button', { name: /lodging/i }));
    fireEvent.click(screen.getByRole('button', { name: /gmail/i }));
    expect(screen.getByText('No bookings match these filters.')).toBeInTheDocument();
  });
});
