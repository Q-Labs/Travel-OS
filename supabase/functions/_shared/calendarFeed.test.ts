// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createCalendarHandler, type CalendarStore } from './calendarFeed.ts';

const NOW = new Date('2026-04-20T09:30:00Z');
const now = () => NOW;

const TRIP_ROW = {
  id: 'tr-lisbon', user_id: 'u1', destination: 'Lisbon', region: 'Estremadura',
  country: 'Portugal', stage: 'booked', categories: ['couple'],
  start_date: '2026-09-12', end_date: '2026-09-20', date_approx: null,
  budget_total: 6800, budget_spent: 1200, budget_currency: 'USD',
  travelers: ['t1'], cover_hue: 30, cover_label: 'azulejo', notes: '', nights: 8,
};

const DETAIL_ROW = {
  trip_id: 'tr-lisbon', user_id: 'u1', itinerary: [],
  bookings: [{ id: 'bk-1', category: 'flight', title: 'TAP 204', status: 'done', cost: 1, travel_date: '2026-09-12' }],
  budget_breakdown: [], packing: [], documents: [], splits: null,
};

function makeStore(opts: Partial<CalendarStore> = {}): CalendarStore {
  return {
    userIdForToken: async (token) => (token === 'nope' ? null : 'u1'),
    trips: async () => [TRIP_ROW],
    tripDetails: async () => [DETAIL_ROW],
    ...opts,
  };
}

const get = (path: string) => new Request(`https://x.test${path}`, { method: 'GET' });
const handler = (store: CalendarStore) => createCalendarHandler({ store, now });

beforeEach(() => vi.clearAllMocks());

describe('createCalendarHandler', () => {
  it('serves an iCal document for a known token', async () => {
    const res = await handler(makeStore())(get('/calendar-feed/abc123'));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/calendar; charset=utf-8');
    const body = await res.text();
    expect(body).toContain('BEGIN:VCALENDAR');
    expect(body).toContain('UID:trip-tr-lisbon@travel-os');
    // UIDs are derived from the booking, not its array index.
    expect(body).toMatch(/UID:booking-tr-lisbon-[a-z0-9]+@travel-os/);
  });

  it('asks the store about the token it was given, and only then about that user', async () => {
    const store = makeStore({
      userIdForToken: vi.fn(async () => 'u9'),
      trips: vi.fn(async () => [TRIP_ROW]),
      tripDetails: vi.fn(async () => []),
    });
    await handler(store)(get('/calendar-feed/abc123'));
    expect(store.userIdForToken).toHaveBeenCalledWith('abc123');
    expect(store.trips).toHaveBeenCalledWith('u9');
    expect(store.tripDetails).toHaveBeenCalledWith('u9');
  });

  it('offers the feed as a named file', async () => {
    const res = await handler(makeStore())(get('/calendar-feed/abc123'));
    expect(res.headers.get('content-disposition')).toContain('travel-os.ics');
  });

  it('rejects methods other than GET', async () => {
    const res = await handler(makeStore())(
      new Request('https://x.test/calendar-feed/abc123', { method: 'POST' }),
    );
    expect(res.status).toBe(405);
  });

  it('404s an unknown token without leaking anything', async () => {
    const res = await handler(makeStore())(get('/calendar-feed/nope'));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'Not found' });
  });

  it('404s when no token is present, with the same answer as an unknown token', async () => {
    const unknown = await handler(makeStore())(get('/calendar-feed/nope'));
    for (const path of ['/calendar-feed', '/calendar-feed/', '/calendar', '/']) {
      const res = await handler(makeStore())(get(path));
      expect(res.status).toBe(404);
      expect(await res.text()).toBe(await unknown.clone().text());
    }
  });

  it('accepts the token as a query parameter, which is how the site proxy sends it', async () => {
    const store = makeStore({ userIdForToken: vi.fn(async () => 'u1') });
    const res = await handler(store)(get('/functions/v1/calendar-feed?token=abc123'));
    expect(res.status).toBe(200);
    expect(store.userIdForToken).toHaveBeenCalledWith('abc123');
  });

  it('returns 500 when the trips cannot be read', async () => {
    const res = await handler(makeStore({ trips: async () => null }))(get('/calendar-feed/abc123'));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Failed to load trips' });
  });

  it('still serves trips when there are no details', async () => {
    const res = await handler(makeStore({ tripDetails: async () => [] }))(
      get('/calendar-feed/abc123'),
    );
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('UID:trip-tr-lisbon@travel-os');
  });

  it('serves the trips it can read and warns about a row it cannot', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const store = makeStore({
      trips: async () => [TRIP_ROW, { ...TRIP_ROW, id: 'tr-bad', stage: 'someday' }],
    });
    const res = await handler(store)(get('/calendar-feed/abc123'));
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain('UID:trip-tr-lisbon@travel-os');
    expect(body).not.toContain('tr-bad');
    expect(warn).toHaveBeenCalledWith('[calendar] unreadable rows:', [
      expect.objectContaining({ table: 'trips', id: 'tr-bad', path: 'stage' }),
    ]);
  });

  it('keeps the feed out of shared caches', async () => {
    const res = await handler(makeStore())(get('/calendar-feed/abc123'));
    expect(res.headers.get('cache-control')).toBe('private, max-age=3600');
  });
});
