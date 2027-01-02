/**
 * A flight while it is being typed (#80): what the form holds, what is wrong
 * with it, and the bookings it becomes. The form keeps text exactly as typed;
 * nothing is changed or dropped until it is saved.
 */
import { normalizeCode, type AirportIndex } from './airports.ts';
import { minorDigits, parseAmount } from './currency.ts';
import { routeOf } from './flights.ts';
import { newId } from './ids.ts';
import { toInstant } from './time.ts';
import type { Booking, Segment } from './types.ts';

/** One segment's fields, as text. Dates are `2026-09-12` and times `18:35`, which is what the browser's own pickers give. */
export type SegmentDraft = {
  id: string;
  number: string;
  from: string;
  to: string;
  departDate: string;
  departTime: string;
  arriveDate: string;
  arriveTime: string;
};

/** The whole form. Each of `flights` becomes one booking: the flight, and a return once it is added. */
export type FlightDraft = {
  airline: string;
  confirmation: string;
  cost: string;
  flights: { bookingId: string; segments: SegmentDraft[] }[];
};

/** Something that stops a save: the id of the field it is about, and what to do. */
export type DraftProblem = { field: string; message: string };

const blankSegment = (over: Partial<SegmentDraft> = {}): SegmentDraft => ({
  id: newId('sg'), number: '', from: '', to: '', departDate: '', departTime: '', arriveDate: '', arriveTime: '', ...over,
});

function draftSegment({ id, carrier, number, from, to, departs, arrives }: Segment): SegmentDraft {
  const [departDate = '', departTime = ''] = departs?.local.split('T') ?? [];
  const [arriveDate = '', arriveTime = ''] = arrives?.local.split('T') ?? [];
  return { id, number: [carrier, number].filter(Boolean).join(' '), from, to, departDate, departTime, arriveDate, arriveTime };
}

/** Starts the form empty, or from a flight that is being edited, or from every flight an email held (#84). Ids are made here, once, so pressing Save twice never adds a flight twice. */
export function draftFlight(from: Booking | readonly Booking[] = [], currency = 'USD'): FlightDraft {
  const bookings = [from].flat();
  const booking: Booking | undefined = bookings[0];
  return {
    airline: booking?.vendor ?? '',
    confirmation: booking?.confirmation ?? '',
    cost: booking?.cost ? booking.cost.toFixed(minorDigits(currency)) : '',
    flights: booking
      ? bookings.map(({ id, segments, travel_date }) => ({
        bookingId: id,
        segments: segments?.length ? segments.map(draftSegment) : [blankSegment({ departDate: travel_date ?? '' })],
      }))
      : [{ bookingId: newId('bk'), segments: [blankSegment()] }],
  };
}

/** Adds a segment to the last flight on the form, leaving from where that flight lands, on that day. */
export function addConnection(draft: FlightDraft): FlightDraft {
  return {
    ...draft,
    flights: draft.flights.map((flight, i) => {
      if (i < draft.flights.length - 1) return flight;
      const last = flight.segments[flight.segments.length - 1];
      return { ...flight, segments: [...flight.segments, blankSegment({ from: last.to, departDate: last.arriveDate })] };
    }),
  };
}

/** Adds the flight back, from where the first flight ends to where it began. It is a booking of its own. */
export function addReturn(draft: FlightDraft): FlightDraft {
  const { segments } = draft.flights[0];
  const back = blankSegment({ from: segments[segments.length - 1].to, to: segments[0].from });
  return { ...draft, flights: [...draft.flights, { bookingId: newId('bk'), segments: [back] }] };
}

/** Takes a segment off the form, and its flight with it when that was the only one. */
export function removeSegment(draft: FlightDraft, id: string): FlightDraft {
  const flights = draft.flights.map((flight) => ({ ...flight, segments: flight.segments.filter((s) => s.id !== id) }));
  return { ...draft, flights: flights.filter((flight) => flight.segments.length > 0) };
}

/** Splits `LH 471` or `lh471` into airline and number. The airline may be left out. Null when it isn't a flight number. */
function readNumber(text: string): { carrier?: string; number: string } | null {
  const m = /^(?:([A-Z][A-Z0-9]|[0-9][A-Z])\s*)?(\d{1,4}[A-Z]?)$/.exec(text.trim().toUpperCase());
  return m && { carrier: m[1], number: m[2] };
}

