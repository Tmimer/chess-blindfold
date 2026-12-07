import { expect, test, type Page } from '@playwright/test';

// R26 (M5): Diagnostics for Slider Route, the review queue and commute runs; Stop closes a commute record.

test.use({ serviceWorkers: 'block' });

async function seed(page: Page, store: string, records: unknown[]): Promise<void> {
  await page.evaluate(
    ({ store, records }) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('blindfold-trainer');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction(store, 'readwrite');
          for (const r of records) tx.objectStore(store).put(r);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    { store, records },
  );
}

const slider = (ts: number, ok: boolean, kind: string, piece: string) => ({
  sessionId: 'seed-r26',
  timestamp: ts,
  drill: 'slider_route',
  drillVersion: 1,
  orientation: 'white',
  inputMethod: 'keyboard',
  targetSquare: 'a1',
  secondarySquare: 'a8',
  expected: '3',
  userAnswer: ok ? '3' : '1',
  isCorrect: ok,
  errorType: ok ? 'none' : 'other',
  ambiguous: false,
  latencyMs: 3000,
  latencyValid: true,
  meta: { piece, distance: 3, kind, blockers: ['a5'] },
});

const ghostMiss = (ts: number) => ({
  sessionId: 'seed-r26-g',
  timestamp: ts,
  puzzleId: 'p1',
  puzzleRating: 1600,
  themes: [],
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
});

test('R26: Diagnostics shows Slider Route by kind and piece, the review queue, and commute runs', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('warmup-cta')).toBeVisible();
  const now = await page.evaluate(() => Date.now());
  await seed(page, 'attempts', [
    slider(now - 5000, true, 'blocked_line', 'rook'),
    slider(now - 4000, false, 'blocked_line', 'rook'),
    slider(now - 3000, true, 'open', 'bishop'),
  ]);
  await seed(page, 'ghostAttempts', [ghostMiss(now - 2 * 86_400_000)]);
  await seed(page, 'sessions', [{ id: 'c1', kind: 'commute', startedAt: now - 60_000, endedAt: now, reps: 27, correct: 25 }]);
  await page.reload();
  await page.goto('/#/stats');

  await expect(page.getByTestId('slider-kind-blocked_line')).toContainText('1/2');
  await expect(page.getByTestId('slider-kind-open')).toContainText('1/1');
  await expect(page.getByTestId('slider-piece-rook')).toContainText('1/2');
  await expect(page.getByTestId('review-stats')).toContainText('In review: 1');
  await expect(page.getByTestId('review-stats')).toContainText('Due now: 1');
  await expect(page.getByTestId('commute-diagnostics')).toContainText('25/27 right');
});

test('R26: stopping a commute run closes its session record', async ({ page }) => {
  await page.goto('/#/commute');
  await page.getByTestId('commute-start').click();
  await expect(page.getByTestId('color-prompt')).toBeVisible();
  await page.getByTestId('commute-stop').click();
  await page.goto('/#/stats');
  await expect(page.getByTestId('commute-diagnostics')).toContainText('0/0 right');
  await expect(page.getByTestId('commute-diagnostics')).not.toContainText('not finished');
});
