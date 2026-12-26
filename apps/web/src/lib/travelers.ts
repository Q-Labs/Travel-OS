/**
 * Pure rules for the people on an account's trips (#135): who the account
 * holder is, what a name must be, and when a traveler can be removed.
 */
import { involves } from './ledger';
import type { Expense, Settlement, Traveler, Trip, TripDetail } from './types';

/** The id of the account holder when no traveler row has been saved for them. */
export const HOLDER_ID = 'self';

/** Up to two capital letters from the start of a name's first two words, or `?` for a name with no letters. */
export function initialsOf(name: string): string {
  const letters = name.trim().split(/\s+/).slice(0, 2).map((word) => word.charAt(0).toUpperCase()).join('');
  return letters || '?';
}

/** The message under the name field when it is empty, or null when it is fine. */
export function validateTravelerName(name: string): string | null {
  return name.trim() ? null : 'Enter a name.';
}

/** The account holder as the first traveler, named from their sign-in email until they rename themselves. */
export function holderFromEmail(email: string | null): Traveler {
  const local = email?.split('@')[0]?.trim() ?? '';
  const name = local ? local.charAt(0).toUpperCase() + local.slice(1) : 'Me';
  return { id: HOLDER_ID, name, relationship: 'self', initials: initialsOf(name) };
}

/** The saved travelers, with the account holder first when none of them is marked as self. A new account therefore lists one traveler, "You". */
export function withHolder(stored: readonly Traveler[], holder: Traveler): Traveler[] {
  return stored.some((t) => t.relationship === 'self') ? [...stored] : [holder, ...stored];
}

/** Where a traveler appears: the trips they are on, the bookings and expenses that name them, and the payments they made or received. */
export type TravelerUsage = { trips: number; bookings: number; expenses: number; payments: number };

/** Counts where one traveler is used, across the account's trips, their details and their ledgers. */
export function travelerUsage(id: string, { trips, details, expenses, settlements }: {
  trips: readonly Trip[];
  details: Readonly<Record<string, TripDetail>>;
  expenses: readonly Expense[];
  settlements: readonly Settlement[];
}): TravelerUsage {
  return {
    trips: trips.filter((t) => t.travelers.includes(id)).length,
    bookings: Object.values(details).flatMap((d) => d.bookings).filter((b) => b.travelers?.includes(id)).length,
    expenses: expenses.filter((e) => involves(e, id)).length,
    payments: settlements.filter((s) => s.from_traveler === id || s.to_traveler === id).length,
  };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Why a removal is refused when some trip details or expenses could not be read in full, or
 * null when every one was. An unreadable booking or expense may still name the
 * traveler, so without the whole picture removal could leave a record pointing
 * at nobody.
 */
export function unreadableBlock(name: string, unreadable: number): string | null {
  return unreadable > 0
    ? `Some trip details or expenses could not be read, so we can't tell whether ${name} is on a booking or an expense. Reload and try again.`
    : null;
}

/**
 * Why a traveler cannot be removed, or null when they can. A traveler on a
 * booking, an expense or a recorded payment stays, because removing them would change what those
 * records say (rule O-26). Being on a trip alone does not block: removal takes
 * them off the trip.
 */
export function removalBlock(name: string, usage: TravelerUsage): string | null {
  const parts = [
    usage.bookings > 0 ? plural(usage.bookings, 'booking', 'bookings') : null,
    usage.expenses > 0 ? plural(usage.expenses, 'expense', 'expenses') : null,
    usage.payments > 0 ? plural(usage.payments, 'recorded payment', 'recorded payments') : null,
  ].filter((part): part is string => part !== null);
  if (parts.length === 0) return null;
  const last = parts[parts.length - 1];
  const list = parts.length === 1 ? last : `${parts.slice(0, -1).join(', ')} and ${last}`;
  return `${name} is on ${list}, so cannot be removed.`;
}

/** The name to show for a traveler id. An old record can name someone who is no longer on the account. */
export function travelerName(travelers: readonly Traveler[], id: string): string {
  return travelers.find((t) => t.id === id)?.name ?? 'Former traveler';
}
