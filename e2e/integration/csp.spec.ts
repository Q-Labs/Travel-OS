import { expect, test, type Page } from '@playwright/test';

// `vite preview` does not read public/_headers, Netlify does. So these tests fetch the file the
// build copied into dist/ (proof it travels with the upload), apply its headers to every response
// the browser gets, and then use the app. A Content-Security-Policy violation fails the test (#123).

type Violation = { directive: string; blocked: string };

async function applySiteHeaders(page: Page, baseURL: string | undefined): Promise<Record<string, string>> {
  const text = await (await page.request.get('/_headers')).text();
  const headers: Record<string, string> = {};
  let inAll = false;
  for (const line of text.split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      inAll = line.trim() === '/*';
      continue;
    }
    if (!inAll) continue;
    const i = line.indexOf(':');
    headers[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  // Only the site's own responses: Netlify sets headers on those, and an outside origin's reply is not ours to change.
  const site = new URL(baseURL ?? 'http://localhost:4173').origin;
  await page.route((url) => url.origin === site, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), ...headers } });
  });
  return headers;
}

/** Collect every CSP violation the page reports, from the first script on. */
async function watchViolations(page: Page): Promise<Violation[]> {
  const found: Violation[] = [];
  await page.exposeFunction('reportViolation', (v: Violation) => found.push(v));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      void (window as unknown as { reportViolation: (v: Violation) => void }).reportViolation({
        directive: e.violatedDirective,
        blocked: e.blockedURI,
      });
    });
  });
  return found;
}

test.describe('Content-Security-Policy on the built app', () => {
  test('is sent with the other security headers on the document', async ({ page, baseURL }) => {
    const sent = await applySiteHeaders(page, baseURL);
    const response = await page.goto('/app/pipeline');
    const got = response?.headers() ?? {};
    for (const name of [
      'strict-transport-security',
      'x-content-type-options',
      'x-frame-options',
      'referrer-policy',
      'permissions-policy',
      'content-security-policy',
    ]) {
      expect(got[name], name).toBeTruthy();
    }
    expect(Object.keys(sent)).toContain('Content-Security-Policy');
  });

  for (const path of ['/login', '/app/pipeline', '/app/inbox', '/app/calendar', '/app/archive', '/app/trip/tr-lisbon']) {
    test(`${path} runs with no violation`, async ({ page, baseURL }) => {
      await applySiteHeaders(page, baseURL);
      const violations = await watchViolations(page);
      const consoleErrors: string[] = [];
      page.on('console', (m) => {
        if (m.type() === 'error' && /Content Security Policy/i.test(m.text())) consoleErrors.push(m.text());
      });
      await page.goto(path); // a deep link: _redirects serves the app for it on Netlify
      await expect(page.getByRole('status').filter({ hasText: 'Demo data' })).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect(violations).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });
  }

  test('blocks a request to an origin that is not on the list', async ({ page, baseURL }) => {
    await applySiteHeaders(page, baseURL);
    const violations = await watchViolations(page);
    await page.goto('/app/pipeline');
    const outcome = await page.evaluate(() =>
      fetch('https://not-on-the-list.example/ping').then(
        () => 'allowed',
        () => 'blocked',
      ),
    );
    expect(outcome).toBe('blocked');
    await expect.poll(() => violations.map((v) => v.directive)).toContain('connect-src');
  });

  test('blocks an inline script', async ({ page, baseURL }) => {
    await applySiteHeaders(page, baseURL);
    const violations = await watchViolations(page);
    await page.goto('/app/pipeline');
    await page.evaluate(() => {
      const s = document.createElement('script');
      s.textContent = 'window.__ran = true';
      document.head.append(s);
    });
    expect(await page.evaluate(() => (window as unknown as { __ran?: boolean }).__ran)).toBeUndefined();
    await expect.poll(() => violations.map((v) => v.directive)).toContain('script-src-elem');
  });
});
