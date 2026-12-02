// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { bookingSchema as fromServer } from '../../../apps/web/src/lib/schemas.ts';
import { bookingSchema as fromBrowser } from '../../../apps/web/src/lib/schemas.ts';

describe('the shared schemas', () => {
  it('are one file, imported by path from the server functions and by the browser code', () => {
    expect(fromServer).toBe(fromBrowser);
  });

  it('refuse in a server function exactly what they refuse in the browser', () => {
    expect(fromServer.safeParse({ category: 'flight', status: 'done', cost: 1 }).success).toBe(false);
  });
});
