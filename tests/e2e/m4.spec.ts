import { expect, test, type Page } from '@playwright/test';
import { DEFAULT_SETTINGS, type Square } from '../../src/db/schema';
import { knightDistance } from '../../src/engine/knightRoute';

test.use({ serviceWorkers: 'block' });

const BOARDLESS_PUZZLE = {
  v: 1,
  puzzles: [['br1', '6k1/5ppp/8/8/8/8/5PPP/R5K1 b - - 0 1', 'g8h8 a1a8', 1600, 'backRankMate']],
};

const BOARDLESS_FUTURE_FEN = '7k/5ppp/8/8/8/8/5PPP/R5K1 w - - 1 2';

function pieceOnFen(fen: string, sq: string): string {
  const rows = fen.split(' ')[0]!.split('/');
  const targetFile = sq.charCodeAt(0) - 97;
  const targetRank = 8 - Number(sq[1]);
  const row = rows[targetRank]!;
  let file = 0;
  for (const ch of row) {
    if (ch >= '1' && ch <= '8') {
      file += Number(ch);
    } else {
      if (file === targetFile) {
        const color = ch === ch.toUpperCase() ? 'w' : 'b';
        return `${color}${ch.toUpperCase()}`;
      }
      file++;
    }
  }
  return 'empty';
}

async function waitForPaint(page: Page): Promise<void> {
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
}

async function expectNoOverflow(page: Page, label: string): Promise<void> {
  await waitForPaint(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(overflow, `Horizontal overflow at ${label}`).toBe(false);
}

async function patchSettings(page: Page, patch: Record<string, unknown>): Promise<void> {
  await page.evaluate(
    ({ defaults, patch }) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('blindfold-trainer');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('settings', 'readwrite');
          const store = tx.objectStore('settings');
          const get = store.get('default');
          get.onsuccess = () => store.put({ ...defaults, ...(get.result ?? {}), ...patch, id: 'default' });
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    { defaults: DEFAULT_SETTINGS, patch },
  );
}

async function seedStore(page: Page, storeName: string, records: unknown[]): Promise<void> {
  await page.evaluate(
    ({ storeName, records }) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('blindfold-trainer');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction(storeName, 'readwrite');
          const store = tx.objectStore(storeName);
          for (const rec of records) {
            store.put(rec);
          }
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    { storeName, records },
  );
}

async function localNoonTimestamps(page: Page, dayOffsets: readonly number[]): Promise<number[]> {
  return page.evaluate((offsets) => {
    const now = new Date();
    return offsets.map((delta) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + delta, 12, 0, 0, 0).getTime());
  }, dayOffsets);
}

function makeKnightAttempt(timestamp: number, opts: { isCorrect: boolean; latencyMs: number; sessionId: string }) {
  return {
    sessionId: opts.sessionId,
    timestamp,
    drill: 'knight_route',
    drillVersion: 1,
    orientation: 'white',
    inputMethod: 'keyboard',
    targetSquare: 'a1',
    secondarySquare: 'd4',
    pieceType: 'knight',
    expected: '3',
    userAnswer: opts.isCorrect ? '3' : '2',
    isCorrect: opts.isCorrect,
    errorType: opts.isCorrect ? 'none' : 'other',
    ambiguous: false,
    latencyMs: opts.latencyMs,
    latencyValid: true,
    meta: { distance: 3, trap: 'none' },
  };
}

function makeGhostAttempt(timestamp: number, opts: { boardless: boolean; checkCorrect: boolean; moveCorrect: boolean; sessionId: string }) {
  return {
    sessionId: opts.sessionId,
    timestamp,
    puzzleId: 'br1',
    puzzleRating: 1600,
    themes: ['backRankMate'],
    plies: 1,
    orientation: 'white',
    checkSquare: 'g8',
    checkExpected: 'empty',
    checkAnswer: opts.checkCorrect ? 'empty' : 'bK',
    checkCorrect: opts.checkCorrect,
    checkLatencyMs: 800,
    expectedUci: 'a1a8',
    userUci: opts.moveCorrect ? 'a1a8' : 'a1b1',
    userInput: opts.moveCorrect ? 'Ra8#' : 'Rb1',
    moveCorrect: opts.moveCorrect,
    moveReason: opts.moveCorrect ? 'match' : 'wrong',
    moveLatencyMs: 1200,
    inputMethod: 'keyboard',
    boardless: opts.boardless,
  };
}

