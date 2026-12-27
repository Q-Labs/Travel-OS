/**
 * The expense ledger's maths (#94, decision 0009). Rows in, figures out: no
 * network, no database, no clock. Every figure here is a whole number of minor
 * units (cents, or whole yen) in the trip's own currency, so nothing drifts and
 * a split always adds back up to its total.
 */
import type { RateQuote } from './clients/frankfurter';
import { fromMinor, minorDigits, roundDecimal, toMinor } from './currency';
import type { Expense, ExpenseSplit, Settlement, Trip } from './types';

/** An expense with what it comes to in the trip's currency (null when it has no rate) and what each traveler owes of it. */
export type LedgerRow = { expense: Expense; home: number | null; shares: Record<string, number> };

/** One expense as it bears on one traveler: what they paid of it, their share, and the difference. */
export type BalanceLine = { expense: Expense; paid: number; share: number; net: number };

/** Where one traveler stands. `net` is paid minus share, plus payments they made and minus payments they received: above zero they are owed. `lines` are the expenses behind it. */
export type Balance = { id: string; paid: number; share: number; settled: number; net: number; lines: BalanceLine[] };

/** A payment that would help settle up. */
export type SuggestedPayment = { from: string; to: string; amount: number };

/** Everything the Budget tab shows about one trip's money. */
export type Ledger = {
  currency: string;
  rows: LedgerRow[];
  balances: Balance[];
  /** Expenses with no rate yet. They are in no total and no balance. */
  unconverted: Expense[];
  total: number;
  byCategory: Record<string, number>;
  payments: SuggestedPayment[];
};

/** The parts of a trip the ledger needs. */
type LedgerTrip = Pick<Trip, 'id' | 'travelers' | 'budget_currency'>;

/** Orders travelers by id: the one fixed order every tie is broken by. */
const byId = (a: string, b: string) => (a < b ? -1 : 1);

/**
 * Splits a whole number by weights so that the parts add up to it exactly. Each
 * traveler gets their part rounded down, and the units left over go one each to
 * the largest remainders, ties going by traveler id. The order of `weights` does
 * not matter, so a split read back from the database gives the same shares.
 */
export function allocate(total: number, weights: Readonly<Record<string, number>>): Record<string, number> {
  const ids = Object.keys(weights).sort(byId);
  const sum = ids.reduce((s, id) => s + BigInt(weights[id]), 0n);
  // BigInt, because a large total times a large weight does not fit a number exactly.
  const parts = ids.map((id) => {
    const product = BigInt(total) * BigInt(weights[id]);
    return { id, part: Number(product / sum), rest: product % sum };
  });
  let left = total - parts.reduce((s, p) => s + p.part, 0);
  const shares: Record<string, number> = {};
  // A stable sort: equal remainders stay in id order.
  for (const { id, part } of parts.sort((a, b) => (a.rest === b.rest ? 0 : a.rest > b.rest ? -1 : 1))) {
    shares[id] = part + (left > 0 ? 1 : 0);
    left -= 1;
  }
  return shares;
}

/** What each traveler in a split owes of `total` minor units. `currency` is the expense's own, which exact amounts are written in. */
export function shareOut(split: ExpenseSplit, total: number, currency: string): Record<string, number> {
  if (split.type === 'equal') return allocate(total, Object.fromEntries(split.among.map((id) => [id, 1])));
  if (split.type === 'shares') return allocate(total, split.parts);
  return allocate(total, Object.fromEntries(Object.entries(split.parts).map(([id, part]) => [id, toMinor(part, currency)])));
}

/** An amount converted at a rate, rounded to the home currency's smallest unit. */
export function homeAmountAt(amount: number, rate: number, homeCurrency: string): number {
  // 15 significant digits drops the noise of binary multiplication before rounding.
  const product = Number((amount * rate).toPrecision(15));
  return fromMinor(roundDecimal(product, minorDigits(homeCurrency)), homeCurrency);
}

/**
 * An expense with what it comes to in `homeCurrency` recorded on it, together
 * with the rate and the day the rate is from. With no rate it records none of
 * the three. This is the only place a home amount is worked out; every total
 * reads the recorded one (decision 0009).
 */
export function priced(expense: Expense, homeCurrency: string, quote: RateQuote | null): Expense {
  const base = { ...expense, home_currency: homeCurrency, rate: null, rate_date: null };
  if (expense.currency === homeCurrency) return { ...base, home_amount: expense.amount };
  if (quote === null) return { ...base, home_amount: null };
  return { ...base, home_amount: homeAmountAt(expense.amount, quote.rate, homeCurrency), rate: quote.rate, rate_date: quote.date };
}

