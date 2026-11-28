import type { SupabaseClient } from '@supabase/supabase-js';
import type { DataPort, InboxChange, SeedData } from './dataPort';
import { fail, ok, type Result } from './result';
import {
  describeError,
  readInboxItems,
  readInsights,
  readTravelers,
  readTripDetails,
  readTrips,
} from './rows';
import { inboxItemSchema, tripDetailSchema, tripSchema } from './schemas';

/**
 * Turns the server's answer to a write into a result, logging a failure as
 * these writers always have (the screen that shows it lands later in #118).
 */
function writeResult(label: string, error: { message: string } | null): Result<void> {
  if (!error) return ok(undefined);
  console.warn(`[db] ${label}:`, error.message);
  return fail('write_failed', error.message);
}

/** The `inbox_items` columns for an item. */
function inboxRow(userId: string, item: SeedData['inbox'][number]) {
  return {
    id: item.id, user_id: userId,
    source: item.source, vendor: item.vendor, subject: item.subject,
    from_address: item.from, received_ago: item.received_ago, status: item.status,
    parsed: item.parsed, suggested_trip: item.suggested_trip,
    suggested_confidence: item.suggested_confidence, note: item.note,
  };
}

/** The `trips` columns for a trip, with the cover flattened into two columns. */
function tripRow(userId: string, trip: SeedData['trips'][number]) {
  return {
    id: trip.id, user_id: userId,
    destination: trip.destination, region: trip.region, country: trip.country,
    stage: trip.stage, categories: trip.categories,
    start_date: trip.start_date, end_date: trip.end_date, date_approx: trip.date_approx,
    budget_total: trip.budget_total, budget_spent: trip.budget_spent,
    budget_currency: trip.budget_currency, travelers: trip.travelers,
    cover_hue: trip.cover.hue, cover_label: trip.cover.label,
    notes: trip.notes, nights: trip.nights,
  };
}

/** The `trip_details` columns for a trip's detail. */
function detailRow(userId: string, tripId: string, detail: SeedData['tripDetails'][string]) {
  return {
    trip_id: tripId, user_id: userId,
    itinerary: detail.itinerary, bookings: detail.bookings,
    budget_breakdown: detail.budget_breakdown, packing: detail.packing,
    documents: detail.documents, splits: detail.splits,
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

  /** Whether the user already has any trips. A plain function, not a method, so callers can hold it without its object. */
  async function hasSeededData(userId: string): Promise<Result<boolean>> {
    const { count, error } = await client
      .from('trips')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId);
    if (error) return fail('read_failed', error.message);
    return ok((count ?? 0) > 0);
  }

  return {
    hasSeededData,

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

    /*
     * The trips go in first, with the travelers, because a trip's details have a
     * foreign key to it and would be rejected if they arrived before it. If the
     * trips cannot be written, nothing else is, so the account stays empty and the
     * next sign-in tries again. A failure after the trips are in leaves the account
     * part seeded, since `hasSeededData` goes by the trips. Every failed write is
     * logged and named in the result.
     */
    async seedFromFixtures(userId, data) {
      const seeded = await hasSeededData(userId);
      if (!seeded.ok) return seeded;
      if (seeded.data) return ok(undefined);

      const failures: string[] = [];
      const seedWrite = async (
        table: string,
        write: PromiseLike<{ error: { message: string } | null }>,
      ): Promise<boolean> => {
        const { error } = await write;
        if (error) {
          console.warn(`[db] seedFromFixtures ${table}:`, error.message);
          failures.push(`${table}: ${error.message}`);
        }
        return !error;
      };
      const done = () => (failures.length === 0 ? ok(undefined) : fail('write_failed', failures.join('; ')));

      const [, tripsWritten] = await Promise.all([
        seedWrite('travelers', client.from('travelers').upsert(
          data.travelers.map((t) => ({ ...t, user_id: userId })),
          { onConflict: 'id,user_id' },
        )),
        seedWrite('trips', client.from('trips').upsert(
          data.trips.map((t) => tripRow(userId, t)),
          { onConflict: 'id,user_id' },
        )),
      ]);
      if (!tripsWritten) return done();

      await Promise.all([
        seedWrite('trip_details', client.from('trip_details').upsert(
          Object.entries(data.tripDetails).map(([tripId, detail]) => detailRow(userId, tripId, detail)),
          { onConflict: 'trip_id,user_id' },
        )),
        seedWrite('insights', client.from('insights').upsert(
          data.insights.map((i) => ({ ...i, user_id: userId })),
          { onConflict: 'id,user_id' },
        )),
        seedWrite('inbox_items', client.from('inbox_items').upsert(
          data.inbox.map((item) => inboxRow(userId, item)),
          { onConflict: 'id,user_id' },
        )),
      ]);
      return done();
    },
  };
}
