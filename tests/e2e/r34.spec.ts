import { expect, test, type Locator, type Page } from '@playwright/test';

// R34: independent review fixes (R22–R33 + testing pass) and phone polish at 375×812 / 390×844.

test.use({ serviceWorkers: 'block' });

const DAY = 86_400_000;

type W = {
  __FAKE_SPEECH__?: boolean;
  __fakeSpeech?: { say(t: string): void; listening: boolean };
  __spoken?: string[];
};

const PUZZLES = {
  v: 1,
  puzzles: [
    ['br1', '6k1/5ppp/8/8/8/8/4PPPP/R3R1K1 b - - 0 1', 'g8h8 e1b1 h8g8 a1a8', 1600, 'backRankMate'],
    ['br2', 'r5k1/5ppp/8/8/8/8/5PPP/6K1 w - - 0 1', 'g1h1 a8a1', 1600, 'backRankMate'],
  ],
};

async function waitForPaint(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
}

async function seedStore(page: Page, store: string, records: unknown[]): Promise<void> {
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

async function readStore<T = Record<string, unknown>>(page: Page, store: string): Promise<T[]> {
  return page.evaluate(
    (store) =>
      new Promise<T[]>((resolve, reject) => {
        const req = indexedDB.open('blindfold-trainer');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const get = db.transaction(store, 'readonly').objectStore(store).getAll();
          get.onsuccess = () => {
            db.close();
            resolve(get.result as T[]);
          };
          get.onerror = () => reject(get.error);
        };
      }),
    store,
  );
}

const spoken = (page: Page) => page.evaluate(() => (window as unknown as W).__spoken ?? []);
const say = (page: Page, text: string) => page.evaluate((t) => (window as unknown as W).__fakeSpeech?.say(t), text);

function makeAttempt(over: Record<string, unknown>) {
  return {
    sessionId: 'seed-r34',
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

function makeGhost(ts: number, over: Record<string, unknown> = {}) {
  return {
    sessionId: 'seed-r34-g',
    timestamp: ts,
    puzzleId: 'br1',
    puzzleRating: 1600,
    themes: ['backRankMate'],
    plies: 1,
    orientation: 'white',
    checkSquare: 'g8',
    checkExpected: 'empty',
    checkAnswer: 'empty',
    checkCorrect: true,
    checkLatencyMs: 900,
    expectedUci: 'a1a8',
    userUci: 'a1a8',
    userInput: 'Ra8#',
    moveCorrect: true,
    moveReason: 'mate',
    moveLatencyMs: 1200,
    inputMethod: 'keyboard',
    ...over,
  };
}

async function expectNoOverflow(page: Page, label: string): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(overflow, `horizontal overflow on ${label}`).toBe(false);
}

async function expectMinTarget(loc: Locator, label: string, minH = 48): Promise<void> {
  const box = await loc.boundingBox();
  expect(box, `${label} boundingBox`).not.toBeNull();
  expect(box!.height, `${label} height >= ${minH}`).toBeGreaterThanOrEqual(minH);
}

test('R34.1: Ghost-Ply board ladder level survives >300 boardless or review attempts', async ({ page }) => {
  await page.route('**/puzzles/ghost.json', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(PUZZLES) }),
  );
  await page.goto('/#/');
  await expect(page.getByTestId('streak-current')).toBeVisible();
  const now = await page.evaluate(() => Date.now());
  const records = [
    ...Array.from({ length: 6 }, (_, i) => makeGhost(now - 400_000 + i * 1000, { puzzleId: `b-${i}` })),
    ...Array.from({ length: 305 }, (_, i) =>
      makeGhost(now - 305_000 + i * 1000, { puzzleId: `nb-${i}`, boardless: true }),
    ),
  ];
  await seedStore(page, 'ghostAttempts', records);
  await page.evaluate(() => localStorage.setItem('blindfold.ghostBoardless', '0'));
  await page.goto('/#/ghost');
  await page.reload();
  await expect(page.getByTestId('ghost-level-badge')).toHaveText('Ghost-Ply 3');
});

