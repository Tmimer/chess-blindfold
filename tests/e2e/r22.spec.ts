import { expect, test, type Page } from '@playwright/test';

// R22 (M5): missed Ghost-Ply puzzles come back for review after 1, 3 and 7 days.

test.use({ serviceWorkers: 'block' });

// br1 is the puzzle we "missed"; 0I01N is the only other one, so a ladder pick is never br1.
const PUZZLES = {
  v: 1,
  puzzles: [
    ['br1', '6k1/5ppp/8/8/8/8/5PPP/R5K1 b - - 0 1', 'g8h8 a1a8', 1600, 'backRankMate'],
    ['0I01N', 'r1r3k1/3p1p1p/pq2p1p1/4P1N1/4Q2P/8/PPn2PP1/1K1R3R w - - 0 21', 'd1c1 b6b2 b1b2 a8b8 e4b4 b8b4', 2048, 'mateIn3'],
  ],
};
const BR1_FUTURE_FEN = '7k/5ppp/8/8/8/8/5PPP/R5K1 w - - 1 2';

function pieceOnFen(fen: string, sq: string): string {
  const rows = fen.split(' ')[0]!.split('/');
  const targetFile = sq.charCodeAt(0) - 97;
  const row = rows[8 - Number(sq[1])]!;
  let file = 0;
  for (const ch of row) {
    if (ch >= '1' && ch <= '8') file += Number(ch);
    else {
      if (file === targetFile) return `${ch === ch.toUpperCase() ? 'w' : 'b'}${ch.toUpperCase()}`;
      file++;
    }
  }
  return 'empty';
}

async function waitForPaint(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
}

async function seedGhost(page: Page, records: unknown[]): Promise<void> {
  await page.evaluate(
    (records) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('blindfold-trainer');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('ghostAttempts', 'readwrite');
          for (const r of records) tx.objectStore('ghostAttempts').put(r);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    records,
  );
}

async function readGhost(page: Page): Promise<{ puzzleId: string; review?: boolean; boardless?: boolean }[]> {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('blindfold-trainer');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const all = db.transaction('ghostAttempts').objectStore('ghostAttempts').getAll();
          all.onsuccess = () => {
            db.close();
            resolve(all.result);
          };
        };
      }),
  );
}

function missedBr1(timestamp: number, boardless: boolean) {
  return {
    sessionId: 'seed-r22',
    timestamp,
    puzzleId: 'br1',
    puzzleRating: 1600,
    themes: ['backRankMate'],
    plies: 1,
    orientation: 'white',
    checkSquare: 'g8',
    checkExpected: 'empty',
    checkAnswer: 'empty',
    checkCorrect: true,
    checkLatencyMs: 800,
    expectedUci: 'a1a8',
    userUci: 'a1b1',
    userInput: 'Rb1',
    moveCorrect: false,
    moveReason: 'wrong',
    moveLatencyMs: 1200,
    inputMethod: 'keyboard',
    ...(boardless ? { boardless: true } : {}),
  };
}

async function setup(page: Page, boardless: boolean): Promise<void> {
  await page.route('**/puzzles/ghost.json', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(PUZZLES) }),
  );
  await page.goto('/');
  await expect(page.getByTestId('warmup-cta')).toBeVisible();
  const twoDaysAgo = await page.evaluate(() => Date.now() - 2 * 86_400_000);
  await seedGhost(page, [missedBr1(twoDaysAgo, boardless)]);
  await page.reload();
}

async function solveBr1(page: Page): Promise<void> {
  await page.getByTestId('ghost-start').click();
  await page.getByTestId('ghost-show-all').click();
  await expect(page.getByTestId('ghost-page')).toHaveAttribute('data-phase', 'check');
  await waitForPaint(page);
  const sq = (await page.getByTestId('ghost-check-square').innerText()).trim();
  await page.getByTestId(`check-btn-${pieceOnFen(BR1_FUTURE_FEN, sq)}`).click();
  await expect(page.getByTestId('ghost-page')).toHaveAttribute('data-phase', 'move');
  await waitForPaint(page);
  await page.getByTestId('ghost-move-input').fill('Ra8#');
  await page.getByTestId('ghost-move-input').press('Enter');
  await expect(page.getByTestId('ghost-page')).toHaveAttribute('data-phase', 'feedback');
  await expect(page.getByTestId('ghost-feedback-move')).toContainText('✓');
}

test('R22: a missed puzzle is due again; the Dashboard card opens its review, and passing it moves it on', async ({ page }) => {
  await setup(page, false);

  const card = page.getByTestId('dashboard-review-card');
  await expect(page.getByTestId('review-due-count')).toHaveText('1');
  await expect(card).toContainText('1 board');
  await card.click();

  await expect(page.getByTestId('ghost-review-status')).toContainText('1 left');
  await expect(page.getByTestId('ghost-page')).toHaveAttribute('data-phase', 'study');
  await solveBr1(page);
  await expect(page.getByTestId('ghost-solution')).toContainText('Ra8#');

  await page.getByTestId('ghost-next').click();
  await expect(page.getByTestId('ghost-review-notice')).toContainText('All due reviews done');
  await expect(page.getByTestId('ghost-review-status')).toHaveCount(0);

  const rows = await readGhost(page);
  const reviewRows = rows.filter((r) => r.review === true);
  expect(reviewRows).toHaveLength(1);
  expect(reviewRows[0]).toMatchObject({ puzzleId: 'br1' });

  // Passed the 1-day review: still in review (3 days next), nothing due now.
  await page.goto('/#/');
  await expect(card).toContainText('Missed-puzzle review');
  await expect(page.getByTestId('review-due-count')).toHaveCount(0);
});

test('R22: the review link opens the mode that has reviews due, and the start button sits on top', async ({ page }) => {
  await setup(page, true);
  await expect(page.getByTestId('dashboard-review-card')).toContainText('1 no board');

  // Open Ghost-Ply directly in board mode: no board-mode review, so no button.
  await page.goto('/#/ghost');
  await expect(page.getByTestId('ghost-mode-board')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('ghost-review-start')).toHaveCount(0);

  // Switch to no board: the review button appears there and starts the review.
  await page.getByTestId('ghost-mode-boardless').click();
  await expect(page.getByTestId('ghost-review-start')).toContainText('1 due');
  await page.getByTestId('ghost-review-start').click();
  await expect(page.getByTestId('ghost-review-status')).toBeVisible();
  await expect(page.getByTestId('ghost-piece-list')).toContainText('Ra1');

  // Stop review returns to the ladder; the button comes back.
  await page.getByTestId('ghost-review-stop').click();
  await expect(page.getByTestId('ghost-review-start')).toContainText('1 due');

  // The Dashboard link switches a board-mode page to no board by itself.
  await page.getByTestId('ghost-mode-board').click();
  await page.goto('/#/');
  await page.getByTestId('dashboard-review-card').click();
  await expect(page.getByTestId('ghost-mode-boardless')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('ghost-review-status')).toContainText('1 left');
});
