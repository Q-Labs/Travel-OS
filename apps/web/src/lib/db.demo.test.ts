import { afterEach, describe, expect, it, vi } from 'vitest';
import { TRAVELERS, TRIPS } from './data';

// In a demo build there is no Supabase client at all: every call here must be
// answered from memory. The stand-in below fails the test the moment anything
// reaches for it.
const touched = vi.fn();
vi.mock('./supabase', () => ({
  supabase: new Proxy({}, { get: (_target, name) => { touched(name); throw new Error(`Supabase was used: ${String(name)}`); } }),
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  touched.mockClear();
});

async function loadDb() {
  vi.resetModules();
  vi.stubEnv('VITE_DEMO', 'true');
  return import('./db');
}

describe('db in demo mode', () => {
  it('is always signed in, as a demo user', async () => {
    const db = await loadDb();
    expect(await db.getSession()).toMatchObject({ user: { id: expect.any(String) } });
  });

  it('tells a listener about the demo session, and stops cleanly', async () => {
    const db = await loadDb();
    const listener = vi.fn();
    const sub = db.subscribeAuthChange(listener);
    await vi.waitFor(() => expect(listener).toHaveBeenCalledWith(expect.objectContaining({ user: expect.any(Object) })));
    expect(() => sub.unsubscribe()).not.toThrow();
  });

  it('says sign-in is off, for every way of signing in, and sign-out does nothing', async () => {
    const db = await loadDb();
    for (const result of await Promise.all([
      db.signInWithMagicLink('a@b.c'), db.signInWithPassword('a@b.c', 'x'), db.signInWithOAuth('google'),
    ])) {
      expect(result.error?.message).toMatch(/demo/i);
    }
    await expect(db.signOut()).resolves.toBeUndefined();
  });

  it('serves the sample data from memory, with the data calls working as they do for real', async () => {
    const db = await loadDb();
    const trips = await db.fetchTrips('demo');
    expect(trips.ok && trips.data.value).toEqual(TRIPS);
    const travelers = await db.fetchTravelers('demo');
    expect(travelers.ok && travelers.data.value).toEqual(TRAVELERS);
    const token = await db.fetchInboxToken('demo');
    expect(token.ok && token.data).toEqual(expect.any(String));
    expect(await db.upsertTrip('demo', { ...TRIPS[0], destination: 'Elsewhere' })).toEqual({ ok: true, data: undefined });
    const after = await db.fetchTrips('demo');
    expect(after.ok && after.data.value[0].destination).toBe('Elsewhere');
  });

  it('never touches Supabase', async () => {
    const db = await loadDb();
    await db.getSession();
    await db.fetchTrips('demo');
    await db.signInWithPassword('a@b.c', 'x');
    expect(touched).not.toHaveBeenCalled();
  });
});
