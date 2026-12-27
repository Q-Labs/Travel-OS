import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { EXPENSES, INBOX, INSIGHTS, SETTLEMENTS, TRAVELERS, TRIPS, TRIP_DETAILS } from './data';
import { DEMO } from './demo';
import { createMemoryPort } from './memoryPort';
import { createSupabasePort } from './supabasePort';

/** The one user a demo build is signed in as. Only its `user.id` is ever read. */
const DEMO_SESSION = { user: { id: 'demo-user' } } as unknown as Session;
/** Why signing in does nothing in a demo build. */
const DEMO_SIGN_IN_OFF = 'Sign-in is turned off in the demo. Every screen is open and runs on sample data.';

// ── Auth ──────────────────────────────────────────────────────────────────────

/** The current Supabase session, or null when nobody is signed in. */
export async function getSession() {
  if (DEMO) return DEMO_SESSION;
  const { data } = await supabase.auth.getSession();
  return data.session;
}

// Where every sign-in method sends the user once Supabase has authenticated them.
// Must be on the project's allowed redirect URL list (see README).
const appUrl = () => `${window.location.origin}/app/pipeline`;

/**
 * Emails a one-time sign-in link that returns the user to the pipeline. The
 * error is handed back, not thrown, so the form can show it.
 */
export async function signInWithMagicLink(email: string): Promise<{ error: Error | null }> {
  if (DEMO) return { error: new Error(DEMO_SIGN_IN_OFF) };
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: appUrl() },
  });
  return { error: error as Error | null };
}

/** Signs in with an email and password. The error is handed back, not thrown, so the form can show it. */
export async function signInWithPassword(email: string, password: string): Promise<{ error: Error | null }> {
  if (DEMO) return { error: new Error(DEMO_SIGN_IN_OFF) };
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  return { error: error as Error | null };
}

/**
 * Starts sign-in with an outside provider. On success the browser is redirected
 * to the provider, so the promise only matters when the flow could not start
 * (for example the provider is disabled).
 */
export async function signInWithOAuth(provider: 'google'): Promise<{ error: Error | null }> {
  if (DEMO) return { error: new Error(DEMO_SIGN_IN_OFF) };
  const { error } = await supabase.auth.signInWithOAuth({
    provider,
    options: { redirectTo: appUrl() },
  });
  return { error: error as Error | null };
}

/** Signs the current user out. */
export async function signOut(): Promise<void> {
  if (DEMO) return;
  await supabase.auth.signOut();
}

type AuthSession = Awaited<ReturnType<typeof getSession>>;

/** Calls back with the new session whenever the user signs in or out. Returns a handle to stop listening. */
export function subscribeAuthChange(
  callback: (session: AuthSession) => void,
): { unsubscribe: () => void } {
  if (DEMO) {
    // Signed in from the start: tell the listener once the caller has finished setting up.
    const timer = setTimeout(() => callback(DEMO_SESSION), 0);
    return { unsubscribe: () => clearTimeout(timer) };
  }
  const { data: { subscription } } = supabase.auth.onAuthStateChange(
    (_event, session) => callback(session),
  );
  return { unsubscribe: () => subscription.unsubscribe() };
}

// ── Data ──────────────────────────────────────────────────────────────────────

/**
 * The app's data port: Supabase in the browser, or in a demo build the in-memory
 * port holding the sample data, which a reload puts back as it was.
 */
const port = DEMO
  ? createMemoryPort({
      trips: TRIPS, tripDetails: TRIP_DETAILS, insights: INSIGHTS, inbox: INBOX, travelers: TRAVELERS,
      expenses: EXPENSES, settlements: SETTLEMENTS,
      inboxToken: 'demo-token',
    })
  : createSupabasePort(supabase);

/** Loads the user's trips, oldest first, as a result. See `DataPort`. */
export const fetchTrips = port.fetchTrips;
/** Loads each of the user's trip details, keyed by trip id, as a result. */
export const fetchTripDetails = port.fetchTripDetails;
/** Loads the user's insights, leaving out dismissed ones, as a result. */
export const fetchInsights = port.fetchInsights;
/** Loads the user's forwarded emails as a result. */
export const fetchInboxItems = port.fetchInboxItems;
/** Loads the user's travelers as a result. */
export const fetchTravelers = port.fetchTravelers;
/** Saves a traveler: a new one, or a changed name or relationship. */
export const upsertTraveler = port.upsertTraveler;
/** Removes a traveler, and with it their passports and entry authorisations. */
export const deleteTraveler = port.deleteTraveler;
/** The user's routing token, which addresses both the forwarding inbox and the calendar feed. */
export const fetchInboxToken = port.fetchInboxToken;
/** Saves a trip. Refused before any network call if it does not pass its schema. */
export const upsertTrip = port.upsertTrip;
/** Saves a trip's detail as one row. Refused before any network call if it does not pass its schema. */
export const upsertTripDetail = port.upsertTripDetail;
/** Loads every expense on the user's trips as a result. */
export const fetchExpenses = port.fetchExpenses;
/** Saves an expense and its split as one row. Refused before any network call if it does not add up. */
export const upsertExpense = port.upsertExpense;
/** Removes an expense. */
export const deleteExpense = port.deleteExpense;
/** Loads every payment recorded between travelers as a result. */
export const fetchSettlements = port.fetchSettlements;
/** Records a payment between two travelers. No money moves. */
export const upsertSettlement = port.upsertSettlement;
/** Takes a recorded payment back. */
export const deleteSettlement = port.deleteSettlement;
/** Records a dismissal instead of deleting the insight, so the nightly cron cannot bring it back. */
export const deleteInsight = port.deleteInsight;
/** Removes a forwarded email from the inbox. */
export const deleteInboxItem = port.deleteInboxItem;
/** Adds a forwarded email to the inbox. Refused before any network call if it does not pass its schema. */
export const insertInboxItem = port.insertInboxItem;
/** Calls back whenever the user's inbox changes in the database. Returns a handle to stop listening. */
export const subscribeInbox = port.subscribeInbox;
