import { expect, test, type Locator, type Page } from '@playwright/test';
import { DEFAULT_SETTINGS } from '../../src/db/schema';

// White-box audit (2026-12-19): blindfold leaks, promotion by board, speech that outlives its
// page, the microphone while the network is down, and Stockfish offline.

// The service worker would answer for ghost.json before page.route can.
test.use({ serviceWorkers: 'block' });

type W = {
  __FAKE_SPEECH__?: boolean;
  __fakeSpeech?: { say(t: string): void; fail(code: string): void };
  __spoken?: string[];
  /** Lines that end only when the test says so. */
  __hold?: boolean;
  __held?: (() => void)[];
  __micOpens?: number;
};

/** Speech that ends after 20 ms, or never while `__hold` is set; counts mic openings. */
async function stubSpeech(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as W;
    w.__FAKE_SPEECH__ = true;
    w.__spoken = [];
    w.__held = [];
    if (!window.speechSynthesis) return;
    let current: SpeechSynthesisUtterance | null = null;
    Object.defineProperty(window.speechSynthesis, 'speaking', { configurable: true, get: () => Boolean(w.__hold && current) });
    window.speechSynthesis.speak = (u: SpeechSynthesisUtterance) => {
      w.__spoken!.push(u.text.replace(/A-(?=[1-8])/g, 'a').replace(/A-/g, 'a '));
      current = u;
      u.onstart?.(new Event('start') as SpeechSynthesisEvent);
      const end = () => u.onend?.(new Event('end') as SpeechSynthesisEvent);
      if (w.__hold) w.__held!.push(end);
      else setTimeout(end, 20);
    };
    // Like a real browser: the line that is cut off reports an error.
    window.speechSynthesis.cancel = () => {
      const cut = current;
      current = null;
      if (cut && w.__hold) setTimeout(() => cut.onerror?.(new Event('error') as SpeechSynthesisErrorEvent), 0);
    };
  });
}
const spoken = (page: Page) => page.evaluate(() => (window as unknown as W).__spoken ?? []);

async function put(page: Page, store: string, record: Record<string, unknown>): Promise<void> {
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

async function seedGame(page: Page, over: Record<string, unknown>, settings: Record<string, unknown> = {}): Promise<void> {
  await page.goto('/#/');
  await expect(page.getByTestId('streak-current')).toBeVisible();
  await put(page, 'settings', { ...DEFAULT_SETTINGS, ...settings });
  await put(page, 'blindGames', {
    id: 'audit',
    startedAt: Date.now() - 60_000,
    userColor: 'white',
    engineElo: 1320,
    visibility: 'empty',
    startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    moves: ['e2e4', 'e7e5'],
    reconstructions: [],
    illegalAttempts: 0,
    ...over,
  });
  await page.goto('/#/play');
  await page.reload();
  await page.getByTestId('play-resume').click();
  await expect(page.getByTestId('play-move-input')).toBeEnabled({ timeout: 25_000 });
}

/** Centre of a square on a White-side board. */
async function at(board: Locator, sq: string): Promise<{ x: number; y: number }> {
  const b = (await board.locator('cg-board').boundingBox())!;
  return { x: b.x + ((sq.charCodeAt(0) - 97 + 0.5) / 8) * b.width, y: b.y + ((8 - Number(sq[1]) + 0.5) / 8) * b.height };
}

for (const visibility of ['disks', 'pawns', 'empty'] as const) {
  test(`dragging on the ${visibility} board shows no piece, no destinations`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'mouse drag');
    await seedGame(page, { visibility });
    const board = page.getByTestId('play-board');
    await expect(board).toHaveAttribute('data-visibility', visibility);
    const from = await at(board, 'g1');
    const to = await at(board, 'f3');
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
    // Every piece element that actually paints a real piece picture.
    const painted = await board.evaluate((el) =>
      [...el.querySelectorAll('piece')].filter((p) => {
        const s = getComputedStyle(p);
        return s.display !== 'none' && s.visibility !== 'hidden' && s.backgroundImage !== 'none' && !p.classList.contains('pawn');
      }).map((p) => p.className),
    );
    expect(painted).toEqual([]);
    await expect(board.locator('square.move-dest')).toHaveCount(0);
    await expect(board.locator('square.last-move')).toHaveCount(visibility === 'empty' ? 0 : 2);
    await page.mouse.move(to.x, to.y);
    await page.mouse.up();
    // The move itself still works.
    if (visibility === 'empty') await page.getByTestId('play-toggle-movelist').click(); // hidden by default there
    await expect(page.getByTestId('play-movelist')).toContainText('2. Nf3');
  });
}

