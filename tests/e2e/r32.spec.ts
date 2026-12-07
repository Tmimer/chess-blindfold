import { expect, test, type Page } from '@playwright/test';

// R32: missed-item review for Knight Route, Slider Route and Relative Square.

test.use({ serviceWorkers: 'block' });

async function waitForPaint(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
}

const DAY = 86_400_000;

function attempt(over: Record<string, unknown>) {
  return {
    sessionId: 'seed',
    drillVersion: 1,
    orientation: 'white',
    inputMethod: 'keyboard',
    expected: '?',
    userAnswer: '?',
    isCorrect: false,
    errorType: 'other',
    ambiguous: false,
    latencyMs: 2000,
    latencyValid: true,
    ...over,
  };
}

async function seedAttempts(page: Page, records: unknown[]): Promise<void> {
  // Let the app open (and create) the database first: a raw open during Dexie's upgrade hangs.
  await expect(page.getByTestId('streak-current')).toBeVisible();
  await page.evaluate(
    (records) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('blindfold-trainer');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('attempts', 'readwrite');
          for (const r of records) tx.objectStore('attempts').put(r);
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

async function readAttempts(page: Page): Promise<{ drill: string; isCorrect: boolean; meta?: Record<string, unknown> }[]> {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('blindfold-trainer');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const get = db.transaction('attempts', 'readonly').objectStore('attempts').getAll();
          get.onsuccess = () => {
            db.close();
            resolve(get.result);
          };
          get.onerror = () => reject(get.error);
        };
      }),
  );
}

test('R32: missed drill items come back from the Dashboard; a review answer is logged as one', async ({ page }) => {
  await page.goto('/#/');
  const twoDaysAgo = Date.now() - 2 * DAY;
  await seedAttempts(page, [
    // Knight b1-d2 missed two days ago: due. (b1-d2 is 1 move.)
    attempt({ drill: 'knight_route', timestamp: twoDaysAgo, targetSquare: 'b1', secondarySquare: 'd2', pieceType: 'knight', expected: '1', userAnswer: '3', meta: { distance: 1, trap: 'none' } }),
    // Knight a1-h8 missed just now: not due until tomorrow.
    attempt({ drill: 'knight_route', timestamp: Date.now() - 1000, targetSquare: 'a1', secondarySquare: 'h8', expected: '6', userAnswer: '5', meta: { distance: 6, trap: 'none' } }),
    // Relative Square: Black's 3rd rank, c-file (c6), missed two days ago.
    attempt({ drill: 'relative_square', timestamp: twoDaysAgo, orientation: 'black', targetSquare: 'c6', expected: 'c6', userAnswer: 'c3', errorType: 'rank_flip', meta: { kind: 'rank', relRank: 3, relFile: 3 } }),
  ]);
  await page.reload();

  const card = page.getByTestId('dashboard-drill-review');
  await expect(card).toBeVisible();
  await expect(page.getByTestId('drill-review-link-knight_route')).toContainText('1');
  await expect(page.getByTestId('drill-review-link-relative_square')).toContainText('1');
  await expect(page.getByTestId('drill-review-link-slider_route')).toHaveCount(0);

  // Knight: the link opens a review of exactly the missed pair.
  await page.getByTestId('drill-review-link-knight_route').click();
  await expect(page.getByTestId('drill-review-status')).toHaveText('Review: 1 item you missed');
  const prompt = page.getByTestId('knight-prompt');
  await expect(prompt).toHaveAttribute('data-a', 'b1');
  await expect(prompt).toHaveAttribute('data-b', 'd2');
  await expect(page.getByTestId('drill-progress')).toContainText('0/1');
  await waitForPaint(page);
  await page.getByTestId('knight-answer-1').dispatchEvent('pointerdown', { pointerType: 'mouse', isPrimary: true, button: 0 });
  await expect(page.getByTestId('drill-progress')).toContainText('1/1');

  await expect
    .poll(async () => (await readAttempts(page)).filter((a) => a.drill === 'knight_route' && a.meta?.review === true).length)
    .toBe(1);
  // Passed while due: nothing due now, so no review button; back to the usual drill.
  await page.getByTestId('drill-review-stop').click();
  await expect(page.getByTestId('drill-review-status')).toHaveCount(0);
  await expect(page.getByTestId('drill-review-start')).toHaveCount(0);
  await expect(page.getByTestId('knight-prompt')).toBeVisible();

  // Relative Square: started from the page's own button this time.
  await page.goto('/#/drill/relative');
  await page.getByTestId('drill-review-start').click();
  await expect(page.getByTestId('drill-review-status')).toHaveText('Review: 1 item you missed');
  await expect(page.getByTestId('relative-prompt')).toHaveAttribute('data-square', 'c6');

  // Dashboard: only Relative Square is still due.
  await page.goto('/#/');
  await expect(page.getByTestId('drill-review-link-knight_route')).toHaveCount(0);
  await expect(page.getByTestId('drill-review-link-relative_square')).toBeVisible();
});

test('R32: the review button fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/#/');
  await seedAttempts(page, [
    attempt({
      drill: 'slider_route',
      timestamp: Date.now() - 3 * DAY,
      targetSquare: 'a1',
      secondarySquare: 'a8',
      expected: '2',
      userAnswer: '1',
      meta: { piece: 'rook', blockers: ['a4'], distance: 2, kind: 'blocked_line' },
    }),
  ]);
  await page.goto('/#/drill/slider');
  await page.reload();
  const btn = page.getByTestId('drill-review-start');
  await expect(btn).toHaveText('Review missed (1 due)');
  expect((await btn.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await btn.click();
  const p = page.getByTestId('slider-prompt');
  await expect(p).toHaveAttribute('data-from', 'a1');
  await expect(p).toHaveAttribute('data-to', 'a8');
  await expect(p).toHaveAttribute('data-blockers', 'a4');
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
});
