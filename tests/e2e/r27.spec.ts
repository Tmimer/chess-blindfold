import { expect, test, type Page } from '@playwright/test';

// R27 (M5): Relative Square, squares named from a side's own point of view.

test.use({ serviceWorkers: 'block' });

async function waitForPaint(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
}

/** The same file with the rank mirrored (the classic Black-side error). */
const rankFlip = (sq: string) => `${sq[0]}${9 - Number(sq[1])}`;

test('R27: Relative Square answers by keys and buttons; a miss explains and shows the board from that side', async ({ page }) => {
  await page.goto('/#/drill/relative');
  const prompt = page.getByTestId('relative-prompt');
  await expect(prompt).toBeVisible();

  for (let i = 0; i < 3; i++) {
    await waitForPaint(page);
    const sq = (await prompt.getAttribute('data-square'))!;
    await page.keyboard.press(sq[0]!);
    await expect(page.getByTestId('relative-entry')).toHaveText(`${sq[0]}_`);
    await page.keyboard.press(sq[1]!);
    await expect(page.getByTestId('drill-progress')).toContainText(String(i + 1));
  }

  // One by buttons.
  await waitForPaint(page);
  const sq = (await prompt.getAttribute('data-square'))!;
  await page.getByTestId(`relative-file-${sq[0]}`).dispatchEvent('pointerdown', { button: 0 });
  await page.getByTestId(`relative-rank-${sq[1]}`).dispatchEvent('pointerdown', { button: 0 });
  await expect(page.getByTestId('drill-progress')).toContainText('4');

  // A miss: answer with the rank flipped (never the same square, since 9 - r !== r).
  await waitForPaint(page);
  const target = (await prompt.getAttribute('data-square'))!;
  const side = (await prompt.getAttribute('data-side'))!;
  const wrong = rankFlip(target);
  await page.keyboard.press(wrong[0]!);
  await page.keyboard.press(wrong[1]!);
  await expect(page.getByTestId('drill-feedback')).toContainText(`you said ${wrong}`);
  await expect(page.getByTestId('relative-reveal')).toHaveAttribute('data-orientation', side);
  await page.keyboard.press(' ');
  await expect(page.getByTestId('relative-reveal')).toHaveCount(0);
});

test('R27: Relative Square is in the nav and fits a 375 px phone', async ({ page }) => {
  await page.goto('/#/');
  await expect(page.getByRole('link', { name: /Relative Square/ }).first()).toBeVisible();
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/#/drill/relative');
  await expect(page.getByTestId('relative-prompt')).toBeVisible();
  const box = await page.getByTestId('relative-file-a').boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(48);
  await waitForPaint(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
});
