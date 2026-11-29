import { supabase } from './supabase';
import { createSupabasePort } from './supabasePort';

// ── Auth ──────────────────────────────────────────────────────────────────────

/** The current Supabase session, or null when nobody is signed in. */
export async function getSession() {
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
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: appUrl() },
  });
  return { error: error as Error | null };
}

/** Signs in with an email and password. The error is handed back, not thrown, so the form can show it. */
export async function signInWithPassword(email: string, password: string): Promise<{ error: Error | null }> {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  return { error: error as Error | null };
}

/**
 * Starts sign-in with an outside provider. On success the browser is redirected
 * to the provider, so the promise only matters when the flow could not start
 * (for example the provider is disabled).
 */
export async function signInWithOAuth(provider: 'google' | 'apple'): Promise<{ error: Error | null }> {
  const { error } = await supabase.auth.signInWithOAuth({
    provider,
    options: { redirectTo: appUrl() },
  });
  return { error: error as Error | null };
}

/** Signs the current user out. */
export async function signOut(): Promise<void> {
  await supabase.auth.signOut();
}

type AuthSession = Awaited<ReturnType<typeof getSession>>;

/** Calls back with the new session whenever the user signs in or out. Returns a handle to stop listening. */
export function subscribeAuthChange(
  callback: (session: AuthSession) => void,
): { unsubscribe: () => void } {
  const { data: { subscription } } = supabase.auth.onAuthStateChange(
    (_event, session) => callback(session),
  );
  return { unsubscribe: () => subscription.unsubscribe() };
}

// ── Data ──────────────────────────────────────────────────────────────────────

/**
 * The app's data port: Supabase in the browser. Tests and demo mode (#119) use
 * the in-memory port from `memoryPort.ts` instead.
 */
const port = createSupabasePort(supabase);

/** Whether the user already has any trips. First sign-in uses this to decide whether to load the fixture data. */
export const hasSeededData = port.hasSeededData;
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
/** The user's routing token, which addresses both the forwarding inbox and the calendar feed. */
export const fetchInboxToken = port.fetchInboxToken;
/** Saves a trip. Refused before any network call if it does not pass its schema. */
export const upsertTrip = port.upsertTrip;
/** Saves a trip's detail as one row. Refused before any network call if it does not pass its schema. */
export const upsertTripDetail = port.upsertTripDetail;
/** Records a dismissal instead of deleting the insight, so the nightly cron cannot bring it back. */
export const deleteInsight = port.deleteInsight;
/** Removes a forwarded email from the inbox. */
export const deleteInboxItem = port.deleteInboxItem;
/** Adds a forwarded email to the inbox. Refused before any network call if it does not pass its schema. */
export const insertInboxItem = port.insertInboxItem;
/** Calls back whenever the user's inbox changes in the database. Returns a handle to stop listening. */
export const subscribeInbox = port.subscribeInbox;
/** Loads the sample data into an empty account (#136 removes this). */
export const seedFromFixtures = port.seedFromFixtures;
