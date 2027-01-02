import { describe, expect, it } from 'vitest';
import { buildCalendar } from './ical';
import type { Booking, Segment, Trip, TripDetail } from './types';

const NOW = new Date('2026-04-20T09:30:00Z');

function makeTrip(overrides: Partial<Trip> = {}): Trip {
  return {
    id: 'tr-lisbon', destination: 'Lisbon', region: 'Estremadura', country: 'Portugal',
    stage: 'booked', categories: ['couple'],
    start_date: '2026-09-12', end_date: '2026-09-20', date_approx: null,
    budget_total: 6800, budget_currency: 'USD',
    travelers: ['t1'], cover: { hue: 30, label: 'azulejo' }, notes: '', nights: 8,
    ...overrides,
  };
}

function makeDetail(overrides: Partial<TripDetail> = {}): TripDetail {
  return { itinerary: [], bookings: [], budget_breakdown: [], packing: [], documents: [], ...overrides };
}

function lines(ics: string): string[] {
  return ics.split('\r\n');
}

/** The feed for one trip with these bookings. */
function feed(bookings: Booking[]): string {
  return buildCalendar([makeTrip()], { 'tr-lisbon': makeDetail({ bookings }) }, { now: NOW });
}

describe('buildCalendar', () => {
  it('emits a valid calendar envelope', () => {
    const ics = buildCalendar([], {}, { now: NOW });
    const l = lines(ics);
    expect(l[0]).toBe('BEGIN:VCALENDAR');
    expect(l).toContain('VERSION:2.0');
    expect(l).toContain('CALSCALE:GREGORIAN');
    expect(l).toContain('METHOD:PUBLISH');
    // The document ends with a CRLF, so the final split element is empty.
    expect(l[l.length - 1]).toBe('');
    expect(l[l.length - 2]).toBe('END:VCALENDAR');
  });

  it('uses CRLF line endings throughout', () => {
    const ics = buildCalendar([makeTrip()], {}, { now: NOW });
    expect(ics.split('\n').every((line) => line === '' || line.endsWith('\r'))).toBe(true);
  });

  it('writes an all-day event spanning the trip, with an exclusive DTEND', () => {
    const ics = buildCalendar([makeTrip()], {}, { now: NOW });
    const l = lines(ics);
    expect(l).toContain('UID:trip-tr-lisbon@travel-os');
    expect(l).toContain('DTSTART;VALUE=DATE:20260912');
    // DTEND is exclusive in RFC 5545, so a trip ending the 20th ends on the 21st.
    expect(l).toContain('DTEND;VALUE=DATE:20260921');
    expect(l).toContain('SUMMARY:Lisbon');
    expect(l).toContain('DTSTAMP:20260420T093000Z');
  });

  it('rolls the exclusive DTEND over a month boundary', () => {
    const ics = buildCalendar(
      [makeTrip({ start_date: '2026-09-28', end_date: '2026-09-30' })], {}, { now: NOW },
    );
    expect(lines(ics)).toContain('DTEND;VALUE=DATE:20261001');
  });

  it('skips trips with no dates', () => {
    const ics = buildCalendar(
      [makeTrip({ start_date: null, end_date: null, date_approx: 'Spring 2027' })], {}, { now: NOW },
    );
    expect(ics).not.toContain('BEGIN:VEVENT');
  });

  it('skips trips missing just an end date', () => {
    const ics = buildCalendar([makeTrip({ end_date: null })], {}, { now: NOW });
    expect(ics).not.toContain('BEGIN:VEVENT');
  });

  it('skips archived trips', () => {
    const ics = buildCalendar([makeTrip({ stage: 'archived' })], {}, { now: NOW });
    expect(ics).not.toContain('BEGIN:VEVENT');
  });

  it('writes an event per dated booking', () => {
    const details = {
      'tr-lisbon': makeDetail({
        bookings: [
          { id: 'bk-1', category: 'flight', title: 'TAP 204 EWR→LIS', vendor: 'TAP', status: 'done', cost: 1240, travel_date: '2026-09-12' },
          { id: 'bk-2', category: 'lodging', title: 'No dates yet', status: 'todo', cost: 0 },
        ],
      }),
    };
    const l = lines(buildCalendar([makeTrip()], details, { now: NOW }));
    // The UID is the booking's own id, not its position in the array.
    expect(l.filter((x) => x.startsWith('UID:booking-'))).toEqual(['UID:booking-tr-lisbon-bk-1@travel-os']);
    expect(l).toContain('DTSTART;VALUE=DATE:20260912');
    expect(l.some((x) => x.startsWith('SUMMARY:TAP 204'))).toBe(true);
  });

  it('keeps booking UIDs stable across rebuilds', () => {
    const details = {
      'tr-lisbon': makeDetail({
        bookings: [{ id: 'bk-1', category: 'flight', title: 'A', status: 'done', cost: 1, travel_date: '2026-09-12' }],
      }),
    };
    const first = buildCalendar([makeTrip()], details, { now: NOW });
    const second = buildCalendar([makeTrip()], details, { now: new Date('2026-05-01T00:00:00Z') });
    const uids = (ics: string) => lines(ics).filter((x) => x.startsWith('UID:'));
    expect(uids(first)).toEqual(uids(second));
  });

  it('escapes special characters in text fields', () => {
    const ics = buildCalendar(
      [makeTrip({ destination: 'Lisbon; Porto, Faro\\Sintra', notes: 'line one\nline two' })],
      {}, { now: NOW },
    );
    expect(ics).toContain('SUMMARY:Lisbon\\; Porto\\, Faro\\\\Sintra');
    expect(ics).toContain('DESCRIPTION:line one\\nline two');
  });

  it('omits DESCRIPTION when there are no notes', () => {
    const ics = buildCalendar([makeTrip({ notes: '' })], {}, { now: NOW });
    expect(ics).not.toContain('DESCRIPTION:');
  });

  it('includes the vendor in a booking description', () => {
    const details = {
      'tr-lisbon': makeDetail({
        bookings: [{ id: 'bk-1', category: 'flight', title: 'TAP 204', vendor: 'TAP', status: 'done', cost: 1, travel_date: '2026-09-12', confirmation: 'XY7Z' }],
      }),
    };
    const ics = buildCalendar([makeTrip()], details, { now: NOW });
    expect(ics).toContain('TAP');
    expect(ics).toContain('XY7Z');
  });

  it('omits a booking description when there is nothing to say', () => {
    const details = {
      'tr-lisbon': makeDetail({
        bookings: [{ id: 'bk-1', category: 'flight', title: 'Bare', status: 'done', cost: 0, travel_date: '2026-09-12' }],
      }),
    };
    const ics = buildCalendar([makeTrip({ notes: '' })], details, { now: NOW });
    expect(ics).not.toContain('DESCRIPTION:');
  });

  it('folds lines longer than 75 octets with a leading space', () => {
    const ics = buildCalendar([makeTrip({ destination: 'A'.repeat(200) })], {}, { now: NOW });
    const encoder = new TextEncoder();
    for (const line of lines(ics)) {
      expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
    }
    expect(lines(ics).some((line) => line.startsWith(' '))).toBe(true);
  });

  it('folds without splitting a multi-byte character', () => {
    const ics = buildCalendar([makeTrip({ destination: '京'.repeat(80) })], {}, { now: NOW });
    expect(ics).toContain('京');
    const encoder = new TextEncoder();
    for (const line of lines(ics)) {
      expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
    }
  });

  it('handles a trip whose detail row is missing', () => {
    const ics = buildCalendar([makeTrip()], {}, { now: NOW });
    expect(ics).toContain('UID:trip-tr-lisbon@travel-os');
  });
});

