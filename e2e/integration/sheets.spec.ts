import { expect, test } from '@playwright/test';

// What Cobalt's Modal gives a sheet, and jsdom cannot show (#75, #135).
test.describe('Traveler sheets from a keyboard', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/app/travelers');
    await page.getByRole('button', { name: 'Add a traveler' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Name')).toBeFocused();
    // Cobalt's Modal takes focus a few milliseconds before it answers Esc and Tab. It makes the page inert in the same step.
    await expect(page.locator('#root')).toHaveAttribute('inert');
  });

  test('Tab never reaches the page behind the sheet', async ({ page }) => {
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(true);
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
