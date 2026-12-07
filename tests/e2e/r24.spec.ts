import { expect, test, type Page } from '@playwright/test';
import type { Square } from '../../src/db/schema';
import { knightDistance } from '../../src/engine/knightRoute';
import { SLIDER_NEVER, sliderDistance, type SliderPiece } from '../../src/engine/sliderRoute';

// R24 (M5): Commute mode, one hands-free run done entirely by (fake) voice.

test.use({ serviceWorkers: 'block' });

const PUZZLES = { v: 1, puzzles: [['br1', '6k1/5ppp/8/8/8/8/5PPP/R5K1 b - - 0 1', 'g8h8 a1a8', 1600, 'backRankMate']] };
const BR1_FUTURE_FEN = '7k/5ppp/8/8/8/8/5PPP/R5K1 w - - 1 2';
const SPOKEN: Record<string, string> = {
  wK: 'white king', wQ: 'white queen', wR: 'white rook', wB: 'white bishop', wN: 'white knight', wP: 'white pawn',
  bK: 'black king', bQ: 'black queen', bR: 'black rook', bB: 'black bishop', bN: 'black knight', bP: 'black pawn',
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

/**
 * Say `text` until `done()` holds. The recognizer only hears while it listens, so wait for the
 * mic to show "listening" (when there is a mic button), and give each attempt 1.5 s to land:
 * re-saying too soon can answer the NEXT prompt with the old answer.
 */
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
      // Headless Chrome has voices but never fires `onend`, so each prompt waits out
      // speechFallbackMs (90 ms per character): a stage intro plus prompt can take ~12 s.
      { timeout: 25_000, intervals: [0] },
    )
    .toBe(true);
}

const progressText = (page: Page) => page.getByTestId('drill-progress').innerText();

async function answerDrill(page: Page, testId: string, answerFor: (el: ReturnType<Page['getByTestId']>) => Promise<string>) {
  const stage = page.getByTestId('commute-running');
  const beforeStage = await stage.getAttribute('data-stage');
  // During miss feedback the page still shows the missed prompt; the mic listens only once the
  // next prompt has been read out, so wait for it before reading the prompt.
  await expect(page.getByTestId('voice-mic-btn')).toHaveAttribute('aria-pressed', 'true', { timeout: 25_000 });
  const before = await progressText(page);
  const text = await answerFor(page.getByTestId(testId));
  // Done when the counter moved, or the last rep moved the run on to the next stage.
  await sayUntil(page, text, async () => {
    if ((await stage.count()) === 0 || (await stage.getAttribute('data-stage')) !== beforeStage) return true;
    const progress = page.getByTestId('drill-progress');
    return (await progress.count()) > 0 && (await progress.innerText()) !== before;
  });
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as W & { speechSynthesis?: SpeechSynthesis };
    w.__FAKE_SPEECH__ = true;
    w.__spoken = [];
    if (w.speechSynthesis) {
      const orig = w.speechSynthesis.speak.bind(w.speechSynthesis);
      w.speechSynthesis.speak = (u: SpeechSynthesisUtterance) => {
        w.__spoken!.push(u.text);
        orig(u);
      };
    }
  });
  await page.route('**/puzzles/ghost.json', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(PUZZLES) }),
  );
});

