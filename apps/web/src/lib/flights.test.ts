import { describe, expect, it } from 'vitest';
import { buildIndex } from './airports';
import { cityOf, connectionBetween, flightMinutes, flightState, formatDuration } from './flights';
import type { Segment } from './types';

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
