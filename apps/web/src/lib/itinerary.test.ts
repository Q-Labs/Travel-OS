import { describe, expect, it } from 'vitest';
import { changeActivity, dayItems, tripDays } from './itinerary';
import type { Activity, Booking, ItineraryDay, Segment } from './types';

const LIS = 'Europe/Lisbon';
const NYC = 'America/New_York';
const day = '2026-09-13';
const at = (local: string, zone: string | null = LIS) => ({ local, zone });
const seg = (id: string, from: string, to: string, departs?: Segment['departs'], arrives?: Segment['arrives']): Segment => ({ id, number: id, from, to, departs, arrives });
const flight = (id: string, ...segments: Segment[]): Booking => ({ id, category: 'flight', title: id, status: 'done', cost: 0, segments });
const other = (id: string, over: Partial<Booking>): Booking => ({ id, category: 'dining', title: id, status: 'done', cost: 0, ...over });
const plan = (date: string, ...activities: Activity[]): ItineraryDay => ({ day: 1, date, summary: '', activities });
const out = flight('out', seg('202', 'EWR', 'LIS', at('2026-09-12T18:35', NYC), at(`${day}T06:25`)));
const home = flight('home', seg('203', 'LIS', 'EWR', at('2026-09-21T13:05'), at('2026-09-21T16:05', NYC)));

/** What a day lists, in words: the order, then what could not be placed in it. */
const list = (date: string, itinerary: ItineraryDay[], bookings: Booking[]) => {
  const { timed, unplaced } = dayItems(date, itinerary, bookings);
  const words = (items: typeof timed) => items.map((i) => `${i.kind} ${i.activity?.title ?? i.segment?.id ?? i.booking?.title}`);
  return [words(timed), words(unplaced)];
};

describe('dayItems (#82)', () => {
  it('puts flights, timed bookings and activities of two zones in true time order, and what has no time apart', () => {
    const connecting = flight('via FRA', seg('471', 'YYZ', 'FRA', at('2026-09-12T17:55', 'America/Toronto'), at(`${day}T07:25`, 'Europe/Berlin')), seg('1166', 'FRA', 'LIS', at(`${day}T08:20`, 'Europe/Berlin'), at(`${day}T10:25`)));
    const bookings = [other('dinner', { start: at(`${day}T20:00`) }), connecting, out, other('van', { start: at(`${day}T07:45`) })];
    const itinerary = [plan(day, { title: 'pastries' }, { title: 'viewpoint', time: '16:00' }, { title: 'coffee', time: '07:10' })];
    // 07:25 in Frankfurt is 06:25 in Lisbon, and 08:20 is 07:20: both before the 07:45 van.
    expect(list(day, itinerary, bookings)).toEqual([
      ['arrive 471', 'arrive 202', 'activity coffee', 'depart 1166', 'booking van', 'arrive 1166', 'activity viewpoint', 'booking dinner'],
      ['activity pastries'],
    ]);
  });

  it('reads an activity in the zone the trip is in at that time', () => {
    const zone = (date: string, time: string) => dayItems(date, [plan(date, { title: 'a', time })], [out, home]).timed.find((i) => i.kind === 'activity')?.time?.zone;
    expect(zone('2026-09-12', '09:00')).toBe(NYC);
    expect(zone('2026-09-14', '09:00')).toBe(LIS);
    expect(zone('2026-09-21', '09:00')).toBe(LIS);
    // 18:00 in Lisbon is in the air; 18:00 in New York is after landing.
    expect(zone('2026-09-21', '18:00')).toBe(NYC);
    expect(zone('2026-09-22', '09:00')).toBe(NYC);
  });

  it('does not place an activity that has no one reading on a day that changes zone', () => {
    // Noon came twice that day: in Tokyo before leaving, and in Honolulu after landing.
    const pacific = flight('nrt', seg('1', 'NRT', 'HNL', at('2026-09-15T21:00', 'Asia/Tokyo'), at('2026-09-15T09:30', 'Pacific/Honolulu')));
    const { timed, unplaced } = dayItems('2026-09-15', [plan('2026-09-15', { title: 'lunch', time: '12:00' })], [pacific]);
    expect(timed.map((i) => i.kind)).toEqual(['depart', 'arrive']);
    expect(unplaced).toMatchObject([{ kind: 'activity', time: { local: '2026-09-15T12:00', zone: null } }]);
  });

  it('does not place an activity on the day of a flight to another zone whose time is not known, and uses the new zone after it', () => {
    const vague = flight('vague', seg('9', 'EWR', 'LIS', at('2026-09-12', NYC), at(day)));
    const coffee = (date: string) => dayItems(date, [plan(date, { title: 'coffee', time: '09:00' })], [vague]);
    expect(coffee(day).unplaced.map((i) => i.kind)).toEqual(['arrive', 'activity']);
    expect(coffee('2026-09-14').timed[0].time).toEqual(at('2026-09-14T09:00'));
    const noStart = flight('no start', seg('9', 'EWR', 'LIS', undefined, at(`${day}T06:25`)));
    expect(dayItems(day, [plan(day, { title: 'coffee', time: '09:00' })], [noStart]).timed[1].time?.zone).toBe(LIS);
  });

  it('reads an activity at a connection in that airport’s zone, also when the landing there has no time', () => {
    const berlin = (arrives: string) => flight('via FRA', seg('1', 'EWR', 'FRA', at('2026-09-12T18:00', NYC), at(arrives, 'Europe/Berlin')), seg('2', 'FRA', 'LIS', at(`${day}T10:20`, 'Europe/Berlin'), at(`${day}T12:25`)));
    const zones = (arrives: string) => dayItems(day, [plan(day, { title: 'breakfast', time: '08:00' }, { title: 'walk', time: '16:00' })], [berlin(arrives)])
      .timed.filter((i) => i.kind === 'activity').map((i) => i.time?.zone);
    expect(zones(`${day}T07:25`)).toEqual(['Europe/Berlin', LIS]);
    expect(zones(day)).toEqual([LIS]);
  });

  it('does not place an activity while travelers are in different zones, and does once they are together', () => {
    const on = (who: string, b: Booking): Booking => ({ ...b, travelers: [who] });
    const later = on('t2', flight('late', seg('5', 'JFK', 'LIS', at(`${day}T09:00`, NYC), at(`${day}T21:00`))));
    const { timed, unplaced } = dayItems(day, [plan(day, { title: 'coffee', time: '08:00' }, { title: 'drinks', time: '22:00' })], [on('t1', out), later], ['t1', 't2', 't3']);
    expect(unplaced.map((i) => i.activity?.title)).toEqual(['coffee']);
    expect(timed[timed.length - 1]).toMatchObject({ activity: { title: 'drinks' }, time: { zone: LIS } });
  });

  it('never orders a flight by its clock when its zone is not known', () => {
    const lost = flight('lost', seg('7', 'ZZQ', 'ZZX', at(`${day}T09:00`, null)));
    expect(list(day, [plan(day, { title: 'coffee', time: '10:00' })], [lost])).toEqual([['activity coffee'], ['depart 7']]);
  });

  it('goes by the clock when no zone is known, and by the one zone a booking gives', () => {
    const itinerary = [plan(day, { title: 'late', time: '15:00' }, { title: 'early', time: '09:00' }, { title: 'odd', time: 'noon' })];
    expect(list(day, itinerary, [])).toEqual([['activity early', 'activity late'], ['activity odd']]);
    expect(list(day, itinerary, [other('lunch', { start: at(`${day}T12:00`) })])[0]).toEqual(['activity early', 'booking lunch', 'activity late']);
    const twoZones = [other('lunch', { start: at(`${day}T12:00`) }), other('call', { start: at(`${day}T12:00`, NYC) })];
    expect(list(day, itinerary, twoZones)).toEqual([['booking lunch', 'booking call'], ['activity late', 'activity early', 'activity odd']]);
  });

  it('lists a flight or booking with a day and no time once, apart from the order', () => {
    const dayOnly = flight('to porto', seg('1952', 'LIS', 'OPO', at('2026-09-16'), at('2026-09-16')));
    const noZone = flight('unknown airport', seg('5', 'LIS', 'ZZQ', at('2026-09-16T09:00', null)));
    const bare = { ...flight('bare'), travel_date: '2026-09-16' };
    const noDay = { ...flight('no day', seg('6', 'LIS', 'OPO', undefined, at(''))), travel_date: '2026-09-16' };
    const hotel = other('hotel', { travel_date: '2026-09-16' });
    const older = { ...bare, id: 'older', title: 'older', segments: undefined };
    expect(list('2026-09-16', [], [dayOnly, noZone, bare, noDay, hotel, older, other('someday', {})])).toEqual([
      [], ['depart 1952', 'depart 5', 'booking bare', 'booking no day', 'booking hotel', 'booking older'],
    ]);
  });
});

