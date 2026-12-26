import { describe, expect, it } from 'vitest';
import {
  HOLDER_ID,
  holderFromEmail,
  initialsOf,
  removalBlock,
  unreadableBlock,
  travelerUsage,
  validateTravelerName,
  withHolder,
} from './travelers';
import type { Expense, Settlement, Traveler, Trip, TripDetail } from './types';

const maren: Traveler = { id: 'tv-2', name: 'Maren', relationship: 'spouse', initials: 'M' };
const you: Traveler = { id: 't1', name: 'Quincy', relationship: 'self', initials: 'Q' };

const trip = (id: string, travelers: string[]): Trip => ({
  id, destination: 'Lisbon', region: '', country: 'Portugal', stage: 'planning', categories: ['couple'],
  start_date: null, end_date: null, date_approx: null, budget_total: 0, budget_spent: 0,
  budget_currency: 'USD', travelers, cover: { hue: 1, label: 'x' }, notes: '', nights: 0,
});
const detail = (over: Partial<TripDetail> = {}): TripDetail => ({
  itinerary: [], bookings: [], budget_breakdown: [], packing: [], documents: [], ...over,
});
const booking = (travelers?: string[]) => ({ category: 'flight' as const, title: 'EWR to LIS', status: 'done' as const, cost: 1, travelers });

describe('initialsOf', () => {
  it('takes the first letter of the first two words, in capitals', () => {
    expect(initialsOf('maren')).toBe('M');
    expect(initialsOf('  Ana  Maria Souza ')).toBe('AM');
  });
  it('is a question mark for a name with no letters in it', () => {
    expect(initialsOf('   ')).toBe('?');
  });
});

describe('validateTravelerName', () => {
  it('asks for a name when there is none', () => {
    expect(validateTravelerName('')).toBe('Enter a name.');
    expect(validateTravelerName('   ')).toBe('Enter a name.');
  });
  it('accepts a name', () => {
    expect(validateTravelerName(' Maren ')).toBeNull();
  });
});

describe('the account holder', () => {
  it('is made from the sign-in email: the part before the @, in capitals at the start', () => {
    expect(holderFromEmail('quincy.smith@example.com')).toEqual({
      id: HOLDER_ID, name: 'Quincy.smith', relationship: 'self', initials: 'Q',
    });
  });
  it('has a plain name when there is no email', () => {
    expect(holderFromEmail(null)).toMatchObject({ name: 'Me', initials: 'M' });
    expect(holderFromEmail('@example.com')).toMatchObject({ name: 'Me' });
  });
  it('comes first on an account that has no one marked as self, and is not added twice', () => {
    const holder = holderFromEmail('q@example.com');
    expect(withHolder([maren], holder)).toEqual([holder, maren]);
    expect(withHolder([], holder)).toEqual([holder]);
    expect(withHolder([you, maren], holder)).toEqual([you, maren]);
  });
});

describe('travelerUsage', () => {
  const expense = (payer: string | null, among: string[]): Expense => ({
    id: 'e', trip_id: 'a', kind: payer === null ? 'opening' : 'expense', description: 'x', amount: 1, currency: 'USD',
    spent_on: '2026-01-01', category: 'Food', payer_id: payer, split: payer === null ? null : { type: 'equal', among },
    home_amount: 1, home_currency: 'USD', rate: null, rate_date: null, from_booking: false,
  });
  const paid = (from: string, to: string): Settlement => ({
    id: 's', trip_id: 'a', from_traveler: from, to_traveler: to, amount: 1, currency: 'USD', paid_on: '2026-01-01',
  });

  it('counts the trips, bookings, expenses and payments a traveler is on', () => {
    const used = {
      trips: [trip('a', ['tv-2', 't1']), trip('b', ['t1']), trip('c', ['tv-2'])],
      details: {
        a: detail({ bookings: [booking(['tv-2']), booking(['t1']), booking(undefined)] }),
        c: detail({ bookings: [booking(['tv-2', 't1'])] }),
      },
      expenses: [expense('tv-2', ['t1']), expense('t1', ['t1', 'tv-2']), expense(null, [])],
      settlements: [paid('tv-2', 't1'), paid('t1', 't5')],
    };
    expect(travelerUsage('tv-2', used)).toEqual({ trips: 2, bookings: 2, expenses: 2, payments: 1 });
    expect(travelerUsage('t5', used)).toEqual({ trips: 0, bookings: 0, expenses: 0, payments: 1 });
    expect(travelerUsage('nobody', used)).toEqual({ trips: 0, bookings: 0, expenses: 0, payments: 0 });
  });
});

describe('removalBlock', () => {
  const usage = { trips: 0, bookings: 0, expenses: 0, payments: 0 };
  it('says how many bookings, expenses and payments a traveler is on', () => {
    expect(removalBlock('Maren', { ...usage, trips: 1, bookings: 2, expenses: 1 }))
      .toBe('Maren is on 2 bookings and 1 expense, so cannot be removed.');
    expect(removalBlock('Maren', { ...usage, bookings: 1 })).toBe('Maren is on 1 booking, so cannot be removed.');
    expect(removalBlock('Maren', { ...usage, bookings: 1, expenses: 3, payments: 1 }))
      .toBe('Maren is on 1 booking, 3 expenses and 1 recorded payment, so cannot be removed.');
    expect(removalBlock('Maren', { ...usage, payments: 2 })).toBe('Maren is on 2 recorded payments, so cannot be removed.');
  });
  it('is null for a traveler on none of them, even if on trips', () => {
    expect(removalBlock('Maren', { ...usage, trips: 2 })).toBeNull();
  });
});

describe('unreadableBlock', () => {
  it('refuses removal while some details could not be read, since usage cannot be established', () => {
    expect(unreadableBlock('Maren', 1)).toBe("Some trip details or expenses could not be read, so we can't tell whether Maren is on a booking or an expense. Reload and try again.");
    expect(unreadableBlock('Maren', 0)).toBeNull();
  });
});
