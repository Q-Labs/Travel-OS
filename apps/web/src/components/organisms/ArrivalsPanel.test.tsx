import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { TRAVELERS, TRIPS } from '../../lib/data';
import type { Booking, Segment } from '../../lib/types';
import { ArrivalsPanel } from './ArrivalsPanel';

const trip = { ...TRIPS.find((t) => t.id === 'tr-lisbon')!, travelers: ['t1', 't2', 't5'] };
const day = '2026-09-13';
const at = (local: string) => ({ local, zone: 'Europe/Lisbon' });
const seg = (id: string, from: string, to: string, departs: string, arrives: string): Segment =>
  ({ id, carrier: 'TP', number: id, from, to, departs: at(departs), arrives: at(arrives) });
const flight = (id: string, travelers: string[] | undefined, ...segments: Segment[]): Booking =>
  ({ id, category: 'flight', title: `Flight ${id}`, status: 'done', cost: 0, travelers, segments });
const early = flight('1', ['t1'], seg('202', 'EWR', 'LIS', '2026-09-12T23:00', `${day}T06:25`));
const late = flight('2', ['t2'], seg('471', 'YYZ', 'FRA', '2026-09-12T20:00', `${day}T03:00`), seg('1166', 'FRA', 'LIS', `${day}T05:00`, `${day}T07:10`));
const noon = flight('3', ['t5'], seg('350', 'LHR', 'LIS', `${day}T09:00`, `${day}T11:50`));
const home = flight('4', undefined, seg('203', 'LIS', 'EWR', '2026-09-21T13:00', '2026-09-21T21:00'));
const van: Booking = { id: 'van', category: 'transport', title: 'Airport van', status: 'done', cost: 0, travelers: ['t1', 't2'], start: at(`${day}T07:45`) };
const show = (...bookings: Booking[]) => render(<ArrivalsPanel trip={trip} bookings={bookings} travelers={TRAVELERS} />, { wrapper: MemoryRouter });
/** The window with these times. A clock time has a narrow space before AM, which a plain string would not match. */
const named = (times: string) => ({ name: new RegExp(`^${times.replace(/ /g, '\\s')}$`) });
const group = (times: string) => screen.findByRole('region', named(times));

describe('ArrivalsPanel (#81)', () => {
  it('groups people landing together under their window, in order, and names the van that is booked', async () => {
    show(noon, late, early, van);
    expect(screen.getByText('3 travelers on 3 flights, in 2 arrival windows.')).toBeInTheDocument();
    const shared = await group('6:25 AM – 7:10 AM');
    await waitFor(() => expect(shared).toHaveTextContent('LIS · Lisbon · Sun, Sep 13'));
    const [first, second] = within(shared).getAllByRole('link');
    expect(first).toHaveTextContent('6:25 AMQuincyTP 202 · from Newark');
    await waitFor(() => expect(second).toHaveTextContent('7:10 AMMarenTP 1166 · from Toronto · via Frankfurt'));
    expect(first).toHaveAttribute('href', '/app/trip/tr-lisbon/flight/1');
    expect(shared).toHaveTextContent('2 travelers land within 45 min of each other');
    expect(shared).toHaveTextContent('One transfer can cover them. Booked: Airport van at 7:45 AM, for Quincy, Maren.');
    expect(screen.getByText('4 h 40 min later')).toBeInTheDocument();
    expect(await group('11:50 AM')).toHaveTextContent('Dev lands alone. No transfer is booked for this arrival.');
  });

  it('says when nothing is booked for a shared window', async () => {
    show(early, late);
    expect(await group('6:25 AM – 7:10 AM')).toHaveTextContent('One transfer can cover them. Nothing is booked yet.');
  });

  it('does not call a transfer booked before it is', async () => {
    show(early, late, { ...van, status: 'pending' });
    const shared = await group('6:25 AM – 7:10 AM');
    expect(shared).toHaveTextContent('Planned, not booked yet: Airport van at 7:45 AM, for Quincy, Maren.');
    expect(shared).not.toHaveTextContent('Booked:');
  });

  it('marks a landing after midnight with its own day', async () => {
    const night = (id: string, who: string, arrives: string) => flight(id, [who], seg(id, 'LHR', 'LIS', `${day}T20:00`, arrives));
    show(night('8', 't1', `${day}T23:45`), night('9', 't2', '2026-09-14T00:30'));
    const shared = await group('11:45 PM – 12:30 AM');
    expect(shared).toHaveTextContent('Sun, Sep 13 – Mon, Sep 14');
    expect(within(shared).getAllByRole('link')[1]).toHaveTextContent('12:30 AM+1next day');
  });

  it('says when everyone lands on one flight, and when several people do', async () => {
    show(home);
    expect(await group('9:00 PM')).toHaveTextContent('Everyone lands together. No transfer is booked for this arrival.');
  });

  it('names a transfer booked for one flight, with no time when it has none', async () => {
    show({ ...early, travelers: ['t1', 't5'] }, { ...van, start: undefined, travel_date: day, travelers: undefined });
    expect(await group('6:25 AM')).toHaveTextContent('Quincy, Dev land together. Booked: Airport van, for Everyone.');
  });

  it('names the traveler of a trip with one', async () => {
    render(<ArrivalsPanel trip={{ ...trip, travelers: ['t1'] }} bookings={[home]} travelers={TRAVELERS} />, { wrapper: MemoryRouter });
    expect(await group('9:00 PM')).toHaveTextContent('Quincy lands alone.');
  });

  it('has a chip for each arrival point, and shows one at a time', async () => {
    show(early, home);
    await group('6:25 AM');
    const chips = within(screen.getByRole('group', { name: 'Arrival point' }));
    expect(chips.getAllByRole('button').map((b) => b.textContent)).toEqual(['Lisbon · Sun, Sep 13', 'Newark · Mon, Sep 21']);
    fireEvent.click(chips.getByRole('button', { name: /Newark/ }));
    expect(await group('9:00 PM')).toBeInTheDocument();
    expect(screen.queryByRole('region', named('6:25 AM'))).not.toBeInTheDocument();
  });

  it('names the flights it can’t place, and leads to them', () => {
    const porto = flight('5', undefined, seg('1952', 'LIS', 'OPO', day, day));
    show(early, porto, { ...porto, id: '6', title: 'Flight 6' });
    expect(screen.getByText('Not shown: no landing time')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Flight 5' })).toHaveAttribute('href', '/app/trip/tr-lisbon/flight/5');
  });

  it('says when there is no landing time at all', () => {
    show(van);
    expect(screen.getByText('No arrival times yet')).toBeInTheDocument();
  });
});
