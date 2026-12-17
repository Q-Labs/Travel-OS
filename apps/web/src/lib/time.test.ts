import { describe, expect, it } from 'vitest';
import {
  NOT_KNOWN,
  deviceClock,
  dayOffset,
  describeTime,
  formatClock,
  toInstant,
  zoneLabel,
  type ScheduledTime,
} from './time';

const lisbon = (local: string): ScheduledTime => ({ local, zone: 'Europe/Lisbon' });
const newYork = (local: string): ScheduledTime => ({ local, zone: 'America/New_York' });
const HOUR = 3_600_000;

describe('formatClock', () => {
  it('writes a 24-hour time as 18:35, padded', () => {
    expect(formatClock('18:35', '24h')).toBe('18:35');
    expect(formatClock('08:05', '24h')).toBe('08:05');
    expect(formatClock('00:00', '24h')).toBe('00:00');
  });

  it('writes a 12-hour time as 6:35 PM, with AM or PM kept to the time by a no-break space', () => {
    expect(formatClock('18:35', '12h')).toBe('6:35\u00A0PM');
    expect(formatClock('08:05', '12h')).toBe('8:05\u00A0AM');
  });

  it('reads midnight as 12 AM and noon as 12 PM', () => {
    expect(formatClock('00:00', '12h')).toBe('12:00\u00A0AM');
    expect(formatClock('12:00', '12h')).toBe('12:00\u00A0PM');
    expect(formatClock('00:30', '12h')).toBe('12:30\u00A0AM');
  });
});

describe('deviceClock', () => {
  it('follows the device locale: 12-hour in the US, 24-hour in most of the world', () => {
    expect(deviceClock('en-US')).toBe('12h');
    expect(deviceClock('en-GB')).toBe('24h');
    expect(deviceClock('de-DE')).toBe('24h');
    expect(deviceClock('ja-JP')).toBe('24h');
  });

  it('reads the browser own locale when none is given', () => {
    expect(['12h', '24h']).toContain(deviceClock());
  });
});

describe('toInstant', () => {
  it('turns the ticket time into the moment it is, using the zone rules of that day', () => {
    // Lisbon is on UTC in winter and UTC+1 in summer.
    expect(toInstant(lisbon('2027-03-14T18:35'))).toBe(Date.UTC(2027, 2, 14, 18, 35));
    expect(toInstant(lisbon('2027-07-01T18:35'))).toBe(Date.UTC(2027, 6, 1, 17, 35));
  });

  it('is exact across a daylight-saving change', () => {
    // New York springs forward on 14 March 2027: noon to noon is 23 hours.
    const before = toInstant(newYork('2027-03-13T12:00'))!;
    const after = toInstant(newYork('2027-03-14T12:00'))!;
    expect(after - before).toBe(23 * HOUR);
    // and falls back on 7 November 2027: noon to noon is 25 hours.
    const a = toInstant(newYork('2027-11-06T12:00'))!;
    const b = toInstant(newYork('2027-11-07T12:00'))!;
    expect(b - a).toBe(25 * HOUR);
  });

  it('orders a flight that leaves Lisbon before one that leaves New York at the same wall time', () => {
    const l = toInstant(lisbon('2027-06-10T12:00'))!;
    const n = toInstant(newYork('2027-06-10T12:00'))!;
    expect(l).toBeLessThan(n);
  });

  it('is unknown when the time, the zone or the zone name is missing or wrong', () => {
    expect(toInstant(null)).toBeNull();
    expect(toInstant(undefined)).toBeNull();
    expect(toInstant({ local: '', zone: 'Europe/Lisbon' })).toBeNull();
    expect(toInstant({ local: '2027-03-14T18:35', zone: null })).toBeNull();
    expect(toInstant({ local: '2027-03-14T18:35', zone: 'Mars/Olympus' })).toBeNull();
    expect(toInstant({ local: 'tomorrow evening', zone: 'Europe/Lisbon' })).toBeNull();
  });
});

describe('zoneLabel', () => {
  it('names the zone as it is on that day', () => {
    expect(zoneLabel(lisbon('2027-01-15T10:00'))).toBe('GMT');
    expect(zoneLabel(lisbon('2027-07-15T10:00'))).toBe('GMT+1');
    expect(zoneLabel(newYork('2027-07-15T10:00'))).toBe('EDT');
    expect(zoneLabel(newYork('2027-01-15T10:00'))).toBe('EST');
  });

  it('is empty when the zone is not known', () => {
    expect(zoneLabel({ local: '2027-01-15T10:00', zone: null })).toBeNull();
    expect(zoneLabel({ local: '2027-01-15T10:00', zone: 'Mars/Olympus' })).toBeNull();
    expect(zoneLabel(null)).toBeNull();
  });
});

