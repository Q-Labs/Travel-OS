/**
 * An id for a new row, made in the browser (decision 0004). A form makes its id
 * once, when it opens, and sends the same id every time Save is pressed: if the
 * reply to the first press is lost and the person presses again, the second
 * write finds the same row and does not add another.
 */
export function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}
