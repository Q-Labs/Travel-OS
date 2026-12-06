import { expect, test } from '@playwright/test';

// #137: with `signin-google` set, the Google button appears. Apple is never offered.
test('the sign-in page offers Google when its flag is set, and never Apple', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('button', { name: /Continue with Google/i })).toBeVisible();
  await expect(page.getByRole('button', { name: /Apple/i })).toHaveCount(0);
});
