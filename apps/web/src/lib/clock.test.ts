import { describe, expect, it } from 'vitest';
import { DEMO_TODAY, isoDate, startOfDay } from './clock';
import { daysBetween } from './utils';

describe('startOfDay', () => {
  it('is local midnight of the calendar day the moment falls on', () => {
    const late = new Date(2026, 11, 31, 23, 59, 30);
    expect(startOfDay(late)).toEqual(new Date(2026, 11, 31));
  });

  it('keeps the day when the moment is already midnight', () => {
    expect(startOfDay(new Date(2027, 0, 1))).toEqual(new Date(2027, 0, 1));
  });

  it('counts whole days to a stored trip date, whatever the hour', () => {
    const morning = startOfDay(new Date(2026, 5, 1, 6, 5));
    const night = startOfDay(new Date(2026, 5, 1, 22, 45));
    expect(daysBetween(morning, '2026-06-11')).toBe(10);
    expect(daysBetween(night, '2026-06-11')).toBe(10);
  });

  it('defaults to the device clock', () => {
    const before = startOfDay(new Date());
    const got = startOfDay();
    const after = startOfDay(new Date());
    expect(got.getTime()).toBeGreaterThanOrEqual(before.getTime());
    expect(got.getTime()).toBeLessThanOrEqual(after.getTime());
  });
});

describe('isoDate', () => {
  it('writes the local calendar day, not the UTC one', () => {
    expect(isoDate(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(isoDate(new Date(2026, 11, 31, 23, 30))).toBe('2026-12-31');
  });
});

describe('DEMO_TODAY', () => {
  it('is the day the sample trips were written around: 20 April 2026', () => {
    expect(isoDate(DEMO_TODAY)).toBe('2026-04-20');
  });
});