test('Knight Route: click and digit keys update progress, miss shows explanation and reveal board', async ({ page }) => {
  await page.goto('/#/drill/knight');
  const prompt = page.getByTestId('knight-prompt');
  const progress = page.getByTestId('drill-progress');
  await expect(prompt).toBeVisible();

  const readDistance = async () => {
    const a = (await prompt.getAttribute('data-a')) as Square;
    const b = (await prompt.getAttribute('data-b')) as Square;
    return knightDistance(a, b);
  };

  // Rep 1 via button click
  await waitForPaint(page);
  const d1 = await readDistance();
  await page.getByTestId(`knight-answer-${d1}`).click();
  await expect(progress).toHaveText('1/40 · 1 ✓');

  // Rep 2 & Rep 3 via digit hotkeys 1-6
  await waitForPaint(page);
  const d2 = await readDistance();
  await page.keyboard.press(String(d2));
  await expect(progress).toHaveText('2/40 · 2 ✓');

  await waitForPaint(page);
  const d3 = await readDistance();
  await page.keyboard.press(String(d3));
  await expect(progress).toHaveText('3/40 · 3 ✓');

  // Rep 4 deliberate miss
  await waitForPaint(page);
  const d4 = await readDistance();
  const wrongDigit = d4 === 6 ? '1' : String(d4 + 1);
  await page.keyboard.press(wrongDigit);

  const feedback = page.getByTestId('drill-feedback');
  await expect(feedback).toBeVisible();
  await expect(feedback).toHaveText(/moves?: .* \((same colour|different colours)/);
  await expect(page.getByTestId('knight-reveal')).toBeVisible();
});

test('Ghost-Ply No board: piece list, boardless check and move, reveal board, and boardless flag logged', async ({ page }) => {
  await page.route('**/puzzles/ghost.json', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(BOARDLESS_PUZZLE),
    });
  });

  await page.goto('/#/ghost');
  await expect(page.getByTestId('ghost-page')).toHaveAttribute('data-phase', 'study');

  await page.getByTestId('ghost-mode-boardless').click();
  await expect(page.getByTestId('ghost-board')).toHaveCount(0);
  const pieceList = page.getByTestId('ghost-piece-list');
  await expect(pieceList).toBeVisible();
  await expect(pieceList).toContainText('White:');
  await expect(pieceList).toContainText('Black:');
  await expect(pieceList).toContainText('Black to play.');

  await page.getByTestId('ghost-start').click();
  await expect(page.getByTestId('ghost-page')).toHaveAttribute('data-phase', 'narrate');
  await page.getByTestId('ghost-show-all').click();
  await expect(page.getByTestId('ghost-page')).toHaveAttribute('data-phase', 'check');

  await waitForPaint(page);
  const sq = (await page.getByTestId('ghost-check-square').innerText()).trim();
  const expected = pieceOnFen(BOARDLESS_FUTURE_FEN, sq);
  await page.getByTestId(`check-btn-${expected}`).click();
  await expect(page.getByTestId('ghost-page')).toHaveAttribute('data-phase', 'move');

  await waitForPaint(page);
  await page.getByTestId('ghost-move-input').fill('Ra8#');
  await page.getByTestId('ghost-move-input').press('Enter');

  await expect(page.getByTestId('ghost-page')).toHaveAttribute('data-phase', 'feedback');
  await expect(page.getByTestId('ghost-feedback-check')).toContainText('✓');
  await expect(page.getByTestId('ghost-feedback-move')).toContainText('✓');
  await expect(page.getByTestId('ghost-board')).toBeVisible();

  await expect
    .poll(async () => {
      return page.evaluate(
        () =>
          new Promise<{ length: number; boardless: unknown }>((resolve, reject) => {
            const req = indexedDB.open('blindfold-trainer');
            req.onerror = () => reject(req.error);
            req.onsuccess = () => {
              const db = req.result;
              const get = db.transaction('ghostAttempts', 'readonly').objectStore('ghostAttempts').getAll();
              get.onsuccess = () => {
                db.close();
                const list = get.result as { boardless?: boolean }[];
                resolve({ length: list.length, boardless: list[0]?.boardless });
              };
              get.onerror = () => reject(get.error);
            };
          }),
      );
    })
    .toEqual({ length: 1, boardless: true });
});

