import { expect, test } from '@playwright/test';

test.describe('Inbox dashboard', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/app/inbox');
    await expect(page.getByText('Inbox.')).toBeVisible();
    // The items arrive a moment after the page, so wait for them before any
    // test counts rows: `count()` does not wait.
    await expect(page.locator('.inbox-row').first()).toBeVisible();
  });

  test('renders inbox items from fixture data', async ({ page }) => {
    const rows = page.locator('.inbox-row');
    await expect(rows.first()).toBeVisible();
    const count = await rows.count();
    expect(count).toBeGreaterThan(0);
  });

  test('dismissing an item removes it from the list', async ({ page }) => {
    const rows = page.locator('.inbox-row');
    const initialCount = await rows.count();
    await page.getByRole('button', { name: /Dismiss/i }).first().click();
    await expect(rows).toHaveCount(initialCount - 1);
  });

  test('inbox count in sidebar matches rendered items', async ({ page }) => {
    const rows = page.locator('.inbox-row');
    const rowCount = await rows.count();
    // the Inbox link carries its count as a badge: "Inbox 6"
    const inboxLink = page.getByRole('link', { name: /^Inbox/ });
    await expect(inboxLink).toContainText(String(rowCount));
  });

  test('inbox subtitle shows correct item count', async ({ page }) => {
    const rows = page.locator('.inbox-row');
    const rowCount = await rows.count();
    await expect(page.getByText(`${rowCount} items`)).toBeVisible();
  });

  test('on a phone, a flight already on the trip can be replaced from the email', async ({ page }) => {
    await page.setViewportSize({ width: 402, height: 860 });
    await page.getByRole('button', { name: /^Review Itinerary attached/ }).click();
    await expect(page.getByText('This matches a flight already on the trip')).toBeVisible();
    // The two choices fill the bottom of the screen, whatever is scrolled.
    const [discard, file] = [page.getByRole('button', { name: 'Discard' }), page.getByRole('button', { name: 'File to trip' })];
    await expect(discard).toBeInViewport({ ratio: 1 });
    await expect(file).toBeInViewport({ ratio: 1 });
    await expect(file).toBeDisabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
    await page.getByRole('button', { name: 'Replace the existing one' }).click();
    await expect(page).toHaveURL(/\/app\/trip\/tr-iceland/);
    await expect(page.getByText('Filed to Reykjavík.')).toBeVisible();
  });
});
