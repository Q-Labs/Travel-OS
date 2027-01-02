import { describe, expect, it } from 'vitest';
import { INBOX, INSIGHTS, TRAVELERS, TRIPS, TRIP_DETAILS } from './data';
import {
  bookingSchema,
  inboxItemRowSchema,
  inboxItemSchema,
  insightSchema,
  segmentSchema,
  tripDetailSchema,
  tripDocumentSchema,
  tripRowSchema,
  tripSchema,
  travelerSchema,
} from './schemas';

describe('the schemas accept the app’s own fixtures', () => {
  it.each(TRIPS.map((t) => [t.id, t] as const))('trip %s', (_id, trip) => {
    expect(tripSchema.safeParse(trip).success).toBe(true);
  });

  it.each(Object.entries(TRIP_DETAILS))('trip detail %s', (_id, detail) => {
    expect(tripDetailSchema.safeParse(detail).success).toBe(true);
  });

  it('insights, travelers and inbox items', () => {
    for (const i of INSIGHTS) expect(insightSchema.safeParse(i).success).toBe(true);
    for (const t of TRAVELERS) expect(travelerSchema.safeParse(t).success).toBe(true);
    for (const i of INBOX) expect(inboxItemSchema.safeParse(i).success).toBe(true);
  });
});

describe('what the schemas refuse', () => {
  it('a trip with a stage the board does not have', () => {
    expect(tripSchema.safeParse({ ...TRIPS[0], stage: 'someday' }).success).toBe(false);
  });

  it('a booking with no title', () => {
    expect(bookingSchema.safeParse({ id: 'bk-1', category: 'flight', status: 'done', cost: 1 }).success).toBe(false);
  });

  it('a booking with no id, or an empty one: the database gives one to any that is stored without (#76)', () => {
    const [booking] = TRIP_DETAILS['tr-lisbon'].bookings;
    expect(bookingSchema.safeParse({ ...booking, id: undefined }).success).toBe(false);
    expect(bookingSchema.safeParse({ ...booking, id: '' }).success).toBe(false);
  });

  it('a booking whose cost is text', () => {
    expect(bookingSchema.safeParse({ ...TRIP_DETAILS['tr-lisbon'].bookings[0], cost: '120' }).success).toBe(false);
  });

  it('a trip date that is not YYYY-MM-DD', () => {
    expect(tripSchema.safeParse({ ...TRIPS[0], start_date: '12 Sep' }).success).toBe(false);
  });
});

describe('a flight segment (#76)', () => {
  const segment = { id: 'sg-1', carrier: 'TP', number: '202', from: 'EWR', to: 'LIS' };
  const departs = (local: string, zone: string | null = 'America/New_York') => segmentSchema.safeParse({ ...segment, departs: { local, zone } }).success;

  it('takes a time as printed on the ticket, a day with no time yet, or neither', () => {
    expect(departs('2026-09-12T18:35')).toBe(true);
    expect(departs('2026-09-12')).toBe(true);
    expect(departs('')).toBe(true);
    expect(segmentSchema.parse(segment)).toEqual(segment);
  });

  it('takes an airport the list does not know, which has no zone', () => {
    expect(segmentSchema.safeParse({ ...segment, from: 'QQQ' }).success).toBe(true);
    expect(departs('2026-09-12T18:35', null)).toBe(true);
  });

  it('takes a segment whose airline and number are not known yet', () => {
    expect(segmentSchema.safeParse({ id: 'sg-1', from: 'EWR', to: 'LIS' }).success).toBe(true);
  });

  it('refuses a converted time, a time that is not one, an airport that is not a code, and a segment with no id', () => {
    for (const local of ['2026-09-12T18:35Z', '2026-09-12T18:35:00+01:00', '2026-09-12T25:10', '2026-13-12', '6pm']) expect(departs(local), local).toBe(false);
    expect(segmentSchema.safeParse({ ...segment, to: 'Lisbon' }).success).toBe(false);
    expect(segmentSchema.safeParse({ ...segment, id: '' }).success).toBe(false);
  });
});

describe('documents saved before a field existed', () => {
  it('a booking with only its required fields still parses', () => {
    const old = { id: 'bk-1', category: 'flight', title: 'LIS', status: 'done', cost: 100 };
    expect(bookingSchema.parse(old)).toEqual(old);
  });

  it('a travel document with a null or missing expiry parses', () => {
    expect(tripDocumentSchema.safeParse({ type: 'passport', title: 'P', expiry: null }).success).toBe(true);
    expect(tripDocumentSchema.safeParse({ type: 'visa', title: 'V' }).success).toBe(true);
  });

  it('a trip detail with nothing in it parses', () => {
    const detail = { itinerary: [], bookings: [], budget_breakdown: [], packing: [], documents: [] };
    expect(tripDetailSchema.parse(detail)).toEqual(detail);
  });
});

describe('row schemas', () => {
  const tripRow = {
    id: 'tr-1', destination: 'Rome', region: '', country: 'Italy', stage: 'dreaming',
    categories: [], start_date: null, end_date: null, date_approx: null,
    budget_total: 0, budget_currency: 'USD', travelers: [],
    cover_hue: 30, cover_label: 'terra', notes: '', nights: 0,
  };

  it('a trips row becomes a Trip, with the cover columns folded together', () => {
    expect(tripRowSchema.parse(tripRow).cover).toEqual({ hue: 30, label: 'terra' });
  });

  it('null optional columns become absent, not null', () => {
    const trip = tripRowSchema.parse({
      ...tripRow, created_days_ago: null, days_in_stage: null, stage_changed_at: null,
    });
    expect(trip.created_days_ago).toBeUndefined();
    expect(trip.daysInStage).toBeUndefined();
    expect(trip.stage_changed_at).toBeUndefined();
  });

  it('an inbox row with null optional columns and a null vendor reads as an item', () => {
    const item = inboxItemRowSchema.parse({
      id: 'in-1', source: 'email', vendor: null, subject: 'S', from_address: 'a@b.c',
      received_ago: '1h', status: 'parsed', parsed: null,
      suggested_trip: null, suggested_confidence: null, note: null,
    });
    expect(item).toMatchObject({ from: 'a@b.c', vendor: '' });
    expect(item.suggested_trip).toBeUndefined();
    expect(item.suggested_confidence).toBeUndefined();
    expect(item.note).toBeUndefined();
  });

  it('an inbox row keeps the optional columns that have a value', () => {
    const item = inboxItemRowSchema.parse({
      id: 'in-1', source: 'email', vendor: 'AA', subject: 'S', from_address: 'a@b.c',
      received_ago: '1h', status: 'needs_review', parsed: null,
      suggested_trip: 'tr-1', suggested_confidence: 0.8, note: 'check',
    });
    expect(item).toMatchObject({ suggested_trip: 'tr-1', suggested_confidence: 0.8, note: 'check' });
  });
});
