import { expect, test, type Page } from '@playwright/test';

async function clickBoardSquare(page: Page, boardTestId: string, sq: string): Promise<void> {
  const wrap = page.getByTestId(boardTestId);
  const orientation = (await wrap.getAttribute('data-orientation')) ?? 'white';
  const cgBoard = wrap.locator('cg-board');
  const box = await cgBoard.boundingBox();
  if (!box) throw new Error(`Missing cg-board boundingBox for ${boardTestId}`);
  const file = sq.charCodeAt(0) - 97;
  const rank = sq.charCodeAt(1) - 49;
  const col = orientation === 'white' ? file : 7 - file;
  const row = orientation === 'white' ? 7 - rank : rank;
  await cgBoard.click({
    position: {
      x: ((col + 0.5) / 8) * box.width,
      y: ((row + 0.5) / 8) * box.height,
    },
  });
}

async function checkNoOverflow(page: Page, label: string): Promise<void> {
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(overflow, `Horizontal overflow at ${label}`).toBe(false);
}

test('Blindfold Game: play 2 moves as White vs 1320 Stockfish, illegal check, resign', async ({ page }) => {
  await page.goto('/#/play');
  await checkNoOverflow(page, 'play setup');

  await page.getByTestId('play-color-white').click();
  await page.getByTestId('play-elo-slider').fill('1320');
  await page.getByTestId('play-stage-normal').click();
  await page.getByTestId('play-start').click();

  const input = page.getByTestId('play-move-input');
  await expect(input).toBeEnabled({ timeout: 25_000 });
  await checkNoOverflow(page, 'play active');

  // Illegal input does not advance the move list
  await input.fill('Bc4');
  await input.press('Enter');
  await expect(page.getByTestId('play-illegal-msg')).toContainText('Illegal:');
  await expect(page.getByTestId('play-movelist')).toHaveText('–');

  // Legal move 1 -> engine replies
  await input.fill('e4');
  await input.press('Enter');
  await expect(page.getByTestId('play-movelist')).toHaveText(/^1\.\s+e4\s+\S+/, { timeout: 20_000 });
  await expect(input).toBeEnabled({ timeout: 20_000 });

  // Legal move 2 -> move list reaches 2. Nf3
  await input.fill('Nf3');
  await input.press('Enter');
  await expect(page.getByTestId('play-movelist')).toContainText('2. Nf3');

  // Two-click resign
  await page.getByTestId('play-resign').click();
  await page.getByTestId('play-resign-confirm').click();
  await expect(page.getByTestId('play-result')).toHaveText('0-1');
  await checkNoOverflow(page, 'play gameover');
});

test('Reconstruct Lab: place 2 right + 1 wrong and verify graded summary', async ({ page }) => {
  await page.goto('/#/lab/reconstruct');
  await expect(page.getByTestId('reconstruct-board')).toBeVisible();
  await checkNoOverflow(page, 'reconstruct editor');

  await page.getByTestId('brush-wK').click();
  await clickBoardSquare(page, 'reconstruct-board', 'e1');

  await page.getByTestId('brush-bK').click();
  await clickBoardSquare(page, 'reconstruct-board', 'e8');

  await page.getByTestId('brush-bQ').click();
  await clickBoardSquare(page, 'reconstruct-board', 'a1');

  await page.getByTestId('reconstruct-submit').click();
  await expect(page.getByTestId('reconstruct-summary')).toBeVisible();
  await expect(page.getByTestId('reconstruct-counts')).toContainText('2 correct');
  await expect(page.getByTestId('reconstruct-counts')).toContainText('1 wrong');
  await checkNoOverflow(page, 'reconstruct summary');
});
