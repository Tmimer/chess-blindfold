import { expect, test, type Page } from '@playwright/test';
import { DEFAULT_SETTINGS, type Square } from '../../src/db/schema';
import { attackersOf, pinnerOf, type RayAnswer } from '../../src/engine/rayCast';
import { placementFromFen } from '../../src/engine/reconstruct';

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

/** Merge a settings patch into IndexedDB (the app reads settings live). */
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

type RayPromptData = { fen: string; qtype: string; subject: Square; text: string };

async function readRayPrompt(page: Page): Promise<RayPromptData> {
  await expect(page.getByTestId('ray-reveal')).toBeHidden({ timeout: 10_000 });
  const p = page.getByTestId('ray-prompt');
  await expect(p).toBeVisible();
  return {
    fen: (await p.getAttribute('data-fen'))!,
    qtype: (await p.getAttribute('data-qtype'))!,
    subject: (await p.getAttribute('data-subject')) as Square,
    text: await page.getByTestId('ray-question').innerText(),
  };
}

/** The exact answer for the question types the spec can recompute; null for the others. */
function expectedAnswer(d: RayPromptData): RayAnswer | null {
  const pl = placementFromFen(d.fen);
  const piece = pl[d.subject];
  const color = piece?.[0] === 'w' ? 'white' : 'black';
  const enemy = color === 'white' ? 'black' : 'white';
  switch (d.qtype) {
    case 'defended':
      return attackersOf(d.fen, d.subject, color).length ? 'yes' : 'no';
    case 'attack_count':
      return attackersOf(d.fen, d.subject, enemy).length;
    case 'pinned':
      return pinnerOf(pl, d.subject) ? 'yes' : 'no';
    case 'attacks': {
      const target = /attack ([a-h][1-8])\?/.exec(d.text)?.[1] as Square;
      return attackersOf(d.fen, target, color).includes(d.subject) ? 'yes' : 'no';
    }
    default:
      return null;
  }
}

async function answerRay(page: Page, d: RayPromptData, value: RayAnswer | null): Promise<void> {
  if (await page.getByTestId('ray-yes').isVisible()) {
    await page.getByTestId(value === 'no' ? 'ray-no' : 'ray-yes').click();
  } else if (await page.getByTestId('ray-count-0').isVisible()) {
    await page.getByTestId(`ray-count-${typeof value === 'number' ? Math.min(5, value) : 0}`).click();
  } else if (typeof value === 'string' && /^[a-h][1-8]$/.test(value)) {
    await page.getByTestId(`ray-file-${value[0]}`).click();
    await page.getByTestId(`ray-rank-${value[1]}`).click();
  } else {
    await page.getByTestId('ray-none').click();
  }
  void d;
}

const wrong = (v: RayAnswer): RayAnswer => (v === 'yes' ? 'no' : v === 'no' ? 'yes' : typeof v === 'number' ? (v === 0 ? 1 : 0) : v);

test('Ray-Casting: piece list without a board, exact answers, a miss shows the explanation and the reveal board', async ({ page }) => {
  await page.goto('/#/drill/ray');
  await expectNoOverflow(page, '/drill/ray');
  await expect(page.getByTestId('ray-board')).toHaveCount(0);

  let missed = false;
  for (let i = 1; i <= 3; i++) {
    const d = await readRayPrompt(page);
    expect(d.fen).toMatch(/^[1-8pnbrqkPNBRQK/]+ [wb] /);
    expect(page.getByTestId('ray-prompt')).toContainText('White:');
    const exact = expectedAnswer(d);
    if (exact !== null && !missed) {
      // Deliberate miss: the explanation and the reveal board must show.
      const before = /· (\d+) ✓/.exec(await page.getByTestId('drill-progress').innerText())?.[1] ?? '0';
      await answerRay(page, d, wrong(exact));
      missed = true;
      await expect(page.getByTestId('drill-feedback')).not.toBeEmpty();
      await expect(page.getByTestId('ray-board')).toBeVisible();
      await expect(page.getByTestId('drill-progress')).toHaveText(new RegExp(`^${i}/\\d+ · ${before} ✓`));
      await expect(page.getByTestId('drill-feedback')).toHaveClass(/text-red-300/);
    } else {
      await answerRay(page, d, exact);
      await expect(page.getByTestId('ray-reveal')).toBeVisible();
      await expect(page.getByTestId('drill-progress')).toHaveText(new RegExp(`^${i}/\\d+`));
    }
    await expectNoOverflow(page, `/drill/ray feedback ${i}`);
  }
});

