import { expect, test } from '@playwright/test';

// #137: a build with no flags set shows nothing advertised, half-built or invented.
test.describe('MVP surface, no flags set', () => {
  test('the sidebar has no Settings link and no Tweaks entry', async ({ page }) => {
    await page.goto('/app/pipeline');
    await expect(page.getByRole('button', { name: 'Integrations' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Tweaks' })).toHaveCount(0);
    await expect(page.getByText('Settings', { exact: true })).toHaveCount(0);
  });

  test('the pipeline shows no price-drop insight and no annual target', async ({ page }) => {
    await page.goto('/app/pipeline');
    await expect(page.locator('.insights')).toBeVisible();
    await expect(page.getByText(/dropped/i)).toHaveCount(0);
    await expect(page.getByText(/spend of|of annual/i)).toHaveCount(0);
  });

  test('every integration row works or says to forward the email', async ({ page }) => {
    await page.goto('/app/pipeline');
    await page.getByRole('button', { name: 'Integrations' }).click();
    await expect(page.locator('.integ-row')).toHaveCount(4);
    await expect(page.getByText(/not built|not wired/i)).toHaveCount(0);
  });
});
