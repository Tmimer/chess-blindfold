import { expect, test, type Page } from '@playwright/test';

// R37: Gate calibration report in Diagnostics + phone check on calibration card and warmup stage 4.

test.use({ serviceWorkers: 'block' });

async function waitForPaint(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
}

async function seedAttempts(page: Page, records: unknown[]): Promise<void> {
  await expect(page.getByTestId('streak-current')).toBeVisible();
  await page.evaluate(
    (records) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('blindfold-trainer');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('attempts', 'readwrite');
          for (const r of records) tx.objectStore('attempts').put(r);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    records,
  );
}

function makeAttempt(over: Record<string, unknown>) {
  return {
    sessionId: 'seed-r37',
    drillVersion: 1,
    orientation: 'white',
    inputMethod: 'keyboard',
    targetSquare: 'a1',
    expected: 'x',
    userAnswer: 'x',
    isCorrect: true,
    errorType: 'none',
    ambiguous: false,
    latencyMs: 2500,
    latencyValid: true,
    ...over,
  };
}

function isDarkSquare(sq: string): boolean {
  const file = sq.charCodeAt(0) - 97;
  const rank = sq.charCodeAt(1) - 49;
  return (file + rank) % 2 === 0;
}

async function answerColorRep(page: Page): Promise<void> {
  await waitForPaint(page);
  const sq = (await page.getByTestId('color-prompt').innerText()).trim();
  await page.getByTestId(isDarkSquare(sq) ? 'answer-dark' : 'answer-light').click();
}

async function answerCoordRep(page: Page): Promise<void> {
  await waitForPaint(page);
  const sq = (await page.getByTestId('coord-prompt').innerText()).trim();
  const board = page.getByTestId('coord-board');
  const orientation = (await board.getAttribute('data-orientation')) ?? 'white';
  const box = await board.boundingBox();
  if (!box) throw new Error('Missing boundingBox for coord-board');
  const file = sq.charCodeAt(0) - 97;
  const rank = sq.charCodeAt(1) - 49;
  const col = orientation === 'white' ? file : 7 - file;
  const row = orientation === 'white' ? 7 - rank : rank;
  await board.click({
    position: {
      x: ((col + 0.5) / 8) * box.width,
      y: ((row + 0.5) / 8) * box.height,
    },
  });
}

async function answerNameRep(page: Page): Promise<void> {
  await waitForPaint(page);
  const marked = page.locator('[data-testid="name-board"] g[data-square]:has(rect:nth-of-type(2))');
  const sq = (await marked.getAttribute('data-square')) ?? '';
  if (!sq) throw new Error('Could not find highlighted square on name-board');
  await page.getByTestId(`name-file-${sq[0]}`).click();
  await page.getByTestId(`name-rank-${sq[1]}`).click();
}

