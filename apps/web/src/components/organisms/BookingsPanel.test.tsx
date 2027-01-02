import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider } from '../../app/AppContext';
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
const panel = (bookings: Booking[], on = trip) => (
  <MemoryRouter>
    <AppProvider><BookingsPanel bookings={bookings} trip={on} travelers={TRAVELERS} onToggleStatus={onToggleStatus} /></AppProvider>
  </MemoryRouter>
);
const show = (bookings: Booking[], on = trip) => render(panel(bookings, on));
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

  it('says when nothing is booked', () => {
    show([]);
    expect(screen.getByText('No bookings yet')).toBeInTheDocument();
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Add a flight']);
  });

  const chip = (name: string) => within(screen.getByRole('group', { name: 'Filter by traveler' })).getByRole('button', { name });
  const mine: Booking[] = [
    toPorto,
    { id: 'bk-10', category: 'dining', title: 'Ramiro', status: 'done', cost: 0, travelers: ['t2'] },
    { id: 'bk-11', category: 'lodging', title: 'Memmo Alfama', status: 'done', cost: 0 },
  ];

  it('filters every kind of booking to the ones a traveler is on, with a count that matches (#78)', () => {
    show(mine);
    expect(screen.getByText('1 flight · 2 other bookings')).toBeInTheDocument();
    fireEvent.click(chip('Dev'));
    expect(screen.getByText('1 flight · 1 other booking with Dev on them')).toBeInTheDocument();
    expect(screen.queryByText('Ramiro')).not.toBeInTheDocument();
    expect(screen.getByText('Memmo Alfama')).toBeInTheDocument();
    fireEvent.click(chip('Everyone'));
    expect(screen.getByText('Ramiro')).toBeInTheDocument();
  });

  it('says when a traveler is on nothing', () => {
    show([toPorto]);
    fireEvent.click(chip('Maren'));
    expect(screen.getByText('Maren is on no bookings yet.')).toBeInTheDocument();
  });

  it('keeps a flight home under "Getting home" when the filter leaves out the way there', () => {
    const on = (id: string, who: string, from: string, to: string, time: string): Booking => ({
      ...toPorto, id, title: id, travelers: [who], segments: [{ ...toPorto.segments![0], from, to, departs: { local: `2026-09-12T${time}`, zone: 'Europe/Lisbon' } }],
    });
    show([on('out', 't1', 'LIS', 'OPO', '08:00'), on('back', 't5', 'OPO', 'LIS', '20:00')], { ...trip, start_date: '2026-09-12', end_date: '2026-09-12' });
    fireEvent.click(chip('Dev'));
    expect(screen.getByRole('heading', { name: /Getting home/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Getting there/ })).not.toBeInTheDocument();
  });

  it('changes travelers on the booking as it is now, not as it was when the sheet opened', () => {
    const { rerender } = show(mine);
    fireEvent.click(screen.getByRole('button', { name: /^Travelers on Ramiro/ }));
    rerender(panel(mine.map((b) => (b.id === 'bk-10' ? { ...b, title: 'Cervejaria Ramiro' } : b))));
    expect(screen.getByRole('dialog')).toHaveTextContent('Cervejaria Ramiro');
  });

  it('has no filter on a trip for one', () => {
    show(mine, { ...trip, travelers: ['t1'] });
    expect(screen.queryByRole('group', { name: 'Filter by traveler' })).not.toBeInTheDocument();
  });

  it('opens who is on a flight and on any other booking, and closing changes nothing (#78)', () => {
    show(mine);
    for (const name of [/^Travelers on Lisbon to Porto: Quincy, Dev/, /^Travelers on Ramiro: Maren/, /^Travelers on Memmo Alfama: Everyone/]) {
      fireEvent.click(screen.getByRole('button', { name }));
      expect(screen.getByRole('dialog', { name: 'Who is on this booking?' })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    }
  });
});
