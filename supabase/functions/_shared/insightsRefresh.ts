import { fetchForecast, geocode, type FetchFn } from '../../../apps/web/src/lib/clients/openMeteo.ts';
import { forecastTargets, generateInsights, type DailyForecast } from '../../../apps/web/src/lib/insights.ts';
import { readTripDetails, readTrips } from '../../../apps/web/src/lib/rows.ts';
import type { Insight } from '../../../apps/web/src/lib/types.ts';
import { secretsMatch } from './secret.ts';

/**
 * What the refresh needs from the database; the Supabase adapter and the tests
 * each provide one. Every method except `userIds` throws when its query fails:
 * the handler treats any throw as "this user's picture is incomplete" and stops
 * before it prunes anything.
 */
export interface InsightsStore {
  /** Each user who has trips, once; null when they cannot be listed. */
  userIds(): Promise<string[] | null>;
  /** The user's trip rows. */
  trips(userId: string): Promise<unknown[]>;
  /** The user's trip-detail rows. */
  tripDetails(userId: string): Promise<unknown[]>;
  /** Writes generated insights, leaving each one's dismissal as it is. */
  saveInsights(userId: string, insights: Insight[]): Promise<void>;
  /** Deletes the user's generated insights except these: their condition no longer holds. */
  pruneGenerated(userId: string, keepIds: string[]): Promise<void>;
}

/** The header the scheduler sends its secret in. */
export const SECRET_HEADER = 'x-cron-secret';

/** A scoped refresh names its user in the body. A cron or a bodyless POST is a full refresh, not an error. */
async function scopedUserId(req: Request): Promise<string | null> {
  try {
    const body = (await req.json()) as { userId?: unknown };
    return typeof body.userId === 'string' ? body.userId : null;
  } catch {
    return null;
  }
}

/** One user's insights: read everything, generate, write, prune. Throws if any step cannot be done. */
async function refreshUser(
  store: InsightsStore,
  userId: string,
  today: Date,
  fetchFn: FetchFn,
): Promise<number> {
  const tripRows = readTrips(await store.trips(userId));
  // The throw matters: treating a failed query as "no details" would drop every
  // packing and passport insight, and the prune below would then delete the
  // previously valid rows while reporting success.
  const detailRows = readTripDetails(await store.tripDetails(userId));

  // Same reasoning: a row that did not read would leave its insights out of the
  // picture, and the prune below would delete the ones already stored for it.
  // Stop this user and say which rows.
  const unreadable = [...tripRows.unreadable, ...detailRows.unreadable];
  if (unreadable.length > 0) {
    throw new Error(
      `Unreadable rows: ${unreadable.map((u) => `${u.table}/${u.id ?? '?'}/${u.path}`).join(', ')}`,
    );
  }

  // Only geocode trips close enough for Open-Meteo to forecast usefully, and ask
  // about the trip's own dates rather than the next N days.
  const forecasts: Record<string, DailyForecast[]> = {};
  for (const { trip, range } of forecastTargets(tripRows.value, today)) {
    const place = await geocode(trip.destination, fetchFn);
    if (!place) continue;
    const daily = await fetchForecast(place.lat, place.lon, range, fetchFn);
    if (daily.length > 0) forecasts[trip.id] = daily;
  }

  const insights = generateInsights({ trips: tripRows.value, details: detailRows.value, forecasts, today });
  if (insights.length > 0) await store.saveInsights(userId, insights);

  // Reconcile: drop generated insights whose condition no longer holds (packing
  // finished, trip departed). The store scopes this to `generated`, so seeded
  // and hand-authored rows are never touched.
  await store.pruneGenerated(userId, insights.map((i) => i.id));
  return insights.length;
}

/**
 * Builds the refresh handler. It regenerates derived insights for every user,
 * or for one when a `userId` is posted. Supabase Cron calls it daily with the
 * secret in `x-cron-secret`; the same header triggers it by hand. JWT
 * verification is off for this function, so the secret is its only gate.
 */
export function createInsightsHandler({
  store,
  fetchFn,
  now,
  secret,
}: {
  store: InsightsStore;
  fetchFn: FetchFn;
  now: () => Date;
  secret: string;
}) {
  return async (req: Request): Promise<Response> => {
    if (req.method !== 'POST') {
      return Response.json({ error: 'Method not allowed' }, { status: 405 });
    }
    if (!secretsMatch(secret, req.headers.get(SECRET_HEADER) ?? '')) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // daysBetween rounds, so a mid-afternoon manual trigger would otherwise
    // land a day off. Every rule reasons in whole days from midnight.
    const raw = now();
    const today = new Date(Date.UTC(raw.getUTCFullYear(), raw.getUTCMonth(), raw.getUTCDate()));

    const scoped = await scopedUserId(req);
    const userIds = scoped ? [scoped] : await store.userIds();
    if (!userIds) {
      return Response.json({ error: 'Failed to list users' }, { status: 500 });
    }

    let written = 0;
    let failed = 0;
    for (const userId of userIds) {
      try {
        written += await refreshUser(store, userId, today, fetchFn);
      } catch (err) {
        // One user's bad data must not starve everyone queued behind them. The
        // reason is logged, not returned: the response is read by a scheduler.
        console.error('[insights] refresh failed for user', userId, err);
        failed += 1;
      }
    }

    if (failed > 0 && failed === userIds.length) {
      return Response.json({ error: 'Every user failed to refresh' }, { status: 500 });
    }
    return Response.json({ users: userIds.length, insights: written, failed }, { status: 200 });
  };
}
