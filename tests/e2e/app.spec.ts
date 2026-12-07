import { expect, test, type Page } from '@playwright/test';
import type { Square } from '../../src/db/schema';
import { knightDistance } from '../../src/engine/knightRoute';

async function waitForPaint(page: Page): Promise<void> {
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
}

function isDarkSquare(sq: string): boolean {
  const file = sq.charCodeAt(0) - 97;
  const rank = sq.charCodeAt(1) - 49;
  return (file + rank) % 2 === 0;
}

function isGeometryLinked(piece: 'bishop' | 'knight', a: string, b: string): boolean {
  const df = Math.abs(a.charCodeAt(0) - b.charCodeAt(0));
  const dr = Math.abs(a.charCodeAt(1) - b.charCodeAt(1));
  if (piece === 'bishop') return df !== 0 && df === dr;
  return (df === 1 && dr === 2) || (df === 2 && dr === 1);
}

async function answerColorRep(page: Page, expectedCorrect: boolean): Promise<void> {
  await waitForPaint(page);
  const sq = (await page.getByTestId('color-prompt').innerText()).trim();
  const dark = isDarkSquare(sq);
  const pickDark = expectedCorrect ? dark : !dark;
  await page.getByTestId(pickDark ? 'answer-dark' : 'answer-light').click();
}

async function clickBoardSquare(page: Page, testId: string, sq: string): Promise<void> {
  const board = page.getByTestId(testId);
  const orientation = (await board.getAttribute('data-orientation')) ?? 'white';
  const box = await board.boundingBox();
  if (!box) throw new Error(`Missing boundingBox for ${testId}`);
  const file = sq.charCodeAt(0) - 97;
  const rank = sq.charCodeAt(1) - 49;
  const col = orientation === 'white' ? file : 7 - file;
  const row = orientation === 'white' ? 7 - rank : rank;
  await board.click({
    position: {
      x: ((col + 0.5) / 8) * box.width,
      y: ((row + 0.5) / 8) * box.height,
    },
  });
}

async function answerCoordRep(page: Page, expectedCorrect: boolean): Promise<void> {
  await waitForPaint(page);
  const sq = (await page.getByTestId('coord-prompt').innerText()).trim();
  const target = expectedCorrect ? sq : sq === 'a1' ? 'h8' : 'a1';
  await clickBoardSquare(page, 'coord-board', target);
}

async function answerNameRep(page: Page, expectedCorrect: boolean, method: 'keyboard' | 'buttons' = 'keyboard'): Promise<void> {
  await waitForPaint(page);
  const marked = page.locator('[data-testid="name-board"] g[data-square]:has(rect:nth-of-type(2))');
  const sq = (await marked.getAttribute('data-square')) ?? '';
  if (!sq) throw new Error('Could not find highlighted square on name-board');
  const chosen = expectedCorrect ? sq : sq === 'a1' ? 'h8' : 'a1';
  if (method === 'keyboard') {
    await page.keyboard.press(chosen[0]!);
    await page.keyboard.press(chosen[1]!);
  } else {
    await page.getByTestId(`name-file-${chosen[0]}`).click();
    await page.getByTestId(`name-rank-${chosen[1]}`).click();
  }
}

async function answerGeometryRep(page: Page, expectedCorrect: boolean): Promise<void> {
  await waitForPaint(page);
  const pairText = (await page.getByTestId('geo-prompt').innerText()).trim();
  const [a, b] = pairText.split('↔').map((s) => s.trim());
  if (!a || !b) throw new Error(`Unexpected geo-prompt text: ${pairText}`);
  const headerText = (await page.getByTestId('geo-prompt').locator('..').innerText()).toLowerCase();
  const piece: 'bishop' | 'knight' = headerText.includes('knight') ? 'knight' : 'bishop';
  const linked = isGeometryLinked(piece, a, b);
  const pickYes = expectedCorrect ? linked : !linked;
  await page.getByTestId(pickYes ? 'answer-yes' : 'answer-no').click();
}

async function answerKnightRep(page: Page): Promise<void> {
  await waitForPaint(page);
  const prompt = page.getByTestId('knight-prompt');
  const a = (await prompt.getAttribute('data-a')) as Square;
  const b = (await prompt.getAttribute('data-b')) as Square;
  await page.getByTestId(`knight-answer-${knightDistance(a, b)}`).click();
}

async function answerRelativeRep(page: Page): Promise<void> {
  await waitForPaint(page);
  const sq = (await page.getByTestId('relative-prompt').getAttribute('data-square'))!;
  await page.getByTestId(`relative-file-${sq[0]}`).dispatchEvent('pointerdown', { button: 0 });
  await page.getByTestId(`relative-rank-${sq[1]}`).dispatchEvent('pointerdown', { button: 0 });
}

test('Color Parity: 3 correct reps and 1 miss', async ({ page }) => {
  await page.goto('/#/drill/color');
  await expect(page.getByTestId('color-prompt')).toHaveText(/^[a-h][1-8]$/);

  for (let i = 1; i <= 3; i++) {
    await answerColorRep(page, true);
    await expect(page.getByTestId('drill-progress')).toHaveText(`${i}/40 · ${i} ✓`);
  }

  await answerColorRep(page, false);
  await expect(page.getByTestId('drill-progress')).toHaveText('4/40 · 3 ✓');
  await expect(page.getByTestId('drill-feedback')).not.toBeEmpty();
});

