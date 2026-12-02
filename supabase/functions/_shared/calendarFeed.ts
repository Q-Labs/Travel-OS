import { buildCalendar } from '../../../apps/web/src/lib/ical.ts';
import { readTripDetails, readTrips } from '../../../apps/web/src/lib/rows.ts';

/**
 * Read-only iCal feed, addressed by the same per-user token the forwarding
 * inbox uses. Calendar clients poll this on their own schedule and can't carry
 * a session cookie, so the unguessable token in the URL is the credential,
 * which is also why the response must never sit in a shared cache.
 */

/** What the feed needs from the database; the Supabase adapter and the tests each provide one. */
export interface CalendarStore {
  /** The user a feed token belongs to, or null when no user has it. */
  userIdForToken(token: string): Promise<string | null>;
  /** The user's trip rows, or null when they could not be read. */
  trips(userId: string): Promise<unknown[] | null>;
  /** The user's trip-detail rows. A failed read is the same as none: the feed still lists the trips. */
  tripDetails(userId: string): Promise<unknown[]>;
}

/** The function's own name, which is also the last path segment when no token follows it. */
const FUNCTION_NAME = 'calendar-feed';

function tokenFrom(req: Request): string | null {
  const url = new URL(req.url);
  const fromQuery = url.searchParams.get('token');
  if (fromQuery) return fromQuery;
  const last = url.pathname.split('/').filter(Boolean).pop();
  // The last segment is the function's own name, or the site's `calendar`, when no token was supplied.
  return last && last !== FUNCTION_NAME && last !== 'calendar' ? last : null;
}

const notFound = () => Response.json({ error: 'Not found' }, { status: 404 });

/**
 * Builds the feed's request handler. An unknown token and a missing one get the
 * same answer, so the response never says whether a token exists.
 */
export function createCalendarHandler({ store, now }: { store: CalendarStore; now: () => Date }) {
  return async (req: Request): Promise<Response> => {
    if (req.method !== 'GET') {
      return Response.json({ error: 'Method not allowed' }, { status: 405 });
    }

    const token = tokenFrom(req);
    if (!token) return notFound();

    const userId = await store.userIdForToken(token);
    if (!userId) return notFound();

    const tripRows = await store.trips(userId);
    if (!tripRows) {
      return Response.json({ error: 'Failed to load trips' }, { status: 500 });
    }

    // A row that does not read is left out of the calendar, not fatal to it, and
    // named in the log so it can be found.
    const trips = readTrips(tripRows);
    const details = readTripDetails(await store.tripDetails(userId));
    const unreadable = [...trips.unreadable, ...details.unreadable];
    if (unreadable.length > 0) console.warn('[calendar] unreadable rows:', unreadable);

    const ics = buildCalendar(trips.value, details.value, { now: now() });

    return new Response(ics, {
      status: 200,
      headers: {
        'content-type': 'text/calendar; charset=utf-8',
        'content-disposition': 'inline; filename="travel-os.ics"',
        'cache-control': 'private, max-age=3600',
      },
    });
  };
}
