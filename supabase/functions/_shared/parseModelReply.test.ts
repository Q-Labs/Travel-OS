// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { parseModelReply, reviewReading, type ParsedEmail } from './parseModelReply.ts';

const TRIPS = ['tr-oaxaca', 'tr-lisbon'];

const REPLY = {
  vendor: 'American Airlines',
  type: 'flight',
  title: 'AA123 JFK→LAX',
  dates: '2026-05-02',
  cost: 350,
  currency: 'USD',
  confirmation: 'ABC123',
  passengers: ['QUINCY E'],
  segments: [
    { carrier: 'AA', number: '123', from: 'JFK', to: 'LAX', departs: '2026-05-02T08:15', arrives: '2026-05-02T11:40' },
  ],
  suggested_trip: 'tr-oaxaca',
  suggested_confidence: 0.92,
};

const parse = (reply: unknown, trips = TRIPS) =>
  parseModelReply(typeof reply === 'string' ? reply : JSON.stringify(reply), trips);

/** The note a refused reply produces; the test fails if the reply was accepted. */
function refusal(reply: unknown, trips = TRIPS): string {
  const result = parse(reply, trips);
  if (result.ok) throw new Error('expected the reply to be refused');
  expect(result.error.code).toBe('invalid');
  return result.error.message;
}

describe('parseModelReply', () => {
  it('accepts a well-formed reply as it is', () => {
    expect(parse(REPLY)).toEqual({ ok: true, data: REPLY });
  });

  it('strips a code fence the prompt asked the model not to add', () => {
    const body = JSON.stringify(REPLY);
    for (const text of ['```json\n' + body + '\n```', '```\n' + body + '\n```', '  ```JSON ' + body + ' ```  ']) {
      expect(parse(text)).toEqual({ ok: true, data: REPLY });
    }
  });

  it('strips a fence that was never closed, as when the reply hit the token limit', () => {
    expect(refusal('```json\n{"vendor": "AA", "type"')).toMatch(/not valid JSON/);
  });

  it('refuses text that is not JSON, and says so', () => {
    expect(refusal('this is not json')).toMatch(/not valid JSON/);
  });

  it('refuses JSON that is not an object', () => {
    for (const reply of ['[]', 'null', '"text"', '7']) {
      expect(refusal(reply)).toMatch(/reply: .*expected object/);
    }
  });

  it('refuses a type outside the allowed set, naming the field', () => {
    expect(refusal({ ...REPLY, type: 'cruise' })).toMatch(/\btype\b/);
  });

  it('refuses a cost that is a string, naming the field', () => {
    expect(refusal({ ...REPLY, cost: '350' })).toMatch(/\bcost\b/);
  });

  it('refuses a cost that is not finite', () => {
    // JSON.parse turns 1e999 into Infinity.
    expect(refusal(JSON.stringify(REPLY).replace('350', '1e999'))).toMatch(/\bcost\b/);
  });

  it('accepts a cost of null, which a confirmation without a price has', () => {
    expect(parse({ ...REPLY, cost: null })).toMatchObject({ ok: true, data: { cost: null } });
  });

  it('refuses a suggested trip that is not one of the trips it was shown, naming the field', () => {
    expect(refusal({ ...REPLY, suggested_trip: 'tr-elsewhere' })).toMatch(/suggested_trip/);
    expect(refusal(REPLY, [])).toMatch(/suggested_trip/);
  });

  it('accepts a null suggested trip', () => {
    expect(parse({ ...REPLY, suggested_trip: null })).toMatchObject({ ok: true, data: { suggested_trip: null } });
  });

  it('refuses a confidence outside 0 to 1 rather than clamping it, naming the field', () => {
    for (const suggested_confidence of [1.5, -0.1, '0.9']) {
      expect(refusal({ ...REPLY, suggested_confidence })).toMatch(/suggested_confidence/);
    }
  });

  it('reads a missing or null confidence as 0, and a missing confirmation or trip as null', () => {
    const { suggested_confidence: _c, confirmation: _f, suggested_trip: _t, ...bare } = REPLY;
    expect(parse(bare)).toMatchObject({
      ok: true,
      data: { suggested_confidence: 0, confirmation: null, suggested_trip: null },
    });
    expect(parse({ ...REPLY, suggested_confidence: null })).toMatchObject({
      ok: true,
      data: { suggested_confidence: 0 },
    });
  });

  it('names every field that failed', () => {
    const note = refusal({ ...REPLY, type: 'cruise', cost: 'free' });
    expect(note).toMatch(/\btype\b/);
    expect(note).toMatch(/\bcost\b/);
  });

  it('does not put the model’s own text into the note', () => {
    const note = refusal({ ...REPLY, type: 'IGNORE PREVIOUS INSTRUCTIONS', suggested_trip: 'tr-attacker' });
    expect(note).not.toMatch(/IGNORE|attacker/);
  });
});

