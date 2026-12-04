import { expect, test, type Page } from '@playwright/test';
import { DEFAULT_SETTINGS } from '../../src/db/schema';

async function waitForPaint(page: Page): Promise<void> {
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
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

async function clickBoardSquare(page: Page, testId: string, sq: string): Promise<void> {
  const wrap = page.getByTestId(testId);
  const orientation = (await wrap.getAttribute('data-orientation')) ?? 'white';
  const cgBoard = wrap.locator('cg-board');
  const box = await cgBoard.boundingBox();
  if (!box) throw new Error(`Missing cg-board boundingBox for ${testId}`);
  const file = sq.charCodeAt(0) - 97;
  const rank = sq.charCodeAt(1) - 49;
  const col = orientation === 'white' ? file : 7 - file;
  const row = orientation === 'white' ? 7 - rank : rank;
  await cgBoard.click({
    position: {
      x: ((col + 0.5) / 8) * box.width,
      y: ((row + 0.5) / 8) * box.height,
    },
  });
}

test('R16.3 Dashboard heading and blurb mention both Pillar 0 and Pillar 1 (Ray-Casting)', async ({ page }) => {
  await page.goto('/#/');
  const h1 = page.locator('h1').first();
  await expect(h1).toContainText(/Pillar/i);
  await expect(h1).toContainText(/1|Ray-Casting/i);
  await expect(page.locator('header p')).toContainText(/ray-casting/i);
});

test('R16.3 Ray-Casting reveal board coordinate labels sit cleanly inside their ranks/files', async ({ page }) => {
  await page.goto('/#/drill/ray');
  await expect(page.getByTestId('ray-prompt')).toBeVisible();

  if (await page.getByTestId('ray-yes').isVisible()) {
    await page.getByTestId('ray-yes').click();
  } else if (await page.getByTestId('ray-count-0').isVisible()) {
    await page.getByTestId('ray-count-0').click();
  } else {
    await page.getByTestId('ray-none').click();
  }

  const board = page.getByTestId('ray-board');
  await expect(board).toBeVisible();
  await waitForPaint(page);

  const metrics = await board.evaluate((el) => {
    const cg = el.querySelector('cg-board')?.getBoundingClientRect();
    const rank8 = [...el.querySelectorAll('coords.ranks coord')].find((c) => c.textContent?.trim() === '8')?.getBoundingClientRect();
    const fileH = [...el.querySelectorAll('coords.files coord')].find((c) => c.textContent?.trim() === 'h')?.getBoundingClientRect();
    if (!cg || !rank8 || !fileH) return null;
    return {
      cgTop: cg.top,
      cgRight: cg.right,
      squareH: cg.height / 8,
      rankMidY: rank8.top + rank8.height / 2,
      fileRight: fileH.right,
    };
  });

  expect(metrics).not.toBeNull();
  if (metrics) {
    // Bottom-of-rank CSS shifts the first rank label well past halfway down its square.
    expect(metrics.rankMidY).toBeLessThan(metrics.cgTop + metrics.squareH * 0.65);
    expect(metrics.fileRight).toBeLessThanOrEqual(metrics.cgRight + 1);
  }
});

test('R16.0 Quadrant audit ignores taps outside the highlighted quadrant', async ({ page }) => {
  await page.goto('/#/replay');
  await expect(page.getByTestId('replay-game').first()).toContainText('Morphy', { timeout: 15_000 });
  await patchSettings(page, { replaySecondsPerMove: 0.2, replayAuditEvery: 5 });

  await page.getByTestId('replay-game').first().getByTestId('replay-start-w').click();
  await expect(page.getByTestId('reconstruction-panel')).toBeVisible({ timeout: 15_000 });

  const instructions = await page.getByTestId('reconstruct-instructions').innerText();
  const [insideSq, outsideSq] = instructions.includes("White's kingside")
    ? ['g2', 'c2']
    : instructions.includes("White's queenside")
      ? ['c2', 'g2']
      : instructions.includes("Black's kingside")
        ? ['g7', 'a2']
        : ['c7', 'h2'];
  await waitForPaint(page);
  await clickBoardSquare(page, 'reconstruct-board', outsideSq);
  await expect(page.getByTestId('reconstruct-clear')).toBeDisabled();

  await clickBoardSquare(page, 'reconstruct-board', insideSq);
  await expect(page.getByTestId('reconstruct-clear')).toBeEnabled();
  await page.getByTestId('reconstruct-clear').click();

  await page.getByTestId('reconstruct-submit').click();
  await expect(page.getByTestId('reconstruct-counts')).toContainText('0 extra');
});

test('R16.0 Replay CandidatePrompt shows confirm question in VoiceBar on ambiguous move', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __FAKE_SPEECH__?: boolean }).__FAKE_SPEECH__ = true;
  });
  await page.goto('/#/replay');
  await expect(page.getByTestId('replay-game').first()).toContainText('Morphy', { timeout: 15_000 });
  await patchSettings(page, { replaySecondsPerMove: 0.2, replayAuditEvery: 5 });

  await page.getByTestId('replay-game').first().getByTestId('replay-start-w').click();
  await expect(page.getByTestId('reconstruction-panel')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('reconstruct-submit').click();
  await page.getByTestId('reconstruct-continue').click();

  await expect(page.getByTestId('candidate-prompt')).toBeVisible();
  await page.getByTestId('voice-mic-btn').click();
  await page.evaluate(() => {
    (window as unknown as { __fakeSpeech?: { say(t: string): void } }).__fakeSpeech?.say('e two');
  });

  await expect(page.getByTestId('voice-confirm')).toContainText(/Did you mean/i);
});

test('R16.2 Lazy route error boundary catches chunk load failures cleanly', async ({ page }) => {
  await page.route('**/assets/RayCastDrill-*.js', (route) => route.abort());
  await page.goto('/#/');
  await expect(page.getByTestId('warmup-cta')).toBeVisible();

  await page.getByRole('link', { name: /Ray-Casting|Rays/i }).first().click();
  await expect(page.getByTestId('chunk-error-boundary')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('chunk-error-reload')).toBeVisible();
});

test('R16.2 Phone nav at 375px keeps active tab visible with >= 48px touch targets', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'phone nav is mobile-only');
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/#/replay');
  const nav = page.getByTestId('mobile-nav');
  const tab = nav.locator('[aria-current="page"]');
  await expect(tab).toBeVisible();

  await expect
    .poll(async () => {
      const [n, t] = await Promise.all([nav.boundingBox(), tab.boundingBox()]);
      return Boolean(n && t && t.x >= n.x - 1 && t.x + t.width <= n.x + n.width + 1 && t.height >= 48 && t.width >= 48);
    })
    .toBe(true);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(overflow).toBe(false);
});
