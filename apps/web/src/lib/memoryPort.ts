import type { DataPort, InboxChange } from './dataPort';
import { fail, ok, type DataError, type Result } from './result';
import { describeError } from './rows';
import { expenseSchema, inboxItemSchema, settlementSchema, tripDetailSchema, tripSchema, travelerSchema } from './schemas';
import type { Expense, InboxItem, Insight, Settlement, Traveler, Trip, TripDetail } from './types';

/** What the in-memory port starts with. Anything left out starts empty. `failWith` makes every call fail, so a test or story can show the error state. */
export type MemorySeed = {
  trips?: Trip[];
  tripDetails?: Record<string, TripDetail>;
  insights?: Insight[];
  inbox?: InboxItem[];
  travelers?: Traveler[];
  expenses?: Expense[];
  settlements?: Settlement[];
  inboxToken?: string | null;
  failWith?: DataError;
};

/** A trip's detail before anything is saved in it, as the database starts one. */
const NO_DETAIL: TripDetail = { itinerary: [], bookings: [], budget_breakdown: [], packing: [], documents: [] };

/** A copy a caller can change without changing what the port holds. */
function copy<T>(value: T): T {
  return structuredClone(value);
}

/** The list with `row` in place of the one that has its id, or at the end when none does. */
function put<T extends { id: string }>(rows: readonly T[], row: T): T[] {
  return rows.some((r) => r.id === row.id) ? rows.map((r) => (r.id === row.id ? copy(row) : r)) : [...rows, copy(row)];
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
  let expenses: Expense[] = copy(seed.expenses ?? []);
  let settlements: Settlement[] = copy(seed.settlements ?? []);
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
      trips = put(trips, trip);
      return ok(undefined);
    },

    async upsertTripDetail(_userId, tripId, changes) {
      const blocked = failure();
      if (blocked) return blocked;
      const checked = tripDetailSchema.partial().safeParse(changes);
      if (!checked.success) return fail('invalid', describeError(checked.error));
      details = { ...details, [tripId]: { ...NO_DETAIL, ...details[tripId], ...copy(changes) } };
      return ok(undefined);
    },

    async upsertTraveler(_userId, traveler) {
      const blocked = failure();
      if (blocked) return blocked;
      const checked = travelerSchema.safeParse(traveler);
      if (!checked.success) return fail('invalid', describeError(checked.error));
      travelers = put(travelers, traveler);
      return ok(undefined);
    },

    async deleteTraveler(_userId, id) {
      const blocked = failure();
      if (blocked) return blocked;
      travelers = travelers.filter((t) => t.id !== id);
      return ok(undefined);
    },

    async fetchExpenses() {
      return failure() ?? read(expenses);
    },

    async upsertExpense(_userId, expense) {
      const blocked = failure();
      if (blocked) return blocked;
      const checked = expenseSchema.safeParse(expense);
      if (!checked.success) return fail('invalid', describeError(checked.error));
      expenses = put(expenses, checked.data);
      return ok(undefined);
    },

    async deleteExpense(_userId, id) {
      const blocked = failure();
      if (blocked) return blocked;
      expenses = expenses.filter((e) => e.id !== id);
      return ok(undefined);
    },

    async fetchSettlements() {
      return failure() ?? read(settlements);
    },

    async upsertSettlement(_userId, settlement) {
      const blocked = failure();
      if (blocked) return blocked;
      const checked = settlementSchema.safeParse(settlement);
      if (!checked.success) return fail('invalid', describeError(checked.error));
      settlements = put(settlements, checked.data);
      return ok(undefined);
    },

    async deleteSettlement(_userId, id) {
      const blocked = failure();
      if (blocked) return blocked;
      settlements = settlements.filter((s) => s.id !== id);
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
