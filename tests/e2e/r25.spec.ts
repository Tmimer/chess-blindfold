import { expect, test, type Page } from '@playwright/test';

// R25 (M5): Black side, no board. "Solve as" in Ghost-Ply, "Your side" in Ray-Casting.

test.use({ serviceWorkers: 'block' });

// 'w': Black to move first, White solves. 'b': the mirror, Black solves.
const PUZZLES = {
  v: 1,
  puzzles: [
    ['w', '6k1/5ppp/8/8/8/8/5PPP/R5K1 b - - 0 1', 'g8h8 a1a8', 1600, 'backRankMate'],
    ['b', 'r5k1/5ppp/8/8/8/8/5PPP/6K1 w - - 0 1', 'g1h1 a8a1', 1600, 'backRankMate'],
  ],
};

async function mockPuzzles(page: Page) {
  await page.route('**/puzzles/ghost.json', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(PUZZLES) }),
  );
}

const firstLine = (page: Page, testId: string) =>
  page.getByTestId(testId).locator('[data-testid^="ghost-line-"], [data-testid^="ray-line-"]').first();

test('R25: Ghost-Ply "Solve as" Black gives Black-solved puzzles with Black listed first, and is remembered', async ({ page }) => {
  await mockPuzzles(page);
  await page.goto('/#/ghost');
  await page.getByTestId('ghost-mode-boardless').click();
  await expect(page.getByTestId('ghost-side-either')).toHaveAttribute('aria-pressed', 'true');
  // Either: White is listed first, whoever solves.
  await expect(firstLine(page, 'ghost-piece-list')).toHaveAttribute('data-testid', 'ghost-line-white');

  await page.getByTestId('ghost-side-black').click();
  for (let i = 0; i < 3; i++) {
    await expect(page.getByTestId('ghost-perspective-pill')).toContainText('YOU ARE BLACK');
    await expect(firstLine(page, 'ghost-piece-list')).toHaveAttribute('data-testid', 'ghost-line-black');
    await expect(page.getByTestId('ghost-line-black')).toContainText('Kg8, Ra8');
    // Next puzzle: give up through the phases.
    await page.getByTestId('ghost-start').click();
    await page.getByTestId('ghost-show-all').click();
    await page.getByTestId('check-btn-empty').dispatchEvent('pointerdown', { button: 0 });
    await page.getByTestId('ghost-give-up').dispatchEvent('pointerdown', { button: 0 });
    await page.getByTestId('ghost-next').click();
  }

  await page.reload();
  await expect(page.getByTestId('ghost-side-black')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('ghost-perspective-pill')).toContainText('YOU ARE BLACK');

  await page.getByTestId('ghost-side-white').click();
  await expect(page.getByTestId('ghost-perspective-pill')).toContainText('YOU ARE WHITE');
  await expect(firstLine(page, 'ghost-piece-list')).toHaveAttribute('data-testid', 'ghost-line-white');

  // In board mode, Black means a board seen from Black's side.
  await page.getByTestId('ghost-side-black').click();
  await page.getByTestId('ghost-mode-board').click();
  await expect(page.getByTestId('ghost-board')).toHaveAttribute('data-orientation', 'black');
});

test('R25: Ray-Casting "Your side" Black: Black to move, Black listed first, reveal board from Black', async ({ page }) => {
  await mockPuzzles(page);
  await page.goto('/#/drill/ray');
  await expect(page.getByTestId('ray-prompt')).toBeVisible();
  await page.getByTestId('ray-side-black').click();
  const prompt = page.getByTestId('ray-prompt');
  await expect(prompt).toHaveAttribute('data-first', 'black');
  expect((await prompt.getAttribute('data-fen'))!.split(' ')[1]).toBe('b');
  await expect(firstLine(page, 'ray-prompt')).toHaveAttribute('data-testid', 'ray-line-black');

  // Answer anything to see the reveal board.
  const yes = page.getByTestId('ray-yes');
  if (await yes.count()) await yes.dispatchEvent('pointerdown', { button: 0 });
  else if (await page.getByTestId('ray-count-0').count()) await page.getByTestId('ray-count-0').dispatchEvent('pointerdown', { button: 0 });
  else await page.getByTestId('ray-none').dispatchEvent('pointerdown', { button: 0 });
  await expect(page.getByTestId('ray-board')).toHaveAttribute('data-orientation', 'black');

  await page.setViewportSize({ width: 375, height: 667 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
});
