import { describe, expect, it } from 'vitest';
import { TRAVELERS } from './data';
import { travelersInWords, travelersOn } from './bookings';

describe('travelersOn', () => {
  const trip = ['t1', 't2', 't3', 't4', 't5'];

  it('is the travelers the booking names', () => {
    expect(travelersOn({ travelers: ['t2', 't5'] }, trip)).toEqual(['t2', 't5']);
  });

  it('is everyone on the trip when it names nobody, as every booking saved before this did', () => {
    expect(travelersOn({}, trip)).toEqual(trip);
    expect(travelersOn({ travelers: [] }, trip)).toEqual(trip);
  });
});

describe('travelersInWords', () => {
  const words = (ids: string[], trip: string[]) => travelersInWords(ids, trip, TRAVELERS);

  it('is Everyone only for exactly the people on the trip', () => {
    expect(words(['t2', 't1'], ['t1', 't2'])).toBe('Everyone');
    expect(words(['t1'], ['t1', 't2'])).toBe('Quincy');
    expect(words(['t1', 't2', 't5'], ['t1', 't2'])).toBe('Quincy, Maren, Dev');
    expect(words(['t1'], [])).toBe('Quincy');
    expect(words([], [])).toBe('Everyone');
  });

  it('names the traveler of a trip for one', () => {
    expect(words(['t1'], ['t1'])).toBe('Quincy');
  });
});