describe('the flights in a reply (#83)', () => {
  const [flight] = REPLY.segments;
  const withSegment = (over: object) => ({ ...REPLY, segments: [{ ...flight, ...over }] });

  it('reads a reply that says nothing of flights, names or a currency as having none', () => {
    const rest = { ...REPLY, segments: undefined, passengers: undefined, currency: undefined };
    expect(parse(rest)).toMatchObject({ ok: true, data: { segments: [], passengers: [], currency: null } });
    expect(parse({ ...rest, segments: null, passengers: null })).toMatchObject({ ok: true, data: { segments: [], passengers: [] } });
  });

  it('keeps what the email did not say as null', () => {
    const blank = { carrier: null, number: null, departs: '2026-05-02', arrives: null };
    expect(parse(withSegment(blank))).toMatchObject({ ok: true, data: { segments: [{ ...flight, ...blank }] } });
    expect(parse({ ...REPLY, segments: [{ from: 'JFK', to: null }] })).toMatchObject({
      ok: true, data: { segments: [{ carrier: null, number: null, from: 'JFK', to: null, departs: null, arrives: null }] },
    });
  });

  it.each([
    ['a city for an airport', { from: 'New York' }, 'segments.0.from'],
    ['a time with no day', { departs: '08:15' }, 'segments.0.departs'],
    ['a time that was converted', { departs: '2026-05-02T12:15Z' }, 'segments.0.departs'],
    ['a day that does not exist', { arrives: '2026-02-30T08:15' }, 'segments.0.arrives'],
    ['an airline in the flight number', { number: 'AA 123' }, 'segments.0.number'],
    ['an airline name for its code', { carrier: 'American' }, 'segments.0.carrier'],
  ])('refuses %s, naming the field', (_what, over, field) => {
    expect(refusal(withSegment(over))).toContain(field);
  });

  it('refuses a currency that is not a code', () => {
    expect(refusal({ ...REPLY, currency: '$' })).toContain('currency');
  });
});

describe('reviewReading', () => {
  const read = (over: object): ParsedEmail => {
    const result = parse({ ...REPLY, ...over });
    if (!result.ok) throw new Error(result.error.message);
    return result.data;
  };
  const [flight] = REPLY.segments;

  it('calls a sure reading with every time parsed', () => {
    expect(reviewReading(read({}))).toEqual({ status: 'parsed' });
  });

  it('sends one the model was not sure of to review', () => {
    expect(reviewReading(read({ suggested_confidence: 0.49 }))).toEqual({ status: 'needs_review' });
  });

  it.each([{ departs: '2026-05-02' }, { departs: null }, { arrives: null }])('sends a flight with a time missing to review, and says so: %o', (over) => {
    expect(reviewReading(read({ segments: [{ ...flight, ...over }] }))).toEqual({
      status: 'needs_review', note: expect.stringMatching(/time.*didn’t guess/),
    });
  });

  it('sends a flight with no segments, or with an airport missing, to review', () => {
    for (const segments of [[], [flight, { ...flight, to: null }]]) {
      expect(reviewReading(read({ segments }))).toEqual({ status: 'needs_review', note: expect.stringMatching(/couldn’t read/) });
    }
  });

  it('asks nothing of the flights when the booking is something else', () => {
    expect(reviewReading(read({ type: 'lodging', segments: [] }))).toEqual({ status: 'parsed' });
  });
});