test('R24: a whole commute run by voice: drills, a spoken miss, no-board Ghost-Ply, spoken summary', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/#/');
  await page.getByTestId('commute-cta').click();
  await expect(page.getByTestId('commute-page')).toHaveAttribute('data-phase', 'ready');
  await page.getByTestId('commute-start').click();

  // Stage 1: Color Parity, 10 by voice.
  const stage = page.getByTestId('commute-running');
  await expect(stage).toHaveAttribute('data-stage', '0');
  for (let i = 0; i < 10; i++) {
    await answerDrill(page, 'color-prompt', async (el) => {
      const sq = (await el.innerText()).trim();
      return (sq.charCodeAt(0) - 97 + sq.charCodeAt(1) - 49) % 2 === 0 ? 'dark' : 'light';
    });
  }

  // Stage 2 (R28): Relative Square, 8 by voice ("c 6").
  await expect(stage).toHaveAttribute('data-stage', '1');
  for (let i = 0; i < 8; i++) {
    await answerDrill(page, 'relative-prompt', async (el) => {
      const sq = (await el.getAttribute('data-square'))!;
      return `${sq[0]} ${sq[1]}`;
    });
  }

  // Stage 3: Knight Route, 8 by voice; the first one deliberately wrong.
  await expect(stage).toHaveAttribute('data-stage', '2');
  for (let i = 0; i < 8; i++) {
    await answerDrill(page, 'knight-prompt', async (el) => {
      const d = knightDistance((await el.getAttribute('data-a')) as Square, (await el.getAttribute('data-b')) as Square);
      return String(i === 0 ? (d === 1 ? 2 : 1) : d);
    });
  }
  const spoken = await page.evaluate(() => (window as unknown as W).__spoken ?? []);
  expect(spoken.some((t) => t.startsWith('Knight route.'))).toBe(true);
  expect(spoken.some((t) => /^Missed, it was \d\. Knight, /.test(t))).toBe(true);

  // Stage 4: Slider Route, 6 by voice ("never" for a bishop to the other colour).
  await expect(stage).toHaveAttribute('data-stage', '3');
  for (let i = 0; i < 6; i++) {
    await answerDrill(page, 'slider-prompt', async (el) => {
      const d = sliderDistance(
        (await el.getAttribute('data-piece')) as SliderPiece,
        (await el.getAttribute('data-from')) as Square,
        (await el.getAttribute('data-to')) as Square,
        ((await el.getAttribute('data-blockers')) ?? '').split(',') as Square[],
      );
      return d === SLIDER_NEVER ? 'never' : String(d);
    });
  }

  // Stage 5: no-board Ghost-Ply, 3 puzzles, all by voice.
  await expect(stage).toHaveAttribute('data-stage', '4');
  await expect(page.getByTestId('ghost-mode-toggle')).toHaveCount(0);
  const ghost = page.getByTestId('ghost-page');
  for (let t = 0; t < 3; t++) {
    await expect(page.getByTestId('commute-ghost-progress')).toHaveText(`Puzzle ${t + 1} of 3`);
    await expect(page.getByTestId('ghost-piece-list')).toBeVisible();
    await sayUntil(page, 'start', async () => (await ghost.getAttribute('data-phase')) !== 'study');
    await expect(ghost).toHaveAttribute('data-phase', 'check', { timeout: 10_000 });
    const sq = (await page.getByTestId('ghost-check-square').innerText()).trim();
    await sayUntil(page, SPOKEN[pieceOnFen(BR1_FUTURE_FEN, sq)]!, async () => (await ghost.getAttribute('data-phase')) === 'move');
    await sayUntil(page, 'rook a eight', async () => (await ghost.getAttribute('data-phase')) === 'feedback');
    await expect(page.getByTestId('ghost-feedback-move')).toContainText('✓');
    await sayUntil(page, 'next', async () =>
      t < 2 ? (await page.getByTestId('commute-ghost-progress').innerText()) === `Puzzle ${t + 2} of 3` : (await page.getByTestId('commute-summary').count()) > 0,
    );
  }

  const summary = 'Commute done. 31 of 32 drill answers right, and 3 of 3 puzzles solved.';
  await expect(page.getByTestId('commute-summary')).toHaveText(summary);
  const all = await page.evaluate(() => (window as unknown as W).__spoken ?? []);
  expect(all).toContain(summary);
  expect(all.some((t) => t.startsWith('Ghost-Ply, no board.') && t.includes('Say start when ready'))).toBe(true);
  expect(all).toContain('Square right. Correct move. Say next.');
});

test('R24: Stop returns to the plan; the page fits a 375 px phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/#/commute');
  await expect(page.getByTestId('commute-plan-4')).toContainText('3 puzzles');
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
  await page.getByTestId('commute-start').click();
  await expect(page.getByTestId('color-prompt')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
  await page.getByTestId('commute-stop').click();
  await expect(page.getByTestId('commute-page')).toHaveAttribute('data-phase', 'ready');
});
