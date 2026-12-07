import { expect, test, type Page } from '@playwright/test';
import { DEFAULT_SETTINGS } from '../../src/db/schema';

// R29 (M5 polish): the Dashboard review count refreshes when an item falls due (no reload),
// and hands-free no-board Ghost-Ply shows the mic during study.

test.use({ serviceWorkers: 'block' });

const PUZZLES = { v: 1, puzzles: [['br1', '6k1/5ppp/8/8/8/8/5PPP/R5K1 b - - 0 1', 'g8h8 a1a8', 1600, 'backRankMate']] };

async function put(page: Page, store: string, record: unknown): Promise<void> {
  await page.evaluate(
    ({ store, record }) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('blindfold-trainer');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction(store, 'readwrite');
          tx.objectStore(store).put(record);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    { store, record },
  );
}

test('R29: an open Dashboard shows a review as due once midnight passes', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 7, 22, 0, 0) });
  await page.goto('/');
  await expect(page.getByTestId('warmup-cta')).toBeVisible();
  await put(page, 'ghostAttempts', {
    sessionId: 'seed-r29',
    timestamp: new Date(2026, 11, 7, 21, 0, 0).getTime(),
    puzzleId: 'br1',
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
  await page.reload();
  const card = page.getByTestId('dashboard-review-card');
  await expect(card).toContainText('Missed-puzzle review');
  await expect(page.getByTestId('review-due-count')).toHaveCount(0);

  await page.clock.runFor('02:30:00'); // 00:30 the next day, no reload
  await expect(page.getByTestId('review-due-count')).toHaveText('1');
});

test('R29: hands-free no-board study shows the mic and its hint, and "start" begins the narration', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __FAKE_SPEECH__?: boolean }).__FAKE_SPEECH__ = true;
    localStorage.setItem('blindfold.ghostBoardless', '1');
  });
  await page.route('**/puzzles/ghost.json', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(PUZZLES) }),
  );
  await page.goto('/');
  await expect(page.getByTestId('warmup-cta')).toBeVisible();
  await put(page, 'settings', { ...DEFAULT_SETTINGS, voiceHandsFree: true });
  await page.goto('/#/ghost');
  await page.reload();

  const ghost = page.getByTestId('ghost-page');
  await expect(ghost).toHaveAttribute('data-phase', 'study');
  await expect(page.getByTestId('voice-bar')).toContainText('Say "start" or "repeat"');
  const mic = page.getByTestId('voice-mic-btn');
  await expect(mic).toHaveAttribute('aria-pressed', 'true', { timeout: 25_000 });
  await page.evaluate(() => (window as unknown as { __fakeSpeech?: { say(t: string): void } }).__fakeSpeech?.say('start'));
  await expect(ghost).not.toHaveAttribute('data-phase', 'study');
});
