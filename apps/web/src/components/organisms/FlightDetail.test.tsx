import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AppProvider } from '../../app/AppContext';
import { TRAVELERS, TRIPS, TRIP_DETAILS } from '../../lib/data';
import type { Booking, Segment } from '../../lib/types';
import { FlightDetail } from './FlightDetail';

const trip = { ...TRIPS.find((t) => t.id === 'tr-lisbon')!, travelers: ['t1', 't2', 't5'] };
const [direct] = TRIP_DETAILS['tr-lisbon'].bookings;
const leg = (id: string, from: string, to: string, departs: string, arrives: string): Segment => ({
  id, carrier: 'LH', number: '471', from, to, departs: { local: departs, zone: 'Europe/Berlin' }, arrives: { local: arrives, zone: 'Europe/Berlin' },
});
const connecting: Booking = {
  ...direct, title: 'Berlin to Lisbon', travelers: ['t5'],
  segments: [leg('sg-1', 'BER', 'FRA', '2026-09-12T07:00', '2026-09-12T08:10'), leg('sg-2', 'FRA', 'LIS', '2026-09-12T10:00', '2026-09-12T13:05')],
};
const show = (flight: Booking) => render(
  <MemoryRouter>
    <AppProvider><FlightDetail flight={flight} trip={trip} travelers={TRAVELERS} /></AppProvider>
  </MemoryRouter>,
);

describe('FlightDetail (#79)', () => {
  it('shows a connecting flight: times and zones, the connection, the total, the code, the cost and who is on it', () => {
    show(connecting);
    expect(screen.getByRole('heading', { name: 'Berlin to Lisbon' })).toBeInTheDocument();
    const segments = screen.getByRole('region', { name: 'Segments' });
    expect(segments).toHaveTextContent('7:00 AM');
    expect(segments).toHaveTextContent(/BER GMT\+2/);
    expect(segments).toHaveTextContent('1 h 50 min connection in FRA');
    expect(segments).toHaveTextContent('6 h 5 min in all · 2 segments');
    expect(screen.getByRole('region', { name: 'Booking' })).toHaveTextContent('Confirmation codeTAPX8QZ2Cost$1,420');
    const who = screen.getByRole('region', { name: 'On this flight' });
    expect(within(who).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['DDev']);
    expect(who).toHaveTextContent('1 of 3 travelers.');
  });

  it('has no connection row on a direct flight, and says when everyone is on it', () => {
    show(direct);
    expect(screen.queryByText(/connection/)).not.toBeInTheDocument();
    expect(screen.getByText('6 h 50 min in all · 1 segment')).toBeInTheDocument();
    expect(screen.getByText('Everyone on the trip.')).toBeInTheDocument();
  });

  it('gives no total for a booking with a stay in the middle', () => {
    show({ ...connecting, segments: [connecting.segments![0], leg('sg-2', 'FRA', 'BER', '2026-09-20T10:00', '2026-09-20T11:05')] });
    expect(screen.getByText('2 segments')).toBeInTheDocument();
  });

  it('gives no total when a connection can’t be worked out, because it could be a stay', () => {
    const [first, second] = connecting.segments!;
    show({ ...connecting, segments: [{ ...first, arrives: { ...first.arrives!, zone: null } }, second] });
    expect(screen.getByText('2 segments')).toBeInTheDocument();
  });

  it('says when a time is missing, guesses nothing, and opens the editor to add it', () => {
    show({ ...direct, segments: [{ ...direct.segments![0], arrives: undefined }] });
    expect(screen.getByText('Needs review')).toBeInTheDocument();
    expect(screen.getByText('Duration not known')).toBeInTheDocument();
    expect(screen.getByText('The total needs every departure and arrival time.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add the time' }));
    expect(screen.getByRole('dialog', { name: 'Edit flight' })).toBeInTheDocument();
  });

  it('offers to add segments to a flight with none', () => {
    show({ ...direct, segments: undefined, confirmation: undefined, vendor: undefined, cost: 0 });
    expect(screen.getByRole('region', { name: 'Booking' })).toHaveTextContent('Confirmation codeNot setCostNo cost');
    expect(screen.queryByText(/in all|segment\b/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add segments' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('edits a complete flight, moves focus to its title when it opens, and leads back to the tab', () => {
    show(direct);
    expect(screen.getByRole('heading', { name: direct.title })).toHaveFocus();
    expect(screen.getByRole('link', { name: 'All bookings' })).toHaveAttribute('href', '/app/trip/tr-lisbon');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.getByRole('dialog', { name: 'Edit flight' })).toBeInTheDocument();
  });

  it('changes who is on the flight (#78)', () => {
    show(connecting);
    fireEvent.click(screen.getByRole('button', { name: 'Change who is on this flight' }));
    expect(screen.getByRole('dialog', { name: 'Who is on this booking?' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Dev/ })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
