// Round 19 (Claude): resuming a Replay after a reload.
import { expect, test, type Page } from '@playwright/test';
import { DEFAULT_SETTINGS } from '../../src/db/schema';

test.use({ serviceWorkers: 'block' });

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

async function startOperaGameAndReload(page: Page): Promise<void> {
  await page.goto('/#/replay');
  await expect(page.getByTestId('replay-game').first()).toContainText('Morphy', { timeout: 15_000 });
  await patchSettings(page, { replaySecondsPerMove: 0.5, replayAuditEvery: 5 });
  await expect(page.getByTestId('replay-resume')).toHaveCount(0);

  await page.getByTestId('replay-game').first().getByTestId('replay-start-w').click();
  await expect(page.getByTestId('replay-moves')).toContainText('2. Nf3');
  await page.reload();
  await expect(page.getByTestId('replay-library')).toBeVisible({ timeout: 15_000 });
}

test('Replay resume: a reload mid-game offers Resume, which restores the moves paused and carries on to the audit', async ({ page }) => {
  await startOperaGameAndReload(page);

  const offer = page.getByTestId('replay-resume');
  await expect(offer).toBeVisible();
  await expect(offer).toContainText('Morphy');
  await expect(page.getByTestId('replay-resume-where')).toHaveText(/Following White · move [2-4] of 17/);

  await page.getByTestId('replay-resume-go').click();
  await expect(page.getByTestId('replay-run')).toBeVisible();
  await expect(page.getByTestId('replay-moves')).toContainText('2. Nf3');
  // Starts paused: nothing new is revealed while we wait.
  await expect(page.getByTestId('replay-pause')).toContainText('Resume');
  const before = await page.getByTestId('replay-moves').innerText();
  await page.waitForTimeout(1200);
  await expect(page.getByTestId('replay-moves')).toHaveText(before);

  // Carry on: the first audit (after 5... dxe5) still comes.
  await page.getByTestId('replay-pause').click();
  await expect(page.getByTestId('reconstruction-panel')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('replay-moves')).toHaveText(/5\. Qxf3 dxe5$/);
});

test('Replay resume: Discard removes the offer for good, and Library exit leaves none', async ({ page }) => {
  await startOperaGameAndReload(page);
  await expect(page.getByTestId('replay-resume')).toBeVisible();
  await page.getByTestId('replay-resume-discard').click();
  await expect(page.getByTestId('replay-resume')).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('replay-game').first()).toContainText('Morphy', { timeout: 15_000 });
  await expect(page.getByTestId('replay-resume')).toHaveCount(0);

  // Leaving with the Library button ends the replay: no offer afterwards.
  await page.getByTestId('replay-game').first().getByTestId('replay-start-b').click();
  await expect(page.getByTestId('replay-moves')).toContainText('1. e4');
  await page.getByTestId('replay-exit').click();
  await expect(page.getByTestId('replay-library')).toBeVisible();
  await expect(page.getByTestId('replay-resume')).toHaveCount(0);
});
