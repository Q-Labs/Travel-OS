import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(),
      signInWithOtp: vi.fn(),
      signInWithPassword: vi.fn(),
      signInWithOAuth: vi.fn(),
      signOut: vi.fn(),
      onAuthStateChange: vi.fn(),
    },
    from: vi.fn(),
    channel: vi.fn(),
    removeChannel: vi.fn(),
  },
}));

import { supabase } from './supabase';
import {
  getSession,
  signInWithMagicLink,
  signInWithPassword,
  signInWithOAuth,
  signOut,
  subscribeAuthChange,
  fetchTrips,
  upsertTrip,
} from './db';

const mockFrom = supabase.from as ReturnType<typeof vi.fn>;
const mockAuth = supabase.auth as unknown as {
  getSession: ReturnType<typeof vi.fn>;
  signInWithOtp: ReturnType<typeof vi.fn>;
  signInWithPassword: ReturnType<typeof vi.fn>;
  signInWithOAuth: ReturnType<typeof vi.fn>;
  signOut: ReturnType<typeof vi.fn>;
  onAuthStateChange: ReturnType<typeof vi.fn>;
};

beforeEach(() => vi.clearAllMocks());

// ── Auth ──────────────────────────────────────────────────────────────────────

describe('getSession', () => {
  it('returns session when one exists', async () => {
    const session = { user: { id: 'u1' } };
    mockAuth.getSession.mockResolvedValue({ data: { session } });
    expect(await getSession()).toBe(session);
  });

  it('returns null when no session', async () => {
    mockAuth.getSession.mockResolvedValue({ data: { session: null } });
    expect(await getSession()).toBeNull();
  });
});

describe('signInWithMagicLink', () => {
  it('returns error: null on success', async () => {
    mockAuth.signInWithOtp.mockResolvedValue({ error: null });
    expect(await signInWithMagicLink('a@b.com')).toEqual({ error: null });
  });

  it('returns error on failure', async () => {
    const err = new Error('rate limited');
    mockAuth.signInWithOtp.mockResolvedValue({ error: err });
    expect(await signInWithMagicLink('a@b.com')).toEqual({ error: err });
  });
});

describe('signInWithMagicLink redirect', () => {
  it('sends the user back into the app, not the Supabase site URL', async () => {
    mockAuth.signInWithOtp.mockResolvedValue({ error: null });
    await signInWithMagicLink('a@b.com');
    expect(mockAuth.signInWithOtp).toHaveBeenCalledWith({
      email: 'a@b.com',
      options: { emailRedirectTo: `${window.location.origin}/app/pipeline` },
    });
  });
});

describe('signInWithPassword', () => {
  it('signs in with the email and password and returns error: null', async () => {
    mockAuth.signInWithPassword.mockResolvedValue({ error: null });
    expect(await signInWithPassword('a@b.com', 'hunter2')).toEqual({ error: null });
    expect(mockAuth.signInWithPassword).toHaveBeenCalledWith({ email: 'a@b.com', password: 'hunter2' });
  });

  it('returns the error when the credentials are rejected', async () => {
    const err = new Error('Invalid login credentials');
    mockAuth.signInWithPassword.mockResolvedValue({ error: err });
    expect(await signInWithPassword('a@b.com', 'nope')).toEqual({ error: err });
  });
});

describe('signInWithOAuth', () => {
  it.each(['google', 'apple'] as const)('starts the %s flow and returns to the app afterwards', async (provider) => {
    mockAuth.signInWithOAuth.mockResolvedValue({ error: null });
    expect(await signInWithOAuth(provider)).toEqual({ error: null });
    expect(mockAuth.signInWithOAuth).toHaveBeenCalledWith({
      provider,
      options: { redirectTo: `${window.location.origin}/app/pipeline` },
    });
  });

  it('returns the error when the provider cannot be started', async () => {
    const err = new Error('Unsupported provider: provider is not enabled');
    mockAuth.signInWithOAuth.mockResolvedValue({ error: err });
    expect(await signInWithOAuth('apple')).toEqual({ error: err });
  });
});

describe('signOut', () => {
  it('calls supabase.auth.signOut', async () => {
    mockAuth.signOut.mockResolvedValue({});
    await signOut();
    expect(mockAuth.signOut).toHaveBeenCalledOnce();
  });
});

describe('subscribeAuthChange', () => {
  it('registers a listener and returns unsubscribe', () => {
    const unsubscribeFn = vi.fn();
    mockAuth.onAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: unsubscribeFn } },
    });
    const callback = vi.fn();
    const sub = subscribeAuthChange(callback);
    expect(mockAuth.onAuthStateChange).toHaveBeenCalledOnce();
    sub.unsubscribe();
    expect(unsubscribeFn).toHaveBeenCalledOnce();
  });

  it('passes each new session on to the listener', () => {
    mockAuth.onAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
    const callback = vi.fn();
    subscribeAuthChange(callback);

    const handler = mockAuth.onAuthStateChange.mock.calls[0]?.[0] as (event: string, session: unknown) => void;
    handler('SIGNED_IN', { user: { id: 'u1' } });
    expect(callback).toHaveBeenCalledWith({ user: { id: 'u1' } });
  });
});

// ── Data ──────────────────────────────────────────────────────────────────────

describe('the data functions', () => {
  it('go through the Supabase port: a read comes back as a result, and a failed one says so', async () => {
    const chain: Record<string, unknown> = {};
    chain['select'] = vi.fn(() => chain);
    chain['eq'] = vi.fn(() => chain);
    chain['order'] = vi.fn(() => chain);
    chain['then'] = (res: (v: unknown) => unknown) => Promise.resolve({ data: null, error: { message: 'down' } }).then(res);
    mockFrom.mockReturnValue(chain);
    expect(await fetchTrips('u1')).toEqual({ ok: false, error: { code: 'read_failed', message: 'down' } });
    expect(mockFrom).toHaveBeenCalledWith('trips');
  });

  it('refuse a write that does not pass its schema before any network call', async () => {
    mockFrom.mockClear();
    const result = await upsertTrip('u1', { id: 'x' } as never);
    expect(result).toMatchObject({ ok: false, error: { code: 'invalid' } });
    expect(mockFrom).not.toHaveBeenCalled();
  });
});