describe('tripDays (#82)', () => {
  const dates = { start_date: '2026-09-12', end_date: '2026-09-14' };

  it('is every day of the trip, numbered from the first', () => {
    expect(tripDays(dates, [], [])).toEqual([{ date: '2026-09-12', number: 1 }, { date: day, number: 2 }, { date: '2026-09-14', number: 3 }]);
  });

  it('adds days outside the trip that have something on them, with no number', () => {
    const early = other('early', { start: at('2026-09-11T10:00') });
    expect(tripDays(dates, [plan('2026-09-15', { title: 'a' })], [early, other('x', { travel_date: day }), other('y', {})]).map((d) => [d.date, d.number])).toEqual([
      ['2026-09-11', null], ['2026-09-12', 1], [day, 2], ['2026-09-14', 3], ['2026-09-15', null],
    ]);
  });

  it('is the days with something on them when the trip has no dates, which may be none', () => {
    const undated = { start_date: null, end_date: null };
    expect(tripDays(undated, [], [])).toEqual([]);
    expect(tripDays(undated, [plan(day)], [out])).toEqual([{ date: '2026-09-12', number: null }, { date: day, number: null }]);
  });
});

describe('changeActivity (#262)', () => {
  const walk = { title: 'Walk', time: '10:00' };
  const swim = { title: 'Swim' };
  const day = (on: string, activities: Activity[], summary = '') => ({ day: 1, date: on, summary, activities });

  it('changes one of them on that day alone, and leaves a second just like it', () => {
    const days = [day('2026-09-13', [walk]), day('2026-09-14', [swim, walk, walk])];
    expect(changeActivity(days, '2026-09-14', { time: '10:00', title: 'Walk' }, swim)).toEqual([days[0], day('2026-09-14', [swim, swim, walk])]);
  });

  it('removes it, and the day too once nothing is left to say about it', () => {
    expect(changeActivity([day('2026-09-14', [walk, swim])], '2026-09-14', walk, null)).toEqual([day('2026-09-14', [swim])]);
    expect(changeActivity([day('2026-09-14', [walk])], '2026-09-14', walk, null)).toEqual([]);
    expect(changeActivity([day('2026-09-14', [walk], 'Beach day')], '2026-09-14', walk, null)).toEqual([day('2026-09-14', [], 'Beach day')]);
  });

  it('is null when it is not there as it was', () => {
    expect(changeActivity([day('2026-09-14', [walk])], '2026-09-14', { ...walk, time: '11:00' }, null)).toBeNull();
    expect(changeActivity([day('2026-09-14', [walk])], '2026-09-15', walk, null)).toBeNull();
  });
});
