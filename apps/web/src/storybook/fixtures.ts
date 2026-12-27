import { INBOX, TRAVELERS, TRIPS, TRIP_DETAILS } from '../lib/data';

/** The fixture travelers, for a story that has to pass them as props. */
export const fixtureTravelers = TRAVELERS;

import type { Expense, InboxItem, Settlement, Trip, TripDetail } from '../lib/types';

/** The fixture trip with this id. It throws when there is none, so a story fails loudly if a fixture is renamed. */
export function fixtureTrip(id: string): Trip {
  const trip = TRIPS.find((t) => t.id === id);
  if (!trip) throw new Error(`No fixture trip "${id}"`);
  return trip;
}

/** The fixture detail for a trip id. It throws when there is none. */
export function fixtureDetail(id: string): TripDetail {
  const detail = TRIP_DETAILS[id];
  if (!detail) throw new Error(`No fixture detail for "${id}"`);
  return detail;
}

let made = 0;
/**
 * A dinner in dollars that the first traveler paid and split equally with the
 * second, with anything about it replaced. Each call has its own id. Changing
 * `amount` or `currency` alone changes the home amount to match a dollar trip.
 */
export function makeExpense(over: Partial<Expense> = {}): Expense {
  made += 1;
  const amount = over.amount ?? 40;
  return {
    id: `00000000-0000-4000-9000-${String(made).padStart(12, '0')}`, trip_id: 'tr-lisbon', kind: 'expense',
    description: 'Dinner', amount, currency: 'USD', spent_on: '2026-04-10', category: 'Food', payer_id: 't1',
    split: { type: 'equal', among: ['t1', 't2'] }, home_amount: amount, home_currency: 'USD',
    rate: null, rate_date: null, from_booking: false, ...over,
  };
}

/** A payment from the second traveler to the first, with anything about it replaced. */
export function makePayment(over: Partial<Settlement> = {}): Settlement {
  made += 1;
  return {
    id: `00000000-0000-4000-9000-${String(made).padStart(12, '0')}`, trip_id: 'tr-lisbon',
    from_traveler: 't2', to_traveler: 't1', amount: 20, currency: 'USD', paid_on: '2026-04-12', ...over,
  };
}

/** The fixture inbox item with this id. It throws when there is none. */
export function fixtureInboxItem(id: string): InboxItem {
  const item = INBOX.find((i) => i.id === id);
  if (!item) throw new Error(`No fixture inbox item "${id}"`);
  return item;
}
