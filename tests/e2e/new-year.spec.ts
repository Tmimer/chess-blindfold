import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

// Around midnight on New Year's Eve in Israel (UTC+2): the UTC date is still 31 December until 02:00.

test.use({ serviceWorkers: 'block', timezoneId: 'Asia/Jerusalem' });

async function put(page: Page, store: string, record: unknown): Promise<void> {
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

const blindGame = (startedAt: string) => ({
  id: 'ny',
  startedAt: Date.parse(startedAt),
  endedAt: Date.parse(startedAt) + 600_000,
  userColor: 'white',
  engineElo: 1500,
  visibility: 'empty',
  startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  moves: ['e2e4', 'e7e5'],
  result: '1-0',
  reconstructions: [],
  illegalAttempts: 0,
});

test('a game started at 00:30 on 1 January is listed, and backed up, under 1 January', async ({ page }) => {
  await page.clock.install({ time: new Date('2027-01-01T00:40:00+02:00') });
  await page.goto('/');
  await expect(page.getByTestId('warmup-cta')).toBeVisible();
  await put(page, 'blindGames', blindGame('2027-01-01T00:30:00+02:00'));
  await page.goto('/#/stats');
  await page.reload();
  await expect(page.getByText('Elo 1500').locator('..')).toContainText('2027-01-01');

  const download = page.waitForEvent('download');
  await page.getByTestId('export-btn').click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('blindfold-trainer-2027-01-01.json');
  expect(JSON.parse(readFileSync(await file.path(), 'utf8')).blindGames).toHaveLength(1);
});

test('an open Dashboard stops saying "Trained today" once the new year starts', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-31T23:50:00+02:00') });
  await page.goto('/');
  await expect(page.getByTestId('warmup-cta')).toBeVisible();
  await put(page, 'blindGames', blindGame('2026-12-31T21:00:00+02:00'));
  await page.reload();
  await expect(page.getByTestId('streak-hint')).toHaveText('Trained today ✓');

  await page.clock.runFor('00:20:00'); // 00:10 on 1 January, no reload
  await expect(page.getByTestId('streak-current')).toHaveText('1 day');
  await expect(page.getByTestId('streak-hint')).toHaveText('Train today to keep your 1-day streak');
});
