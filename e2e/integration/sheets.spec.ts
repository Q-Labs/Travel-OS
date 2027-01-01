import { expect, test } from '@playwright/test';

// What Cobalt's Modal gives a sheet, and jsdom cannot show (#75, #135).
test.describe('Traveler sheets from a keyboard', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/app/travelers');
    await page.getByRole('button', { name: 'Add a traveler' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Name')).toBeFocused();
    // `:modal` is the browser's word that it opened this as a modal dialog. That is what makes the page behind it inert,
    // and what Android's back gesture closes (#236).
    await expect(page.locator('dialog:modal')).toHaveCount(1);
  });

  test('Tab never reaches the page behind the sheet', async ({ page }) => {
    // Between the last control and the first, focus may visit the browser's own controls: the page then reports <body>.
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => !!document.activeElement?.closest('dialog') || document.activeElement === document.body)).toBe(true);
    }
  });

  test('a click cannot reach the page behind it', async ({ page }) => {
    const add = (await page.getByRole('button', { name: 'Add a traveler', includeHidden: true }).boundingBox())!;
    const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.tagName, [add.x + add.width / 2, add.y + add.height / 2]);
    expect(hit).toBe('DIALOG');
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
