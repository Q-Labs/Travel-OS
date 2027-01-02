import { describe, expect, it } from 'vitest';
import { buildIndex } from './airports';
import { addConnection, addReturn, draftFlight, draftProblems, flightsFromDraft, removeSegment, type FlightDraft, type SegmentDraft } from './flightDraft';
import type { Booking } from './types';

const airports = buildIndex([
  ['EWR', 'Newark', 'Newark', 'US', 0, 40.7, -74.2], ['FRA', 'Frankfurt', 'Frankfurt', 'DE', 1, 50, 8.5], ['LIS', 'Humberto Delgado', 'Lisbon', 'PT', 2, 38.7, -9.1],
  ['AKL', 'Auckland', 'Auckland', 'NZ', 3, -37, 174.8], ['HNL', 'Honolulu', 'Honolulu', 'US', 4, 21.3, -157.9],
], ['America/New_York', 'Europe/Berlin', 'Europe/Lisbon', 'Pacific/Auckland', 'Pacific/Honolulu']);

/** A draft with its first segment filled in. */
const filled = (over: Partial<SegmentDraft> = {}, draft: FlightDraft = draftFlight()): FlightDraft => {
  const [out] = draft.flights;
  return { ...draft, flights: [{ ...out, segments: [{
    ...out.segments[0], number: 'TP 202', from: 'EWR', to: 'LIS',
    departDate: '2026-09-12', departTime: '18:35', arriveDate: '2026-09-13', arriveTime: '06:25', ...over,
  }] }] };
};
const messages = (draft: FlightDraft) => draftProblems(draft, airports, 'USD').map((p) => p.message);
const save = (draft: FlightDraft, editing?: Booking) => flightsFromDraft(draft, airports, 'USD', editing && [editing]);

describe('a new flight', () => {
  it('becomes one booking, named by its cities, with local times and zones', () => {
    const draft = { ...filled(), airline: ' TAP ', confirmation: ' K7M2QX ', cost: '1,420.50' };
    const [flight, ...rest] = save(draft);
    expect(rest).toEqual([]);
    expect(flight).toEqual({
      id: draft.flights[0].bookingId, category: 'flight', title: 'Newark to Lisbon', vendor: 'TAP', status: 'done', cost: 1420.5,
      confirmation: 'K7M2QX', travel_date: '2026-09-12', source: 'manual',
      segments: [{
        id: draft.flights[0].segments[0].id, carrier: 'TP', number: '202', from: 'EWR', to: 'LIS',
        departs: { local: '2026-09-12T18:35', zone: 'America/New_York' }, arrives: { local: '2026-09-13T06:25', zone: 'Europe/Lisbon' },
      }],
    });
  });

  it('is still to book without a confirmation code, and leaves out what was not typed', () => {
    const [flight] = save(filled({ departDate: '', departTime: '', arriveTime: '' }));
    expect(flight).toMatchObject({ status: 'todo', cost: 0, travel_date: undefined, vendor: undefined, confirmation: undefined });
    expect(flight.segments![0].departs).toEqual({ local: '', zone: 'America/New_York' });
    expect(flight.segments![0].arrives).toEqual({ local: '2026-09-13', zone: 'Europe/Lisbon' });
  });

  it('keeps an airport that is not in the list, with no zone', () => {
    const draft = filled({ to: 'xqp' });
    expect(messages(draft)).toEqual([]);
    const [flight] = save(draft);
    expect(flight.title).toBe('Newark to XQP');
    expect(flight.segments![0]).toMatchObject({ to: 'XQP', arrives: { local: '2026-09-13T06:25', zone: null } });
  });

  it('reads the number with or without its airline', () => {
    const number = (typed: string) => { const { carrier, number: n } = save(filled({ number: typed }))[0].segments![0]; return [carrier, n]; };
    expect(number('lh471')).toEqual(['LH', '471']);
    expect(number('U2 8023')).toEqual(['U2', '8023']);
    expect(number('1952')).toEqual([undefined, '1952']);
  });
});

describe('connections and the return', () => {
  it('starts a connection where the last segment landed, on that day', () => {
    const { segments } = addConnection(filled({ to: 'FRA' })).flights[0];
    expect(segments[1]).toMatchObject({ from: 'FRA', to: '', departDate: '2026-09-13', departTime: '', number: '' });
    expect(segments[1].id).not.toBe(segments[0].id);
  });

  it('makes the return its own booking, back to where the first flight began, with the cost counted once', () => {
    const draft = addReturn({ ...filled(), cost: '900', confirmation: 'ABC' });
    expect(draft.flights[1].segments[0]).toMatchObject({ from: 'LIS', to: 'EWR', departDate: '' });
    draft.flights[1].segments[0].number = 'TP 203';
    const [out, back] = save(draft);
    expect(out).toMatchObject({ title: 'Newark to Lisbon', cost: 900 });
    expect(back).toMatchObject({ title: 'Lisbon to Newark', cost: 0, confirmation: 'ABC', status: 'done' });
    expect(back.id).not.toBe(out.id);
  });

  it('adds a connection to the return once there is one', () => {
    const draft = addConnection(addReturn(filled()));
    expect(draft.flights.map((f) => f.segments.length)).toEqual([1, 2]);
  });

  it('removes a segment, and the return with its last one', () => {
    const draft = addReturn(addConnection(filled()));
    const [out, back] = draft.flights;
    expect(removeSegment(draft, out.segments[1].id).flights.map((f) => f.segments.length)).toEqual([1, 1]);
    expect(removeSegment(draft, back.segments[0].id).flights).toHaveLength(1);
  });
});

