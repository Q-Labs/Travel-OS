import type { ModelProvider } from './modelProvider.ts';

/**
 * Whether trying the same request again could work: the API said it was
 * rate-limiting or overloaded (429, 529) or failed (5xx), or the connection
 * broke before any answer. A request the API refused (the other 4xx) will be
 * refused again, so it is not retried.
 *
 * The Anthropic SDK retries these itself, twice, unless the client is built with
 * `maxRetries: 0`, which `inbox-ingest/index.ts` does so that this is the only
 * retry policy.
 */
export function isTransientError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const { status, name } = err as { status?: unknown; name?: unknown };
  if (typeof status === 'number') return status === 429 || status >= 500;
  return name === 'APIConnectionError' || name === 'APIConnectionTimeoutError';
}

/**
 * Wraps a provider so a transient failure is tried again after a short wait,
 * `retries` times (once by default), before it is thrown. The reply says how
 * many calls it took.
 */
export function retryingModelProvider(
  inner: ModelProvider,
  {
    retries = 1,
    backoffMs = 500,
    sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
  }: { retries?: number; backoffMs?: number; sleep?: (ms: number) => Promise<void> } = {},
): ModelProvider {
  return {
    async complete(request) {
      for (let attempt = 1; ; attempt++) {
        try {
          return { ...(await inner.complete(request)), attempts: attempt };
        } catch (err) {
          if (attempt > retries || !isTransientError(err)) throw err;
          await sleep(backoffMs);
        }
      }
    },
  };
}
