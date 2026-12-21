import { expect, test, type Page } from '@playwright/test';

// The three items BLINDFOLD_BUGS.md reopened on 2026-12-19: P1-8, P2-1, P2-4.

test.use({ serviceWorkers: 'block' });

async function waitForPaint(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
}

/**
 * Lets a test hold the app's requestAnimationFrame callbacks, so a prompt stays
 * in the window between being committed and being painted for as long as needed.
 */
async function installRafHold(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __holdRaf: boolean; __releaseRaf: () => void };
    const real = window.requestAnimationFrame.bind(window);
    const realCancel = window.cancelAnimationFrame.bind(window);
    const held = new Map<number, FrameRequestCallback>();
    let nextId = 1_000_000;
    w.__holdRaf = false;
    window.requestAnimationFrame = (cb) => {
      if (!w.__holdRaf) return real(cb);
      const id = ++nextId;
      held.set(id, cb);
      return id;
    };
    window.cancelAnimationFrame = (id) => {
      if (!held.delete(id)) realCancel(id);
    };
    w.__releaseRaf = () => {
      w.__holdRaf = false;
      const cbs = [...held.values()];
      held.clear();
      for (const cb of cbs) real(cb);
    };
  });
}

const holdRaf = (page: Page) => page.evaluate(() => ((window as unknown as { __holdRaf: boolean }).__holdRaf = true));
const releaseRaf = (page: Page) => page.evaluate(() => (window as unknown as { __releaseRaf: () => void }).__releaseRaf());

const nameTarget = async (page: Page) =>
  (await page.locator('[data-testid="name-board"] g[data-square]:has(rect:nth-of-type(2))').getAttribute('data-square'))!;
const relativeTarget = async (page: Page) => (await page.getByTestId('relative-prompt').getAttribute('data-square'))!;

for (const drill of [
  { name: 'Name the Square', path: '/#/drill/name', entry: 'name-entry', target: nameTarget },
  { name: 'Relative Square', path: '/#/drill/relative', entry: 'relative-entry', target: relativeTarget },
]) {
  test(`P1-8: ${drill.name} keeps a square typed before the prompt paints`, async ({ page }) => {
    await installRafHold(page);
    await page.goto(drill.path);
    await expect(page.getByTestId('drill-shell')).toHaveAttribute('data-phase', 'prompt');
    await waitForPaint(page);

    // Answer rep 1 right; the next prompt then sits unpainted while we type.
    await holdRaf(page);
    const first = await drill.target(page);
    await page.keyboard.press(first[0]!);
    await page.keyboard.press(first[1]!);
    await expect(page.getByTestId('drill-progress')).toContainText('1/');

    const sq = await drill.target(page);
    await page.keyboard.press(sq[0]!);
    await page.keyboard.press(sq[1]!);
    // Input is locked until the prompt is on screen, but what was typed is not wiped.
    await expect(page.getByTestId(drill.entry)).toHaveText(`${sq[0]}_`);
    await expect(page.getByTestId('drill-progress')).toContainText('1/');

    // Once it paints, the rank alone finishes the answer.
    await releaseRaf(page);
    await waitForPaint(page);
    await page.keyboard.press(sq[1]!);
    await expect(page.getByTestId('drill-progress')).toContainText('2/');
    await expect(page.getByTestId('drill-progress')).toContainText('2 ✓');
  });
}

// P2-1: every tap target is at least 48×48 px on a 390×844 phone.

/** Visible interactive elements smaller than 48×48 px, as "testid "text" w×h". */
async function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const els = [...document.querySelectorAll('button, a[href], input, select, summary, [role="button"]')] as HTMLElement[];
    return els
      .filter((e) => {
        const b = e.getBoundingClientRect();
        return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== 'hidden' && (b.width < 48 || b.height < 48);
      })
      .map((e) => {
        const b = e.getBoundingClientRect();
        const text = (e.textContent ?? '').trim().slice(0, 24);
        return `${e.dataset.testid ?? e.tagName.toLowerCase()} "${text}" ${b.width.toFixed(1)}×${b.height.toFixed(1)}`;
      });
  });
}

async function expectAllTargets(page: Page, label: string): Promise<void> {
  await waitForPaint(page);
  expect(await smallTargets(page), `${label}: targets under 48×48 px`).toEqual([]);
}

async function expectKeypad(page: Page, prefix: string): Promise<void> {
  for (const k of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', '1', '2', '3', '4', '5', '6', '7', '8']) {
    const id = `${prefix}-${/\d/.test(k) ? 'rank' : 'file'}-${k}`;
    const box = (await page.getByTestId(id).boundingBox())!;
    expect(box.width, `${id} width`).toBeGreaterThanOrEqual(48);
    expect(box.height, `${id} height`).toBeGreaterThanOrEqual(48);
  }
}

