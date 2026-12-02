// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const rules = readFileSync(new URL('../../../public/_redirects', import.meta.url), 'utf8')
  .split('\n')
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith('#'))
  .map((line) => line.split(/\s+/));

describe('the calendar address on the site’s own domain', () => {
  it('is proxied to the calendar-feed function with the token as a query parameter', () => {
    const [from, to, status] = rules[0] ?? [];
    expect(from).toBe('/api/calendar/:token');
    expect(to).toMatch(/^https:\/\/[a-z0-9]+\.supabase\.co\/functions\/v1\/calendar-feed\?token=:token$/);
    // 200 makes it a proxy: the calendar app never sees a redirect and keeps its link.
    expect(status).toBe('200');
  });

  it('comes before the rule that sends every other path to the app', () => {
    expect(rules.findIndex((r) => r[0] === '/api/calendar/:token')).toBeLessThan(
      rules.findIndex((r) => r[0] === '/*'),
    );
  });
});
