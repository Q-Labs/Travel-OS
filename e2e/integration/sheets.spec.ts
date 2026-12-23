import { expect, test } from '@playwright/test';

// What the browser's own modal dialog gives a sheet, and jsdom cannot show (#135).
test.describe('Traveler sheets from a keyboard', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/app/travelers');
    await page.getByRole('button', { name: 'Add a traveler' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Name')).toBeFocused();
  });

  test('Tab never reaches the page behind the sheet', async ({ page }) => {
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      // Between the last control and the first, focus passes through the browser itself (body).
      expect(await page.evaluate(() => document.activeElement === document.body || !!document.activeElement?.closest('dialog'))).toBe(true);
    }
  });

  test('Esc closes it and gives focus back to the button that opened it', async ({ page }) => {
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Add a traveler' })).toBeFocused();
  });

  test('Enter in the name field saves', async ({ page }) => {
    await page.keyboard.type('Nia');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('list', { name: 'Travelers' })).toContainText('Nia');
    await expect(page.getByText('Saved.')).toBeVisible();
  });
});