test('Replay: Opera Game at a fast pace, quadrant audit, engine-graded candidate move', async ({ page }) => {
  await page.goto('/#/replay');
  await expect(page.getByTestId('replay-game').first()).toContainText('Morphy', { timeout: 15_000 });
  await patchSettings(page, { replaySecondsPerMove: 0.2, replayAuditEvery: 5 });
  await expectNoOverflow(page, '/replay library');

  await page.getByTestId('replay-game').first().getByTestId('replay-start-w').click();
  await expect(page.getByTestId('replay-moves')).toContainText('1. e4');
  await expectNoOverflow(page, '/replay playing');

  // Audit after 5... dxe5 (ply 9): submit an empty quadrant.
  await expect(page.getByTestId('reconstruction-panel')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('reconstruct-instructions')).toContainText('Rebuild');
  await expect(page.getByTestId('replay-moves')).toHaveText(/5\. Qxf3 dxe5$/);
  await expectNoOverflow(page, '/replay audit');
  await page.getByTestId('reconstruct-submit').click();
  await expect(page.getByTestId('reconstruct-summary')).toContainText('0% accuracy');
  await page.getByTestId('reconstruct-continue').click();

  // Candidate before 6. Bc4 is revealed.
  await expect(page.getByTestId('candidate-prompt')).toBeVisible();
  await expect(page.getByTestId('replay-moves')).not.toContainText('Bc4');
  await page.getByTestId('candidate-input').fill('Bc4');
  await page.getByTestId('candidate-submit').click();
  await expect(page.getByTestId('candidate-grade')).toHaveText(/best|good|inaccuracy|mistake/i, { timeout: 45_000 });
  await expect(page.getByTestId('candidate-result')).toContainText('Game: Bc4');
  await expectNoOverflow(page, '/replay candidate');
  await page.getByTestId('candidate-continue').click();
  await expect(page.getByTestId('replay-moves')).toContainText('6. Bc4');

  // The session is stored with its audit and candidate.
  const stored = await page.evaluate(
    () =>
      new Promise<{ audits: number; candidates: number }>((resolve, reject) => {
        const req = indexedDB.open('blindfold-trainer');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const get = db.transaction('replaySessions', 'readonly').objectStore('replaySessions').getAll();
          get.onsuccess = () => {
            db.close();
            const s = get.result[0] as { audits: unknown[]; candidates: unknown[] } | undefined;
            resolve({ audits: s?.audits.length ?? -1, candidates: s?.candidates.length ?? -1 });
          };
        };
      }),
  );
  expect(stored).toEqual({ audits: 1, candidates: 1 });
});

test('Offline: lazy route chunks, puzzles and the classics PGN come from the service worker', async ({ page, context }) => {
  await page.goto('/#/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  if (!(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)))) {
    await page.reload();
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
  }

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('warmup-cta')).toBeVisible();

  // Routes never opened online: their chunks must be precached.
  await page.goto('/#/drill/ray');
  await expect(page.getByTestId('ray-prompt')).toContainText('White:', { timeout: 15_000 });
  await page.goto('/#/replay');
  await expect(page.getByTestId('replay-game').first()).toContainText('Morphy', { timeout: 15_000 });
  await page.goto('/#/play');
  await expect(page.getByTestId('play-start')).toBeVisible();
  await page.goto('/#/stats');
  await expect(page.getByTestId('replay-diagnostics')).toBeVisible();
});

test('Phone nav: the current page tab is scrolled into view', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'the bottom nav is phone-only');
  for (const [route, label] of [['/replay', 'Replay'], ['/stats', 'Stats'], ['/play', 'Play'], ['/', 'Home']] as const) {
    await page.goto(`/#${route}`);
    const nav = page.getByTestId('mobile-nav');
    const tab = nav.locator('[aria-current="page"]');
    await expect(tab).toContainText(label);
    await expect
      .poll(async () => {
        const [n, t] = await Promise.all([nav.boundingBox(), tab.boundingBox()]);
        return Boolean(n && t && t.x >= n.x - 1 && t.x + t.width <= n.x + n.width + 1);
      }, { message: `${label} tab visible` })
      .toBe(true);
  }
});