describe('codex review findings', () => {
  it('still emits dated bookings when the trip itself has no date range', () => {
    const trip = makeTrip({ start_date: null, end_date: null });
    const ics = buildCalendar([trip], {
      [trip.id]: makeDetail({
        bookings: [
          { id: 'bk-1', category: 'flight', title: 'TAP EWR-LIS', status: 'done', cost: 1240, travel_date: '2026-09-12' },
        ],
      }),
    }, { now: NOW });
    // The trip span cannot be placed, but the flight has its own date.
    expect(ics).not.toContain('UID:trip-');
    expect(ics).toContain('SUMMARY:TAP EWR-LIS');
  });

  it('keeps every event id when bookings are reordered, removed or given a new confirmation code', () => {
    const riad: Booking = { id: 'bk-1', category: 'lodging', title: 'Riad', status: 'done', cost: 1, travel_date: '2026-09-13', confirmation: 'AAA111' };
    const dinner: Booking = { id: 'bk-2', category: 'dining', title: 'Dinner', status: 'done', cost: 2, travel_date: '2026-09-12' };
    const uids = (bookings: Booking[]) => lines(feed(bookings)).filter((l) => l.startsWith('UID:booking-'));
    expect(uids([riad, dinner])).toEqual(['UID:booking-tr-lisbon-bk-1@travel-os', 'UID:booking-tr-lisbon-bk-2@travel-os']);
    expect(uids([dinner, { ...riad, confirmation: 'NEW222' }])).toEqual(uids([riad, dinner]).reverse());
  });
});

