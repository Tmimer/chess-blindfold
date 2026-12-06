import { expect, test, type Page } from '@playwright/test';
import type { Square } from '../../src/db/schema';
import { SLIDER_NEVER, sliderDistance, type SliderPiece } from '../../src/engine/sliderRoute';

// R23 (M5): Slider Route, a rook/bishop/queen around your own pawns, no board.

test.use({ serviceWorkers: 'block' });

async function waitForPaint(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
}

async function readPrompt(page: Page) {
  const el = page.getByTestId('slider-prompt');
  const piece = (await el.getAttribute('data-piece')) as SliderPiece;
  const from = (await el.getAttribute('data-from')) as Square;
  const to = (await el.getAttribute('data-to')) as Square;
  const blockers = ((await el.getAttribute('data-blockers')) ?? '').split(',').filter(Boolean) as Square[];
  return { piece, from, to, blockers, distance: sliderDistance(piece, from, to, blockers) };
}

const keyFor = (d: number) => (d === SLIDER_NEVER ? 'n' : String(d));
/** A wrong answer key for distance d. */
const wrongKey = (d: number) => (d === 1 ? '2' : '1');

test('R23: Slider Route answers by keys and buttons, a miss shows the route and the pawns', async ({ page }) => {
  await page.goto('/#/drill/slider');
  const progress = page.getByTestId('drill-progress');
  await expect(page.getByTestId('slider-prompt')).toBeVisible();
  await expect(page.getByTestId('slider-pawns')).toContainText('Pawns:');

  // Three correct answers by key.
  for (let i = 0; i < 3; i++) {
    await waitForPaint(page);
    const p = await readPrompt(page);
    const before = await page.getByTestId('slider-prompt').getAttribute('data-blockers');
    await page.keyboard.press(keyFor(p.distance));
    await expect(progress).toContainText(`${i + 1}`);
    await expect
      .poll(async () => `${await page.getByTestId('slider-prompt').getAttribute('data-from')}|${await page.getByTestId('slider-prompt').getAttribute('data-blockers')}`)
      .not.toBe(`${p.from}|${before}`);
  }

  // One correct answer by button.
  await waitForPaint(page);
  const p = await readPrompt(page);
  await page.getByTestId(p.distance === SLIDER_NEVER ? 'slider-answer-never' : `slider-answer-${p.distance}`).click();

  // A miss: explanation + reveal board with the piece and pawns drawn.
  await waitForPaint(page);
  const q = await readPrompt(page);
  await page.keyboard.press(wrongKey(q.distance));
  await expect(page.getByTestId('drill-feedback')).toContainText(q.distance === SLIDER_NEVER ? 'Never' : `${q.from} to ${q.to}`);
  const reveal = page.getByTestId('slider-reveal');
  await expect(reveal).toBeVisible();
  await expect(reveal.locator('text', { hasText: '♟' })).toHaveCount(q.blockers.length);
  await page.keyboard.press(' ');
  await expect(page.getByTestId('slider-reveal')).toHaveCount(0);
});

test('R23: Slider Route is in the nav and on the Dashboard, and fits a 375 px phone', async ({ page }) => {
  await page.goto('/#/');
  await expect(page.getByRole('link', { name: /Slider Route/ }).first()).toBeVisible();
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/#/drill/slider');
  await expect(page.getByTestId('slider-prompt')).toBeVisible();
  const box = await page.getByTestId('slider-answer-never').boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(48);
  await waitForPaint(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
  // The miss reveal fits too.
  const p = await readPrompt(page);
  await page.keyboard.press(wrongKey(p.distance));
  await expect(page.getByTestId('slider-reveal')).toBeVisible();
  await waitForPaint(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
});
