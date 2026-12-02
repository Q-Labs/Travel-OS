// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { isTransientError, retryingModelProvider } from './retryingModelProvider.ts';
import type { ModelProvider } from './modelProvider.ts';

const request = { system: 's', user: 'u', maxTokens: 10 };
const apiError = (status: number) => Object.assign(new Error(`HTTP ${status}`), { status });

/** A provider that fails with each error in turn, then answers. */
function flaky(...errors: unknown[]): ModelProvider & { complete: ReturnType<typeof vi.fn> } {
  const queue = [...errors];
  return {
    complete: vi.fn(async () => {
      if (queue.length > 0) throw queue.shift();
      return { text: 'ok', usage: { inputTokens: 5, outputTokens: 2 } };
    }),
  };
}

describe('isTransientError', () => {
  it('is true for rate limits, overload and server errors', () => {
    for (const status of [429, 500, 502, 503, 529]) expect(isTransientError(apiError(status))).toBe(true);
  });

  it('is true for a connection that failed before any answer', () => {
    for (const name of ['APIConnectionError', 'APIConnectionTimeoutError']) {
      expect(isTransientError(Object.assign(new Error('x'), { name }))).toBe(true);
    }
  });

  it('is false for a request the API refused, and for anything else', () => {
    for (const status of [400, 401, 403, 404, 413, 422]) expect(isTransientError(apiError(status))).toBe(false);
    expect(isTransientError(new Error('boom'))).toBe(false);
    expect(isTransientError('text')).toBe(false);
    expect(isTransientError(null)).toBe(false);
  });
});

describe('retryingModelProvider', () => {
  it('answers at once, as one attempt, when nothing fails', async () => {
    const inner = flaky();
    const sleep = vi.fn(async () => {});
    const reply = await retryingModelProvider(inner, { backoffMs: 250, sleep }).complete(request);
    expect(reply).toEqual({ text: 'ok', usage: { inputTokens: 5, outputTokens: 2 }, attempts: 1 });
    expect(sleep).not.toHaveBeenCalled();
  });

  it('retries once after a transient error, waiting the backoff first, and reports two attempts', async () => {
    const inner = flaky(apiError(429));
    const sleep = vi.fn(async () => {});
    const reply = await retryingModelProvider(inner, { backoffMs: 250, sleep }).complete(request);
    expect(reply.attempts).toBe(2);
    expect(inner.complete).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(250);
  });

  it('gives up after the one retry and throws the last error', async () => {
    const inner = flaky(apiError(529), apiError(503), apiError(500));
    await expect(retryingModelProvider(inner, { backoffMs: 1, sleep: async () => {} }).complete(request)).rejects.toThrow('HTTP 503');
    expect(inner.complete).toHaveBeenCalledTimes(2);
  });

  it('does not retry a request the API refused', async () => {
    const inner = flaky(apiError(400));
    const sleep = vi.fn(async () => {});
    await expect(retryingModelProvider(inner, { backoffMs: 1, sleep }).complete(request)).rejects.toThrow('HTTP 400');
    expect(inner.complete).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it('can be told to retry more than once', async () => {
    const inner = flaky(apiError(500), apiError(500));
    const reply = await retryingModelProvider(inner, { retries: 2, backoffMs: 1, sleep: async () => {} }).complete(request);
    expect(reply.attempts).toBe(3);
  });

  it('really waits when no sleep is supplied', async () => {
    vi.useFakeTimers();
    try {
      const inner = flaky(apiError(429));
      const pending = retryingModelProvider(inner, { backoffMs: 500 }).complete(request);
      await vi.advanceTimersByTimeAsync(500);
      expect((await pending).attempts).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