test('a pawn tapped to the last rank asks for the piece: underpromotion by board', async ({ page }) => {
  await seedGame(page, { startFen: '7k/P7/8/8/8/8/8/K7 w - - 0 1', moves: [], visibility: 'normal' });
  const board = page.getByTestId('play-board');
  const tap = async (sq: string) => {
    const p = await at(board, sq);
    await page.mouse.click(p.x, p.y);
  };
  await tap('a7');
  await tap('a8');
  await expect(page.getByTestId('promotion-picker')).toBeVisible();
  for (const p of ['q', 'r', 'b', 'n']) {
    const box = (await page.getByTestId(`promote-${p}`).boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(48);
  }
  // Cancel puts the pawn back.
  await page.getByTestId('promote-cancel').click();
  await expect(page.getByTestId('promotion-picker')).toHaveCount(0);
  await expect(board.locator('cg-board piece.pawn')).toHaveCount(1);
  await tap('a7');
  await tap('a8');
  await page.getByTestId('promote-r').click();
  await expect(page.getByTestId('play-movelist')).toContainText('1. a8=R+', { timeout: 10_000 });
});

test('Ghost-Ply: a knight promotion can be solved by tapping', async ({ page }) => {
  // C73cj's idea in miniature: only promoting to a knight is right.
  const puzzle = ['np', '8/P1k5/8/8/8/8/8/K7 b - - 0 1', 'c7c6 a7a8n', 1500, 'underPromotion'];
  await page.route('**/puzzles/ghost.json', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ v: 1, puzzles: [puzzle] }) }),
  );
  await page.goto('/#/ghost');
  await page.getByTestId('ghost-start').click();
  await page.getByTestId('ghost-skip-narration').click();
  await page.getByTestId('check-btn-empty').click();
  const board = page.getByTestId('ghost-board');
  for (const sq of ['a7', 'a8']) {
    const p = await at(board, sq);
    await page.mouse.click(p.x, p.y);
  }
  await page.getByTestId('promote-n').click();
  await expect(page.getByTestId('ghost-feedback-move')).toContainText('✓');
});

test('rank labels are readable: each contrasts with its own square, from both sides', async ({ page }) => {
  await page.goto('/#/drill/ray');
  for (const side of ['white', 'black'] as const) {
    await page.getByTestId(`ray-side-${side}`).click();
    await expect(page.getByTestId('ray-prompt')).toHaveAttribute('data-first', side);
    for (const id of ['ray-yes', 'ray-count-0', 'ray-none']) {
      if (await page.getByTestId(id).isVisible()) {
        await page.getByTestId(id).click();
        break;
      }
    }
    const labels = page.getByTestId('ray-board').locator('coords.ranks coord');
    await expect(labels).toHaveCount(8);
    const seen = await labels.evaluateAll((els) => els.map((e) => [e.textContent, getComputedStyle(e).color]));
    const file = side === 'white' ? 0 : 7; // the left column: a-file or h-file
    for (const [rank, color] of seen) {
      const dark = (file + Number(rank) - 1) % 2 === 0;
      expect(color, `${side} rank ${rank}`).toBe(dark ? 'rgb(248, 250, 252)' : 'rgb(15, 23, 42)');
    }
  }
});

test('pausing a commute during a spoken answer stays paused, whatever the cut-off line reports', async ({ page }) => {
  await stubSpeech(page);
  await page.goto('/#/commute');
  await page.evaluate(() =>
    localStorage.setItem('blindfold.commute', JSON.stringify({ length: 'short', skip: ['color', 'relative', 'knight', 'slider', 'ghost'], headset: false })),
  );
  await page.reload();
  await page.getByTestId('commute-start').click();
  await expect(page.getByTestId('listen-stretch')).toHaveAttribute('data-phase', 'check', { timeout: 30_000 });
  // First square answered; on the last one, pause while its feedback is being read.
  const square = page.getByTestId('listen-check-square');
  const first = await square.innerText();
  await page.getByTestId('listen-skip').click();
  await expect(square).not.toHaveText(first);
  await page.waitForTimeout(200);
  await page.evaluate(() => ((window as unknown as W).__hold = true));
  await page.getByTestId('listen-skip').click();
  await page.getByTestId('commute-pause').click();
  await expect(page.getByTestId('commute-paused')).toBeVisible();
  await page.waitForTimeout(4000); // longer than the safety timer of the line that was cut off
  await expect(page.getByTestId('commute-paused')).toBeVisible();
  await expect(page.getByTestId('commute-summary')).toHaveCount(0);
});