test('R37.3: Diagnostics Gate calibration shows met and not enough data, and copies JSON summary', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __copied?: string };
    const stub = {
      writeText: async (text: string) => {
        w.__copied = text;
      },
    };
    Object.defineProperty(navigator, 'clipboard', { value: stub, configurable: true });
  });

  await page.goto('/#/');
  const knightRecords = Array.from({ length: 200 }, (_, i) =>
    makeAttempt({
      drill: 'knight_route',
      timestamp: new Date(2026, 10, 1 + Math.floor((i * 10) / 200), 10, 0, i % 60).getTime(),
      latencyMs: 2500,
    }),
  );
  const colorRecords = Array.from({ length: 30 }, (_, i) =>
    makeAttempt({
      drill: 'color_parity',
      timestamp: new Date(2026, 10, 1 + Math.floor((i * 3) / 30), 11, 0, i % 60).getTime(),
      latencyMs: 900,
    }),
  );
  await seedAttempts(page, [...knightRecords, ...colorRecords]);
  await page.reload();
  await page.goto('/#/stats');

  const card = page.getByTestId('calibration-card');
  await expect(card).toBeVisible();
  await expect(page.getByTestId('calibration-row-knight_route-all')).toBeVisible();
  await expect(page.getByTestId('calibration-verdict-knight_route-all')).toHaveAttribute('data-verdict', 'met');
  await expect(page.getByTestId('calibration-verdict-color_parity-all')).toHaveAttribute('data-verdict', 'not_enough_data');
  await expect(page.getByTestId('calibration-row-color_parity-all')).toContainText('30/200 reps · 3/10 days');

  const copyBtn = page.getByTestId('calibration-copy');
  await copyBtn.click();
  await expect(copyBtn).toContainText('Copied');

  const raw = await page.evaluate(() => (window as unknown as { __copied?: string }).__copied);
  expect(raw).toBeTruthy();
  const report = JSON.parse(raw!);
  expect(report.kind).toBe('gate-calibration');
  expect(report.version).toBe(1);
  expect(report.rows).toHaveLength(11);
  expect(report.rows.find((r: { drill: string }) => r.drill === 'knight_route')).toMatchObject({
    side: 'all',
    reps: 200,
    days: 10,
    verdict: 'met',
    designGuess: true,
  });
  expect(report.rows.find((r: { drill: string }) => r.drill === 'color_parity')).toMatchObject({
    side: 'all',
    reps: 30,
    days: 3,
    verdict: 'not_enough_data',
    designGuess: false,
  });
});

test('R37.4: phone check at 375x812 and 390x844 for calibration card and warmup stage 4 (Relative Square)', async ({
  page,
}) => {
  for (const vp of [
    { width: 375, height: 812 },
    { width: 390, height: 844 },
  ] as const) {
    await page.setViewportSize(vp);

    await page.goto('/#/stats');
    const card = page.getByTestId('calibration-card');
    await card.scrollIntoViewIfNeeded();
    await expect(card).toBeVisible();
    await expect(page.locator('[data-testid^="calibration-row-"]')).toHaveCount(11);

    const statsOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(statsOverflow, `/stats overflow at ${vp.width}x${vp.height}`).toBe(false);

    const copyBox = await page.getByTestId('calibration-copy').boundingBox();
    expect(copyBox, `calibration-copy boundingBox at ${vp.width}`).not.toBeNull();
    expect(copyBox!.height, `calibration-copy height >= 48 at ${vp.width}`).toBeGreaterThanOrEqual(48);

    // Warmup stage 4 (Relative Square)
    await page.goto('/#/warmup');
    await expect(page.getByTestId('warmup-plan-relative_square')).toBeVisible();
    await page.getByTestId('warmup-start').click();

    const playStage = async (n: number, count: number, rep: () => Promise<void>) => {
      await expect(page.getByRole('heading', { name: new RegExp(`Stage ${n}/6`) })).toBeVisible();
      for (let i = 1; i <= count; i++) {
        await rep();
        if (i < count) await expect(page.getByTestId('drill-progress')).toHaveText(`${i}/${count} · ${i} ✓`);
      }
    };
    await playStage(1, 9, () => answerColorRep(page));
    await playStage(2, 13, () => answerCoordRep(page));
    await playStage(3, 9, () => answerNameRep(page));

    await expect(page.getByRole('heading', { name: /Stage 4\/6 · Relative Square/ })).toBeVisible();
    await expect(page.getByTestId('relative-prompt')).toBeVisible();
    await waitForPaint(page);

    const warmupOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(warmupOverflow, `warmup stage 4 overflow at ${vp.width}x${vp.height}`).toBe(false);

    for (const f of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) {
      const box = await page.getByTestId(`relative-file-${f}`).boundingBox();
      expect(box!.height, `relative-file-${f} height >= 48 at ${vp.width}`).toBeGreaterThanOrEqual(48);
    }
    for (const r of ['1', '2', '3', '4', '5', '6', '7', '8']) {
      const box = await page.getByTestId(`relative-rank-${r}`).boundingBox();
      expect(box!.height, `relative-rank-${r} height >= 48 at ${vp.width}`).toBeGreaterThanOrEqual(48);
    }
  }
});
