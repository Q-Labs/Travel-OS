// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// public/_headers and public/_redirects are the site's own configuration: Netlify reads them from
// the prebuilt upload, so a preview and production behave the same (#123). These read the files as
// text and pin what the browser relies on. They do not run Netlify; the end-to-end suite applies
// the same headers to the built app and fails on any Content-Security-Policy violation.

const root = join(__dirname, '..', '..', '..');
const read = (file: string) => readFileSync(join(root, file), 'utf8');

/** The header block for one path pattern, as name → value. */
function headersFor(pattern: string): Record<string, string> {
  const out: Record<string, string> = {};
  let inBlock = false;
  for (const line of read('public/_headers').split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      inBlock = line.trim() === pattern;
      continue;
    }
    if (!inBlock) continue;
    const i = line.indexOf(':');
    out[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
  }
  return out;
}

/** The Content-Security-Policy of every path, as directive → sources. */
function policy(): Record<string, string[]> {
  const csp = headersFor('/*')['content-security-policy'] ?? '';
  return Object.fromEntries(
    csp
      .split(';')
      .map((d) => d.trim().split(/\s+/))
      .filter((d) => d[0])
      .map(([name, ...sources]) => [name, sources]),
  );
}

const origin = (url: string) => new URL(url).origin;

/** The Supabase project the site proxies the calendar feed to: the one project this app talks to. */
const supabaseOrigin = () => {
  const rule = read('public/_redirects')
    .split('\n')
    .find((l) => l.startsWith('/api/calendar/:token'));
  return origin(rule?.split(/\s+/)[1] ?? '');
};

describe('public/_headers', () => {
  it('exists, and is the file the build copies into dist/', () => {
    expect(existsSync(join(root, 'public/_headers'))).toBe(true);
  });

  it('sets the standard security headers on every path', () => {
    const h = headersFor('/*');
    expect(Number(/max-age=(\d+)/.exec(h['strict-transport-security'] ?? '')?.[1])).toBeGreaterThanOrEqual(31536000);
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['x-frame-options']).toBe('DENY');
    expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(h['permissions-policy']).toMatch(/camera=\(\)/);
    expect(h['permissions-policy']).toMatch(/microphone=\(\)/);
    expect(h['content-security-policy']).toBeTruthy();
  });

  it('keeps location and other sensors off: no screen asks for them', () => {
    const permissions = headersFor('/*')['permissions-policy'] ?? '';
    for (const feature of ['geolocation', 'payment', 'usb']) expect(permissions).toContain(`${feature}=()`);
  });
});

describe('the Content-Security-Policy', () => {
  it('denies by default, and forbids plugins, framing and a changed base address', () => {
    const p = policy();
    expect(p['default-src']).toEqual(["'self'"]);
    expect(p['object-src']).toEqual(["'none'"]);
    expect(p['frame-ancestors']).toEqual(["'none'"]);
    expect(p['base-uri']).toEqual(["'self'"]);
    expect(p['form-action']).toEqual(["'self'"]);
  });

  it('runs only scripts that come from the site itself: no inline script, no eval', () => {
    expect(policy()['script-src']).toEqual(["'self'"]);
  });

  it('lets the browser call exactly the Supabase project and the three keyless APIs', () => {
    const supabase = supabaseOrigin();
    expect(new Set(policy()['connect-src'])).toEqual(
      new Set([
        "'self'",
        supabase,
        supabase.replace('https://', 'wss://'), // Realtime: the inbox updates over a websocket
        'https://api.open-meteo.com',
        'https://geocoding-api.open-meteo.com',
        'https://api.frankfurter.dev',
        'https://en.wikipedia.org',
      ]),
    );
  });

  it('allows every origin the browser clients in lib/ name, so none is blocked', () => {
    const allowed = policy()['connect-src'] ?? [];
    for (const file of ['lib/clients/openMeteo.ts', 'lib/clients/frankfurter.ts', 'lib/clients/wikipedia.ts']) {
      const named = [...read(`apps/web/src/${file}`).matchAll(/'(https:\/\/[^'/]+)[^']*'/g)].map((m) => m[1]);
      expect(named.length, file).toBeGreaterThan(0);
      for (const o of named) expect(allowed, `${file} calls ${o}`).toContain(o);
    }
  });

  it('allows images from the site, and Wikipedia’s two image hosts only', () => {
    // The summary API serves thumbnails from thumb.wikimedia.org and full images from upload.wikimedia.org.
    expect(new Set(policy()['img-src'])).toEqual(
      new Set(["'self'", 'data:', 'https://upload.wikimedia.org', 'https://thumb.wikimedia.org']),
    );
  });

  it('takes styles from the site, and Cobalt’s web fonts from Google Fonts only', () => {
    // Cobalt's stylesheet imports its three typefaces from Google Fonts: the stylesheet from
    // fonts.googleapis.com and the font files from fonts.gstatic.com.
    expect(new Set(policy()['style-src'])).toEqual(new Set(["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com']));
    expect(new Set(policy()['font-src'])).toEqual(new Set(["'self'", 'data:', 'https://fonts.gstatic.com']));
  });

  it('names no wildcard and no scheme-only source other than data: images', () => {
    for (const [directive, sources] of Object.entries(policy())) {
      for (const s of sources) {
        expect(s, `${directive} ${s}`).not.toMatch(/\*|^https?:$|^wss?:$/);
      }
    }
  });
});

describe('public/_redirects', () => {
  it('serves the app for a deep link such as /app/trip/<id>, after the calendar proxy', () => {
    const rules = read('public/_redirects')
      .split('\n')
      .filter((l) => l.trim() && !l.startsWith('#'))
      .map((l) => l.split(/\s+/));
    expect(rules[rules.length - 1]).toEqual(['/*', '/index.html', '200']);
  });
});
