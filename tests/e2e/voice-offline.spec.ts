import { expect, test, type Page } from '@playwright/test';

// Offline voice (R36b): the engine choice in Settings and what a drill does without the model.
// The model itself (41 MB, not in git) is not downloaded here; it was checked by hand in Firefox
// and Chromium (see AGENT_COLLAB.md, R36b).

test.use({ serviceWorkers: 'block' });

/** Make the browser look like Firefox: no recogniser of its own. */
async function withoutBrowserRecognizer(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    delete w.SpeechRecognition;
    delete w.webkitSpeechRecognition;
    Object.defineProperty(window, 'webkitSpeechRecognition', { value: undefined, configurable: true });
    Object.defineProperty(window, 'SpeechRecognition', { value: undefined, configurable: true });
  });
}

test('Settings: a browser without a recogniser uses offline voice and offers the download', async ({ page }) => {
  await withoutBrowserRecognizer(page);
  await page.goto('/#/settings');
  await expect(page.getByTestId('voice-engine-panel')).toBeVisible();
  await expect(page.getByTestId('voice-engine-active')).toHaveAttribute('data-engine', 'offline');
  await expect(page.getByTestId('voice-engine-browser')).toBeDisabled();
  await expect(page.getByTestId('voice-offline-status')).toHaveAttribute('data-state', 'absent');
  await expect(page.getByTestId('voice-offline-download')).toBeEnabled();
  // The test button is usable (it reports the missing model instead of hiding voice).
  await page.getByTestId('settings-voice-test').click();
  await expect(page.getByTestId('voice-bar')).toContainText('not downloaded');
});

test('Settings: with a browser recogniser, Auto uses it and Offline can be chosen', async ({ page }) => {
  await page.addInitScript(() => {
    // A stand-in constructor; it is never started in this test.
    (window as unknown as { webkitSpeechRecognition: unknown }).webkitSpeechRecognition = function () {};
  });
  await page.goto('/#/settings');
  await expect(page.getByTestId('voice-engine-active')).toHaveAttribute('data-engine', 'browser');
  await expect(page.getByTestId('voice-engine-auto')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('voice-engine-offline').click();
  await expect(page.getByTestId('voice-engine-active')).toHaveAttribute('data-engine', 'offline');
  await page.reload();
  await expect(page.getByTestId('voice-engine-offline')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('voice-engine-auto').click();
  await expect(page.getByTestId('voice-engine-active')).toHaveAttribute('data-engine', 'browser');
});

test('a drill in a browser without a recogniser shows the mic and points to Settings', async ({ page }) => {
  await withoutBrowserRecognizer(page);
  await page.goto('/#/drill/color');
  await expect(page.getByTestId('voice-mic-btn')).toBeVisible();
  await page.getByTestId('voice-mic-btn').dispatchEvent('click');
  await expect(page.getByTestId('voice-bar')).toContainText('Get it in Settings');
});

test('Settings voice panel fits a 375px phone', async ({ page }) => {
  await withoutBrowserRecognizer(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/#/settings');
  await page.getByTestId('voice-engine-panel').scrollIntoViewIfNeeded();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(overflow).toBe(false);
  for (const id of ['voice-engine-auto', 'voice-engine-browser', 'voice-engine-offline', 'voice-offline-download']) {
    const box = await page.getByTestId(id).boundingBox();
    expect(box!.height, id).toBeGreaterThanOrEqual(48);
  }
});
