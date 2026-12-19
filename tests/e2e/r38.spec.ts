import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('R38 review: the calibration copy button says so when the clipboard refuses, then resets', async ({ page }) => {
  await page.addInitScript(() => {
    const stub = { writeText: () => Promise.reject(new Error('blocked')) };
    Object.defineProperty(navigator, 'clipboard', { value: stub, configurable: true });
  });
  await page.goto('/#/stats');
  const copyBtn = page.getByTestId('calibration-copy');
  await expect(copyBtn).toBeEnabled();
  await copyBtn.click();
  await expect(copyBtn).toContainText('Copy failed');
  await expect(copyBtn).toContainText('Copy calibration summary', { timeout: 5000 });
});