describe('editing a flight', () => {
  const booking = { ...save({ ...filled(), cost: '918', confirmation: '6QZ', airline: 'TAP' })[0], travelers: ['t5'], notes: 'Seat 4A' };

  it('comes back unchanged when nothing is edited', () => {
    expect(save(draftFlight(booking, 'USD'), booking)).toEqual([booking]);
  });

  it('opens every flight an email held, and keeps what the form does not show on each (#84)', () => {
    const trip = [booking, { ...booking, id: 'bk-back', cost: 0, source: 'email' as const, travelers: ['t2'] }];
    const draft = draftFlight(trip, 'USD');
    expect(draft.flights.map((f) => f.bookingId)).toEqual([booking.id, 'bk-back']);
    expect(flightsFromDraft(draft, airports, 'USD', trip)).toEqual(trip);
  });

  it('follows the route in its title, unless the title is the traveler’s own', () => {
    const toFrankfurt = (b: Booking) => save(filled({ to: 'FRA' }, draftFlight(b, 'USD')), b)[0].title;
    expect(toFrankfurt(booking)).toBe('Newark to Frankfurt');
    expect(toFrankfurt({ ...booking, title: 'Red-eye' })).toBe('Red-eye');
  });

  it('fills in a flight that had no segments, starting from its date', () => {
    const bare: Booking = { id: 'bk-1', category: 'flight', title: 'Porto hop', status: 'pending', cost: 0, travel_date: '2026-09-16' };
    const draft = draftFlight(bare, 'USD');
    expect(draft).toMatchObject({ airline: '', confirmation: '', cost: '' });
    expect(draft.flights[0].segments).toMatchObject([{ number: '', departDate: '2026-09-16' }]);
    expect(draftFlight({ ...bare, travel_date: undefined }).flights[0].segments).toMatchObject([{ departDate: '' }]);
    expect(save(filled({}, draft), bare)[0]).toMatchObject({ id: 'bk-1', title: 'Porto hop', status: 'pending' });
  });

  it('reads a segment that lacks a number or times', () => {
    const gaps: Booking = { ...booking, segments: [{ id: 'sg-1', number: '202', from: 'EWR', to: 'LIS' }] };
    expect(draftFlight(gaps, 'USD').flights[0].segments).toEqual([
      { id: 'sg-1', number: '202', from: 'EWR', to: 'LIS', departDate: '', departTime: '', arriveDate: '', arriveTime: '' },
    ]);
  });
});

describe('draftProblems', () => {
  it('is empty for a flight that can be saved, times known or not', () => {
    expect(messages(filled())).toEqual([]);
    expect(messages(filled({ departDate: '', departTime: '', arriveDate: '', arriveTime: '' }))).toEqual([]);
  });

  it('names each field that needs fixing', () => {
    const draft = { ...filled({ number: '', from: 'Newark', to: '' }), cost: 'lots' };
    const id = draft.flights[0].segments[0].id;
    expect(draftProblems(draft, airports, 'USD')).toEqual([
      { field: `${id}-number`, message: 'Enter the flight number, for example LH 471.' },
      { field: `${id}-from`, message: 'Pick an airport, or enter its 3-letter code.' },
      { field: `${id}-to`, message: 'Pick an airport, or enter its 3-letter code.' },
      { field: 'flight-cost', message: 'Enter the cost as a number, such as 918.' },
    ]);
  });

  it('wants a date for a time', () => {
    expect(messages(filled({ departDate: '', arriveDate: '' }))).toEqual(['Enter the date for this time.', 'Enter the date for this time.']);
  });

  const early = 'Arrival is before departure. Check the dates and times.';
  it('finds an arrival before its departure, by the real time in each zone', () => {
    expect(messages(filled({ arriveDate: '2026-09-12', arriveTime: '06:10' }))).toEqual([early]);
    // Auckland to Honolulu lands the day before it leaves, by the calendar.
    expect(messages(filled({ from: 'AKL', to: 'HNL', departDate: '2026-09-12', departTime: '23:00', arriveDate: '2026-09-12', arriveTime: '09:30' }))).toEqual([]);
  });

  it('compares days when a time or zone is missing, allowing for the date line', () => {
    expect(messages(filled({ arriveTime: '', arriveDate: '2026-09-10' }))).toEqual([early]);
    expect(messages(filled({ arriveTime: '', arriveDate: '2026-09-11' }))).toEqual([]);
  });

  it('finds a connection that leaves before the last flight lands', () => {
    const draft = addConnection(filled({ to: 'FRA' }));
    Object.assign(draft.flights[0].segments[1], { number: '1', to: 'LIS', departTime: '05:00' });
    expect(messages(draft)).toEqual(['This leaves before the flight before it lands. Check the dates and times.']);
  });

  it('finds a return that leaves before the way out lands', () => {
    const draft = addReturn(filled());
    Object.assign(draft.flights[1].segments[0], { number: '203', departDate: '2026-09-11' });
    expect(messages(draft)).toEqual(['This leaves before the flight before it lands. Check the dates and times.']);
    draft.flights[1].segments[0].departDate = '2026-09-21';
    expect(messages(draft)).toEqual([]);
  });

  it('allows no day of grace at one airport, where no date line is crossed', () => {
    const draft = addConnection(filled({ to: 'FRA', arriveTime: '' }));
    const [landed, next] = draft.flights[0].segments;
    Object.assign(next, { number: '1', from: ' fra', to: 'LIS', departDate: '2026-09-12' });
    landed.arriveDate = '2026-09-13';
    expect(messages(draft)).toEqual(['This leaves before the flight before it lands. Check the dates and times.']);
    next.from = 'MUC'; // another airport: the day may differ
    expect(messages(draft)).toEqual([]);
  });
});
