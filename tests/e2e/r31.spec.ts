import { expect, test, type Page } from '@playwright/test';
import { PAUSED_LINE } from '../../src/engine/commute';

// R31: commute options (length, stages), pause / resume / repeat by voice.

test.use({ serviceWorkers: 'block' });

const PUZZLES = { v: 1, puzzles: [['br1', '6k1/5ppp/8/8/8/8/5PPP/R5K1 b - - 0 1', 'g8h8 a1a8', 1600, 'backRankMate']] };
const BR1_FUTURE_FEN = '7k/5ppp/8/8/8/8/5PPP/R5K1 w - - 1 2';
const SPOKEN: Record<string, string> = {
  wK: 'white king', wR: 'white rook', wP: 'white pawn', bK: 'black king', bP: 'black pawn', empty: 'empty',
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

/** Say `text` (while the mic listens) until `done()` holds; see r24.spec.ts. */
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

const spoken = (page: Page) => page.evaluate(() => (window as unknown as W).__spoken ?? []);

async function answerColor(page: Page): Promise<void> {
  await expect(page.getByTestId('voice-mic-btn')).toHaveAttribute('aria-pressed', 'true', { timeout: 25_000 });
  const progress = page.getByTestId('drill-progress');
  const before = await progress.innerText();
  const sq = (await page.getByTestId('color-prompt').innerText()).trim();
  const answer = (sq.charCodeAt(0) - 97 + sq.charCodeAt(1) - 49) % 2 === 0 ? 'dark' : 'light';
  await sayUntil(page, answer, async () => {
    if ((await page.getByTestId('commute-summary').count()) > 0) return true;
    return (await progress.count()) > 0 && (await progress.innerText()) !== before;
  });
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

test('R31: length and stage options change the plan, survive a reload, and fit a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/#/commute');
  await expect(page.getByTestId('commute-length-standard')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('commute-length-short').click();
  await expect(page.getByTestId('commute-plan-0')).toContainText('5 reps');
  await expect(page.getByTestId('commute-plan-4')).toContainText('2 puzzles');
  await expect(page.getByTestId('commute-plan-5')).toContainText('5 moves');
  await page.getByTestId('commute-include-knight').click();
  await expect(page.getByTestId('commute-include-knight')).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByTestId('commute-plan-2')).toContainText('skipped');
  await page.getByTestId('commute-length-long').click();
  await expect(page.getByTestId('commute-plan-0')).toContainText('15 reps');

  await page.reload();
  await expect(page.getByTestId('commute-length-long')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('commute-plan-2')).toContainText('skipped');
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
  for (const id of ['commute-length-short', 'commute-include-color', 'commute-headset', 'commute-start']) {
    const box = await page.getByTestId(id).boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(48);
  }

  // Every stage off: Start is disabled.
  for (const id of ['color', 'relative', 'slider', 'ghost', 'listen']) await page.getByTestId(`commute-include-${id}`).click();
  await expect(page.getByTestId('commute-start')).toBeDisabled();

  // The run uses the options: only Knight Route, long = 12 reps.
  await page.getByTestId('commute-include-knight').click();
  await page.getByTestId('commute-start').click();
  await expect(page.getByTestId('commute-running')).toHaveAttribute('data-stage-id', 'knight');
  await expect(page.getByTestId('drill-progress')).toContainText('0/12');
});

test('R31: "repeat" rereads a prompt; "pause" and "resume" keep the stage going', async ({ page }) => {
  await page.goto('/#/commute');
  await page.evaluate((o) => localStorage.setItem('blindfold.commute', JSON.stringify(o)), {
    length: 'short',
    skip: ['relative', 'knight', 'slider', 'ghost', 'listen'],
    headset: false,
  });
  await page.reload();
  await page.getByTestId('commute-start').click();
  const running = page.getByTestId('commute-running');
  await expect(running).toHaveAttribute('data-stage-id', 'color');

  await answerColor(page);
  await answerColor(page);
  await expect(page.getByTestId('drill-progress')).toContainText('2/5');

  // "repeat": the prompt is read again; nothing is answered.
  await expect(page.getByTestId('voice-mic-btn')).toHaveAttribute('aria-pressed', 'true', { timeout: 25_000 });
  const sq = (await page.getByTestId('color-prompt').innerText()).trim();
  const before = (await spoken(page)).length;
  await sayUntil(page, 'repeat', async () => (await spoken(page)).slice(before).some((t) => t.includes(sq)));
  await expect(page.getByTestId('drill-progress')).toContainText('2/5');

  // "pause": the stage gives way to the paused screen, which says so and listens for "resume".
  await sayUntil(page, 'pause', async () => (await page.getByTestId('commute-paused').count()) > 0);
  await expect(running).toHaveAttribute('data-paused', 'true');
  await expect.poll(async () => (await spoken(page)).includes(PAUSED_LINE)).toBe(true);
  await sayUntil(page, 'resume', async () => (await page.getByTestId('commute-paused').count()) === 0);

  // The stage goes on with what is left: 3 of 5.
  await expect(page.getByTestId('drill-progress')).toContainText('0/3');
  for (let i = 0; i < 3; i++) await answerColor(page);
  await expect(page.getByTestId('commute-summary')).toHaveText('Commute done. 5 of 5 drill answers right.');
});

test('R31: a paused Ghost-Ply stage resumes at the next puzzle; drills skipped', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/#/commute');
  await page.evaluate((o) => localStorage.setItem('blindfold.commute', JSON.stringify(o)), {
    length: 'short',
    skip: ['color', 'relative', 'knight', 'slider', 'listen'],
    headset: false,
  });
  await page.reload();
  await page.getByTestId('commute-start').click();
  const ghost = page.getByTestId('ghost-page');
  const progress = page.getByTestId('commute-ghost-progress');

  const solve = async () => {
    await sayUntil(page, 'start', async () => (await ghost.getAttribute('data-phase')) !== 'study');
    await expect(ghost).toHaveAttribute('data-phase', 'check', { timeout: 10_000 });
    const sq = (await page.getByTestId('ghost-check-square').innerText()).trim();
    await sayUntil(page, SPOKEN[pieceOnFen(BR1_FUTURE_FEN, sq)]!, async () => (await ghost.getAttribute('data-phase')) === 'move');
    await sayUntil(page, 'rook a eight', async () => (await ghost.getAttribute('data-phase')) === 'feedback');
  };

  await expect(progress).toHaveText('Puzzle 1 of 2');
  await solve();
  // Still puzzle 1 during its feedback (an early build counted it on as soon as it was solved).
  await expect(progress).toHaveText('Puzzle 1 of 2');
  // Pause by button during the feedback of puzzle 1, resume by button.
  await page.getByTestId('commute-pause').click();
  await expect(page.getByTestId('commute-paused')).toBeVisible();
  await page.getByTestId('commute-resume').click();
  await expect(progress).toHaveText('Puzzle 2 of 2');
  await solve();
  await sayUntil(page, 'next', async () => (await page.getByTestId('commute-summary').count()) > 0);
  await expect(page.getByTestId('commute-summary')).toHaveText('Commute done. 2 of 2 puzzles solved.');
});