/**
 * Whether a rate asked for on behalf of `asked` still fits the expense as it is
 * now. The answer can take seconds, and by then the expense may be gone, priced,
 * or in another currency or on another day.
 */
export function stillNeedsRate(now: Expense | undefined, asked: Expense, homeCurrency: string): now is Expense {
  return now !== undefined && now.currency === asked.currency && now.spent_on === asked.spent_on
    && homeUnits(now, homeCurrency) === null;
}

/** The travelers an expense is split between. */
export function splitTravelers(expense: Expense): string[] {
  if (expense.split === null) return [];
  return expense.split.type === 'equal' ? expense.split.among : Object.keys(expense.split.parts);
}

/** Whether a traveler paid an expense or has a share in it. */
export function involves(expense: Expense, travelerId: string): boolean {
  return expense.payer_id === travelerId || splitTravelers(expense).includes(travelerId);
}

/** What an expense comes to in `currency`, in minor units: from the amount recorded on it, never from a rate looked up now. */
function homeUnits(expense: Expense, currency: string): number | null {
  if (expense.currency === currency) return toMinor(expense.amount, currency);
  if (expense.home_currency !== currency || expense.home_amount === null) return null;
  return toMinor(expense.home_amount, currency);
}

/**
 * Payments that would leave everyone square: whoever owes most pays whoever is
 * owed most, again and again. At most one fewer than the number of travelers.
 */
function suggestPayments(balances: readonly Balance[]): SuggestedPayment[] {
  const side = (sign: 1 | -1) => balances
    .filter((b) => b.net * sign > 0)
    .map((b) => ({ id: b.id, left: b.net * sign }))
    .sort((a, b) => b.left - a.left || byId(a.id, b.id));
  const owed = side(1);
  const owing = side(-1);
  const payments: SuggestedPayment[] = [];
  // The nets come to zero together, so both lists run out at the same moment.
  while (owing.length > 0) {
    const [from] = owing;
    const [to] = owed;
    const amount = Math.min(from.left, to.left);
    payments.push({ from: from.id, to: to.id, amount });
    from.left -= amount;
    to.left -= amount;
    if (from.left === 0) owing.shift();
    if (to.left === 0) owed.shift();
  }
  return payments;
}

/** Works out one trip's ledger from the account's expenses and recorded payments. */
export function ledgerFor(trip: LedgerTrip, expenses: readonly Expense[], settlements: readonly Settlement[]): Ledger {
  const currency = trip.budget_currency;
  const balances = new Map<string, Balance>();
  /** A traveler's balance, started at nothing. Someone no longer on the trip still has one when a record names them. */
  const balanceOf = (id: string): Balance => {
    const found = balances.get(id) ?? { id, paid: 0, share: 0, settled: 0, net: 0, lines: [] };
    balances.set(id, found);
    return found;
  };
  trip.travelers.forEach(balanceOf);

  const rows: LedgerRow[] = [];
  const unconverted: Expense[] = [];
  const byCategory: Record<string, number> = {};
  let total = 0;
  for (const expense of expenses) {
    if (expense.trip_id !== trip.id) continue;
    const home = homeUnits(expense, currency);
    if (home === null) {
      unconverted.push(expense);
      rows.push({ expense, home, shares: {} });
      continue;
    }
    total += home;
    byCategory[expense.category] = (byCategory[expense.category] ?? 0) + home;
    const shares = expense.split === null ? {} : shareOut(expense.split, home, expense.currency);
    rows.push({ expense, home, shares });
    if (expense.payer_id === null) continue;
    for (const id of new Set([expense.payer_id, ...Object.keys(shares).sort(byId)])) {
      const paid = id === expense.payer_id ? home : 0;
      const share = shares[id] ?? 0;
      const balance = balanceOf(id);
      balance.paid += paid;
      balance.share += share;
      balance.lines.push({ expense, paid, share, net: paid - share });
    }
  }
  for (const s of settlements) {
    if (s.trip_id !== trip.id || s.currency !== currency) continue;
    const amount = toMinor(s.amount, currency);
    balanceOf(s.from_traveler).settled += amount;
    balanceOf(s.to_traveler).settled -= amount;
  }
  const list = [...balances.values()];
  for (const b of list) b.net = b.paid - b.share + b.settled;

  return { currency, rows, balances: list, unconverted, total, byCategory, payments: suggestPayments(list) };
}

/**
 * What has been spent on each trip, by trip id, in the trip's own currency. This
 * is the one "spent" figure in the app (#98): the trip card, the trip page, the
 * metrics and the archive all read it.
 */
export function spentByTrip(trips: readonly LedgerTrip[], expenses: readonly Expense[]): Record<string, number> {
  return Object.fromEntries(trips.map((t) => [t.id, fromMinor(ledgerFor(t, expenses, []).total, t.budget_currency)]));
}