test('Coordinate Lock: 3 correct reps and 1 miss', async ({ page }) => {
  await page.goto('/#/drill/coordinates');
  await expect(page.getByTestId('coord-prompt')).toHaveText(/^[a-h][1-8]$/);

  for (let i = 1; i <= 3; i++) {
    await answerCoordRep(page, true);
    await expect(page.getByTestId('drill-progress')).toHaveText(`${i}/40 · ${i} ✓`);
  }

  await answerCoordRep(page, false);
  await expect(page.getByTestId('drill-progress')).toHaveText('4/40 · 3 ✓');
  await expect(page.getByTestId('drill-feedback')).toContainText('instead of');
});

test('Name the Square: 3 correct reps and 1 miss', async ({ page }) => {
  await page.goto('/#/drill/name');
  await expect(page.getByTestId('name-board')).toBeVisible();

  await answerNameRep(page, true, 'keyboard');
  await expect(page.getByTestId('drill-progress')).toHaveText('1/40 · 1 ✓');
  await answerNameRep(page, true, 'buttons');
  await expect(page.getByTestId('drill-progress')).toHaveText('2/40 · 2 ✓');
  await answerNameRep(page, true, 'keyboard');
  await expect(page.getByTestId('drill-progress')).toHaveText('3/40 · 3 ✓');

  await answerNameRep(page, false, 'buttons');
  await expect(page.getByTestId('drill-progress')).toHaveText('4/40 · 3 ✓');
  await expect(page.getByTestId('drill-feedback')).toContainText('you said');
});

test('Diagonal & Knight: 3 correct reps and 1 miss reveal', async ({ page }) => {
  await page.goto('/#/drill/geometry');
  await expect(page.getByTestId('geo-prompt')).toContainText('↔');

  for (let i = 1; i <= 3; i++) {
    await answerGeometryRep(page, true);
    await expect(page.getByTestId('drill-progress')).toHaveText(`${i}/40 · ${i} ✓`);
  }

  await answerGeometryRep(page, false);
  await expect(page.getByTestId('drill-progress')).toHaveText('4/40 · 3 ✓');
  await expect(page.getByTestId('drill-feedback')).not.toBeEmpty();
  await expect(page.getByTestId('geo-reveal')).toBeVisible();
  await page.keyboard.press(' ');
  await expect(page.getByTestId('geo-reveal')).toBeHidden();
});

test('Settings, full 50-rep Warmup, and Diagnostics', async ({ page, viewport }) => {
  await page.goto('/#/');
  if (viewport && viewport.width < 768) {
    await page.getByTestId('mobile-settings-link').click();
  } else {
    await page.getByRole('link', { name: 'Settings' }).click();
  }
  await expect(page.getByTestId('settings-parity-status')).toBeVisible();
  await page.getByTestId('sound-toggle').click();
  await expect(page.getByTestId('sound-toggle')).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('session-length-slider').fill('25');
  await expect(page.getByTestId('session-length-value')).toHaveText('25 reps');

  await page.goto('/#/warmup');
  await expect(page.getByTestId('warmup-plan')).toBeVisible();
  await page.getByTestId('warmup-start').click();

  // R36: six stages (Relative Square joined as stage 4), still 50 reps.
  const stage = async (n: number, count: number, rep: () => Promise<void>) => {
    await expect(page.getByRole('heading', { name: new RegExp(`Stage ${n}/6`) })).toBeVisible();
    for (let i = 1; i <= count; i++) {
      await rep();
      if (i < count) await expect(page.getByTestId('drill-progress')).toHaveText(`${i}/${count} · ${i} ✓`);
    }
  };
  await stage(1, 9, () => answerColorRep(page, true));
  await stage(2, 13, () => answerCoordRep(page, true));
  await stage(3, 9, () => answerNameRep(page, true, 'buttons'));
  await stage(4, 6, () => answerRelativeRep(page));
  await stage(5, 7, () => answerGeometryRep(page, true));
  await stage(6, 6, () => answerKnightRep(page));

  await expect(page.getByTestId('warmup-summary')).toBeVisible();
  await expect(page.getByTestId('warmup-summary-table')).toBeVisible();
  await expect(page.getByTestId('warmup-total-time')).not.toBeEmpty();

  await page.goto('/#/stats');
  await expect(page.getByTestId('diagnostics')).toBeVisible();
  await expect(page.getByTestId('diag-heatmap')).toBeVisible();
  await expect(page.getByTestId('diagnostics')).toContainText('13 attempts'); // R36: Coordinate Lock has 13 warmup reps
});

test('No horizontal overflow on any route', async ({ page }) => {
  const routes = ['/', '/drill/color', '/drill/coordinates', '/drill/name', '/drill/geometry', '/ghost', '/play', '/warmup', '/stats', '/settings'];
  for (const r of routes) {
    await page.goto(`/#${r}`);
    await waitForPaint(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(overflow, `Horizontal overflow on ${r}`).toBe(false);
  }
});

test('PWA offline reload serves app and drills', async ({ page, context }) => {
  await page.goto('/#/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  const hasController = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
  if (!hasController) {
    await page.reload();
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
  }

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('warmup-cta')).toBeVisible();

  await page.goto('/#/drill/color');
  await expect(page.getByTestId('color-prompt')).toHaveText(/^[a-h][1-8]$/);
  await answerColorRep(page, true);
  await expect(page.getByTestId('drill-progress')).toHaveText('1/40 · 1 ✓');
});
