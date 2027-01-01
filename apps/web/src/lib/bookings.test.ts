import { describe, expect, it } from 'vitest';
import { travelersOn } from './bookings';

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
