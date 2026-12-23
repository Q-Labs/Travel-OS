import { expect, test } from '@playwright/test';

// The Tweaks panel is behind the `tweaks` flag (#137), so its snapshot is taken
// on the flags-on build.
test.describe('Visual snapshots, flags on', () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-04-20T14:00:00'));
  });

  test('tweaks panel open', async ({ page }) => {
    await page.goto('/app/pipeline');
    await page.getByRole('button', { name: 'Tweaks' }).click();
    await expect(page.locator('.tweaks-panel')).toBeVisible();
    await expect(page).toHaveScreenshot('tweaks-panel.png', { maxDiffPixelRatio: 0.02 });
  });
});
