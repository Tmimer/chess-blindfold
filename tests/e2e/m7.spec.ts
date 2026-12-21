import { expect, test, type Page } from '@playwright/test';

// M7:
// - Proposal #2: 1/3/7-day missed-item review queues for Coordinate Lock, Name the Square and Ray-Casting.
// - Proposal #3: Commute listening stretch from the user's Replay library (with source picker and fallback).

test.use({ serviceWorkers: 'block' });

const DAY = 86_400_000;
const RAY_FEN = '3qr1k1/8/8/5N2/1b2P3/8/2B5/3R2K1 w - - 0 1';

const USER_LONG_PGN = `[White "Alice"]
[Black "Bob"]
[Result "*"]

1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3 h6 7. Bh4 b6 8. cxd5 Nxd5 9. Bxe7 Qxe7 *

[White "CustomStart"]
[Black "Fragment"]
[FEN "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"]

1... c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Be3 e5 7. Nb3 Be6 8. f3 Be7 9. Qd2 O-O *

[White "TooShort"]
[Black "Game"]

1. c4 e5 2. Nc3 Nf6 *`;

const CLASSIC_LONG_PGN = `[White "Morphy"]
[Black "Allies"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 1-0`;

const SPOKEN: Record<string, string> = {
  wK: 'white king',
  wQ: 'white queen',
  wR: 'white rook',
  wB: 'white bishop',
  wN: 'white knight',
  wP: 'white pawn',
  bK: 'black king',
  bQ: 'black queen',
  bR: 'black rook',
  bB: 'black bishop',
  bN: 'black knight',
  bP: 'black pawn',
  empty: 'empty',
};

type W = { __FAKE_SPEECH__?: boolean; __fakeSpeech?: { say(t: string): void }; __spoken?: string[] };

function pieceOnFen(fen: string, sq: string): string {
  const row = fen.split(' ')[0]!.split('/')[8 - Number(sq[1])]!;
  let file = 0;
  for (const ch of row) {
    if (ch >= '1' && ch <= '8') file += Number(ch);
    else {
      if (file === sq.charCodeAt(0) - 97) return `${ch === ch.toUpperCase() ? 'w' : 'b'}${ch.toUpperCase()}`;
      file++;
    }
  }
  return 'empty';
}

async function waitForPaint(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
}

