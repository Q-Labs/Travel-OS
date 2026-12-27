import { describe, expect, it, vi } from 'vitest';
import { fetchRateOn, fetchRates } from './frankfurter';

function jsonResponse(body: unknown, ok = true): Response {
  return { ok, json: async () => body } as Response;
}

describe('fetchRates', () => {
  it('returns the rate table', async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      jsonResponse({ amount: 1, base: 'USD', date: '2026-04-20', rates: { EUR: 0.92, JPY: 155 } }),
    );
    expect(await fetchRates('USD', ['EUR', 'JPY'], fetchFn)).toEqual({
      base: 'USD',
      rates: { EUR: 0.92, JPY: 155 },
    });
    const url = String(fetchFn.mock.calls[0]?.[0]);
    expect(url).toContain('api.frankfurter.dev');
    expect(url).toContain('base=USD');
    expect(url).toContain('symbols=EUR%2CJPY');
  });

  it('omits the symbols parameter when none are requested', async () => {
    const fetchFn = vi.fn().mockResolvedValue(jsonResponse({ base: 'USD', rates: { EUR: 0.92 } }));
    await fetchRates('USD', [], fetchFn);
    expect(String(fetchFn.mock.calls[0]?.[0])).not.toContain('symbols=');
  });

  it('falls back to the requested base when the payload omits it', async () => {
    const fetchFn = vi.fn().mockResolvedValue(jsonResponse({ rates: { EUR: 0.92 } }));
    expect((await fetchRates('USD', ['EUR'], fetchFn))?.base).toBe('USD');
  });

  it('returns null on a non-ok response', async () => {
    const fetchFn = vi.fn().mockResolvedValue(jsonResponse({}, false));
    expect(await fetchRates('USD', ['EUR'], fetchFn)).toBeNull();
  });

  it('returns null when the payload has no rates', async () => {
    const fetchFn = vi.fn().mockResolvedValue(jsonResponse({ base: 'USD' }));
    expect(await fetchRates('USD', ['EUR'], fetchFn)).toBeNull();
  });

  it('returns null when the request throws', async () => {
    const fetchFn = vi.fn().mockRejectedValue(new Error('offline'));
    expect(await fetchRates('USD', ['EUR'], fetchFn)).toBeNull();
  });
});

describe('fetchRateOn', () => {
  it('asks for what one unit bought on a day, and returns the rate with the day it is from', async () => {
    // A Sunday: the bank published nothing, so the answer carries Friday's date.
    const fetchFn = vi.fn().mockResolvedValue(jsonResponse({ amount: 1, base: 'EUR', date: '2026-09-11', rates: { USD: 1.085 } }));
    expect(await fetchRateOn('EUR', 'USD', '2026-09-13', fetchFn)).toEqual({ rate: 1.085, date: '2026-09-11' });
    expect(String(fetchFn.mock.calls[0]?.[0])).toBe('https://api.frankfurter.dev/v1/2026-09-13?base=EUR&symbols=USD');
  });

  it('gives up on a service that does not answer, so a save is never stuck behind it', async () => {
    const fetchFn = vi.fn().mockResolvedValue(jsonResponse({ date: '2026-09-11', rates: { USD: 1.085 } }));
    await fetchRateOn('EUR', 'USD', '2026-09-11', fetchFn);
    expect(fetchFn.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([
    ['the request is refused', jsonResponse({}, false)],
    ['the answer has no rates', jsonResponse({ date: '2026-09-11' })],
    ['the currency is not in it', jsonResponse({ date: '2026-09-11', rates: { GBP: 0.8 } })],
    ['the rate is not a positive number', jsonResponse({ date: '2026-09-11', rates: { USD: 0 } })],
    ['the answer has no date', jsonResponse({ rates: { USD: 1.085 } })],
  ])('returns null when %s', async (_why, response) => {
    expect(await fetchRateOn('EUR', 'USD', '2026-09-11', vi.fn().mockResolvedValue(response))).toBeNull();
  });

  it('returns null when the network is down', async () => {
    expect(await fetchRateOn('EUR', 'USD', '2026-09-11', vi.fn().mockRejectedValue(new Error('offline')))).toBeNull();
  });
});
