import type { Read } from './rows';
import type { Result } from './result';
import type { InboxItem, Insight, Traveler, Trip, TripDetail } from './types';

/** A change to the user's inbox, as the Realtime feed reports it: an item added or changed, or the id of one removed. */
export type InboxChange =
  | { eventType: 'INSERT' | 'UPDATE'; item: InboxItem }
  | { eventType: 'DELETE'; id: string };

/** What a first sign-in loads into an empty account (#136 removes this). */
export type SeedData = {
  trips: Trip[];
  tripDetails: Record<string, TripDetail>;
  insights: Insight[];
  inbox: InboxItem[];
  travelers: Traveler[];
};

/**
 * Everything the app reads and writes, in one place. There are two adapters:
 * Supabase (`supabasePort.ts`) and an in-memory one (`memoryPort.ts`) for
 * tests and demo mode. Every call returns a `Result`; nothing throws and
 * nothing is logged and swallowed (decision 0005).
 */
export type DataPort = {
  /** Whether the user already has any trips. */
  hasSeededData: (userId: string) => Promise<Result<boolean>>;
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
  /** Saves a trip, creating or updating it. */
  upsertTrip: (userId: string, trip: Trip) => Promise<Result<void>>;
  /** Saves a trip's detail as one row. */
  upsertTripDetail: (userId: string, tripId: string, detail: TripDetail) => Promise<Result<void>>;
  /** Records a dismissal rather than deleting the insight. */
  deleteInsight: (userId: string, id: string) => Promise<Result<void>>;
  /** Removes a forwarded email from the inbox. */
  deleteInboxItem: (userId: string, id: string) => Promise<Result<void>>;
  /** Adds a forwarded email to the inbox. */
  insertInboxItem: (userId: string, item: InboxItem) => Promise<Result<void>>;
  /** Calls back whenever the user's inbox changes. Returns a handle to stop listening. */
  subscribeInbox: (userId: string, onChange: (change: InboxChange) => void) => { unsubscribe: () => void };
  /** Loads the sample data into an empty account (#136 removes this). */
  seedFromFixtures: (userId: string, data: SeedData) => Promise<Result<void>>;
};
