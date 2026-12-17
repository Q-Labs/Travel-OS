import type { DataPort, InboxChange } from './dataPort';
import { fail, ok, type DataError, type Result } from './result';
import { describeError } from './rows';
import { inboxItemSchema, tripDetailSchema, tripSchema, travelerSchema } from './schemas';
import type { InboxItem, Insight, Traveler, Trip, TripDetail } from './types';

/** What the in-memory port starts with. Anything left out starts empty. `failWith` makes every call fail, so a test or story can show the error state. */
export type MemorySeed = {
  trips?: Trip[];
  tripDetails?: Record<string, TripDetail>;
  insights?: Insight[];
  inbox?: InboxItem[];
  travelers?: Traveler[];
  inboxToken?: string | null;
  failWith?: DataError;
};

/** A copy a caller can change without changing what the port holds. */
function copy<T>(value: T): T {
  return structuredClone(value);
}

/**
 * The data port held in memory, for unit tests, stories and demo mode (#119).
 * It checks every write against the same schemas the Supabase port does, so a
 * test that passes here is refused for the same reasons in production. It holds
 * one account: the user id is accepted and ignored.
 */
export function createMemoryPort(seed: MemorySeed = {}): DataPort {
  let trips: Trip[] = copy(seed.trips ?? []);
  let details: Record<string, TripDetail> = copy(seed.tripDetails ?? {});
  const insights: Insight[] = copy(seed.insights ?? []);
  let inbox: InboxItem[] = copy(seed.inbox ?? []);
  let travelers: Traveler[] = copy(seed.travelers ?? []);
  const inboxToken = seed.inboxToken ?? null;
  const listeners = new Set<(change: InboxChange) => void>();
  const dismissed = new Set<string>();

  /** The failure to return for every call, or null when the port is working. */
  const failure = (): Result<never> | null => (seed.failWith ? { ok: false, error: seed.failWith } : null);
  const emit = (change: InboxChange) => listeners.forEach((listener) => listener(change));
  const read = <T>(value: T): Result<{ value: T; unreadable: [] }> => ok({ value: copy(value), unreadable: [] });

  return {
    async fetchTrips() {
      return failure() ?? read(trips);
    },

    async fetchTripDetails() {
      return failure() ?? read(details);
    },

    async fetchInsights() {
      return failure() ?? read(insights.filter((i) => !dismissed.has(i.id)));
    },

    async fetchInboxItems() {
      return failure() ?? read(inbox);
    },

    async fetchTravelers() {
      return failure() ?? read(travelers);
    },

    async fetchInboxToken() {
      return failure() ?? ok(inboxToken);
    },

    async upsertTrip(_userId, trip) {
      const blocked = failure();
      if (blocked) return blocked;
      const checked = tripSchema.safeParse(trip);
      if (!checked.success) return fail('invalid', describeError(checked.error));
      trips = trips.some((t) => t.id === trip.id)
        ? trips.map((t) => (t.id === trip.id ? copy(trip) : t))
        : [...trips, copy(trip)];
      return ok(undefined);
    },

    async upsertTripDetail(_userId, tripId, detail) {
      const blocked = failure();
      if (blocked) return blocked;
      const checked = tripDetailSchema.safeParse(detail);
      if (!checked.success) return fail('invalid', describeError(checked.error));
      details = { ...details, [tripId]: copy(detail) };
      return ok(undefined);
    },

    async upsertTraveler(_userId, traveler) {
      const blocked = failure();
      if (blocked) return blocked;
      const checked = travelerSchema.safeParse(traveler);
      if (!checked.success) return fail('invalid', describeError(checked.error));
      travelers = travelers.some((t) => t.id === traveler.id)
        ? travelers.map((t) => (t.id === traveler.id ? copy(traveler) : t))
        : [...travelers, copy(traveler)];
      return ok(undefined);
    },

    async deleteTraveler(_userId, id) {
      const blocked = failure();
      if (blocked) return blocked;
      travelers = travelers.filter((t) => t.id !== id);
      return ok(undefined);
    },

    async deleteInsight(_userId, id) {
      const blocked = failure();
      if (blocked) return blocked;
      dismissed.add(id);
      return ok(undefined);
    },

    async deleteInboxItem(_userId, id) {
      const blocked = failure();
      if (blocked) return blocked;
      if (inbox.some((i) => i.id === id)) {
        inbox = inbox.filter((i) => i.id !== id);
        emit({ eventType: 'DELETE', id });
      }
      return ok(undefined);
    },

    async insertInboxItem(_userId, item) {
      const blocked = failure();
      if (blocked) return blocked;
      const checked = inboxItemSchema.safeParse(item);
      if (!checked.success) return fail('invalid', describeError(checked.error));
      const existed = inbox.some((i) => i.id === item.id);
      inbox = [...inbox.filter((i) => i.id !== item.id), copy(item)];
      emit({ eventType: existed ? 'UPDATE' : 'INSERT', item: copy(item) });
      return ok(undefined);
    },

    subscribeInbox(_userId, onChange) {
      listeners.add(onChange);
      return { unsubscribe: () => listeners.delete(onChange) };
    }
  };
}
