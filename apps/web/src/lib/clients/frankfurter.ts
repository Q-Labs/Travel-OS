import type { RateTable } from '../currency';
import type { FetchFn } from './openMeteo';

/**
 * Frankfurter publishes the European Central Bank's daily reference rates.
 * No API key, no account, no rate limit worth worrying about.
 */
const RATES_URL = 'https://api.frankfurter.dev/v1';

/**
 * Fetches the ECB's latest rates for the given currencies against a base from
 * Frankfurter. Returns null when the request fails or comes back with no rates,
 * so a budget just shows in its own currency without a conversion.
 */
export async function fetchRates(
  base: string,
  symbols: string[],
  fetchFn: FetchFn,
): Promise<RateTable | null> {
  const params = new URLSearchParams({ base });
  if (symbols.length > 0) params.set('symbols', symbols.join(','));
  try {
    const res = await fetchFn(`${RATES_URL}/latest?${params}`);
    if (!res.ok) return null;
    const body = (await res.json()) as { base?: string; rates?: Record<string, number> };
    if (!body.rates) return null;
    return { base: body.base ?? base, rates: body.rates };
  } catch {
    // Budgets still render in their native currency without a conversion.
    return null;
  }
}

/** What one unit of a currency bought, and the day that rate is from. */
export type RateQuote = { rate: number; date: string };

/** How long to wait for a rate before going on without one. */
const RATE_TIMEOUT_MS = 8000;

/**
 * Fetches how many units of `to` one unit of `from` bought on a day. The bank
 * publishes on working days only, so the answer says which day its rate is from
 * and that day is the one to record. Returns null when there is no usable rate
 * or no answer in time: the caller then records none, never a guess (decision
 * 0009).
 */
export async function fetchRateOn(from: string, to: string, day: string, fetchFn: FetchFn): Promise<RateQuote | null> {
  const params = new URLSearchParams({ base: from, symbols: to });
  try {
    const res = await fetchFn(`${RATES_URL}/${day}?${params}`, { signal: AbortSignal.timeout(RATE_TIMEOUT_MS) });
    if (!res.ok) return null;
    const body = (await res.json()) as { date?: string; rates?: Record<string, number> };
    const rate = body.rates?.[to];
    return rate !== undefined && rate > 0 && body.date ? { rate, date: body.date } : null;
  } catch {
    // The expense is still saved, with no home amount, and says so.
    return null;
  }
}