test("Replay weakest-quadrant audit picks Black's kingside as weakest area lately", async ({ page }) => {
  await page.goto('/#/replay');
  await expect(page.getByTestId('replay-game').first()).toContainText('Morphy', { timeout: 15_000 });

  await seedStore(page, 'replaySessions', [
    {
      id: 'seed-weakest-audit',
      startedAt: Date.now() - 60_000,
      endedAt: Date.now() - 30_000,
      libraryId: 'builtin-classics',
      gameIndex: 0,
      title: 'Morphy – Allies',
      pliesPlayed: 20,
      audits: [
        { ply: 9, quadrant: 'white_queenside', accuracy: 1, correct: 4, missing: 0, displaced: 0, wrong: 0, phantom: 0, skipped: false },
        { ply: 19, quadrant: 'white_kingside', accuracy: 1, correct: 4, missing: 0, displaced: 0, wrong: 0, phantom: 0, skipped: false },
        { ply: 29, quadrant: 'black_queenside', accuracy: 1, correct: 4, missing: 0, displaced: 0, wrong: 0, phantom: 0, skipped: false },
        { ply: 39, quadrant: 'black_kingside', accuracy: 0.2, correct: 1, missing: 4, displaced: 0, wrong: 0, phantom: 0, skipped: false },
      ],
      candidates: [],
    },
  ]);

  await patchSettings(page, { replaySecondsPerMove: 0.2, replayAuditEvery: 5, replayAuditMode: 'weakest' });

  await page.getByTestId('replay-game').first().getByTestId('replay-start-w').click();
  const panel = page.getByTestId('reconstruction-panel');
  await expect(panel).toBeVisible({ timeout: 15_000 });
  await expect(panel.locator('h2')).toContainText("Black's kingside");
  await expect(panel.locator('h2')).toContainText('Your weakest area lately');
});

test('Stats Progress chart and week-over-week deltas for Knight Route', async ({ page }) => {
  await page.goto('/#/');
  await expect(page.getByTestId('dashboard-streak')).toBeVisible();

  const [ts8DaysAgo, tsToday] = await localNoonTimestamps(page, [-8, 0]);
  await seedStore(page, 'attempts', [
    makeKnightAttempt(ts8DaysAgo!, { isCorrect: false, latencyMs: 2200, sessionId: 'seed-wow-1' }),
    makeKnightAttempt(tsToday!, { isCorrect: true, latencyMs: 1200, sessionId: 'seed-wow-2' }),
  ]);

  await page.goto('/#/stats');
  await page.getByTestId('progress-drill-knight_route').click();
  await expect(page.getByTestId('progress-bar')).toHaveCount(2);

  const wow = page.getByTestId('progress-wow');
  await expect(wow).toBeVisible();
  await expect(wow.getByTestId('wow-accuracy').locator('.text-emerald-400')).toHaveText('▲ +100%');
  await expect(wow.getByTestId('wow-median').locator('.text-emerald-400')).toHaveText('▼ 1000 ms');
});

test('Dashboard streak shows 2 days and Trained today', async ({ page }) => {
  await page.goto('/#/');
  await expect(page.getByTestId('dashboard-streak')).toBeVisible();

  const [tsYesterday, tsToday] = await localNoonTimestamps(page, [-1, 0]);
  await seedStore(page, 'attempts', [
    makeKnightAttempt(tsYesterday!, { isCorrect: true, latencyMs: 1400, sessionId: 'seed-streak-1' }),
    makeKnightAttempt(tsToday!, { isCorrect: true, latencyMs: 1100, sessionId: 'seed-streak-2' }),
  ]);

  await page.reload();
  const streak = page.getByTestId('dashboard-streak');
  await expect(streak).toContainText('2 days');
  await expect(streak).toContainText('Trained today');
});