test('R34.1: ?review=1 opens without an orphan session record, and Again exits a finished review', async ({ page }) => {
  await page.goto('/#/');
  await expect(page.getByTestId('streak-current')).toBeVisible();
  await seedStore(page, 'attempts', [
    makeAttempt({
      drill: 'knight_route',
      timestamp: Date.now() - 2 * DAY,
      targetSquare: 'b1',
      secondarySquare: 'd2',
      pieceType: 'knight',
      expected: '1',
      userAnswer: '3',
      meta: { distance: 1, trap: 'none' },
    }),
  ]);
  await page.reload();

  await page.getByTestId('drill-review-link-knight_route').click();
  await expect(page.getByTestId('drill-review-status')).toHaveText('Review: 1 item you missed');
  await expect(page.getByTestId('knight-prompt')).toBeVisible();

  await waitForPaint(page);
  await page.getByTestId('knight-answer-1').dispatchEvent('pointerdown', { pointerType: 'mouse', isPrimary: true, button: 0 });
  await expect(page.getByTestId('session-summary')).toBeVisible();

  const knightSessions = (await readStore<{ kind: string }>(page, 'sessions')).filter((s) => s.kind === 'knight_route');
  expect(knightSessions).toHaveLength(1);

  await page.getByTestId('restart').click();
  await expect(page.getByTestId('drill-review-status')).toHaveCount(0);
  await expect(page.getByTestId('drill-review-start')).toHaveCount(0);
  await expect(page.getByTestId('knight-prompt')).toBeVisible();
  await expect(page.getByTestId('drill-progress')).not.toContainText('/1 ');
});

test('R34.3: listening stretch supports "repeat" on square checks and pausing mid-feedback does not finish the commute', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const w = window as unknown as W & { speechSynthesis?: SpeechSynthesis };
    w.__FAKE_SPEECH__ = true;
    w.__spoken = [];
    if (w.speechSynthesis) {
      w.speechSynthesis.speak = (u: SpeechSynthesisUtterance) => {
        w.__spoken!.push(u.text);
        const delay = u.text.startsWith('No,') || u.text === 'Right.' ? 250 : 15;
        setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), delay);
      };
    }
  });
  await page.goto('/#/commute');
  await page.evaluate(() =>
    localStorage.setItem(
      'blindfold.commute',
      JSON.stringify({ length: 'short', skip: ['color', 'relative', 'knight', 'slider', 'ghost'], headset: false }),
    ),
  );
  await page.reload();
  await page.getByTestId('commute-start').click();

  const listen = page.getByTestId('listen-stretch');
  await expect(listen).toHaveAttribute('data-phase', 'check', { timeout: 25_000 });
  const mic = page.getByTestId('voice-mic-btn');
  await expect(mic).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });

  const sq1 = (await page.getByTestId('listen-check-square').innerText()).trim();
  const beforeRepeat = (await spoken(page)).length;
  await say(page, 'repeat');
  await expect
    // a-file squares are spoken "A-7" (speakable(), P1-10), so match either spelling.
    .poll(async () => {
      const asked = new RegExp(`What is on ${sq1[0]}-?${sq1[1]}\\?`, 'i');
      return (await spoken(page)).slice(beforeRepeat).some((t) => asked.test(t));
    })
    .toBe(true);
  await expect(page.getByTestId('listen-check-square')).toHaveText(sq1);

  await page.getByTestId('listen-skip').click();
  await expect(page.getByTestId('listen-check-square')).not.toHaveText(sq1, { timeout: 10_000 });
  await expect(mic).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });

  await page.getByTestId('listen-skip').click();
  await page.getByTestId('commute-pause').click();
  await page.waitForTimeout(350);
  await expect(page.getByTestId('commute-paused')).toBeVisible();
  await expect(page.getByTestId('commute-summary')).toHaveCount(0);
});