describe('flights at their real times (#85)', () => {
  const out: Segment = {
    id: 'sg-1', carrier: 'TP', number: '202', from: 'EWR', to: 'LIS',
    departs: { local: '2026-09-12T18:35', zone: 'America/New_York' },
    arrives: { local: '2026-09-13T06:25', zone: 'Europe/Lisbon' },
  };
  const flight = (segments: Segment[], more: Partial<Booking> = {}): Booking => ({
    id: 'bk-1', category: 'flight', title: 'EWR → LIS', vendor: 'TAP', confirmation: 'XY7Z', status: 'done', cost: 1, travel_date: '2026-09-12', segments, ...more,
  });
  /** The lines of each booking event in a feed, without the trip's own. */
  const events = (ics: string) =>
    ics.replace(/\r\n /g, '').split('BEGIN:VEVENT\r\n').slice(1).map((e) => e.split('END:VEVENT')[0]!.trim().split('\r\n')).filter((e) => !e[0]!.startsWith('UID:trip-'));
  /** One zone's definition in a feed. */
  const zone = (ics: string, name: string) => ics.split('BEGIN:VTIMEZONE\r\n').find((z) => z.startsWith(`TZID:${name}\r\n`))!.split('END:VTIMEZONE')[0]!.trim().split('\r\n');

  it('writes a timed event per segment, in the local time and zone of each airport', () => {
    expect(events(feed([flight([out])]))).toEqual([[
      'UID:segment-tr-lisbon-bk-1-sg-1@travel-os',
      'DTSTAMP:20260420T093000Z',
      'DTSTART;TZID=America/New_York:20260912T183500',
      'DTEND;TZID=Europe/Lisbon:20260913T062500',
      'SUMMARY:TP 202 EWR → LIS',
      'DESCRIPTION:TAP · XY7Z',
    ]]);
  });

  it('describes each zone it names once, with the clock changes of the year flown', () => {
    const ics = feed([flight([out, { ...out, id: 'sg-2' }])]);
    expect(ics.match(/^TZID:.*$/gm)!.map((l) => l.trim())).toEqual(['TZID:America/New_York', 'TZID:Europe/Lisbon']);
    expect(zone(ics, 'America/New_York')).toEqual([
      'TZID:America/New_York',
      'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:-0500', 'TZOFFSETTO:-0500', 'END:STANDARD',
      'BEGIN:DAYLIGHT', 'DTSTART:20260308T020000', 'TZOFFSETFROM:-0500', 'TZOFFSETTO:-0400', 'END:DAYLIGHT',
      'BEGIN:STANDARD', 'DTSTART:20261101T020000', 'TZOFFSETFROM:-0400', 'TZOFFSETTO:-0500', 'END:STANDARD',
    ]);
    expect(zone(ics, 'Europe/Lisbon')).toContain('DTSTART:20260329T010000');
    // The definitions come before the events that name them.
    expect(ics.indexOf('BEGIN:VTIMEZONE')).toBeLessThan(ics.indexOf('BEGIN:VEVENT'));
  });

  it('describes zones that never change, sit on a half hour, or start the year on summer time', () => {
    const ics = feed([flight([
      { ...out, from: 'DEL', departs: { local: '2026-01-10T10:00', zone: 'Asia/Kolkata' }, to: 'SYD', arrives: { local: '2026-01-11T09:00', zone: 'Australia/Sydney' } },
    ])]);
    expect(zone(ics, 'Asia/Kolkata')).toEqual(['TZID:Asia/Kolkata', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0530', 'TZOFFSETTO:+0530', 'END:STANDARD']);
    expect(zone(ics, 'Australia/Sydney').filter((l) => /^BEGIN|TO:/.test(l))).toEqual([
      'BEGIN:DAYLIGHT', 'TZOFFSETTO:+1100', 'BEGIN:STANDARD', 'TZOFFSETTO:+1000', 'BEGIN:DAYLIGHT', 'TZOFFSETTO:+1100',
    ]);
  });

  it('describes every year flown in, in order', () => {
    const later = { ...out, id: 'sg-2', departs: { local: '2027-07-01T10:00', zone: 'America/New_York' }, arrives: { local: '2027-07-01T22:00', zone: 'Europe/Lisbon' } };
    expect(zone(feed([flight([later, out])]), 'America/New_York').filter((l) => l.startsWith('DTSTART'))).toEqual([
      'DTSTART:19700101T000000', 'DTSTART:20260308T020000', 'DTSTART:20261101T020000', 'DTSTART:20270314T020000', 'DTSTART:20271107T020000',
    ]);
  });

  it('keeps a segment with a time or zone missing as an all-day event that says what is known', () => {
    const ics = feed([flight([
      { ...out, id: 'sg-1', arrives: undefined },
      { ...out, id: 'sg-2', number: undefined, carrier: undefined, departs: { local: '2026-09-14', zone: null }, arrives: { local: '2026-09-14T09:10', zone: 'Europe/Lisbon' } },
      { ...out, id: 'sg-3', departs: undefined, arrives: undefined },
    ])]);
    expect(events(ics).map((e) => e.slice(2))).toEqual([
      ['DTSTART;VALUE=DATE:20260912', 'DTEND;VALUE=DATE:20260913', 'SUMMARY:TP 202 EWR → LIS', 'DESCRIPTION:Departs 18:35\\, arrival time not known · TAP · XY7Z'],
      ['DTSTART;VALUE=DATE:20260914', 'DTEND;VALUE=DATE:20260915', 'SUMMARY:EWR → LIS', 'DESCRIPTION:Departure time not known\\, arrives 09:10 · TAP · XY7Z'],
      // Nothing known of its own: the booking's day.
      ['DTSTART;VALUE=DATE:20260912', 'DTEND;VALUE=DATE:20260913', 'SUMMARY:TP 202 EWR → LIS', 'DESCRIPTION:Time not known · TAP · XY7Z'],
    ]);
    expect(ics).not.toContain('VTIMEZONE');
  });

  it('leaves out a segment with no day at all, and keeps a flight with no segments as it was', () => {
    expect(events(feed([flight([{ ...out, departs: undefined, arrives: undefined }], { travel_date: undefined })]))).toEqual([]);
    expect(events(feed([flight([])]))[0]!.slice(2, 5)).toEqual(['DTSTART;VALUE=DATE:20260912', 'DTEND;VALUE=DATE:20260913', 'SUMMARY:EWR → LIS']);
  });

  it('does not write an event that ends before it starts', () => {
    const [only] = events(feed([flight([{ ...out, arrives: { local: '2026-09-12T18:00', zone: 'America/New_York' } }])]));
    expect(only).toContain('DTSTART;VALUE=DATE:20260912');
    expect(only![only!.length - 1]).toBe('DESCRIPTION:Departs 18:35\\, arrives 18:00 · TAP · XY7Z');
  });

  it('keeps segment ids when the bookings and segments are reordered', () => {
    const uids = (bookings: Booking[]) => events(feed(bookings)).map((e) => e[0]).sort();
    const back = { ...out, id: 'sg-2' };
    const other = flight([out], { id: 'bk-2' });
    expect(uids([flight([out, back]), other])).toEqual(uids([other, flight([back, out])]));
    expect(new Set(uids([flight([out, back]), other])).size).toBe(3);
  });
});
