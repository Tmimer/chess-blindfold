// Round 20: Replay resume edge cases + TTS resume, Dashboard warmup copy, and phone polish (375x812 & 390x844).
import { expect, test, type Locator, type Page } from '@playwright/test';
import { DEFAULT_SETTINGS, type Square } from '../../src/db/schema';
import { REPLAY_CHECKPOINT_KEY } from '../../src/drills/replayResume';
import { knightDistance } from '../../src/engine/knightRoute';

test.use({ serviceWorkers: 'block' });

const BOARDLESS_16_PUZZLE = {
  v: 1,
  puzzles: [['r20p', '4rk2/pp3pp1/2n4p/8/4P3/2N5/PP3PP1/3R2K1 b - - 0 20', 'e8e4 c3e4', 1500, 'endgame']],
};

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

async function getReplaySessionRecords(page: Page): Promise<Array<{ id: string; kind: string; endedAt?: number }>> {
  return page.evaluate(
    () =>
      new Promise<Array<{ id: string; kind: string; endedAt?: number }>>((resolve, reject) => {
        const req = indexedDB.open('blindfold-trainer');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const getAll = db.transaction('sessions', 'readonly').objectStore('sessions').getAll();
          getAll.onerror = () => reject(getAll.error);
          getAll.onsuccess = () => {
            db.close();
            const list = (getAll.result as Array<{ id: string; kind: string; endedAt?: number }>).filter(
              (s) => s.kind === 'replay',
            );
            resolve(list);
          };
        };
      }),
  );
}

async function getStoredReplayAuditsCount(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const req = indexedDB.open('blindfold-trainer');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const getAll = db.transaction('replaySessions', 'readonly').objectStore('replaySessions').getAll();
          getAll.onerror = () => reject(getAll.error);
          getAll.onsuccess = () => {
            db.close();
            const list = getAll.result as Array<{ audits: unknown[] }>;
            resolve(list.reduce((sum, s) => sum + s.audits.length, 0));
          };
        };
      }),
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
    puzzleId: 'r20p',
    puzzleRating: 1500,
    themes: ['endgame'],
    plies: 1,
    orientation: 'white',
    checkSquare: 'e4',
    checkExpected: 'bR',
    checkAnswer: opts.checkCorrect ? 'bR' : 'empty',
    checkCorrect: opts.checkCorrect,
    checkLatencyMs: 800,
    expectedUci: 'c3e4',
    userUci: opts.moveCorrect ? 'c3e4' : 'c3b1',
    userInput: opts.moveCorrect ? 'Nxe4' : 'Nb1',
    moveCorrect: opts.moveCorrect,
    moveReason: opts.moveCorrect ? 'match' : 'wrong',
    moveLatencyMs: 1200,
    inputMethod: 'keyboard',
    boardless: opts.boardless,
  };
}

async function expectBoxWithinWidth(locator: Locator, maxWidth: number, label: string): Promise<void> {
  const box = await locator.boundingBox();
  expect(box, `Missing boundingBox for ${label}`).not.toBeNull();
  expect(box!.x, `${label} x >= 0`).toBeGreaterThanOrEqual(-0.5);
  expect(box!.x + box!.width, `${label} right <= ${maxWidth}`).toBeLessThanOrEqual(maxWidth + 0.5);
}

async function expectMinTouchTarget(locator: Locator, label: string): Promise<void> {
  const box = await locator.boundingBox();
  expect(box, `Missing boundingBox for ${label}`).not.toBeNull();
  expect(box!.width, `${label} width >= 48`).toBeGreaterThanOrEqual(48);
  expect(box!.height, `${label} height >= 48`).toBeGreaterThanOrEqual(48);
}

test('R20.0 Replay resume: reload during open audit and reload during open candidate prompt reopen the exact stop', async ({
  page,
}) => {
  await page.goto('/#/replay');
  await expect(page.getByTestId('replay-game').first()).toContainText('Morphy', { timeout: 15_000 });
  await patchSettings(page, { replaySecondsPerMove: 0.2, replayAuditEvery: 5 });

  await page.getByTestId('replay-game').first().getByTestId('replay-start-w').click();
  await expect(page.getByTestId('reconstruction-panel')).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => page.evaluate((k) => localStorage.getItem(k), REPLAY_CHECKPOINT_KEY)).not.toBeNull();

  await page.reload();
  await expect(page.getByTestId('replay-resume')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('replay-resume-go').click();
  await expect(page.getByTestId('reconstruction-panel')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('candidate-prompt')).toHaveCount(0);

  await page.getByTestId('reconstruct-submit').click();
  await page.getByTestId('reconstruct-continue').click();
  await expect(page.getByTestId('candidate-prompt')).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => getStoredReplayAuditsCount(page)).toBe(1);

  await page.reload();
  await expect(page.getByTestId('replay-resume')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('replay-resume-go').click();
  await expect(page.getByTestId('candidate-prompt')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('reconstruction-panel')).toHaveCount(0);
});