test('No horizontal overflow at 375 and 390 px across Knight Route, Ghost-Ply (No board), and Stats', async ({ page }) => {
  await page.route('**/puzzles/ghost.json', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(BOARDLESS_PUZZLE),
    });
  });

  await page.goto('/#/');
  await expect(page.getByTestId('dashboard-streak')).toBeVisible();

  const [ts8DaysAgo, ts2DaysAgo, tsToday] = await localNoonTimestamps(page, [-8, -2, 0]);
  await seedStore(page, 'attempts', [
    makeKnightAttempt(ts8DaysAgo!, { isCorrect: false, latencyMs: 2200, sessionId: 'seed-ov-1' }),
    makeKnightAttempt(tsToday!, { isCorrect: true, latencyMs: 1200, sessionId: 'seed-ov-2' }),
  ]);
  await seedStore(page, 'ghostAttempts', [
    makeGhostAttempt(ts2DaysAgo!, { boardless: false, checkCorrect: true, moveCorrect: false, sessionId: 'seed-gov-1' }),
    makeGhostAttempt(tsToday!, { boardless: false, checkCorrect: true, moveCorrect: true, sessionId: 'seed-gov-2' }),
    makeGhostAttempt(ts2DaysAgo!, { boardless: true, checkCorrect: false, moveCorrect: false, sessionId: 'seed-gov-3' }),
    makeGhostAttempt(tsToday!, { boardless: true, checkCorrect: true, moveCorrect: true, sessionId: 'seed-gov-4' }),
  ]);
  // R22: raw IndexedDB writes bypass Dexie's query cache, and the Dashboard review card has
  // already cached "all ghost attempts" as empty. Hash navigations keep that cache, so reload.
  await page.reload();

  for (const width of [375, 390] as const) {
    await page.setViewportSize({ width, height: width === 375 ? 667 : 844 });

    await page.goto('/#/drill/knight');
    const prompt = page.getByTestId('knight-prompt');
    await expect(prompt).toBeVisible();
    await expectNoOverflow(page, `/drill/knight prompt (${width}px)`);

    await waitForPaint(page);
    const a = (await prompt.getAttribute('data-a')) as Square;
    const b = (await prompt.getAttribute('data-b')) as Square;
    const d = knightDistance(a, b);
    await page.keyboard.press(d === 6 ? '1' : String(d + 1));
    await expect(page.getByTestId('knight-reveal')).toBeVisible();
    await expectNoOverflow(page, `/drill/knight miss reveal (${width}px)`);

    await page.goto('/#/ghost');
    await expect(page.getByTestId('ghost-page')).toHaveAttribute('data-phase', 'study');
    const boardlessBtn = page.getByTestId('ghost-mode-boardless');
    if ((await boardlessBtn.getAttribute('aria-pressed')) !== 'true') {
      await boardlessBtn.click();
    }
    await expect(page.getByTestId('ghost-piece-list')).toBeVisible();
    await expectNoOverflow(page, `/ghost boardless (${width}px)`);

    await page.goto('/#/stats');
    await expect(page.getByTestId('progress-chart')).toBeVisible();
    await expect(page.getByTestId('progress-ghost-chart')).toBeVisible();
    await expectNoOverflow(page, `/stats (${width}px)`);
  }
});

test('Phone nav: Knight Route active tab is scrolled into view at 375px with >= 48px target', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'phone nav is mobile-only');
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/#/drill/knight');

  const nav = page.getByTestId('mobile-nav');
  const tab = nav.locator('[aria-current="page"]');
  await expect(tab).toBeVisible();
  await expect(tab).toContainText('Route');

  await expect
    .poll(async () => {
      const [n, t] = await Promise.all([nav.boundingBox(), tab.boundingBox()]);
      return Boolean(
        n &&
          t &&
          t.x >= n.x - 1 &&
          t.x + t.width <= n.x + n.width + 1 &&
          t.y >= n.y - 1 &&
          t.y + t.height <= n.y + n.height + 1 &&
          t.width >= 48 &&
          t.height >= 48,
      );
    })
    .toBe(true);
});
