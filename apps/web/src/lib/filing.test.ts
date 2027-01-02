import { describe, expect, it } from 'vitest';
import { buildIndex } from './airports';
import { AIRPORT_ROWS, AIRPORT_ZONES } from './airports.data';
import { costIn, matchNames, matchesIn, readBookings, replaceMatches } from './filing';
import type { Booking, InboxItem, ParsedInbox, Segment, Traveler } from './types';

const airports = buildIndex(AIRPORT_ROWS, AIRPORT_ZONES);
const person = (id: string, name: string): Traveler => ({ id, name, relationship: 'friend', initials: 'X' });
const PEOPLE = [person('a', 'Avery Emerson'), person('r', 'Riley'), person('z', 'Zoë Díaz')];
const TRIP = { travelers: ['a', 'r'], budget_currency: 'USD' };

const seg = (id: string, number: string, from: string, to: string, departs: string, arrives: string): Segment =>
  ({ id, carrier: 'LH', number, from, to, departs: { local: departs, zone: 'Europe/Berlin' }, arrives: { local: arrives, zone: 'Europe/Berlin' } });
const OUT = [
  seg('s1', '411', 'EWR', 'FRA', '2026-09-12T17:55', '2026-09-13T07:25'),
  seg('s2', '1166', 'FRA', 'LIS', '2026-09-13T09:20', '2026-09-13T11:15'),
];
const BACK = seg('s3', '1167', 'LIS', 'EWR', '2026-09-20T12:00', '2026-09-20T20:00');

const item = (parsed: Partial<ParsedInbox> = {}): InboxItem => ({
  id: 'msg-1', source: 'email', vendor: 'Lufthansa', subject: 'Your trip', from: 'x@lh.com', received_ago: 'now', status: 'parsed',
  parsed: { type: 'flight', title: 'EWR to LIS', dates: '12 Sep', cost: 918, confirmation: 'K8WQ3Z', segments: OUT, ...parsed },
});
const read = (parsed?: Partial<ParsedInbox>) => readBookings(item(parsed), TRIP, PEOPLE, airports);

describe('readBookings', () => {
  it('makes one booking of a flight with a connection', () => {
    expect(read()).toEqual([{
      id: 'bk-msg-1', category: 'flight', title: 'Newark to Lisbon', vendor: 'Lufthansa', status: 'done', source: 'email',
      cost: 918, confirmation: 'K8WQ3Z', travel_date: '2026-09-12', segments: OUT, travelers: undefined,
    }]);
  });

  it('makes the way back a booking of its own, and counts the cost once', () => {
    const [out, back, ...rest] = read({ segments: [...OUT, BACK] });
    expect(rest).toEqual([]);
    expect([out.segments, back.segments]).toEqual([OUT, [BACK]]);
    expect(back).toMatchObject({ id: 'bk-msg-1-2', title: 'Lisbon to Newark', cost: 0, confirmation: 'K8WQ3Z', travel_date: '2026-09-20' });
  });

  it('is for the travelers named on the ticket, and for everyone when none can be matched', () => {
    expect(read({ passengers: ['EMERSON/AVERYMR'] })[0].travelers).toEqual(['a']);
    expect(read({ passengers: ['EMERSON/AVERY', 'RILEY'] })[0].travelers).toBeUndefined();
    expect(read({ passengers: ['SOMEONE/ELSE'] })[0].travelers).toBeUndefined();
  });

  it('keeps a flight whose segments were not read, with the title and the dates it was given', () => {
    const [flight] = read({ segments: undefined, confirmation: null });
    expect(flight).toMatchObject({ id: 'bk-msg-1', title: 'EWR to LIS', status: 'todo', notes: '12 Sep' });
    expect(flight.segments).toBeUndefined();
  });

  it('leaves the day empty when a segment has none', () => {
    const undated = { ...OUT[0], departs: { local: '', zone: null } };
    expect(read({ segments: [undated] })[0].travel_date).toBeUndefined();
  });

  it('keeps the dates of a hotel as a note, because they are words', () => {
    expect(read({ type: 'lodging', title: 'Riad', dates: 'Oct 22 – 26', segments: undefined })).toMatchObject([{ category: 'lodging', title: 'Riad', notes: 'Oct 22 – 26', cost: 918 }]);
  });

  it('makes nothing of an email that could not be read', () => {
    expect(readBookings({ ...item(), parsed: null }, TRIP, PEOPLE, airports)).toEqual([]);
  });

  it('uses the sender’s name only when there is one', () => {
    expect(readBookings({ ...item(), vendor: '' }, TRIP, PEOPLE, null)[0]).toMatchObject({ vendor: undefined, title: 'EWR to LIS' });
  });
});

describe('costIn', () => {
  it('takes a cost in the trip’s currency, or one whose currency the email did not give', () => {
    expect(costIn({ cost: 84 }, 'USD')).toBe(84);
    expect(costIn({ cost: 84, currency: 'USD' }, 'USD')).toBe(84);
  });

  it('never files euros as dollars', () => {
    expect(costIn({ cost: 84, currency: 'EUR' }, 'USD')).toBe(0);
    expect(read({ cost: 84, currency: 'EUR' })[0].cost).toBe(0);
  });
});

