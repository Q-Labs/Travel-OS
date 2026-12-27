import type { SupabaseClient } from '@supabase/supabase-js';
import type { DataPort, InboxChange } from './dataPort';
import { fail, ok, type Result } from './result';
import {
  describeError,
  readExpenses,
  readInboxItems,
  readInsights,
  readSettlements,
  readTravelers,
  readTripDetails,
  readTrips,
} from './rows';
import { expenseSchema, inboxItemSchema, settlementSchema, tripDetailSchema, tripSchema, travelerSchema } from './schemas';
import type { InboxItem, Traveler, Trip, TripDetail } from './types';

/**
 * Turns the server's answer to a write into a result, logging a failure as
 * these writers always have (the screen that shows it lands later in #118).
 */
function writeResult(label: string, error: { message: string } | null): Result<void> {
  if (!error) return ok(undefined);
  console.warn(`[db] ${label}:`, error.message);
  if (isNetworkFailure(error.message)) return fail('offline', NO_CONNECTION);
  return fail('write_failed', error.message);
}

/** What a person reads when a request never reached the server. */
export const NO_CONNECTION = "There's no connection.";

/**
 * True when a write failed because the request never got an answer: the
 * browser says it is offline, or `fetch` threw the message each browser uses
 * for that ("Failed to fetch" in Chrome, "Load failed" in Safari, "NetworkError
 * when attempting to fetch resource" in Firefox).
 */
function isNetworkFailure(message: string): boolean {
  return navigator.onLine === false
    || /failed to fetch|load failed|networkerror|network request failed/i.test(message);
}

/** The `inbox_items` columns for an item. */
function inboxRow(userId: string, item: InboxItem) {
  return {
    id: item.id, user_id: userId,
    source: item.source, vendor: item.vendor, subject: item.subject,
    from_address: item.from, received_ago: item.received_ago, status: item.status,
    parsed: item.parsed, suggested_trip: item.suggested_trip,
    suggested_confidence: item.suggested_confidence, note: item.note,
  };
}

/** The most rows Supabase's API returns to one request. A longer read asks again for the next ones. */
const PAGE = 1000;

/** The `trips` columns for a trip, with the cover flattened into two columns. `budget_spent` is no longer written: spent comes from the expenses (#98). */
function tripRow(userId: string, trip: Trip) {
  return {
    id: trip.id, user_id: userId,
    destination: trip.destination, region: trip.region, country: trip.country,
    stage: trip.stage, categories: trip.categories,
    start_date: trip.start_date, end_date: trip.end_date, date_approx: trip.date_approx,
    budget_total: trip.budget_total,
    budget_currency: trip.budget_currency, travelers: trip.travelers,
    cover_hue: trip.cover.hue, cover_label: trip.cover.label,
    notes: trip.notes, nights: trip.nights,
  };
}

/** The `trip_details` columns for a trip's detail. The old `splits` column is left as it is. */
function detailRow(userId: string, tripId: string, detail: TripDetail) {
  return {
    trip_id: tripId, user_id: userId,
    itinerary: detail.itinerary, bookings: detail.bookings,
    budget_breakdown: detail.budget_breakdown, packing: detail.packing,
    documents: detail.documents,
  };
}

/**
 * The data port on Supabase. Every row read is checked against its schema and
 * every value written is checked before the network call (see `rows.ts` and
 * `schemas.ts`). A failed read comes back as `read_failed`, not as an empty list.
 */
