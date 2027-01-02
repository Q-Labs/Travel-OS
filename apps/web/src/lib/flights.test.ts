import { describe, expect, it } from 'vitest';
import { buildIndex } from './airports';
import { cityOf, connectionBetween, flightMinutes, flightState, formatDuration, groupByLeg } from './flights';
import type { Booking, Segment } from './types';

const at = (local: string, zone: string | null = 'Europe/Lisbon') => ({ local, zone });
const seg = (over: Partial<Segment> = {}): Segment => ({
  id: 'sg-1', from: 'EWR', to: 'LIS',
  departs: at('2026-09-12T18:35', 'America/New_York'), arrives: at('2026-09-13T06:25'),
  ...over,
});

describe('formatDuration', () => {
  it('reads in hours and minutes, leaving out a part that is zero', () => {
    expect(formatDuration(470)).toBe('7 h 50 min');
    expect(formatDuration(120)).toBe('2 h');
    expect(formatDuration(45)).toBe('45 min');
  });
});

describe('flightMinutes', () => {
  it('counts the real time in the air across zones', () => {
    expect(flightMinutes(seg())).toBe(6 * 60 + 50);
  });

  it('is exact on the night the clocks change', () => {
    // New York moves its clocks forward at 2 am on 8 March 2026.
    expect(flightMinutes(seg({ departs: at('2026-03-07T22:00', 'America/New_York'), arrives: at('2026-03-08T10:00') }))).toBe(7 * 60);
  });

  it('is not known when a time or a zone is missing, or the arrival is not after the departure', () => {
    expect(flightMinutes(seg({ departs: undefined }))).toBeNull();
    expect(flightMinutes(seg({ arrives: at('2026-09-13') }))).toBeNull();
    expect(flightMinutes(seg({ arrives: at('2026-09-13T06:25', null) }))).toBeNull();
    expect(flightMinutes(seg({ arrives: at('2026-09-12T06:25') }))).toBeNull();
  });
});

describe('connectionBetween', () => {
  const next = (local: string) => seg({ id: 'sg-2', from: 'LIS', to: 'OPO', departs: at(local) });

  it('is short under 90 minutes, and not at 90', () => {
    expect(connectionBetween(seg(), next('2026-09-13T07:54'))).toEqual({ kind: 'short', minutes: 89 });
    expect(connectionBetween(seg(), next('2026-09-13T07:55'))).toEqual({ kind: 'normal', minutes: 90 });
  });

  it('is a stay, not a connection, from 24 hours', () => {
    expect(connectionBetween(seg(), next('2026-09-14T06:24'))).toEqual({ kind: 'normal', minutes: 1439 });
    expect(connectionBetween(seg(), next('2026-09-14T06:25'))).toEqual({ kind: 'stay', minutes: 1440 });
  });

  it('is unknown when a time is missing or the next flight leaves before this one lands', () => {
    expect(connectionBetween(seg({ arrives: undefined }), next('2026-09-13T08:00'))).toEqual({ kind: 'unknown' });
    expect(connectionBetween(seg(), next('2026-09-13T05:00'))).toEqual({ kind: 'unknown' });
  });
});

describe('flightState', () => {
  it('says whether a flight has every time, lacks one, or has no segments', () => {
    expect(flightState({ segments: [seg()] })).toBe('complete');
    expect(flightState({ segments: [seg(), seg({ departs: at('2026-09-13') })] })).toBe('time-unknown');
    expect(flightState({ segments: [seg({ arrives: undefined })] })).toBe('time-unknown');
    expect(flightState({ segments: [] })).toBe('no-segments');
    expect(flightState({})).toBe('no-segments');
  });
});

describe('cityOf', () => {
  const index = buildIndex([['LIS', 'Humberto Delgado', 'Lisbon', 'PT', 0, 38.7, -9.1]], ['Europe/Lisbon']);

  it('names the city, or the code while the list is loading or does not have it', () => {
    expect(cityOf('LIS', index)).toBe('Lisbon');
    expect(cityOf('QQQ', index)).toBe('QQQ');
    expect(cityOf('LIS', null)).toBe('LIS');
  });
});

