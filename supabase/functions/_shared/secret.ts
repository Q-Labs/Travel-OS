/**
 * Compares a presented secret with the configured one in time that does not
 * depend on where they differ. An unset (empty) secret matches nothing, so a
 * function that was deployed without one refuses every caller.
 */
export function secretsMatch(expected: string | undefined, presented: string): boolean {
  if (!expected) return false;
  const a = new TextEncoder().encode(expected);
  const b = new TextEncoder().encode(presented);
  let difference = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) difference |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return difference === 0;
}
