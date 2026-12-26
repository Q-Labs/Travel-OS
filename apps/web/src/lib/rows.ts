import type { z } from 'zod';
import {
  bookingSchema,
  budgetLineSchema,
  expenseSchema,
  inboxItemRowSchema,
  insightRowSchema,
  itineraryDaySchema,
  packingItemSchema,
  settlementSchema,
  travelerRowSchema,
  tripDocumentSchema,
  tripRowSchema,
  tripSplitSchema,
} from './schemas.ts';
import type { Expense, InboxItem, Insight, Settlement, Traveler, Trip, TripDetail } from './types.ts';

/**
 * Postgres rows → domain objects, checked against the schemas in `schemas.ts`.
 *
 * These live apart from `db.ts` so the serverless functions under `api/` can
 * reuse them without pulling in the browser Supabase client.
 *
 * A row that does not read is never thrown and never lost quietly: it is left
 * out of `value` and named in `unreadable`, so the rest still loads and the
 * caller can say what was skipped.
 */

/** One row, or one item inside a stored document, that did not match its schema. `path` says where; `id` is the row's id when it has one. */
export type Unreadable = { table: string; id: string | null; path: string; message: string };

/** What a read produced and what it had to leave out. */
export type Read<T> = { value: T; unreadable: Unreadable[] };

/** Writes a zod issue's path as `bookings[1].cost`, or `(row)` when the whole row is the wrong shape. */
function formatPath(path: ReadonlyArray<PropertyKey>): string {
  if (path.length === 0) return '(row)';
  return path.reduce<string>(
    (out, key) => (typeof key === 'number' ? `${out}[${key}]` : out ? `${out}.${String(key)}` : String(key)),
    '',
  );
}

/** Says what is wrong with a value that failed its schema, in one line: where, then why. */
export function describeError(error: z.ZodError): string {
  const issue = error.issues[0];
  return `${formatPath(issue.path)}: ${issue.message}`;
}

/** Reads one field of a row as text, or null when it is missing or is not text. */
function textField(row: unknown, key: string): string | null {
  const value = typeof row === 'object' && row !== null ? (row as Record<string, unknown>)[key] : undefined;
  return typeof value === 'string' ? value : null;
}

/** Reads every row with one schema, keeping the ones that parse and naming the ones that do not. */
function readRows<S extends z.ZodType>(
  table: string,
  schema: S,
  rows: readonly unknown[],
): Read<z.output<S>[]> {
  const value: z.output<S>[] = [];
  const unreadable: Unreadable[] = [];
  for (const row of rows) {
    const parsed = schema.safeParse(row);
    if (parsed.success) {
      value.push(parsed.data);
    } else {
      const issue = parsed.error.issues[0];
      unreadable.push({
        table,
        id: textField(row, 'id'),
        path: formatPath(issue.path),
        message: issue.message,
      });
    }
  }
  return { value, unreadable };
}

/** Reads a `trips` result set. Cover columns fold into `cover`. */
export function readTrips(rows: readonly unknown[]): Read<Trip[]> {
  return readRows('trips', tripRowSchema, rows);
}

/** Reads an `insights` result set. */
export function readInsights(rows: readonly unknown[]): Read<Insight[]> {
  return readRows('insights', insightRowSchema, rows);
}

/** Reads a `travelers` result set. */
export function readTravelers(rows: readonly unknown[]): Read<Traveler[]> {
  return readRows('travelers', travelerRowSchema, rows);
}

/** Reads an `inbox_items` result set. `from_address` becomes `from`. */
export function readInboxItems(rows: readonly unknown[]): Read<InboxItem[]> {
  return readRows('inbox_items', inboxItemRowSchema, rows);
}

/** Reads an `expenses` result set. Bookkeeping columns such as `user_id` and `created_at` are dropped. */
export function readExpenses(rows: readonly unknown[]): Read<Expense[]> {
  return readRows('expenses', expenseSchema, rows);
}

/** Reads a `settlements` result set. */
export function readSettlements(rows: readonly unknown[]): Read<Settlement[]> {
  return readRows('settlements', settlementSchema, rows);
}

/**
 * Reads one JSON list column item by item, so one bad entry costs that entry
 * and not the whole list. A column that is not a list at all reads as empty and
 * is reported once.
 */
function readDocument<S extends z.ZodType>(
  tripId: string,
  field: string,
  schema: S,
  raw: unknown,
): Read<z.output<S>[]> {
  if (!Array.isArray(raw)) {
    return {
      value: [],
      unreadable: [{ table: 'trip_details', id: tripId, path: field, message: 'Expected a list' }],
    };
  }
  const value: z.output<S>[] = [];
  const unreadable: Unreadable[] = [];
  raw.forEach((item, index) => {
    const parsed = schema.safeParse(item);
    if (parsed.success) {
      value.push(parsed.data);
    } else {
      const issue = parsed.error.issues[0];
      unreadable.push({
        table: 'trip_details',
        id: tripId,
        path: formatPath([field, index, ...issue.path]),
        message: issue.message,
      });
    }
  });
  return { value, unreadable };
}

/**
 * Reads a `trip_details` result set into details keyed by trip id. Each JSON
 * column is read item by item. A null `splits` column means no splits.
 */
export function readTripDetails(rows: readonly unknown[]): Read<Record<string, TripDetail>> {
  const value: Record<string, TripDetail> = {};
  const unreadable: Unreadable[] = [];
  for (const row of rows) {
    const tripId = textField(row, 'trip_id');
    if (tripId === null) {
      unreadable.push({ table: 'trip_details', id: null, path: 'trip_id', message: 'Expected a trip id' });
      continue;
    }
    const col = row as Record<string, unknown>;
    const itinerary = readDocument(tripId, 'itinerary', itineraryDaySchema, col['itinerary']);
    const bookings = readDocument(tripId, 'bookings', bookingSchema, col['bookings']);
    const budget = readDocument(tripId, 'budget_breakdown', budgetLineSchema, col['budget_breakdown']);
    const packing = readDocument(tripId, 'packing', packingItemSchema, col['packing']);
    const documents = readDocument(tripId, 'documents', tripDocumentSchema, col['documents']);
    const splits = col['splits'] == null ? null : readDocument(tripId, 'splits', tripSplitSchema, col['splits']);
    value[tripId] = {
      itinerary: itinerary.value,
      bookings: bookings.value,
      budget_breakdown: budget.value,
      packing: packing.value,
      documents: documents.value,
      splits: splits?.value,
    };
    unreadable.push(
      ...itinerary.unreadable, ...bookings.unreadable, ...budget.unreadable,
      ...packing.unreadable, ...documents.unreadable, ...(splits?.unreadable ?? []),
    );
  }
  return { value, unreadable };
}

/**
 * The trips whose stored detail had something left out when it was read. The
 * app holds only what read, and saves a detail whole, so saving one of these
 * would overwrite the stored original and lose what could not be read. Callers
 * use this to refuse edits to those trips until the data is repaired.
 */
export function unreadableDetailIds(unreadable: readonly Unreadable[]): Set<string> {
  const ids = new Set<string>();
  for (const u of unreadable) {
    if (u.table === 'trip_details' && u.id !== null) ids.add(u.id);
  }
  return ids;
}