test('R20.0 Replay resume: starting another game while an offer is shown closes the previous session and clears the offer', async ({
  page,
}) => {
  await page.goto('/#/replay');
  await expect(page.getByTestId('replay-game').first()).toContainText('Morphy', { timeout: 15_000 });
  await patchSettings(page, { replaySecondsPerMove: 0.2, replayAuditEvery: 5 });

  await page.getByTestId('replay-game').first().getByTestId('replay-start-w').click();
  await expect(page.getByTestId('replay-moves')).toContainText('2. Nf3', { timeout: 15_000 });
  await expect.poll(() => page.evaluate((k) => localStorage.getItem(k), REPLAY_CHECKPOINT_KEY)).not.toBeNull();

  await page.reload();
  await expect(page.getByTestId('replay-resume')).toBeVisible({ timeout: 15_000 });

  await patchSettings(page, { replaySecondsPerMove: 10 });
  await page.getByTestId('replay-game').first().getByTestId('replay-start-b').click();
  await expect(page.getByTestId('replay-run')).toBeVisible();
  await expect(page.getByTestId('replay-moves')).toHaveText('Starting…');
  await page.getByTestId('replay-exit').click();

  await expect(page.getByTestId('replay-library')).toBeVisible();
  await expect(page.getByTestId('replay-resume')).toHaveCount(0);

  await page.reload();
  await expect(page.getByTestId('replay-game').first()).toContainText('Morphy', { timeout: 15_000 });
  await expect(page.getByTestId('replay-resume')).toHaveCount(0);

  await expect
    .poll(async () => {
      const sessions = await getReplaySessionRecords(page);
      return sessions.length === 2 && sessions.every((s) => s.endedAt !== undefined);
    })
    .toBe(true);
});

test('R20.0 Replay resume: deleting a PGN entry referenced by an offer clears localStorage checkpoint and ends session, and storage event syncs offer', async ({
  page,
}) => {
  await page.goto('/#/replay');
  await expect(page.getByTestId('replay-game').first()).toContainText('Morphy', { timeout: 15_000 });

  await page
    .getByTestId('replay-paste')
    .fill('[Event "Custom"]\n[White "Alpha"]\n[Black "Beta"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *');
  await page.getByTestId('replay-paste-add').click();

  const alphaGame = page.getByTestId('replay-game').filter({ hasText: 'Alpha' });
  await expect(alphaGame).toBeVisible();

  await patchSettings(page, { replaySecondsPerMove: 0.2, replayAuditEvery: 10 });
  await alphaGame.getByTestId('replay-start-w').click();
  await expect(page.getByTestId('replay-moves')).toContainText('2. Nf3', { timeout: 15_000 });
  await expect.poll(() => page.evaluate((k) => localStorage.getItem(k), REPLAY_CHECKPOINT_KEY)).not.toBeNull();

  await page.reload();
  const resume = page.getByTestId('replay-resume');
  await expect(resume).toBeVisible({ timeout: 15_000 });
  await expect(resume).toContainText('Alpha');

  await page.locator('[data-testid^="replay-delete-"]').first().click();
  await expect(page.getByTestId('replay-resume')).toHaveCount(0);
  const storedAfterDelete = await page.evaluate((k) => localStorage.getItem(k), REPLAY_CHECKPOINT_KEY);
  expect(storedAfterDelete).toBeNull();

  await expect
    .poll(async () => {
      const sessions = await getReplaySessionRecords(page);
      return sessions.length === 1 && sessions.every((s) => s.endedAt !== undefined);
    })
    .toBe(true);

  // Storage event syncs offer live across tabs without reload.
  await page.getByTestId('replay-game').first().getByTestId('replay-start-w').click();
  await expect(page.getByTestId('replay-moves')).toContainText('2. Nf3', { timeout: 15_000 });
  await expect.poll(() => page.evaluate((k) => localStorage.getItem(k), REPLAY_CHECKPOINT_KEY)).not.toBeNull();

  await page.reload();
  await expect(page.getByTestId('replay-resume')).toBeVisible({ timeout: 15_000 });
  await page.evaluate((k) => {
    localStorage.removeItem(k);
    window.dispatchEvent(new StorageEvent('storage', { key: k, newValue: null }));
  }, REPLAY_CHECKPOINT_KEY);
  await expect(page.getByTestId('replay-resume')).toHaveCount(0);
});

