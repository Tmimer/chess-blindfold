import { expect, test, type Page } from '@playwright/test';

// Diagnostics Progress counts typed / tapped reps by default (like the gates). Commute reps
// are spoken, so a voice-only week used to look empty there: "Incl. voice" shows them.

test.use({ serviceWorkers: 'block' });

async function seedAttempts(page: Page, records: unknown[]): Promise<void> {
  await page.evaluate(
    (records) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('blindfold-trainer');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('attempts', 'readwrite');
          for (const rec of records) tx.objectStore('attempts').put(rec);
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

const knight = (timestamp: number, inputMethod: string, isCorrect: boolean) => ({
  sessionId: `seed-voice-${timestamp}`,
  timestamp,
  drill: 'knight_route',
  drillVersion: 1,
  orientation: 'white',
  inputMethod,
  targetSquare: 'a1',
  secondarySquare: 'd4',
  pieceType: 'knight',
  expected: '3',
  userAnswer: isCorrect ? '3' : '2',
  isCorrect,
  errorType: isCorrect ? 'none' : 'other',
  ambiguous: false,
  latencyMs: 2400,
  latencyValid: true,
  meta: { distance: 3, trap: 'none' },
});

test('Progress: voice-only reps are pointed out and can be included', async ({ page }) => {
  await page.goto('/#/');
  await expect(page.getByTestId('dashboard-streak')).toBeVisible();
  const today = await page.evaluate(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12).getTime();
  });
  await seedAttempts(page, [knight(today, 'voice', true), knight(today + 1, 'voice', false)]);

  await page.goto('/#/stats');
  await page.getByTestId('progress-drill-knight_route').click();
  await expect(page.getByTestId('progress-empty')).toContainText('by voice');
  await expect(page.getByTestId('progress-input-typed')).toHaveAttribute('aria-pressed', 'true');

  await page.getByTestId('progress-input-all').click();
  await expect(page.getByTestId('progress-bar')).toHaveCount(1);
  await expect(page.getByTestId('progress-caption')).toContainText('voice included');
  await expect(page.getByTestId('progress-wow').getByTestId('wow-accuracy')).toContainText('50%');
  await expect(page.getByTestId('progress-wow').getByTestId('wow-accuracy')).toContainText('(2 reps)');
});