/** What a segment's fields say. A field that can't be read keeps its text: `draftProblems` has already stopped the save. */
function segmentFrom(s: SegmentDraft, airports: AirportIndex): Segment {
  const time = (date: string, clock: string, code: string) => ({
    local: date && clock ? `${date}T${clock}` : date,
    zone: airports.byCode.get(code)?.zone ?? null,
  });
  const from = normalizeCode(s.from) ?? s.from;
  const to = normalizeCode(s.to) ?? s.to;
  return {
    id: s.id,
    ...readNumber(s.number),
    from,
    to,
    departs: time(s.departDate, s.departTime, from),
    arrives: time(s.arriveDate, s.arriveTime, to),
  };
}

/** Whether `later` is known to come before `earlier`. With a time or a zone missing only the days can be compared, and two airports either side of the date line can be a day apart; one airport can't. */
function outOfOrder(earlier: Segment['departs'], later: Segment['departs'], sameAirport = false): boolean {
  const [a, b] = [toInstant(earlier), toInstant(later)];
  if (a !== null && b !== null) return b < a;
  const days = (Date.parse(later!.local.slice(0, 10)) - Date.parse(earlier!.local.slice(0, 10))) / 86_400_000;
  return days < (sameAirport ? 0 : -1); // NaN, when a day is not known, is not out of order
}

/** Everything that stops the form from being saved, in the order the fields appear. An unknown time or airport is not a problem. */
export function draftProblems(draft: FlightDraft, airports: AirportIndex, currency: string): DraftProblem[] {
  const problems: DraftProblem[] = [];
  const check = (wrong: boolean, field: string, message: string) => { if (wrong) problems.push({ field, message }); };
  // One list, so the way back is checked against the way out too.
  draft.flights.flatMap((f) => f.segments).forEach((s, i, segments) => {
    const read = segmentFrom(s, airports);
    const landed = i > 0 ? segmentFrom(segments[i - 1], airports) : null;
    const airport = 'Pick an airport, or enter its 3-letter code.';
    check(!readNumber(s.number), `${s.id}-number`, 'Enter the flight number, for example LH 471.');
    check(!normalizeCode(s.from), `${s.id}-from`, airport);
    check(!normalizeCode(s.to), `${s.id}-to`, airport);
    check(Boolean(s.departTime && !s.departDate), `${s.id}-departDate`, 'Enter the date for this time.');
    check(landed !== null && outOfOrder(landed.arrives, read.departs, landed.to === read.from), `${s.id}-departTime`, 'This leaves before the flight before it lands. Check the dates and times.');
    check(Boolean(s.arriveTime && !s.arriveDate), `${s.id}-arriveDate`, 'Enter the date for this time.');
    check(outOfOrder(read.departs, read.arrives), `${s.id}-arriveTime`, 'Arrival is before departure. Check the dates and times.');
  });
  check(Boolean(draft.cost.trim()) && parseAmount(draft.cost, currency) === null, 'flight-cost', 'Enter the cost as a number, such as 918.');
  return problems;
}

/**
 * The bookings the form becomes, for a form with no problems. `editing` holds the
 * flights it started from: everything the form doesn't show, such as who is on
 * one, is kept. The cost goes on the first flight alone, so a return doesn't
 * count it twice. A new flight without a confirmation code is still to book.
 */
export function flightsFromDraft(draft: FlightDraft, airports: AirportIndex, currency: string, editing: readonly Booking[] = []): Booking[] {
  const confirmation = draft.confirmation.trim() || undefined;
  return draft.flights.map(({ bookingId, segments: typed }, i) => {
    const segments = typed.map((s) => segmentFrom(s, airports));
    const before = editing.find((b) => b.id === bookingId);
    const ownTitle = before && !(before.segments?.length && before.title === routeOf(before.segments, airports));
    return {
      ...(before ?? { category: 'flight', status: confirmation ? 'done' : 'todo', source: 'manual' }),
      id: bookingId,
      title: ownTitle ? before.title : routeOf(segments, airports),
      vendor: draft.airline.trim() || undefined,
      confirmation,
      cost: i === 0 ? parseAmount(draft.cost, currency) ?? 0 : 0,
      travel_date: typed[0].departDate || undefined,
      segments,
    };
  });
}