test('R20.0 Replay resume: resuming with Speak moves on does not clobber CandidatePrompt TTS or speak while paused', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const w = window as unknown as {
      __spokenTexts?: string[];
      speechSynthesis?: SpeechSynthesis;
      SpeechSynthesisUtterance?: typeof SpeechSynthesisUtterance;
    };
    w.__spokenTexts = [];
    if (typeof w.SpeechSynthesisUtterance === 'undefined') {
      w.SpeechSynthesisUtterance = class MockUtterance {
        text: string;
        lang = '';
        constructor(text = '') {
          this.text = text;
        }
      } as unknown as typeof SpeechSynthesisUtterance;
    }
    if (w.speechSynthesis) {
      const origSpeak = w.speechSynthesis.speak.bind(w.speechSynthesis);
      w.speechSynthesis.speak = (u: SpeechSynthesisUtterance) => {
        w.__spokenTexts?.push(u.text);
        try {
          origSpeak(u);
        } catch {
          // Ignore headless synthesis errors.
        }
      };
    } else {
      w.speechSynthesis = {
        speak: (u: SpeechSynthesisUtterance) => {
          w.__spokenTexts?.push(u.text);
        },
        cancel: () => {},
        getVoices: () => [],
      } as unknown as SpeechSynthesis;
    }
  });

  await page.goto('/#/replay');
  await expect(page.getByTestId('replay-game').first()).toContainText('Morphy', { timeout: 15_000 });
  await patchSettings(page, { replaySecondsPerMove: 0.2, replayAuditEvery: 5, ghostSpeak: true });

  await page.getByTestId('replay-game').first().getByTestId('replay-start-w').click();
  await expect(page.getByTestId('replay-moves')).toContainText('2. Nf3', { timeout: 15_000 });
  await expect.poll(() => page.evaluate((k) => localStorage.getItem(k), REPLAY_CHECKPOINT_KEY)).not.toBeNull();

  // Resuming mid-game while paused must not speak the last revealed move on mount.
  await page.reload();
  await expect(page.getByTestId('replay-resume')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('replay-resume-go').click();
  await expect(page.getByTestId('replay-pause')).toContainText('Resume');
  await page.waitForTimeout(250);
  const spokenWhilePaused = await page.evaluate(() => (window as unknown as { __spokenTexts?: string[] }).__spokenTexts ?? []);
  expect(spokenWhilePaused).toEqual([]);

  // Unpause to reach the audit, submit audit -> open CandidatePrompt.
  await page.getByTestId('replay-pause').click();
  await expect(page.getByTestId('reconstruction-panel')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('reconstruct-submit').click();
  await page.getByTestId('reconstruct-continue').click();
  await expect(page.getByTestId('candidate-prompt')).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => getStoredReplayAuditsCount(page)).toBe(1);

  await page.evaluate(() => {
    (window as unknown as { __spokenTexts?: string[] }).__spokenTexts = [];
  });
  await page.reload();
  await expect(page.getByTestId('replay-resume')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('replay-resume-go').click();
  await expect(page.getByTestId('candidate-prompt')).toBeVisible({ timeout: 15_000 });

  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __spokenTexts?: string[] }).__spokenTexts ?? []))
    .toContain('What would you play here?');
  await page.waitForTimeout(200);
  const spokenOnCandidate = await page.evaluate(
    () => (window as unknown as { __spokenTexts?: string[] }).__spokenTexts ?? [],
  );
  expect(spokenOnCandidate[spokenOnCandidate.length - 1]).toBe('What would you play here?');
  const promptIdx = spokenOnCandidate.lastIndexOf('What would you play here?');
  expect(spokenOnCandidate.slice(promptIdx + 1)).not.toContain('d takes e5');
  expect(spokenOnCandidate).not.toContain('d takes e5');
});