describe('dayOffset', () => {
  it('counts local calendar days from one time to another, without converting zones', () => {
    expect(dayOffset(lisbon('2027-03-14T22:10'), newYork('2027-03-14T23:50'))).toBe(0);
    expect(dayOffset(lisbon('2027-03-14T22:10'), newYork('2027-03-15T05:50'))).toBe(1);
    expect(dayOffset(lisbon('2027-03-14T22:10'), lisbon('2027-03-16T01:00'))).toBe(2);
    expect(dayOffset(lisbon('2027-03-14T22:10'), lisbon('2027-03-13T01:00'))).toBe(-1);
  });

  it('is zero when either time is not known, so nothing is marked on a guess', () => {
    expect(dayOffset(null, lisbon('2027-03-15T05:50'))).toBe(0);
    expect(dayOffset(lisbon('2027-03-14T22:10'), null)).toBe(0);
    expect(dayOffset(lisbon('2027-03-14T22:10'), { local: '', zone: null })).toBe(0);
  });

  it('counts across a month and a year', () => {
    expect(dayOffset(lisbon('2027-12-31T23:00'), lisbon('2028-01-01T06:00'))).toBe(1);
    expect(dayOffset(lisbon('2027-02-28T23:00'), lisbon('2027-03-01T06:00'))).toBe(1);
  });
});

describe('describeTime', () => {
  it('shows the airport time in the 24-hour form with its zone', () => {
    const d = describeTime(lisbon('2027-03-14T18:35'), { clock: '24h' });
    expect(d).toMatchObject({ known: true, text: '18:35', zone: 'GMT', dayMark: null });
    expect(d.label).toBe('18:35 GMT');
  });

  it('shows the same time in the 12-hour form', () => {
    const d = describeTime(lisbon('2027-03-14T18:35'), { clock: '12h' });
    expect(d.text).toBe('6:35\u00A0PM');
    expect(d.label).toBe('6:35\u00A0PM GMT');
  });

  it('is the airport time, not the time where the traveler is', () => {
    // The Lisbon wall time stays the same whatever zone the device is in.
    expect(describeTime(lisbon('2027-07-01T09:00'), { clock: '24h' }).text).toBe('09:00');
    expect(describeTime(lisbon('2027-07-01T09:00'), { clock: '24h' }).zone).toBe('GMT+1');
  });

  it('marks a time on a later local day with +1, and a screen reader hears "next day"', () => {
    const departs = lisbon('2027-03-14T22:10');
    const d = describeTime(newYork('2027-03-15T05:50'), { clock: '24h', after: departs });
    expect(d.dayMark).toBe('+1');
    expect(d.dayLabel).toBe('next day');
    expect(d.label).toBe('05:50 EDT, next day');
  });

  it('marks two days later and a day earlier', () => {
    const departs = lisbon('2027-03-14T22:10');
    const two = describeTime(lisbon('2027-03-16T01:00'), { clock: '24h', after: departs });
    expect(two).toMatchObject({ dayMark: '+2', dayLabel: '2 days later' });
    const earlier = describeTime(lisbon('2027-03-13T01:00'), { clock: '24h', after: departs });
    expect(earlier).toMatchObject({ dayMark: '\u22121', dayLabel: 'previous day' });
    const minus2 = describeTime(lisbon('2027-03-12T01:00'), { clock: '24h', after: departs });
    expect(minus2).toMatchObject({ dayMark: '\u22122', dayLabel: '2 days earlier' });
  });

  it('marks nothing on the same local day', () => {
    const d = describeTime(newYork('2027-03-14T23:50'), { clock: '24h', after: lisbon('2027-03-14T22:10') });
    expect(d.dayMark).toBeNull();
    expect(d.dayLabel).toBeNull();
  });

  it('says "Time not known" for a time that is not known, never blank and never a guess', () => {
    for (const unknown of [null, undefined, { local: '', zone: 'Europe/Lisbon' }]) {
      const d = describeTime(unknown, { clock: '24h' });
      expect(d).toMatchObject({ known: false, text: NOT_KNOWN, zone: null, dayMark: null, label: NOT_KNOWN });
    }
    expect(NOT_KNOWN).toBe('Time not known');
  });

  it('shows a time whose zone is not known without a zone label', () => {
    const d = describeTime({ local: '2027-03-14T18:35', zone: null }, { clock: '24h' });
    expect(d).toMatchObject({ known: true, text: '18:35', zone: null });
    expect(d.label).toBe('18:35');
  });

  it('follows the device setting when no clock is passed', () => {
    const d = describeTime(lisbon('2027-03-14T18:35'));
    expect([ '18:35', '6:35\u00A0PM' ]).toContain(d.text);
  });
});