async function clickBoardSquare(page: Page, testId: string, sq: string): Promise<void> {
  const board = page.getByTestId(testId);
  const orientation = (await board.getAttribute('data-orientation')) ?? 'white';
  const box = (await board.boundingBox())!;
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

async function seedStore(page: Page, store: string, records: unknown[]): Promise<void> {
  await expect(page.getByTestId('streak-current')).toBeVisible();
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

function attempt(over: Record<string, unknown>) {
  return {
    sessionId: 'seed-m7',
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

async function sayUntil(page: Page, text: string, done: () => Promise<boolean>): Promise<void> {
  const mic = page.getByTestId('voice-mic-btn');
  await expect
    .poll(
      async () => {
        if (await done()) return true;
        if ((await mic.count()) > 0 && (await mic.first().getAttribute('aria-pressed')) !== 'true') {
          await page.waitForTimeout(100);
          return false;
        }
        await page.evaluate((t) => (window as unknown as W).__fakeSpeech?.say(t), text);
        for (let i = 0; i < 15; i++) {
          if (await done()) return true;
          await page.waitForTimeout(100);
        }
        return false;
      },
      { timeout: 25_000, intervals: [0] },
    )
    .toBe(true);
}

test('M7 #2: review queues cover Coordinate Lock, Name the Square and Ray-Casting end to end', async ({ page }) => {
  await page.goto('/#/');
  const twoDaysAgo = Date.now() - 2 * DAY;
  await seedStore(page, 'attempts', [
    // Coordinate Lock: e4 from Black missed 2 days ago.
    attempt({
      drill: 'coordinate_lock',
      timestamp: twoDaysAgo,
      orientation: 'black',
      inputMethod: 'pointer',
      targetSquare: 'e4',
      expected: 'e4',
      userAnswer: 'e5',
      errorType: 'rank_flip',
    }),
    // Name the Square: c6 from Black missed 2 days ago.
    attempt({
      drill: 'name_square',
      timestamp: twoDaysAgo,
      orientation: 'black',
      targetSquare: 'c6',
      expected: 'c6',
      userAnswer: 'c3',
      errorType: 'rank_flip',
    }),
    // Ray-Casting #1: attacks (Bc2 attacks e4 -> yes), Black listed first.
    attempt({
      drill: 'ray_cast',
      timestamp: twoDaysAgo,
      orientation: 'white',
      targetSquare: 'c2',
      secondarySquare: 'e4',
      expected: 'yes',
      userAnswer: 'no',
      meta: { type: 'attacks', fen: RAY_FEN, target: 'e4', puzzleId: 'seed-1', first: 'black' },
    }),
    // Ray-Casting #2: defended (Nf5 defended by e4 -> yes).
    attempt({
      drill: 'ray_cast',
      timestamp: twoDaysAgo + 1000,
      orientation: 'white',
      targetSquare: 'f5',
      expected: 'yes',
      userAnswer: 'no',
      meta: { type: 'defended', fen: RAY_FEN, puzzleId: 'seed-2', first: 'white' },
    }),
    // Pre-M7 legacy 'attacks' miss lacking target/secondarySquare: must be ignored, not stuck!
    attempt({
      drill: 'ray_cast',
      timestamp: twoDaysAgo + 2000,
      orientation: 'white',
      targetSquare: 'c2',
      expected: 'no',
      userAnswer: 'yes',
      meta: { type: 'attacks', fen: RAY_FEN, puzzleId: 'legacy' },
    }),
  ]);
  await page.reload();

  // Dashboard DrillReviewCard and TodayCard both list all three new drills with exact counts.
  await expect(page.getByTestId('drill-review-link-coordinate_lock')).toContainText('1');
  await expect(page.getByTestId('drill-review-link-name_square')).toContainText('1');
  await expect(page.getByTestId('drill-review-link-ray_cast')).toContainText('2');
  await expect(page.getByTestId('today-item-drill_review-coordinate_lock')).toContainText('Coordinate Lock: 1 to review');
  await expect(page.getByTestId('today-item-drill_review-name_square')).toContainText('Name the Square: 1 to review');
  await expect(page.getByTestId('today-item-drill_review-ray_cast')).toContainText('Ray-Casting: 2 to review');

  // 1. Coordinate Lock via Dashboard link (?review=1): asks e4 from Black.
  await page.getByTestId('drill-review-link-coordinate_lock').click();
  await expect(page.getByTestId('drill-review-status')).toHaveText('Review: 1 item you missed');
  await expect(page.getByTestId('coord-prompt')).toHaveAttribute('data-square', 'e4');
  await expect(page.getByTestId('coord-prompt')).toHaveAttribute('data-orientation', 'black');
  await expect(page.getByTestId('coord-board')).toHaveAttribute('data-orientation', 'black');
  await waitForPaint(page);
  await clickBoardSquare(page, 'coord-board', 'e4');
  await expect(page.getByTestId('drill-progress')).toContainText('1/1');
  await expect
    .poll(async () => (await readAttempts(page)).filter((a) => a.drill === 'coordinate_lock' && a.meta?.review === true).length)
    .toBe(1);

  // 2. Name the Square via page button: asks c6 from Black.
  await page.goto('/#/drill/name');
  await expect(page.getByTestId('drill-review-start')).toHaveText('Review missed (1 due)');
  await page.getByTestId('drill-review-start').click();
  await expect(page.getByTestId('drill-review-status')).toHaveText('Review: 1 item you missed');
  await expect(page.getByTestId('name-board')).toHaveAttribute('data-orientation', 'black');
  await expect(page.locator('[data-testid="name-board"] g[data-square="c6"]:has(rect:nth-of-type(2))')).toHaveCount(1);
  await waitForPaint(page);
  await page.keyboard.press('c');
  await page.keyboard.press('6');
  await expect(page.getByTestId('drill-progress')).toContainText('1/1');
  await expect
    .poll(async () => (await readAttempts(page)).filter((a) => a.drill === 'name_square' && a.meta?.review === true).length)
    .toBe(1);

  // 3. Ray-Casting via ?review=1: replays both due items in order, hiding SidePicker.
  await page.goto('/#/drill/ray?review=1');
  await expect(page.getByTestId('drill-review-status')).toHaveText('Review: 2 items you missed', { timeout: 15_000 });
  await expect(page.getByTestId('ray-side')).toHaveCount(0);

  // Prompt 1: attacks c2 -> e4 (yes), first='black'.
  const rayPrompt = page.getByTestId('ray-prompt');
  await expect(rayPrompt).toHaveAttribute('data-qtype', 'attacks');
  await expect(rayPrompt).toHaveAttribute('data-subject', 'c2');
  await expect(rayPrompt).toHaveAttribute('data-target', 'e4');
  await expect(rayPrompt).toHaveAttribute('data-first', 'black');
  await waitForPaint(page);
  await page.getByTestId('ray-yes').dispatchEvent('pointerdown', { pointerType: 'mouse', isPrimary: true, button: 0 });
  await expect(page.getByTestId('ray-reveal')).toBeVisible();
  await page.keyboard.press(' ');

  // Prompt 2: defended f5 (yes), first='white'.
  await expect(rayPrompt).toHaveAttribute('data-qtype', 'defended');
  await expect(rayPrompt).toHaveAttribute('data-subject', 'f5');
  await expect(rayPrompt).toHaveAttribute('data-first', 'white');
  await waitForPaint(page);
  await page.getByTestId('ray-yes').dispatchEvent('pointerdown', { pointerType: 'mouse', isPrimary: true, button: 0 });
  await expect(page.getByTestId('drill-progress')).toContainText('2/2');

  await expect
    .poll(async () => (await readAttempts(page)).filter((a) => a.drill === 'ray_cast' && a.meta?.review === true).length)
    .toBe(2);

  // Back on Dashboard: all three drills are cleared from the due card.
  await page.goto('/#/');
  await expect(page.getByTestId('dashboard-drill-review')).toHaveCount(0);
});

test('M7 #3: Commute listening stretch reads games from Replay library, persists source, fits phones, and falls back when short', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    const w = window as unknown as W & { speechSynthesis?: SpeechSynthesis };
    w.__FAKE_SPEECH__ = true;
    w.__spoken = [];
    if (w.speechSynthesis) {
      w.speechSynthesis.speak = (u: SpeechSynthesisUtterance) => {
        w.__spoken!.push(u.text.replace(/A-(?=[1-8])/g, 'a').replace(/A-/g, 'a '));
        setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), 20);
      };
    }
  });

  // Seed user Replay library (1 long 18-ply game, 1 custom-FEN game, 1 short game).
  await page.goto('/#/');
  await seedStore(page, 'pgnLibrary', [
    { id: 'user-qgd', name: 'My QGD.pgn', pgn: USER_LONG_PGN, addedAt: Date.now() },
  ]);

  // Phone layout & source selector behavior at 375x812.
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/#/commute');
  await expect(page.getByTestId('commute-listen-source-all')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('commute-listen-info')).toContainText('1 game in your Replay library fits 8 moves.');

  // Long (12 moves = 24 plies): 18-ply user game is too short.
  await page.getByTestId('commute-length-long').click();
  await expect(page.getByTestId('commute-listen-info')).toContainText('None of your 3 Replay library games fit 12 moves');

  // Short (5 moves = 10 plies) + Your games: persists across reload and has >=48px targets with no overflow.
  await page.getByTestId('commute-length-short').click();
  await page.getByTestId('commute-listen-source-library').click();
  await expect(page.getByTestId('commute-listen-source-library')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('commute-plan-5')).toContainText('Listen: your games');
  await expect(page.getByTestId('commute-listen-info')).toContainText('1 game in your Replay library fits 5 moves.');

  await page.reload();
  await expect(page.getByTestId('commute-listen-source-library')).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
  for (const id of [
    'commute-listen-source-all',
    'commute-listen-source-library',
    'commute-listen-source-classics',
    'commute-replay-link',
  ]) {
    const box = (await page.getByTestId(id).boundingBox())!;
    expect(box.height, `${id} height >= 48`).toBeGreaterThanOrEqual(48);
    expect(box.width, `${id} width >= 48`).toBeGreaterThanOrEqual(48);
  }

  // Run listen-only commute with 'library' while classics.pgn returns 500 -> proves IndexedDB-only playback!
  await page.route('**/pgn/classics.pgn', (route) => route.fulfill({ status: 500, body: 'offline' }));
  await page.evaluate((o) => localStorage.setItem('blindfold.commute', JSON.stringify(o)), {
    length: 'short',
    skip: ['color', 'relative', 'knight', 'slider', 'ghost'],
    headset: false,
    listenSource: 'library',
  });
  await page.reload();
  await page.getByTestId('commute-start').click();

  const listen = page.getByTestId('listen-stretch');
  await expect(listen).toHaveAttribute('data-phase', 'check', { timeout: 30_000 });
  await expect(listen).toHaveAttribute('data-source', 'library');
  await expect(listen).toHaveAttribute('data-title', 'Alice – Bob');
  await expect(page.getByTestId('listen-moves')).toContainText('1. d4 d5 2. c4 e6');

  for (let c = 0; c < 2; c++) {
    const el = page.getByTestId('listen-check-square');
    const sq = (await el.innerText()).trim();
    const fen = (await el.getAttribute('data-fen'))!;
    await sayUntil(page, SPOKEN[pieceOnFen(fen, sq)]!, async () =>
      c === 0 ? (await el.count()) > 0 && (await el.innerText()).trim() !== sq : (await page.getByTestId('commute-summary').count()) > 0,
    );
  }
  await expect(page.getByTestId('commute-summary')).toHaveText('Commute done. 2 of 2 squares named.');

  // Fallback test: Long (24 plies) with 'library' where user game is only 18 plies -> falls back cleanly to classic!
  await page.unroute('**/pgn/classics.pgn');
  await page.route('**/pgn/classics.pgn', (route) =>
    route.fulfill({ status: 200, contentType: 'text/plain', body: CLASSIC_LONG_PGN }),
  );
  await page.getByTestId('commute-length-long').click();
  await expect(page.getByTestId('commute-listen-info')).toContainText('will fall back to classics');
  await page.getByTestId('commute-start').click();
  await expect(page.getByTestId('listen-stretch')).toHaveAttribute('data-source', 'classics', { timeout: 15_000 });
  await expect(page.getByTestId('listen-stretch')).toHaveAttribute('data-fallback', 'true');
  await expect(page.getByTestId('listen-fallback')).toBeVisible();
});