// R36: Relative Square joined the warmup, so the blurb now says six (changed by Claude with the behaviour).
test('R20.0 Dashboard warmup blurb mentions six drills', async ({ page }) => {
  await page.goto('/#/');
  const cta = page.getByTestId('warmup-cta');
  await expect(cta).toBeVisible();
  await expect(cta).toContainText(/six/i);
  await expect(cta).not.toContainText(/five/i);
});

test('R20.1 Phone polish at 375x812 and 390x844 (touch, no overflow, >= 48px targets, above-the-fold Knight Route, readable Progress SVG)', async ({
  page,
}) => {
  await page.route('**/puzzles/ghost.json', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(BOARDLESS_16_PUZZLE),
    });
  });

  await page.goto('/#/');
  await expect(page.getByTestId('dashboard-streak')).toBeVisible();

  const [ts8DaysAgo, ts2DaysAgo, tsToday] = await localNoonTimestamps(page, [-8, -2, 0]);
  await seedStore(page, 'attempts', [
    makeKnightAttempt(ts8DaysAgo!, { isCorrect: false, latencyMs: 2200, sessionId: 'seed-r20-1' }),
    makeKnightAttempt(tsToday!, { isCorrect: true, latencyMs: 1200, sessionId: 'seed-r20-2' }),
  ]);
  await seedStore(page, 'ghostAttempts', [
    makeGhostAttempt(ts2DaysAgo!, { boardless: false, checkCorrect: true, moveCorrect: false, sessionId: 'seed-r20-g1' }),
    makeGhostAttempt(tsToday!, { boardless: false, checkCorrect: true, moveCorrect: true, sessionId: 'seed-r20-g2' }),
    makeGhostAttempt(ts2DaysAgo!, { boardless: true, checkCorrect: false, moveCorrect: false, sessionId: 'seed-r20-g3' }),
    makeGhostAttempt(tsToday!, { boardless: true, checkCorrect: true, moveCorrect: true, sessionId: 'seed-r20-g4' }),
  ]);

  for (const vp of [
    { width: 375, height: 812 },
    { width: 390, height: 844 },
  ] as const) {
    await page.setViewportSize(vp);

    // 1. /drill/knight above the fold + >= 48px buttons + miss reveal overflow
    await page.goto('/#/drill/knight');
    const prompt = page.getByTestId('knight-prompt');
    await expect(prompt).toBeVisible();
    await expectNoOverflow(page, `/drill/knight prompt (${vp.width}x${vp.height})`);

    const mobileNav = page.getByTestId('mobile-nav');
    const navTop = (await mobileNav.isVisible()) ? (await mobileNav.boundingBox())!.y : vp.height;

    const promptBox = await prompt.boundingBox();
    expect(promptBox).not.toBeNull();
    expect(promptBox!.y).toBeGreaterThanOrEqual(0);
    expect(promptBox!.y + promptBox!.height).toBeLessThanOrEqual(navTop + 0.5);

    for (const n of [1, 2, 3, 4, 5, 6] as const) {
      const btn = page.getByTestId(`knight-answer-${n}`);
      const box = await btn.boundingBox();
      expect(box, `knight-answer-${n} boundingBox`).not.toBeNull();
      expect(box!.y).toBeGreaterThanOrEqual(0);
      expect(box!.y + box!.height, `knight-answer-${n} above navTop`).toBeLessThanOrEqual(navTop + 0.5);
      expect(box!.width, `knight-answer-${n} width >= 48`).toBeGreaterThanOrEqual(48);
      expect(box!.height, `knight-answer-${n} height >= 48`).toBeGreaterThanOrEqual(48);
    }

    await waitForPaint(page);
    const a = (await prompt.getAttribute('data-a')) as Square;
    const b = (await prompt.getAttribute('data-b')) as Square;
    const d = knightDistance(a, b);
    await page.keyboard.press(d === 6 ? '1' : String(d + 1));
    await expect(page.getByTestId('knight-reveal')).toBeVisible();
    await expect(page.getByTestId('drill-feedback')).toBeVisible();
    await expectNoOverflow(page, `/drill/knight miss (${vp.width}x${vp.height})`);

    // 2. /ghost in No board mode
    await page.goto('/#/ghost');
    await expect(page.getByTestId('ghost-page')).toHaveAttribute('data-phase', 'study');
    const boardlessBtn = page.getByTestId('ghost-mode-boardless');
    if ((await boardlessBtn.getAttribute('aria-pressed')) !== 'true') {
      await boardlessBtn.click();
    }
    await expect(page.getByTestId('ghost-piece-list')).toBeVisible();
    await expectNoOverflow(page, `/ghost boardless (${vp.width}x${vp.height})`);
    await expectBoxWithinWidth(page.getByTestId('ghost-level-badge'), vp.width, `ghost-level-badge (${vp.width})`);
    await expectBoxWithinWidth(page.getByTestId('ghost-piece-list'), vp.width, `ghost-piece-list (${vp.width})`);
    await expectMinTouchTarget(page.getByTestId('ghost-mode-board'), `ghost-mode-board (${vp.width})`);
    await expectMinTouchTarget(page.getByTestId('ghost-mode-boardless'), `ghost-mode-boardless (${vp.width})`);
    await expectMinTouchTarget(page.getByTestId('ghost-start'), `ghost-start (${vp.width})`);
    const repeatBtn = page.getByTestId('ghost-repeat-pieces');
    if (await repeatBtn.isVisible()) {
      await expectMinTouchTarget(repeatBtn, `ghost-repeat-pieces (${vp.width})`);
    }

    // 3. /stats Progress
    await page.goto('/#/stats');
    await expect(page.getByTestId('progress-chart')).toBeVisible();
    await expectNoOverflow(page, `/stats (${vp.width}x${vp.height})`);
    for (const id of [
      'color_parity',
      'coordinate_lock',
      'name_square',
      'geometry_link',
      'knight_route',
      'ray_cast',
    ] as const) {
      const btn = page.getByTestId(`progress-drill-${id}`);
      const box = await btn.boundingBox();
      expect(box, `progress-drill-${id} boundingBox`).not.toBeNull();
      expect(box!.height, `progress-drill-${id} height >= 48`).toBeGreaterThanOrEqual(48);
    }
    const svgTextHeights = await page
      .locator('svg[data-testid="progress-chart"] text')
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
    expect(svgTextHeights.length).toBeGreaterThan(0);
    for (const h of svgTextHeights) {
      expect(h, `progress-chart SVG text height >= 9 at ${vp.width}`).toBeGreaterThanOrEqual(9);
    }

    // 4. Dashboard / streak card
    await page.goto('/#/');
    await expect(page.getByTestId('dashboard-streak')).toBeVisible();
    await expectNoOverflow(page, `dashboard (${vp.width}x${vp.height})`);
    await expectBoxWithinWidth(page.getByTestId('dashboard-streak'), vp.width, `dashboard-streak (${vp.width})`);

    // 5. /settings Replay audits
    await page.goto('/#/settings');
    await expect(page.getByTestId('replay-audit-select')).toBeVisible();
    await expectNoOverflow(page, `/settings (${vp.width}x${vp.height})`);
    for (const id of ['replay-audit-mode-weakest', 'replay-audit-mode-busiest', 'replay-audit-select'] as const) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box, `${id} boundingBox`).not.toBeNull();
      expect(box!.height, `${id} height >= 48`).toBeGreaterThanOrEqual(48);
    }

    // 6. /replay Resume card
    await page.evaluate((k) => {
      localStorage.setItem(
        k,
        JSON.stringify({
          sessionId: 'r20-seeded-resume',
          startedAt: Date.now() - 60_000,
          libraryId: 'builtin-classics',
          gameIndex: 0,
          follow: 'w',
          revealed: 4,
          peeks: 0,
          savedAt: Date.now(),
        }),
      );
    }, REPLAY_CHECKPOINT_KEY);

    await page.goto('/#/replay');
    await expect(page.getByTestId('replay-resume')).toBeVisible({ timeout: 15_000 });
    await expectNoOverflow(page, `/replay resume (${vp.width}x${vp.height})`);
    await expectBoxWithinWidth(page.getByTestId('replay-resume'), vp.width, `replay-resume (${vp.width})`);
    await expectMinTouchTarget(page.getByTestId('replay-resume-go'), `replay-resume-go (${vp.width})`);
    await expectMinTouchTarget(page.getByTestId('replay-resume-discard'), `replay-resume-discard (${vp.width})`);
    await expectMinTouchTarget(page.getByTestId('replay-start-w').first(), `replay-start-w (${vp.width})`);

    await page.evaluate((k) => localStorage.removeItem(k), REPLAY_CHECKPOINT_KEY);
  }
});
