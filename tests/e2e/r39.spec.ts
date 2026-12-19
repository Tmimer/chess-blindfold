import { expect, test, type Page } from '@playwright/test';

// R39: Dashboard "Today" card + phone check at 375×812 and 390×844.

test.use({ serviceWorkers: 'block' });

const DAY = 86_400_000;

async function seedStore(page: Page, store: string, records: unknown[]): Promise<void> {
  await expect(page.getByTestId('streak-current')).toBeVisible();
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

function makeAttempt(over: Record<string, unknown>) {
  return {
    sessionId: 'seed-r39',
    drillVersion: 1,
    orientation: 'white',
    inputMethod: 'keyboard',
    targetSquare: 'a1',
    expected: 'dark',
    userAnswer: 'dark',
    isCorrect: true,
    errorType: 'none',
    ambiguous: false,
    latencyMs: 900,
    latencyValid: true,
    ...over,
  };
}

test('R39.2: Today card shows warmup on fresh install, hides it once finished today, shows nearest gate, and links to /warmup', async ({
  page,
}) => {
  await page.goto('/#/');
  const card = page.getByTestId('today-card');
  await expect(card).toBeVisible();
  await expect(page.getByTestId('today-item-warmup')).toHaveText('Daily Warmup · 3 min');
  await expect(card.locator('[data-testid^="today-item-"]')).toHaveCount(1);

  // Clicking the warmup item opens /warmup.
  await page.getByTestId('today-item-warmup').click();
  await expect(page).toHaveURL(/#\/warmup$/);
  await expect(page.getByTestId('warmup-plan')).toBeVisible();

  // Seed a finished warmup today + 30 correct Color Parity reps at 900 ms.
  await page.goto('/#/');
  const now = await page.evaluate(() => Date.now());
  await seedStore(page, 'sessions', [
    { id: 'w-today', kind: 'warmup', startedAt: now - 300_000, endedAt: now - 120_000, reps: 50, correct: 48 },
  ]);
  await seedStore(
    page,
    'attempts',
    Array.from({ length: 30 }, (_, i) =>
      makeAttempt({
        drill: 'color_parity',
        timestamp: now - 60_000 + i * 1000,
        latencyMs: 900,
      }),
    ),
  );
  await page.reload();

  await expect(page.getByTestId('today-item-warmup')).toHaveCount(0);
  const gateItem = page.getByTestId('today-item-gate-color_parity-all');
  await expect(gateItem).toBeVisible();
  await expect(gateItem).toHaveAttribute('data-limit', 'reps');
  await expect(gateItem).toContainText('10 more reps');

  // With the gate met and warmup finished today, Today says all caught up.
  await seedStore(
    page,
    'attempts',
    Array.from({ length: 10 }, (_, i) =>
      makeAttempt({
        drill: 'color_parity',
        timestamp: now - 20_000 + i * 1000,
        latencyMs: 900,
      }),
    ),
  );
  await page.reload();
  await expect(page.getByTestId('today-empty')).toHaveText('All caught up for today ✓');
});

test('R39.3: Today card with four items fits 375x812 and 390x844 with >= 48px targets and wrapped long gate text', async ({
  page,
}) => {
  await page.goto('/#/');
  const now = await page.evaluate(() => Date.now());
  const dueTs = now - 2 * DAY;

  await seedStore(page, 'ghostAttempts', [
    {
      sessionId: 'seed-r39-g',
      timestamp: dueTs,
      puzzleId: 'br1',
      puzzleRating: 1600,
      themes: ['backRankMate'],
      plies: 1,
      orientation: 'white',
      checkSquare: 'g8',
      checkExpected: 'empty',
      checkAnswer: 'empty',
      checkCorrect: true,
      checkLatencyMs: 800,
      expectedUci: 'a1a8',
      userUci: 'a1b1',
      userInput: 'Rb1',
      moveCorrect: false,
      moveReason: 'wrong',
      moveLatencyMs: 1200,
      inputMethod: 'keyboard',
    },
  ]);
  await seedStore(page, 'attempts', [
    // One due Knight Route miss -> drill_review item.
    makeAttempt({
      drill: 'knight_route',
      timestamp: dueTs,
      targetSquare: 'b1',
      secondarySquare: 'd2',
      pieceType: 'knight',
      expected: '1',
      userAnswer: '3',
      isCorrect: false,
      errorType: 'other',
      latencyMs: 2000,
      meta: { distance: 1, trap: 'none' },
    }),
    // 40 Coordinate Lock Black reps at 1900 ms (target < 1500 ms) -> long wrapped speed gate item.
    ...Array.from({ length: 40 }, (_, i) =>
      makeAttempt({
        drill: 'coordinate_lock',
        orientation: 'black',
        inputMethod: 'pointer',
        timestamp: now - 50_000 + i * 1000,
        latencyMs: 1900,
      }),
    ),
  ]);

  for (const vp of [
    { width: 375, height: 812 },
    { width: 390, height: 844 },
  ] as const) {
    await page.setViewportSize(vp);
    await page.reload();

    const card = page.getByTestId('today-card');
    await expect(card).toBeVisible();
    await expect(card.locator('[data-testid^="today-item-"]')).toHaveCount(4);
    await expect(page.getByTestId('today-item-warmup')).toBeVisible();
    await expect(page.getByTestId('today-item-ghost_review')).toContainText('1 missed puzzle to review');
    await expect(page.getByTestId('today-item-drill_review-knight_route')).toContainText('Knight Route: 1 to review');
    const gateItem = page.getByTestId('today-item-gate-coordinate_lock-black');
    await expect(gateItem).toHaveAttribute('data-limit', 'speed');
    await expect(gateItem).toContainText('Coordinate Lock · Black: 0.4 s too slow (median 1.9 s, target under 1.5 s)');

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(overflow, `dashboard overflow at ${vp.width}x${vp.height}`).toBe(false);

    for (const testId of [
      'today-item-warmup',
      'today-item-ghost_review',
      'today-item-drill_review-knight_route',
      'today-item-gate-coordinate_lock-black',
    ]) {
      const loc = page.getByTestId(testId);
      const box = await loc.boundingBox();
      expect(box, `${testId} boundingBox at ${vp.width}`).not.toBeNull();
      expect(box!.height, `${testId} height >= 48 at ${vp.width}`).toBeGreaterThanOrEqual(48);
      expect(box!.x + box!.width, `${testId} fits viewport at ${vp.width}`).toBeLessThanOrEqual(vp.width + 0.5);
    }

    const labelOverflow = await gateItem
      .locator('span')
      .first()
      .evaluate((el) => el.scrollWidth > el.clientWidth + 1);
    expect(labelOverflow, `long gate text wraps without clipping at ${vp.width}`).toBe(false);
  }
});