test('Replay: pausing stops the voice, and resuming reads that move again before the next', async ({ page }) => {
  await stubSpeech(page);
  await page.goto('/#/');
  await expect(page.getByTestId('streak-current')).toBeVisible();
  await put(page, 'settings', { ...DEFAULT_SETTINGS, ghostSpeak: true, replaySecondsPerMove: 1, replayAuditEvery: 0 });
  await page.goto('/#/replay');
  await page.reload();
  await expect(page.getByTestId('replay-game').first()).toContainText('Morphy', { timeout: 15_000 });
  await page.evaluate(() => ((window as unknown as W).__hold = true));
  await page.getByTestId('replay-game').first().getByTestId('replay-start-w').click();
  await expect.poll(() => spoken(page)).toEqual(['e4']);
  // Still being said: the game waits for it, however long it takes.
  await page.waitForTimeout(2000);
  expect(await spoken(page)).toEqual(['e4']);
  await page.getByTestId('replay-pause').click();
  await page.waitForTimeout(1500);
  expect(await spoken(page)).toEqual(['e4']);
  await page.evaluate(() => ((window as unknown as W).__hold = false));
  await page.getByTestId('replay-pause').click();
  await expect.poll(async () => (await spoken(page)).slice(0, 3)).toEqual(['e4', 'e4', 'e5']);
});

test('Ghost-Ply narration waits for the voice, and leaving the page silences it', async ({ page }) => {
  await stubSpeech(page);
  const puzzle = ['br1', '6k1/5ppp/8/8/8/8/5PPP/R5K1 b - - 0 1', 'g8h8 a1a8', 1600, 'backRankMate'];
  await page.route('**/puzzles/ghost.json', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ v: 1, puzzles: [puzzle] }) }),
  );
  await page.goto('/#/');
  await expect(page.getByTestId('streak-current')).toBeVisible();
  await put(page, 'settings', { ...DEFAULT_SETTINGS, ghostSpeak: true, ghostMsPerPly: 800 });
  await page.goto('/#/ghost');
  await page.reload();
  const ghost = page.getByTestId('ghost-page');
  await page.evaluate(() => ((window as unknown as W).__hold = true));
  await page.getByTestId('ghost-start').click();
  await expect.poll(() => spoken(page)).toEqual(['King h8']);
  await page.waitForTimeout(2000); // well past the 0.8 s per ply
  await expect(ghost).toHaveAttribute('data-phase', 'narrate');
  await page.evaluate(() => (window as unknown as W).__held!.splice(0).forEach((end) => end()));
  await expect(ghost).toHaveAttribute('data-phase', 'check');

  // Leave while a line is being said: nothing is playing on the next page.
  await page.goto('/#/ghost');
  await page.reload();
  await page.evaluate(() => ((window as unknown as W).__hold = true));
  await page.getByTestId('ghost-start').click();
  await expect.poll(() => page.evaluate(() => window.speechSynthesis.speaking)).toBe(true);
  await page.evaluate(() => (location.hash = '#/stats'));
  await expect.poll(() => page.evaluate(() => window.speechSynthesis.speaking)).toBe(false);
});

test('network trouble: no "Listening" claim, no retry storm, and it recovers', async ({ page }) => {
  await stubSpeech(page);
  await page.goto('/#/commute');
  await page.evaluate(() =>
    localStorage.setItem('blindfold.commute', JSON.stringify({ length: 'short', skip: ['relative', 'knight', 'slider', 'ghost', 'listen'], headset: false })),
  );
  await page.reload();
  await page.getByTestId('commute-start').click();
  const mic = page.getByTestId('voice-mic-btn');
  await expect(mic).toHaveAttribute('aria-pressed', 'true', { timeout: 15_000 });
  // Fail every time it opens, for 5 s, and count.
  const opens = await page.evaluate(async () => {
    const rec = (window as unknown as { __fakeSpeech: { listening: boolean; fail(c: string): void } }).__fakeSpeech;
    let n = 0;
    const until = Date.now() + 5000;
    while (Date.now() < until) {
      if (rec.listening) {
        n++;
        rec.fail('network');
      }
      await new Promise((r) => setTimeout(r, 10));
    }
    return n;
  });
  expect(opens).toBeGreaterThanOrEqual(2); // it keeps trying...
  expect(opens).toBeLessThanOrEqual(4); // ...but not 8 times a second
  await expect(page.getByTestId('voice-error')).toContainText('internet');
  await expect(mic).toHaveAttribute('aria-pressed', 'false');
  // The connection is back: listening holds, the error clears by itself.
  await expect(mic).toHaveAttribute('aria-pressed', 'true', { timeout: 15_000 });
  await expect(page.getByTestId('voice-error')).toHaveCount(0);
});