describe('matchNames', () => {
  const match = (names: string[], ids = ['a', 'r', 'z'], people = PEOPLE) => matchNames(names, ids, people);

  it.each(['EMERSON/AVERY', 'Avery Emerson', 'Ms. Avery J Emerson', 'EMERSON/AVERYMRS'])('matches %s', (name) => {
    expect(match([name])).toEqual({ matched: ['a'], unmatched: [] });
  });

  it('ignores accents', () => {
    expect(match(['DIAZ/ZOE'])).toEqual({ matched: ['z'], unmatched: [] });
  });

  it('lists a name that is nobody on the trip, and never drops it', () => {
    expect(match(['EMERSON/BLAKE', 'DIAZ/ZOE'], ['a', 'r'])).toEqual({ matched: [], unmatched: ['EMERSON/BLAKE', 'DIAZ/ZOE'] });
  });

  it('takes the fuller match, and none when two people match equally', () => {
    const people = [person('1', 'Avery'), person('2', 'Avery Emerson'), person('3', 'Emerson')];
    expect(match(['EMERSON/AVERY'], ['1', '2', '3'], people).matched).toEqual(['2']);
    expect(match(['EMERSON/AVERY'], ['1', '3'], people)).toEqual({ matched: [], unmatched: ['EMERSON/AVERY'] });
  });

  it('counts a person once, and never matches a traveler with no name', () => {
    expect(match(['RILEY', 'Riley'])).toEqual({ matched: ['r'], unmatched: [] });
    expect(match(['RILEY'], ['n'], [person('n', ' ')]).matched).toEqual([]);
  });
});

describe('a flight that is already on the trip', () => {
  const booked = (over: Partial<Booking> = {}): Booking => ({ ...read()[0], id: 'bk-old', ...over });
  const idsIn = (bookings: Booking[], parsed?: Partial<ParsedInbox>) => [...matchesIn(read(parsed), bookings)].map(([id, b]) => [id, b.id]);

  it('matches the same flight number on the same day, whatever the code', () => {
    expect(idsIn([booked({ confirmation: undefined })])).toEqual([['bk-msg-1', 'bk-old']]);
  });

  it('matches the same code and route when the airline moved the flight', () => {
    const moved = [seg('x', '999', 'EWR', 'LIS', '2026-09-14T17:55', '2026-09-15T07:25')];
    expect(idsIn([booked({ segments: moved, confirmation: ' k8wq3z ' })])).toEqual([['bk-msg-1', 'bk-old']]);
    expect(idsIn([booked({ segments: moved, confirmation: 'OTHER' })])).toEqual([]);
  });

  it('does not take the way back for the way out, though the code is the same', () => {
    expect(idsIn([booked({ segments: [BACK] })])).toEqual([]);
    expect(idsIn([booked({ id: 'back', segments: [BACK] }), booked()], { segments: [...OUT, BACK] })).toEqual([['bk-msg-1', 'bk-old'], ['bk-msg-1-2', 'back']]);
  });

  it('matches a booking with no segments by its code, and by its day when it has one', () => {
    expect(idsIn([booked({ segments: undefined, travel_date: undefined })])).toHaveLength(1);
    expect(idsIn([booked({ segments: undefined })])).toHaveLength(1);
    expect(idsIn([booked({ segments: undefined, travel_date: '2026-09-20' })])).toEqual([]);
    expect(idsIn([booked({ segments: undefined, confirmation: undefined })])).toEqual([]);
  });

  it('matches a flight number that is not known with nothing', () => {
    const unnumbered = OUT.map((s) => ({ ...s, number: undefined }));
    expect(idsIn([booked({ segments: unnumbered, confirmation: undefined })], { segments: unnumbered })).toEqual([]);
  });

  it('matches a flight whose day is not known by its code and route alone', () => {
    const undated = OUT.map((s) => ({ ...s, departs: undefined }));
    expect(idsIn([booked({ segments: undated })])).toHaveLength(1);
    expect(idsIn([booked({ segments: undated, confirmation: undefined })])).toEqual([]);
  });

  it('matches nothing of another kind, and not what this email itself filed', () => {
    expect(idsIn([booked({ category: 'transport' }), booked({ id: 'bk-msg-1' })])).toEqual([]);
  });

  it('gives each booking on the trip to one flight at most', () => {
    expect(idsIn([booked({ segments: undefined, travel_date: undefined })], { segments: [...OUT, BACK] })).toEqual([['bk-msg-1', 'bk-old']]);
  });

  it('replaces the match in place: what the email says wins, and what it does not say is kept', () => {
    const old = booked({ status: 'done', notes: 'Seats 12A, 12B', cost: 500, vendor: 'Old', travelers: ['a'] });
    const fresh = read({ segments: [...OUT, BACK], confirmation: null, cost: 0 });
    const [out, back] = replaceMatches(fresh, matchesIn(fresh, [old]), true);
    expect(out).toMatchObject({ id: 'bk-old', status: 'done', notes: 'Seats 12A, 12B', cost: 500, vendor: 'Lufthansa', confirmation: 'K8WQ3Z', segments: OUT });
    expect(out.travelers).toBeUndefined();
    // An email that names nobody says nothing about who was on the flight.
    expect(replaceMatches(fresh, matchesIn(fresh, [old]), false)[0].travelers).toEqual(old.travelers);
    expect(replaceMatches(fresh, new Map(), false)).toEqual(fresh);
    expect(back).toEqual(fresh[1]);
    const unsigned = fresh.map((b) => ({ ...b, vendor: undefined }));
    expect(replaceMatches(unsigned, matchesIn(unsigned, [old]), true)[0].vendor).toBe('Old');
  });

  it('takes the new costs as they are when the email gives one, so a return is not counted twice', () => {
    const fresh = read({ segments: [...OUT, BACK] });
    const old = [booked({ cost: 400 }), booked({ id: 'back', segments: [BACK], cost: 500, status: 'pending' })];
    expect(replaceMatches(fresh, matchesIn(fresh, old), true).map((b) => [b.id, b.cost, b.status])).toEqual([['bk-old', 918, 'done'], ['back', 0, 'done']]);
  });
});
