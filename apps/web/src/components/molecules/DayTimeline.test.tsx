import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it } from 'vitest';
import { TRAVELERS } from '../../lib/data';
import { dayItems } from '../../lib/itinerary';
import type { Activity, Booking } from '../../lib/types';
import { arrivalFlights, arrivalsTrip, arrivalVan } from '../../storybook/arrivals';
import { DayTimeline } from './DayTimeline';

const date = '2026-09-13';
/** Each row of the day, as it reads. */
const rows = (bookings: Booking[], ...activities: Activity[]) => {
  const { timed, unplaced } = dayItems(date, [{ day: 1, date, summary: '', activities }], bookings);
  render(<DayTimeline items={[...timed, ...unplaced]} trip={{ ...arrivalsTrip, budget_currency: 'USD' }} travelers={TRAVELERS} airports={null} onEdit={() => {}} />, { wrapper: MemoryRouter });
  return screen.getAllByRole('listitem').map((li) => li.textContent!.replace(/\s/g, ' '));
};

it('shows each thing with its local time and zone, and leads from a flight to its own view (#82)', () => {
  expect(rows([arrivalFlights[0], arrivalFlights[2], arrivalVan], { title: 'Castle', time: '16:00', location: 'Alfama', duration: 90, cost: 30 })).toEqual([
    '6:25 AMGMT+1TP 202 lands in LISEWR › LISQ',
    '7:45 AMGMT+1Airport vanBookingQM',
    '9:05 AMGMT+1TP 1351 departs LHRLHR › LISD',
    '11:50 AMGMT+1TP 1351 lands in LISLHR › LISD',
    '4:00 PMGMT+1CastleAlfama · 1 h 30 min · $30',
  ]);
  expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['202', '1351', '1351'].map((id) => `/app/trip/tr-lisbon/flight/${id}`));
});

it('says what has no time, and shows a time it can’t read as it was written', () => {
  const flight: Booking = { id: 'f', category: 'flight', title: 'To Porto', vendor: 'TAP', status: 'done', cost: 0, travel_date: date };
  const numberless: Booking = { ...flight, id: 'n', title: 'Hop', segments: [{ id: 's', from: 'LIS', to: 'OPO', departs: { local: date, zone: 'Europe/Lisbon' } }] };
  expect(rows([flight, numberless], { title: 'Pastries' }, { title: 'Lunch', time: 'noon' })).toEqual([
    'No time set–To PortoTAP · BookingQMD', 'No time set–Hop departs LISLIS › OPOQMD', 'No time set–PastriesActivity', 'noonLunchActivity',
  ]);
  expect(screen.getByRole('link', { name: /To Porto/ })).toHaveAttribute('href', '/app/trip/tr-lisbon/flight/f');
});
