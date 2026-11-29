import { expect, test } from '@playwright/test';

// These run against the built app (`npm run preview`) in demo mode, which is
// how the whole suite runs: no Supabase, no sign-in, sample data in memory.

test.describe('Demo build', () => {
  for (const path of ['/login', '/app/pipeline', '/app/inbox', '/app/calendar', '/app/archive', '/app/trip/tr-lisbon']) {
    test(`${path} works and says it is demo data`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole('status').filter({ hasText: 'Demo data' })).toBeVisible();
    });
  }

  test('makes no request to Supabase', async ({ page }) => {
    const requests: string[] = [];
    page.on('request', (request) => requests.push(request.url()));
    await page.goto('/app/pipeline');
    await expect(page.locator('.tcard-dest', { hasText: 'Kyoto' })).toBeVisible();
    await page.goto('/app/inbox');
    await expect(page.locator('.inbox-row').first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(requests.filter((url) => /supabase\.(co|in)/.test(url))).toEqual([]);
  });

  test('a change made in the demo is gone after a reload', async ({ page }) => {
    await page.goto('/app/trip/tr-lisbon');
    await page.getByText('Packing', { exact: false }).first().click();
    const count = page.locator('.trip-tab-count').filter({ hasText: '/' }).first();
    await expect(count).toBeVisible();
    const before = await count.innerText();
    await page.locator('button.packing-item:not(.done)').first().click();
    await expect(count).not.toHaveText(before);
    await page.reload();
    await page.getByText('Packing', { exact: false }).first().click();
    await expect(page.locator('.trip-tab-count').filter({ hasText: '/' }).first()).toHaveText(before);
  });
});
