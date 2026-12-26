/**
 * Currency conversion against a single reference table.
 *
 * Rates come from the ECB via Frankfurter, which quotes everything relative to
 * one base, so cross-rates are derived by routing through that base.
 */

/** The currency budgets are converted into for display. */
export const HOME_CURRENCY = 'USD';

/** Exchange rates against one base currency: how many units of each currency one unit of `base` buys. */
export type RateTable = {
  base: string;
  rates: Record<string, number>;
};

/** How many decimal places a currency's smallest unit has: 2 for dollars, 0 for yen. A code nobody knows counts as 2. */
export function minorDigits(currency: string): number {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return 2;
  }
}

/**
 * An amount in whole minor units (cents, or whole yen). It rounds from the
 * number as it is written in decimal, so 1.005 becomes 101 cents: multiplying
 * by 100 would give 100.49999999999999 and lose the cent.
 */
export function toMinor(amount: number, currency: string): number {
  return roundDecimal(amount, minorDigits(currency));
}

/** `amount × 10^digits` rounded half away from zero, on the decimal digits rather than the binary value. */
export function roundDecimal(amount: number, digits: number): number {
  const [mantissa, exponent = '0'] = String(Math.abs(amount)).split('e');
  return Math.sign(amount) * Math.round(Number(`${mantissa}e${Number(exponent) + digits}`));
}

/** Whole minor units back to an amount: 7378 cents is 73.78. */
export function fromMinor(units: number, currency: string): number {
  return units / 10 ** minorDigits(currency);
}

/** Rate to convert one unit of `code` into the table's base currency. */
function toBase(code: string, table: RateTable): number | null {
  if (code === table.base) return 1;
  const rate = table.rates[code];
  return rate === undefined ? null : 1 / rate;
}

/** Rate to convert one unit of the base currency into `code`. */
function fromBase(code: string, table: RateTable): number | null {
  if (code === table.base) return 1;
  return table.rates[code] ?? null;
}

/**
 * Converts an amount between two currencies, routing through the table's base
 * currency. Returns null when either currency has no rate, so a caller never
 * shows a figure it had to invent.
 */
export function convertAmount(
  amount: number,
  from: string,
  to: string,
  table: RateTable,
): number | null {
  if (from === to) return amount;
  const into = toBase(from, table);
  const outOf = fromBase(to, table);
  if (into === null || outOf === null) return null;
  return amount * into * outOf;
}

/**
 * Formats an amount in whole units of a currency, such as `$2,000`. A malformed
 * currency code falls back to the code and the number rather than throwing.
 */
export function fmtMoneyIn(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    // Intl throws on a malformed currency code; still show the number.
    return `${currency} ${amount.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
  }
}

/**
 * Totals only the amounts already held in `currency`, and reports how many were
 * left out.
 *
 * Summing mixed currencies produces a meaningless number (¥300,000 + $2,000),
 * and converting would need live rates the dashboards don't have. Excluding and
 * disclosing is the honest option.
 */
export function sumInCurrency<T>(
  items: T[],
  currency: string,
  amountOf: (item: T) => number,
  currencyOf: (item: T) => string,
): { total: number; counted: number; excluded: number } {
  let total = 0;
  let counted = 0;
  for (const item of items) {
    if (currencyOf(item) !== currency) continue;
    total += amountOf(item) || 0;
    counted += 1;
  }
  return { total, counted, excluded: items.length - counted };
}
