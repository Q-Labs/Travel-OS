/**
 * How an expense is split, while it is being edited (#96). The form keeps every
 * box for every traveler, so changing the kind of split or unticking someone
 * loses nothing; what is stored is only the kind chosen and the people in it.
 */
import { minorDigits, parseAmount, toMinor } from './currency';
import type { ExpenseSplit } from './types';

/** A split in the editor. `among` is who is in it; `shares` and `exact` may hold more than that, and `exact` is text as typed. */
export type SplitDraft = {
  type: ExpenseSplit['type'];
  among: string[];
  shares: Record<string, number>;
  exact: Record<string, string>;
};

/** The draft a form opens on: a stored split as it was, or an equal one between everyone in `everyone`. */
export function draftFrom(split: ExpenseSplit | null, everyone: readonly string[], currency: string): SplitDraft {
  const empty = { shares: {}, exact: {} };
  if (split === null) return { type: 'equal', among: [...everyone], ...empty };
  if (split.type === 'equal') return { type: 'equal', among: split.among, ...empty };
  const among = Object.keys(split.parts);
  if (split.type === 'shares') return { ...empty, type: 'shares', among, shares: split.parts };
  const digits = minorDigits(currency);
  return { ...empty, type: 'exact', among, exact: Object.fromEntries(among.map((id) => [id, split.parts[id].toFixed(digits)])) };
}

/** How many shares someone has. Everyone has one until it is changed. */
export function sharesOf(draft: SplitDraft, id: string): number {
  return draft.shares[id] ?? 1;
}

/** One typed amount. An empty box is nothing owed; null is something that is not an amount. */
function exactPart(draft: SplitDraft, id: string, currency: string): number | null {
  const text = draft.exact[id] ?? '';
  return text.trim() === '' ? 0 : parseAmount(text, currency);
}

/** What the typed amounts come to in minor units, or null when one of them is not an amount. */
export function assignedExactly(draft: SplitDraft, currency: string): number | null {
  let units = 0;
  for (const id of draft.among) {
    const part = exactPart(draft, id, currency);
    if (part === null) return null;
    units += toMinor(part, currency);
  }
  return units;
}

/** The split to store. Call it once the draft is known to be good: someone in it, and exact amounts that read. */
export function splitFrom(draft: SplitDraft, currency: string): ExpenseSplit {
  if (draft.type === 'equal') return { type: 'equal', among: draft.among };
  if (draft.type === 'shares') return { type: 'shares', parts: Object.fromEntries(draft.among.map((id) => [id, sharesOf(draft, id)])) };
  return { type: 'exact', parts: Object.fromEntries(draft.among.map((id) => [id, exactPart(draft, id, currency)!])) }; // checked by assignedExactly
}
