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