describe('groupByLeg', () => {
  const index = buildIndex([
    ['LIS', 'Humberto Delgado', 'Lisbon', 'PT', 0, 38.7, -9.1], ['OPO', 'Porto', 'Porto', 'PT', 0, 41.2, -8.6],
  ], ['Europe/Lisbon']);
  const trip = { start_date: '2026-09-12', end_date: '2026-09-21' };
  const flight = (id: string, over: Partial<Booking>): Booking => ({ id, category: 'flight', title: id, status: 'done', cost: 0, ...over });
  const on = (id: string, local: string, from: string, to: string) => flight(id, { segments: [seg({ from, to, departs: at(local), arrives: undefined })] });
  const legs = (flights: Booking[], dates: Parameters<typeof groupByLeg>[1] = trip) => groupByLeg(flights, dates, index).map((leg) => [leg.title, leg.date, leg.flights.map((f) => f.id)]);

  it('groups flights into getting there, each leg between, and getting home, in date order', () => {
    expect(legs([
      on('home', '2026-09-21T12:10', 'LIS', 'EWR'),
      on('porto', '2026-09-16', 'LIS', 'OPO'),
      on('later', '2026-09-12T18:55', 'IAD', 'LIS'),
      on('sooner', '2026-09-12T17:55', 'EWR', 'LIS'),
    ])).toEqual([
      ['Getting there', '2026-09-12', ['sooner', 'later']],
      ['Lisbon to Porto', '2026-09-16', ['porto']],
      ['Getting home', '2026-09-21', ['home']],
    ]);
  });

  it('gives no date to a leg whose flights leave on different days', () => {
    expect(legs([on('a', '2026-09-11T18:00', 'EWR', 'LIS'), on('b', '2026-09-12T18:00', 'IAD', 'LIS')])).toEqual([['Getting there', null, ['a', 'b']]]);
  });

  it('uses the booking’s date when there are no segments, and puts a flight with no date last', () => {
    expect(legs([flight('no date', {}), flight('mid', { travel_date: '2026-09-15' }), flight('mid 2', { travel_date: '2026-09-15' }), flight('out', { travel_date: '2026-09-12' }), flight('no date 2', {})])).toEqual([
      ['Getting there', '2026-09-12', ['out']],
      ['During the trip', '2026-09-15', ['mid', 'mid 2']],
      ['Date not known', null, ['no date', 'no date 2']],
    ]);
  });

  it('goes by the moment a flight leaves, not by its local day, and puts one with no time last that day', () => {
    const fromNewYork = flight('nyc', { segments: [{ id: 's', from: 'JFK', to: 'LIS', departs: { local: '2026-09-15T23:00', zone: 'America/New_York' } }] });
    const untimed = flight('untimed', { segments: [{ id: 'u', from: 'LIS', to: 'OPO', departs: { local: '2026-09-16', zone: 'Europe/Lisbon' } }] });
    const ids = groupByLeg([fromNewYork, untimed, on('lisbon', '2026-09-16T00:30', 'LIS', 'OPO')], trip, null).flatMap((leg) => leg.flights.map((f) => f.id));
    expect(ids).toEqual(['lisbon', 'untimed', 'nyc']);
  });

  it('tells the way there from the way home on a one-day trip', () => {
    const day = { start_date: '2026-09-12', end_date: '2026-09-12' };
    expect(legs([on('back', '2026-09-12T20:00', 'OPO', 'LIS'), on('out', '2026-09-12T08:00', 'LIS', 'OPO')], day)).toEqual([
      ['Getting there', '2026-09-12', ['out']],
      ['Getting home', '2026-09-12', ['back']],
    ]);
  });

  it('does not guess a direction on a one-day trip when the airports are not known', () => {
    const day = { start_date: '2026-09-12', end_date: '2026-09-12' };
    expect(legs([flight('a', { travel_date: '2026-09-12' }), flight('b', { travel_date: '2026-09-12' })], day)).toEqual([['During the trip', '2026-09-12', ['a', 'b']]]);
  });

  it('still goes by the date for a flight the day before or after a one-day trip', () => {
    const day = { start_date: '2026-09-12', end_date: '2026-09-12' };
    expect(legs([flight('a', { travel_date: '2026-09-11' }), flight('b', { travel_date: '2026-09-13' })], day)).toEqual([
      ['Getting there', '2026-09-11', ['a']],
      ['Getting home', '2026-09-13', ['b']],
    ]);
  });

  it('keeps a flight on its way home when the way there is filtered out', () => {
    const day = { start_date: '2026-09-12', end_date: '2026-09-12' };
    const flights = [on('out', '2026-09-12T08:00', 'LIS', 'OPO'), on('back', '2026-09-12T20:00', 'OPO', 'LIS')];
    expect(groupByLeg(flights, day, null, (f) => f.id === 'back').map((leg) => leg.title)).toEqual(['Getting home']);
  });

  it('names legs by route when the trip has no dates yet', () => {
    expect(legs([on('porto', '2026-09-16T10:00', 'LIS', 'OPO')], { start_date: null, end_date: null })).toEqual([['Lisbon to Porto', '2026-09-16', ['porto']]]);
  });
});
