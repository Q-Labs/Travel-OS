import { expect, test } from '@playwright/test';

// The Budget tab in a real browser (#95, #96, #97). The rate service is answered
// here, so the suite does not depend on it.
test.describe('Expense ledger', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('https://api.frankfurter.dev/**', (route) =>
      route.fulfill({ json: { amount: 1, base: 'EUR', date: '2026-04-17', rates: { USD: 1.1 } } }));
    await page.goto('/app/trip/tr-mexico');
    await page.getByRole('tab', { name: 'Budget' }).click();
    await page.getByRole('radio', { name: 'Expenses' }).click();
  });

  test('an expense in another currency changes every spent figure and the balances', async ({ page }) => {
    await expect(page.locator('.trip-stats')).toContainText('$3,680 / $4,200');
    await page.getByRole('button', { name: 'Add expense' }).click();
    await page.getByLabel('What was it for?').fill('Mezcal to take home');
    await page.getByLabel('Amount', { exact: true }).fill('100');
    await page.getByLabel('Currency').selectOption('EUR');
    await expect(page.getByText('About $110.00 at €1 = $1.1000, the rate from Apr 17, 2026.')).toBeVisible();
    await page.getByRole('button', { name: 'Save expense' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText('Saved.', { exact: true })).toBeVisible();
    await expect(page.locator('.trip-stats')).toContainText('$3,790 / $4,200');
    // At this width the balances are beside the list.
    await expect(page.getByRole('complementary', { name: 'Balances' })).toContainText('$515.00');
  });

  test('deleting asks over the form, and Esc goes back to the form with what was typed', async ({ page }) => {
    await page.getByRole('button', { name: /Airport transfers/ }).click();
    await page.getByLabel('What was it for?').fill('Airport van');
    await page.getByRole('button', { name: 'Delete expense' }).click();
    await expect(page.getByRole('button', { name: 'Keep it' })).toBeFocused();
    // The question answers Esc from the moment the form under it is inert, a few milliseconds after it takes focus.
    await expect(page.locator('body > [inert]', { has: page.locator('#expense-description') })).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Delete this expense?' })).toHaveCount(0);
    await expect(page.getByLabel('What was it for?')).toHaveValue('Airport van');
    await page.getByRole('button', { name: 'Delete expense' }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.getByText('Expense deleted.')).toBeVisible();
    await expect(page.getByRole('button', { name: /Airport transfers/ })).toHaveCount(0);
  });

  test('a payment is recorded and can be undone', async ({ page }) => {
    await page.getByRole('radio', { name: 'Balances' }).click();
    await page.getByRole('button', { name: 'Mark as paid: Maren pays Quincy' }).click();
    await expect(page.getByText('Everyone is square')).toBeVisible();
    await page.getByRole('button', { name: 'Undo: Maren paid Quincy' }).last().click();
    await expect(page.getByText('Payment removed.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Mark as paid: Maren pays Quincy' })).toBeVisible();
  });

  test('nothing is wider than a phone', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    for (const view of ['Budget', 'Expenses', 'Balances']) {
      await page.getByRole('radiogroup', { name: 'Budget view' }).getByRole('radio', { name: view }).click();
      const [content, screen] = await page.evaluate(() => {
        const panel = document.querySelector('.trip-panel')!;
        return [panel.scrollWidth, panel.clientWidth];
      });
      expect(content, view).toBeLessThanOrEqual(screen);
    }
  });
});
