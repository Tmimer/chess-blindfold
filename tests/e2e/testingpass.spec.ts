import { expect, test, type Page } from '@playwright/test';

// Testing pass (2026-12-07):
// - "don't know" / "give up" by voice where a hands-free user could otherwise only go on by
//   guessing: a Ghost-Ply move, the listening stretch's squares, the voice-only checkpoint.
// - The voice-only game's answer to "no" after "did you mean …?".

test.use({ serviceWorkers: 'block' });

type W = { __FAKE_SPEECH__?: boolean; __fakeSpeech?: { say(t: string): void }; __spoken?: string[] };

const PUZZLES = { v: 1, puzzles: [['br1', '6k1/5ppp/8/8/8/8/5PPP/R5K1 b - - 0 1', 'g8h8 a1a8', 1600, 'backRankMate']] };

const spoken = (page: Page) => page.evaluate(() => (window as unknown as W).__spoken ?? []);

/** Say `text` (once the mic listens) until `done()` holds. */
async function sayUntil(page: Page, text: string, done: () => Promise<boolean>): Promise<void> {
  const mic = page.getByTestId('voice-mic-btn');
  await expect
    .poll(
      async () => {
        if (await done()) return true;
        if ((await mic.count()) > 0 && (await mic.first().getAttribute('aria-pressed')) !== 'true') return false;
        await page.evaluate((t) => (window as unknown as W).__fakeSpeech?.say(t), text);
        for (let i = 0; i < 15; i++) {
          if (await done()) return true;
          await page.waitForTimeout(100);
        }
        return false;
      },
      { timeout: 25_000, intervals: [100] },
    )
    .toBe(true);
}

async function commuteWith(page: Page, skip: string[]): Promise<void> {
  await page.goto('/#/commute');
  await page.evaluate((s) => localStorage.setItem('blindfold.commute', JSON.stringify({ length: 'short', skip: s, headset: false })), skip);
  await page.reload();
  await page.getByTestId('commute-start').click();
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as W & { speechSynthesis?: SpeechSynthesis };
    w.__FAKE_SPEECH__ = true;
    w.__spoken = [];
    if (w.speechSynthesis) {
      w.speechSynthesis.speak = (u: SpeechSynthesisUtterance) => {
        // The a-file is respelled "A-8" for the voice (speech.ts, speakable); undo it to compare.
        w.__spoken!.push(u.text.replace(/A-(?=[1-8])/g, 'a').replace(/A-/g, 'a '));
        setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), 20);
      };
    }
  });
  await page.route('**/puzzles/ghost.json', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(PUZZLES) }),
  );
});

test('give up: a hands-free Ghost-Ply move ends with "I don\'t know"', async ({ page }) => {
  await commuteWith(page, ['color', 'relative', 'knight', 'slider', 'listen']);
  const ghost = page.getByTestId('ghost-page');
  await expect.poll(async () => (await spoken(page)).some((t) => t.includes('If you are stuck, say give up.'))).toBe(true);
  await sayUntil(page, 'start', async () => (await ghost.getAttribute('data-phase')) !== 'study');
  await expect(ghost).toHaveAttribute('data-phase', 'check', { timeout: 10_000 });
  await sayUntil(page, 'empty', async () => (await ghost.getAttribute('data-phase')) === 'move');
  await sayUntil(page, "I don't know", async () => (await ghost.getAttribute('data-phase')) === 'feedback');
  await expect(page.getByTestId('ghost-feedback-move')).toContainText('✗');
  await expect.poll(async () => (await spoken(page)).some((t) => t.includes('The move was Rook a8, checkmate.'))).toBe(true);
});

test('give up: the listening stretch takes "don\'t know"', async ({ page }) => {
  await commuteWith(page, ['color', 'relative', 'knight', 'slider', 'ghost']);
  const listen = page.getByTestId('listen-stretch');
  await expect(listen).toHaveAttribute('data-phase', 'check', { timeout: 30_000 });
  for (let c = 0; c < 2; c++) {
    const el = page.getByTestId('listen-check-square');
    const sq = (await el.innerText()).trim();
    await sayUntil(page, "don't know", async () =>
      c === 0 ? (await el.count()) > 0 && (await el.innerText()).trim() !== sq : (await page.getByTestId('commute-summary').count()) > 0,
    );
  }
  await expect(page.getByTestId('commute-summary')).toHaveText('Commute done. 0 of 2 squares named.');
});

async function seedGame(page: Page, id: string, moves: string[]): Promise<void> {
  await page.goto('/#/');
  await expect(page.getByTestId('streak-current')).toBeVisible();
  await page.evaluate(
    ({ id, moves }) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('blindfold-trainer');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('blindGames', 'readwrite');
          tx.objectStore('blindGames').put({
            id,
            startedAt: Date.now() - 60_000,
            userColor: 'white',
            engineElo: 1320,
            visibility: 'empty',
            startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
            moves,
            reconstructions: [],
            illegalAttempts: 0,
          });
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    { id, moves },
  );
  await page.goto('/#/play?voice=1');
  await page.reload();
  await page.getByTestId('play-resume').click();
}

test('voice-only game: "no" to "did you mean" gets "Okay. Say your move."', async ({ page }) => {
  // 1. d4 d5 2. Nf3 Nf6: "knight d2" fits Nb1-d2 and Nf3-d2.
  await seedGame(page, 'twoKnights', ['d2d4', 'd7d5', 'g1f3', 'g8f6']);
  const mic = page.getByTestId('voice-mic-btn');
  await expect(mic).toHaveAttribute('aria-pressed', 'true', { timeout: 25_000 });
  const before = (await spoken(page)).length;
  await page.evaluate(() => (window as unknown as W).__fakeSpeech?.say('knight d2'));
  await expect.poll(async () => (await spoken(page)).slice(before).some((t) => /^Did you mean/i.test(t) || /\bor\b/.test(t))).toBe(true);
  await expect(mic).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
  await page.evaluate(() => (window as unknown as W).__fakeSpeech?.say('no'));
  await expect.poll(async () => (await spoken(page)).includes('Okay. Say your move.')).toBe(true);
  // No move was played.
  await page.getByTestId('play-toggle-movelist').click();
  await expect(page.getByTestId('play-movelist')).toHaveText(/^1\.\s*d4 d5 2\.\s*Nf3 Nf6$/);
});

// The Opera Game to 12. O-O-O Rd8: the move-12 checkpoint is due on resume.
const OPERA_24 =
  'e2e4 e7e5 g1f3 d7d6 d2d4 c8g4 d4e5 g4f3 d1f3 d6e5 f1c4 g8f6 f3b3 d8e7 b1c3 c7c6 c1g5 b7b5 c3b5 c6b5 c4b5 b8d7 e1c1 a8d8'.split(' ');

test('give up: the voice-only checkpoint takes "don\'t know"', async ({ page }) => {
  await seedGame(page, 'operaGiveUp', OPERA_24);
  await expect(page.getByTestId('voice-checkpoint')).toBeVisible({ timeout: 25_000 });
  for (let i = 0; i < 3; i++) {
    const el = page.getByTestId('voice-check-square');
    const sq = (await el.innerText()).trim();
    await sayUntil(page, "I don't know", async () =>
      i < 2 ? (await el.innerText()).trim() !== sq : (await spoken(page)).includes('0 of 3 right. Back to the game.'),
    );
  }
  await expect(page.getByTestId('play-move-input')).toBeEnabled({ timeout: 25_000 });
});
