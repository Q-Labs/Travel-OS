/**
 * What "today" is. One clock for the whole app: `AppProvider` reads it once and
 * every screen gets the same date from `useApp().today`, so a countdown, the
 * year ribbon and the greeting cannot disagree (#134). Pure functions take the
 * date as an argument instead of reading the clock themselves.
 */

/**
 * Local midnight of the calendar day a moment falls on. It is local so that it
 * lines up with a stored trip date such as `2026-06-11`, which `daysBetween`
 * reads as local midnight: a whole number of days apart, at any hour of the day.
 */
export function startOfDay(moment: Date = new Date()): Date {
  return new Date(moment.getFullYear(), moment.getMonth(), moment.getDate());
}

/** The local calendar day of a date as `YYYY-MM-DD`, the form trip dates are stored in. */
export function isoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * The day the sample trips were written around (20 April 2026). The app uses it
 * as "today" only while it runs on the sample data (a demo build, a local run
 * with no database, the tests), so the demo and the visual baselines do not
 * drift as the real date moves on. An account's own data always gets the device's date.
 */
export const DEMO_TODAY = new Date(2026, 3, 20);