test('R34.4: voice-only game speaks "Okay. Say your move." when cancelling resign with "no"', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as W & { speechSynthesis?: SpeechSynthesis };
    w.__FAKE_SPEECH__ = true;
    w.__spoken = [];
    if (w.speechSynthesis) {
      w.speechSynthesis.speak = (u: SpeechSynthesisUtterance) => {
        w.__spoken!.push(u.text);
        setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), 20);
      };
    }
  });
  await page.goto('/#/');
  await expect(page.getByTestId('streak-current')).toBeVisible();
  await seedStore(page, 'blindGames', [
    {
      id: 'resign-cancel-game',
      startedAt: Date.now() - 60_000,
      userColor: 'white',
      engineElo: 1320,
      visibility: 'empty',
      startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      moves: ['e2e4', 'e7e5'],
      reconstructions: [],
      illegalAttempts: 0,
    },
  ]);
  await page.goto('/#/play?voice=1');
  await page.reload();
  await page.getByTestId('play-resume').click();

  const mic = page.getByTestId('voice-mic-btn');
  await expect(mic).toHaveAttribute('aria-pressed', 'true', { timeout: 25_000 });
  await say(page, 'resign');
  await expect.poll(async () => (await spoken(page)).includes('Resign? Say yes')).toBe(true);
  await expect(mic).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });

  const beforeNo = (await spoken(page)).length;
  await say(page, 'no');
  await expect.poll(async () => (await spoken(page)).slice(beforeNo).includes('Okay. Say your move.')).toBe(true);
  await expect(page.getByTestId('play-game')).toHaveAttribute('data-phase', 'playing');
});