test.describe('P2-1 at 390×844', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('the reported keypads and the heatmap filter are 48×48 or larger', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'one viewport is enough');
    await page.goto('/#/drill/name');
    await expect(page.getByTestId('name-file-a')).toBeVisible();
    await expectKeypad(page, 'name');

    await page.goto('/#/drill/relative');
    await expect(page.getByTestId('relative-file-a')).toBeVisible();
    await expectKeypad(page, 'relative');

    // Ray-Casting asks a square only for some questions: answer others until one does.
    await page.goto('/#/drill/ray');
    await expect(page.getByTestId('ray-prompt')).toBeVisible();
    for (let i = 0; i < 60 && !(await page.getByTestId('ray-file-a').isVisible()); i++) {
      await waitForPaint(page);
      for (const id of ['ray-yes', 'ray-count-0']) {
        if (await page.getByTestId(id).isVisible()) {
          await page.getByTestId(id).dispatchEvent('pointerdown', { button: 0 });
          break;
        }
      }
      await page.keyboard.press(' ');
    }
    await expectKeypad(page, 'ray');

    // The heatmap filter needs some attempts to show; the ray reps above logged them.
    await page.goto('/#/stats');
    for (const id of ['diag-perspective-all', 'diag-perspective-white', 'diag-perspective-black']) {
      const box = (await page.getByTestId(id).boundingBox())!;
      expect(box.width, `${id} width`).toBeGreaterThanOrEqual(48);
      expect(box.height, `${id} height`).toBeGreaterThanOrEqual(48);
    }
  });

  test('no route has a target under 48×48', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'one viewport is enough');
    test.setTimeout(120_000);
    for (const route of [
      '', 'drill/color', 'drill/coordinates', 'drill/geometry', 'drill/knight', 'drill/name', 'drill/ray',
      'drill/slider', 'drill/relative', 'ghost', 'play', 'replay', 'warmup', 'commute', 'stats', 'settings',
      'lab/board', 'lab/reconstruct',
    ]) {
      await page.goto(`/#/${route}`);
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(500);
      await expectAllTargets(page, `/#/${route}`);
    }
    // A few states past the start screens.
    await page.goto('/#/play');
    await page.getByTestId('play-start').click();
    await expectAllTargets(page, '/#/play in a game');
    await page.goto('/#/ghost');
    await page.getByTestId('ghost-start').click();
    await expectAllTargets(page, '/#/ghost started');
    await page.goto('/#/replay');
    await page.getByTestId('replay-game').first().click();
    await expectAllTargets(page, '/#/replay game');
    await page.goto('/#/commute');
    await page.getByTestId('commute-start').click();
    await expectAllTargets(page, '/#/commute started');
  });
});

// P2-4: the remaining polish.

test('P2-4: rapid taps in a drill select no text', async ({ page }) => {
  await page.goto('/#/drill/coordinates');
  await expect(page.getByTestId('coord-prompt')).toBeVisible();
  const prompt = page.getByTestId('coord-prompt');
  expect(await prompt.evaluate((el) => getComputedStyle(el).userSelect)).toBe('none');
  await prompt.dblclick();
  await prompt.click({ clickCount: 3 });
  expect(await page.evaluate(() => String(window.getSelection() ?? ''))).toBe('');
});

test('P2-4: a voice-only game shows no board, and typing is folded away', async ({ page }) => {
  await page.goto('/#/play?voice=1');
  await page.getByTestId('play-start').click();
  await expect(page.getByTestId('play-game')).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId('play-voice-only-note')).toBeVisible();
  await expect(page.getByTestId('play-board')).toHaveCount(0);
  await expect(page.getByTestId('voice-mic-btn')).toBeVisible();
  await expect(page.getByTestId('play-move-input')).toBeHidden();
  await page.getByTestId('play-type-instead').locator('summary').click();
  await expect(page.getByTestId('play-move-input')).toBeVisible();

  // At the end the board can still be revealed.
  await page.getByTestId('play-resign').click();
  await page.getByTestId('play-resign-confirm').click();
  await expect(page.getByTestId('play-gameover')).toBeVisible();
  await page.getByTestId('play-reveal').click();
  await expect(page.getByTestId('play-board')).toBeVisible();
});

test('P2-4: the board is not rebuilt when it turns view-only', async ({ page }) => {
  await page.goto('/#/play');
  await page.getByTestId('play-start').click();
  await expect(page.getByTestId('play-move-input')).toBeEnabled({ timeout: 25_000 });
  await page.evaluate(() => {
    (window as unknown as { __cgBoard: Element | null }).__cgBoard = document.querySelector('[data-testid="play-board"] cg-board');
  });
  await page.getByTestId('play-resign').click();
  await page.getByTestId('play-resign-confirm').click();
  await expect(page.getByTestId('play-gameover')).toBeVisible();
  // Interactive while playing, view-only after: the same Chessground board throughout.
  const same = await page.evaluate(
    () => document.querySelector('[data-testid="play-board"] cg-board') === (window as unknown as { __cgBoard: Element | null }).__cgBoard,
  );
  expect(same).toBe(true);
  await expect(page.locator('[data-testid="play-board"] .cg-wrap')).not.toHaveClass(/manipulable/);
});

test('P2-2 follow-up: from md up the page keeps a scrollbar gutter, so nothing shifts when a scrollbar appears', async ({ page }, info) => {
  await page.goto('/#/ghost');
  const gutter = await page.getByTestId('main').evaluate((el) => getComputedStyle(el).scrollbarGutter);
  // Not on phones: there it would take width from the edge-to-edge keypad.
  expect(gutter).toBe(info.project.name === 'desktop' ? 'stable' : 'auto');
});