test('no connection: the online recogniser waits and says why, offline voice keeps working', async ({ page, context }) => {
  await stubSpeech(page);
  const mic = page.getByTestId('voice-mic-btn');
  for (const engine of ['browser', 'offline'] as const) {
    await page.goto('/#/drill/color');
    await page.evaluate((e) => localStorage.setItem('voiceEngine', e), engine);
    await page.reload();
    await expect(page.getByTestId('color-prompt')).toBeVisible();
    await context.setOffline(true);
    if (engine === 'browser') {
      await expect(page.getByTestId('voice-offline')).toBeVisible();
      await expect(mic).toBeDisabled();
    } else {
      await expect(page.getByTestId('voice-offline')).toHaveCount(0);
      await mic.click();
      await expect(mic).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('voice-error')).toHaveCount(0);
    }
    await context.setOffline(false);
  }
});

test('a browser without its own recogniser: the voice-only pages say what is missing before a run starts', async ({ page }) => {
  await page.addInitScript(() => {
    for (const k of ['SpeechRecognition', 'webkitSpeechRecognition']) {
      Object.defineProperty(window, k, { value: undefined, configurable: true, writable: true });
    }
  });
  // Like Firefox: offline voice could do it, but its model is not downloaded.
  for (const route of ['/#/commute', '/#/play?voice=1']) {
    await page.goto(route);
    await expect(page.getByTestId('voice-needs-download')).toBeVisible();
  }
  await page.getByTestId('voice-needs-download').getByRole('link').click();
  await expect(page.getByTestId('voice-offline-download')).toBeVisible();
  // No Web Audio either: voice is impossible.
  await page.addInitScript(() => {
    for (const k of ['AudioContext', 'webkitAudioContext']) {
      Object.defineProperty(window, k, { value: undefined, configurable: true, writable: true });
    }
  });
  await page.goto('/#/commute');
  await page.reload();
  await expect(page.getByTestId('voice-unsupported')).toBeVisible();
  await page.goto('/#/play?voice=1');
  await expect(page.getByTestId('voice-unsupported')).toBeVisible();
});

test('a voice-only checkpoint reached during play reads the move, then the question, then listens', async ({ page }) => {
  test.setTimeout(90_000);
  await stubSpeech(page);
  // 23 plies of the Opera Game: after 12.O-O-O it is Stockfish's turn, and its move brings on the checkpoint.
  const opera =
    'e2e4 e7e5 g1f3 d7d6 d2d4 c8g4 d4e5 g4f3 d1f3 d6e5 f1c4 g8f6 f3b3 d8e7 b1c3 c7c6 c1g5 b7b5 c3b5 c6b5 c4b5 b8d7'.split(' ');
  await page.goto('/#/');
  await page.evaluate(() => localStorage.setItem('blindfold.voiceGame', '1'));
  await seedGame(page, { moves: opera });
  await expect(page.getByTestId('voice-mic-btn')).toHaveAttribute('aria-pressed', 'true', { timeout: 25_000 });
  await page.evaluate(() => (window as unknown as W).__fakeSpeech!.say('castles queenside'));
  await expect(page.getByTestId('voice-checkpoint')).toBeVisible({ timeout: 25_000 });
  await expect.poll(async () => (await spoken(page)).at(-1)).toMatch(/^.+\. Checkpoint, move 12\. 3 squares\. What is on [a-h][1-8]\?$/);
  await expect(page.getByTestId('voice-mic-btn')).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
});

test.describe('with the service worker', () => {
test.use({ serviceWorkers: 'allow' });
test('offline: Stockfish starts from the cache and answers', async ({ page, context }) => {
  await page.goto('/#/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  if (!(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)))) await page.reload();
  await context.setOffline(true);
  await page.reload();
  await page.goto('/#/play');
  await page.getByTestId('play-color-white').click();
  await page.getByTestId('play-start').click();
  const input = page.getByTestId('play-move-input');
  await expect(input).toBeEnabled({ timeout: 25_000 });
  await input.fill('e4');
  await input.press('Enter');
  await expect(page.getByTestId('play-movelist')).toHaveText(/^1\.\s+e4\s+\S+/, { timeout: 20_000 });
});
});
