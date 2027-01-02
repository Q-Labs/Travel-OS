import { describe, expect, it } from 'vitest';
import { arrivalsOf, transferFor } from './arrivals';
import type { Booking, Segment } from './types';

const at = (local: string, zone: string | null = 'Europe/Lisbon') => ({ local, zone });
let made = 0;
const seg = (from: string, to: string, departs: string, arrives: string, over: Partial<Segment> = {}): Segment => {
  made += 1;
  return { id: `sg-${made}`, number: '1', from, to, departs: at(departs), arrives: at(arrives), ...over };
};
const flight = (id: string, travelers: string[] | undefined, ...segments: Segment[]): Booking => ({
  id, category: 'flight', title: id, status: 'done', cost: 0, travelers, segments,
});
const trip = ['t1', 't2', 't3'];
const day = '2026-09-13';
const early = flight('early', ['t1'], seg('EWR', 'LIS', '2026-09-12T23:00', `${day}T06:25`));
const late = flight('late', ['t2'], seg('YYZ', 'FRA', '2026-09-12T20:00', `${day}T03:00`), seg('FRA', 'LIS', `${day}T05:00`, `${day}T07:10`));
const noon = flight('noon', ['t3'], seg('LHR', 'LIS', `${day}T09:00`, `${day}T11:50`));

describe('arrivalsOf (#81)', () => {
  it('lists landings at an airport in order, and groups the ones within 90 minutes of the last', () => {
    const { points, untimed } = arrivalsOf([noon, late, early], trip);
    expect(untimed).toEqual([]);
    expect(points).toHaveLength(1);
    expect(points[0]).toMatchObject({ airport: 'LIS', date: day });
    expect(points[0].windows.map((w) => w.landings.map((l) => l.flight.id))).toEqual([['early', 'late'], ['noon']]);
    expect(points[0].windows[0]).toMatchObject({ spanMinutes: 45, gapMinutes: null, travelers: ['t1', 't2'] });
    expect(points[0].windows[1]).toMatchObject({ spanMinutes: 0, gapMinutes: 280 });
  });

  it('says where a landing came from and through', () => {
    const [landing] = arrivalsOf([late], trip).points[0].windows[0].landings;
    expect(landing).toMatchObject({ from: 'YYZ', via: ['FRA'], travelers: ['t2'] });
    expect(landing.arrives.to).toBe('LIS');
  });

  it('counts exactly 90 minutes as together, and one more as not', () => {
    const then = (time: string) => flight(time, ['t2'], seg('OPO', 'LIS', `${day}T05:00`, `${day}T${time}`));
    expect(arrivalsOf([early, then('07:55')], trip).points[0].windows).toHaveLength(1);
    expect(arrivalsOf([early, then('07:56')], trip).points[0].windows).toHaveLength(2);
  });

  it('keeps airports apart, and two visits to one airport, in the order of the trip', () => {
    const out = flight('out', undefined, seg('LIS', 'OPO', '2026-09-15T09:00', '2026-09-15T10:00'));
    const back = flight('back', undefined, seg('OPO', 'LIS', '2026-09-17T09:00', '2026-09-17T10:00'));
    const { points } = arrivalsOf([back, out, early], trip);
    expect(points.map((p) => [p.airport, p.date])).toEqual([['LIS', day], ['OPO', '2026-09-15'], ['LIS', '2026-09-17']]);
    expect(new Set(points.map((p) => p.key)).size).toBe(3);
  });

  it('counts each way of a booking with a stay in the middle as its own landing', () => {
    const both = flight('both', undefined, ...early.segments!, seg('LIS', 'EWR', '2026-09-21T13:00', '2026-09-21T21:00'));
    expect(arrivalsOf([both], trip).points.map((p) => p.airport)).toEqual(['LIS', 'EWR']);
  });

  it('still counts both ways when the way back has a day and no time, and keeps a next-day connection one journey', () => {
    const back = (departs?: string, arrives?: string) => seg('LIS', 'EWR', '', '', { departs: departs ? at(departs) : undefined, arrives: arrives ? at(arrives) : undefined });
    const week = arrivalsOf([flight('week', undefined, ...early.segments!, back('2026-09-21'))], trip);
    expect(week.points.map((p) => p.airport)).toEqual(['LIS']);
    expect(week.untimed.map((b) => b.id)).toEqual(['week']);
    expect(arrivalsOf([flight('next day', undefined, ...early.segments!, back('2026-09-14', '2026-09-14T15:00'))], trip).points.map((p) => p.airport)).toEqual(['EWR']);
    expect(arrivalsOf([flight('no day', undefined, ...early.segments!, back(undefined, '2026-09-21T15:00'))], trip).points.map((p) => p.airport)).toEqual(['EWR']);
  });

  it('names a traveler once in a window, and everyone for a flight that names nobody', () => {
    const again = flight('again', undefined, seg('OPO', 'LIS', `${day}T05:00`, `${day}T06:30`));
    expect(arrivalsOf([early, again], trip).points[0].windows[0].travelers).toEqual(['t1', 't2', 't3']);
  });

  it('places no flight whose landing time or zone is not known, and says which', () => {
    const dayOnly = flight('day only', undefined, seg('LIS', 'OPO', day, day));
    const noZone = flight('no zone', undefined, seg('LIS', 'ZZQ', `${day}T09:00`, `${day}T10:00`, { arrives: at(`${day}T10:00`, null) }));
    const bare = flight('bare', undefined);
    const hotel: Booking = { ...bare, id: 'hotel', category: 'lodging' };
    const { points, untimed } = arrivalsOf([dayOnly, noZone, bare, { ...bare, id: 'older', segments: undefined }, hotel], trip);
    expect(points).toEqual([]);
    expect(untimed.map((b) => b.id)).toEqual(['day only', 'no zone', 'bare', 'older']);
  });
});

describe('transferFor (#81)', () => {
  const [window] = arrivalsOf([early, late], trip).points[0].windows;
  const van = (over: Partial<Booking>): Booking => ({ id: 'van', category: 'transport', title: 'Airport van', status: 'done', cost: 0, travel_date: day, ...over });

  it('is the transport booked for that day for someone in the window', () => {
    expect(transferFor(window, [early, van({})], trip)?.title).toBe('Airport van');
    expect(transferFor(window, [van({ travelers: ['t3'] })], trip)).toBeNull();
    expect(transferFor(window, [van({ travel_date: '2026-09-14' })], trip)).toBeNull();
    expect(transferFor(window, [van({ travel_date: undefined })], trip)).toBeNull();
  });

  it('is the one that is booked before one still to do', () => {
    expect(transferFor(window, [van({ id: 'idea', status: 'todo' }), van({})], trip)?.id).toBe('van');
    expect(transferFor(window, [van({ id: 'idea', status: 'todo' })], trip)?.id).toBe('idea');
  });

  it('goes by its start when it has one, and never one that leaves before the first landing', () => {
    expect(transferFor(window, [van({ travel_date: undefined, start: at(`${day}T07:45`) })], trip)).not.toBeNull();
    expect(transferFor(window, [van({ start: at(`${day}T05:00`) })], trip)).toBeNull();
  });
});
