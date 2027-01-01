import type { Read } from './rows';
import type { Result } from './result';
import type { Expense, InboxItem, Insight, Settlement, Traveler, Trip, TripDetail } from './types';

/** A change to the user's inbox, as the Realtime feed reports it: an item added or changed, or the id of one removed. */
export type InboxChange =
  | { eventType: 'INSERT' | 'UPDATE'; item: InboxItem }
  | { eventType: 'DELETE'; id: string };

/**
 * Everything the app reads and writes, in one place. There are two adapters:
 * Supabase (`supabasePort.ts`) and an in-memory one (`memoryPort.ts`) for
 * tests and demo mode. Every call returns a `Result`; nothing throws and
 * nothing is logged and swallowed (decision 0005).
 */
export type DataPort = {
  /** The user's trips, oldest first. Rows that do not read are named in `unreadable`. */
  fetchTrips: (userId: string) => Promise<Result<Read<Trip[]>>>;
  /** The user's trip details, keyed by trip id. */
  fetchTripDetails: (userId: string) => Promise<Result<Read<Record<string, TripDetail>>>>;
  /** The user's insights, leaving out dismissed ones. */
  fetchInsights: (userId: string) => Promise<Result<Read<Insight[]>>>;
  /** The user's forwarded emails. */
  fetchInboxItems: (userId: string) => Promise<Result<Read<InboxItem[]>>>;
  /** The user's travelers. */
  fetchTravelers: (userId: string) => Promise<Result<Read<Traveler[]>>>;
  /** The user's routing token, or null when they have none yet. */
  fetchInboxToken: (userId: string) => Promise<Result<string | null>>;
  /** Saves a traveler, adding it or changing its name or relationship. */
  upsertTraveler: (userId: string, traveler: Traveler) => Promise<Result<void>>;
  /** Removes a traveler. The traveler's passports and entry authorisations go with it. */
  deleteTraveler: (userId: string, id: string) => Promise<Result<void>>;
  /** Saves a trip, creating or updating it. */
  upsertTrip: (userId: string, trip: Trip) => Promise<Result<void>>;
  /** Saves the documents of a trip's detail that `changes` names, and leaves the others as they are stored (decision 0004). */
  upsertTripDetail: (userId: string, tripId: string, changes: Partial<TripDetail>) => Promise<Result<void>>;
  /** Every expense on the user's trips, in the order they were added. */
  fetchExpenses: (userId: string) => Promise<Result<Read<Expense[]>>>;
  /** Saves an expense with its split as one row, adding it or changing the one with its id. */
  upsertExpense: (userId: string, expense: Expense) => Promise<Result<void>>;
  /** Removes an expense. */
  deleteExpense: (userId: string, id: string) => Promise<Result<void>>;
  /** Every payment recorded between travelers, in the order they were recorded. */
  fetchSettlements: (userId: string) => Promise<Result<Read<Settlement[]>>>;
  /** Records a payment. Saving the same id again changes nothing, so a retry cannot record it twice. */
  upsertSettlement: (userId: string, settlement: Settlement) => Promise<Result<void>>;
  /** Takes a recorded payment back. */
  deleteSettlement: (userId: string, id: string) => Promise<Result<void>>;
  /** Records a dismissal rather than deleting the insight. */
  deleteInsight: (userId: string, id: string) => Promise<Result<void>>;
  /** Removes a forwarded email from the inbox. */
  deleteInboxItem: (userId: string, id: string) => Promise<Result<void>>;
  /** Adds a forwarded email to the inbox. */
  insertInboxItem: (userId: string, item: InboxItem) => Promise<Result<void>>;
  /** Calls back whenever the user's inbox changes. Returns a handle to stop listening. */
  subscribeInbox: (userId: string, onChange: (change: InboxChange) => void) => { unsubscribe: () => void };
};