test('R34.6: phone polish at 375x812 and 390x844 across M5 screens', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as W & { speechSynthesis?: SpeechSynthesis };
    w.__FAKE_SPEECH__ = true;
    w.__spoken = [];
    if (w.speechSynthesis) {
      w.speechSynthesis.speak = (u: SpeechSynthesisUtterance) => {
        w.__spoken!.push(u.text);
        setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), 20);
      };
    }
  });
  await page.route('**/puzzles/ghost.json', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(PUZZLES) }),
  );

  await page.goto('/#/');
  await expect(page.getByTestId('streak-current')).toBeVisible();
  const now = await page.evaluate(() => Date.now());
  const dueTs = now - 2 * DAY;

  await seedStore(page, 'attempts', [
    makeAttempt({
      drill: 'knight_route',
      timestamp: dueTs,
      targetSquare: 'b1',
      secondarySquare: 'd2',
      pieceType: 'knight',
      expected: '1',
      userAnswer: '3',
      meta: { distance: 1, trap: 'none' },
    }),
    makeAttempt({
      drill: 'slider_route',
      timestamp: dueTs,
      targetSquare: 'a1',
      secondarySquare: 'a8',
      expected: '2',
      userAnswer: '1',
      meta: { piece: 'rook', blockers: ['a4'], distance: 2, kind: 'blocked_line' },
    }),
    makeAttempt({
      drill: 'slider_route',
      timestamp: dueTs + 1000,
      targetSquare: 'c1',
      secondarySquare: 'c8',
      expected: 'never',
      userAnswer: '2',
      meta: { piece: 'bishop', blockers: ['e3'], distance: 0, kind: 'never' },
    }),
    makeAttempt({
      drill: 'relative_square',
      timestamp: dueTs,
      orientation: 'black',
      targetSquare: 'c6',
      expected: 'c6',
      userAnswer: 'c3',
      errorType: 'rank_flip',
      meta: { kind: 'rank', relRank: 3, relFile: 3 },
    }),
  ]);
  await seedStore(page, 'ghostAttempts', [
    makeGhost(dueTs, { puzzleId: 'br1', moveCorrect: false, moveReason: 'wrong', boardless: false }),
    makeGhost(dueTs + 1000, { puzzleId: 'br2', moveCorrect: false, moveReason: 'wrong', boardless: true }),
  ]);
  await seedStore(page, 'sessions', [
    { id: 'r34-commute-1', kind: 'commute', startedAt: now - 60_000, endedAt: now, reps: 10, correct: 9 },
  ]);
  await seedStore(page, 'blindGames', [
    {
      id: 'r34-voice-game',
      startedAt: now - 60_000,
      userColor: 'white',
      engineElo: 1320,
      visibility: 'empty',
      startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      moves: ['e2e4', 'e7e5'],
      reconstructions: [],
      illegalAttempts: 0,
    },
  ]);

  for (const vp of [
    { width: 375, height: 812 },
    { width: 390, height: 844 },
  ] as const) {
    await page.setViewportSize(vp);

    // Dashboard with both review cards + Commute CTA
    await page.goto('/#/');
    await page.reload();
    await expect(page.getByTestId('dashboard-review-card')).toBeVisible();
    await expect(page.getByTestId('dashboard-drill-review')).toBeVisible();
    await expect(page.getByTestId('commute-cta')).toContainText('four voice drills');
    await expectNoOverflow(page, `dashboard (${vp.width})`);
    for (const id of [
      'commute-cta',
      'dashboard-review-card',
      'drill-review-link-knight_route',
      'drill-review-link-slider_route',
      'drill-review-link-relative_square',
    ]) {
      await expectMinTarget(page.getByTestId(id), `${id} (${vp.width})`);
    }

    // /drill/slider with review due
    await page.goto('/#/drill/slider');
    await expect(page.getByTestId('drill-review-start')).toBeVisible();
    await expectNoOverflow(page, `/drill/slider (${vp.width})`);
    for (const id of ['drill-review-start', 'slider-answer-1', 'slider-answer-never', 'voice-mic-btn']) {
      await expectMinTarget(page.getByTestId(id), `slider ${id} (${vp.width})`);
    }
    await page.getByTestId('drill-review-start').click();
    await expectMinTarget(page.getByTestId('drill-review-stop'), `slider review-stop (${vp.width})`);
    await expectNoOverflow(page, `/drill/slider review (${vp.width})`);

    // /drill/relative with review due
    await page.goto('/#/drill/relative');
    await expect(page.getByTestId('drill-review-start')).toBeVisible();
    await expectNoOverflow(page, `/drill/relative (${vp.width})`);
    for (const id of ['drill-review-start', 'relative-file-a', 'relative-rank-1', 'voice-mic-btn']) {
      await expectMinTarget(page.getByTestId(id), `relative ${id} (${vp.width})`);
    }
    await page.getByTestId('drill-review-start').click();
    await expectMinTarget(page.getByTestId('drill-review-stop'), `relative review-stop (${vp.width})`);
    await expectNoOverflow(page, `/drill/relative review (${vp.width})`);

    // /drill/knight with review due
    await page.goto('/#/drill/knight');
    await expect(page.getByTestId('drill-review-start')).toBeVisible();
    await expectNoOverflow(page, `/drill/knight (${vp.width})`);
    for (const id of [
      'drill-review-start',
      'knight-answer-1',
      'knight-answer-2',
      'knight-answer-3',
      'knight-answer-4',
      'knight-answer-5',
      'knight-answer-6',
      'voice-mic-btn',
    ]) {
      await expectMinTarget(page.getByTestId(id), `knight ${id} (${vp.width})`);
    }
    await page.getByTestId('drill-review-start').click();
    await expectMinTarget(page.getByTestId('drill-review-stop'), `knight review-stop (${vp.width})`);
    await expectNoOverflow(page, `/drill/knight review (${vp.width})`);

    // /commute options, running stage, paused screen
    await page.goto('/#/commute');
    await expect(page.getByTestId('commute-start')).toBeVisible();
    await expectNoOverflow(page, `/commute (${vp.width})`);
    for (const id of [
      'commute-length-short',
      'commute-include-color',
      'commute-include-listen',
      'commute-headset',
      'commute-start',
      'commute-voice-game',
    ]) {
      await expectMinTarget(page.getByTestId(id), `commute ${id} (${vp.width})`);
    }
    await page.getByTestId('commute-start').click();
    await expect(page.getByTestId('commute-running')).toBeVisible();
    await expectNoOverflow(page, `/commute running (${vp.width})`);
    for (const id of ['commute-pause', 'commute-stop', 'voice-mic-btn']) {
      await expectMinTarget(page.getByTestId(id), `commute running ${id} (${vp.width})`);
    }
    await page.getByTestId('commute-pause').click();
    await expect(page.getByTestId('commute-paused')).toBeVisible();
    await expectNoOverflow(page, `/commute paused (${vp.width})`);
    for (const id of ['commute-resume', 'voice-mic-btn']) {
      await expectMinTarget(page.getByTestId(id), `commute paused ${id} (${vp.width})`);
    }
    await page.getByTestId('commute-stop').click();

    // /play?voice=1 setup and active game
    await page.goto('/#/play?voice=1');
    await expect(page.getByTestId('play-voice-only')).toHaveAttribute('aria-checked', 'true');
    await expectNoOverflow(page, `/play setup (${vp.width})`);
    for (const id of ['play-color-white', 'play-elo-slider', 'play-voice-only', 'play-start', 'play-resume']) {
      await expectMinTarget(page.getByTestId(id), `play setup ${id} (${vp.width})`);
    }
    await page.getByTestId('play-resume').click();
    await expect(page.getByTestId('play-game')).toBeVisible({ timeout: 25_000 });
    await expectNoOverflow(page, `/play game (${vp.width})`);
    // P2-4: voice only has no board, and typing is folded away.
    await expect(page.getByTestId('play-board')).toHaveCount(0);
    await page.getByTestId('play-type-instead').locator('summary').click();
    for (const id of ['play-resign', 'play-type-instead', 'play-move-input', 'play-move-submit', 'play-toggle-movelist', 'voice-mic-btn']) {
      await expectMinTarget(page.getByTestId(id), `play game ${id} (${vp.width})`);
    }

    // /ghost with review bar and Solve as
    await page.goto('/#/ghost');
    await expect(page.getByTestId('ghost-review-start')).toBeVisible();
    await expectNoOverflow(page, `/ghost (${vp.width})`);
    for (const id of [
      'ghost-review-start',
      'ghost-side-either',
      'ghost-side-white',
      'ghost-side-black',
      'ghost-mode-board',
      'ghost-mode-boardless',
    ]) {
      await expectMinTarget(page.getByTestId(id), `ghost ${id} (${vp.width})`);
    }

    // /stats Diagnostics M5 cards + readable Slider labels
    await page.goto('/#/stats');
    await expect(page.getByTestId('slider-diagnostics')).toBeVisible();
    await expect(page.getByTestId('review-diagnostics')).toBeVisible();
    await expect(page.getByTestId('commute-diagnostics')).toBeVisible();
    await expectNoOverflow(page, `/stats (${vp.width})`);
    for (const id of ['diag-drill-coordinate_lock', 'progress-drill-slider_route', 'progress-drill-relative_square']) {
      await expectMinTarget(page.getByTestId(id), `stats ${id} (${vp.width})`);
    }
    for (const testId of ['slider-kind-blocked_line', 'slider-kind-never']) {
      const truncated = await page
        .getByTestId(testId)
        .locator('span')
        .first()
        .evaluate((el) => el.scrollWidth > el.clientWidth + 1);
      expect(truncated, `${testId} label truncated at ${vp.width}`).toBe(false);
    }
  }
});