export function createSupabasePort(client: SupabaseClient): DataPort {
  /** Runs a read that returns rows and reads them. */
  async function readList<T>(
    run: () => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>,
    read: (rows: readonly unknown[]) => T,
  ): Promise<Result<T>> {
    const { data, error } = await run();
    if (error || !data) return fail('read_failed', error?.message ?? 'No data came back');
    return ok(read(data));
  }

  /** Reads every row of a ledger table, a page at a time: a list cut short at 1,000 would make the balances wrong without saying so. */
  function readLedger<T>(table: 'expenses' | 'settlements', userId: string, read: (rows: readonly unknown[]) => T) {
    return readList(async () => {
      const rows: unknown[] = [];
      for (;;) {
        const { data, error } = await client.from(table).select('*').eq('user_id', userId)
          .order('created_at').order('id').range(rows.length, rows.length + PAGE - 1);
        if (error || !data) return { data: null, error };
        rows.push(...data);
        if (data.length < PAGE) return { data: rows, error: null };
      }
    }, read);
  }

  return {

    fetchTrips: (userId) =>
      readList(() => client.from('trips').select('*').eq('user_id', userId).order('created_at'), readTrips),

    fetchTripDetails: (userId) =>
      readList(() => client.from('trip_details').select('*').eq('user_id', userId), readTripDetails),

    fetchInsights: (userId) =>
      readList(
        () => client.from('insights').select('*').eq('user_id', userId).is('dismissed_at', null),
        readInsights,
      ),

    fetchInboxItems: (userId) =>
      readList(() => client.from('inbox_items').select('*').eq('user_id', userId), readInboxItems),

    fetchTravelers: (userId) =>
      readList(() => client.from('travelers').select('*').eq('user_id', userId), readTravelers),

    async fetchInboxToken(userId) {
      const { data, error } = await client
        .from('user_inbox_tokens')
        .select('token')
        .eq('user_id', userId)
        .maybeSingle();
      if (error) return fail('read_failed', error.message);
      return ok(data ? (data as { token: string }).token : null);
    },

    async upsertTrip(userId, trip) {
      const checked = tripSchema.safeParse(trip);
      if (!checked.success) return fail('invalid', describeError(checked.error));
      const { error } = await client.from('trips').upsert(
        {
          ...tripRow(userId, trip),
          ...(trip.stage_changed_at ? { stage_changed_at: trip.stage_changed_at } : {}),
        },
        { onConflict: 'id,user_id' },
      );
      return writeResult('upsertTrip', error);
    },

    async upsertTripDetail(userId, tripId, detail) {
      const checked = tripDetailSchema.safeParse(detail);
      if (!checked.success) return fail('invalid', describeError(checked.error));
      const { error } = await client
        .from('trip_details')
        .upsert(detailRow(userId, tripId, detail), { onConflict: 'trip_id,user_id' });
      return writeResult('upsertTripDetail', error);
    },

    /*
     * Records a dismissal instead of deleting the row. The nightly cron rewrites
     * generated insights under deterministic ids, so a deleted one would simply
     * reappear the next morning; a dismissed one is skipped by `fetchInsights`
     * and left alone by the cron's upsert.
     */
    async deleteInsight(userId, id) {
      const { error } = await client
        .from('insights')
        .update({ dismissed_at: new Date().toISOString() })
        .eq('id', id)
        .eq('user_id', userId);
      return writeResult('deleteInsight', error);
    },

    async upsertTraveler(userId, traveler: Traveler) {
      const checked = travelerSchema.safeParse(traveler);
      if (!checked.success) return fail('invalid', describeError(checked.error));
      const { error } = await client.from('travelers').upsert(
        {
          id: traveler.id, user_id: userId,
          name: traveler.name, relationship: traveler.relationship, initials: traveler.initials,
        },
        { onConflict: 'id,user_id' },
      );
      return writeResult('upsertTraveler', error);
    },

    async deleteTraveler(userId, id) {
      const { error } = await client.from('travelers').delete().eq('id', id).eq('user_id', userId);
      return writeResult('deleteTraveler', error);
    },

    fetchExpenses: (userId) => readLedger('expenses', userId, readExpenses),

    fetchSettlements: (userId) => readLedger('settlements', userId, readSettlements),

    async upsertExpense(userId, expense) {
      const checked = expenseSchema.safeParse(expense);
      if (!checked.success) return fail('invalid', describeError(checked.error));
      const { error } = await client
        .from('expenses')
        .upsert({ ...checked.data, user_id: userId }, { onConflict: 'id,user_id' });
      return writeResult('upsertExpense', error);
    },

    async deleteExpense(userId, id) {
      const { error } = await client.from('expenses').delete().eq('id', id).eq('user_id', userId);
      return writeResult('deleteExpense', error);
    },

    async upsertSettlement(userId, settlement) {
      const checked = settlementSchema.safeParse(settlement);
      if (!checked.success) return fail('invalid', describeError(checked.error));
      const { error } = await client
        .from('settlements')
        .upsert({ ...checked.data, user_id: userId }, { onConflict: 'id,user_id' });
      return writeResult('upsertSettlement', error);
    },

    async deleteSettlement(userId, id) {
      const { error } = await client.from('settlements').delete().eq('id', id).eq('user_id', userId);
      return writeResult('deleteSettlement', error);
    },

    async deleteInboxItem(userId, id) {
      const { error } = await client.from('inbox_items').delete().eq('id', id).eq('user_id', userId);
      return writeResult('deleteInboxItem', error);
    },

    async insertInboxItem(userId, item) {
      const checked = inboxItemSchema.safeParse(item);
      if (!checked.success) return fail('invalid', describeError(checked.error));
      const { error } = await client.from('inbox_items').insert(inboxRow(userId, item));
      return writeResult('insertInboxItem', error);
    },

    subscribeInbox(userId, onChange: (change: InboxChange) => void) {
      const channel = client
        .channel('inbox_changes')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'inbox_items', filter: `user_id=eq.${userId}` },
          (payload: { eventType: string; new: Record<string, unknown>; old: Record<string, unknown> }) => {
            if (payload.eventType === 'DELETE') {
              onChange({ eventType: 'DELETE', id: payload.old['id'] as string });
            } else {
              const { value: [item], unreadable } = readInboxItems([payload.new]);
              if (item) {
                onChange({ eventType: payload.eventType as 'INSERT' | 'UPDATE', item });
              } else {
                console.warn('[db] unreadable inbox change:', unreadable[0]);
              }
            }
          },
        )
        .subscribe();
      return { unsubscribe: () => client.removeChannel(channel) };
    },
  };
}
