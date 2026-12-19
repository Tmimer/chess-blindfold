import { expect, test, type Page } from '@playwright/test';

// Testing pass (2026-12-07): a commute run with REAL speech synthesis (headless Chrome on
// Windows has voices and fires onend) and the fake recognizer. The mic must never be open
// while the app is still talking: a real voice ran past speakThen's old 90 ms/char safety
// timer, so the mic opened mid-sentence (and the intro "Say light or dark" holds the answers).

test.use({ serviceWorkers: 'block' });

type W = {
  __FAKE_SPEECH__?: boolean;
  __fakeSpeech?: { say(t: string): void; listening: boolean };
  __overlap?: number;
  __lines?: number;
};

// Run it ALONE: $env:REAL_SPEECH='1'; npx.cmd playwright test realspeech --project=desktop
// In the parallel suite other browsers queue for the same Windows speech engine. With 4 at once a
// line can wait longer than speechHardCapMs, so the mic opens before it is said (checked on
// 2026-12-19: with a 60 s cap the overlap is 0). One browser, or a phone, has no such queue.
test('real speech: the mic stays closed while the app talks (pause, repeat and a miss included)', async ({ page }, info) => {
  test.skip(process.env.REAL_SPEECH !== '1', 'real speech: run alone with REAL_SPEECH=1');
  test.skip(info.project.name !== 'desktop', 'one run is enough; it takes real speaking time');
  test.setTimeout(150_000);
  await page.addInitScript(() => {
    const w = window as unknown as W;
    w.__FAKE_SPEECH__ = true;
    w.__overlap = 0;
    w.__lines = 0;
    const synth = window.speechSynthesis;
    if (!synth) return;
    const speak = synth.speak.bind(synth);
    let current = '';
    /**
     * Whether the latest line is still being said, by its own events. (Counting every line not yet
     * ended over-reported: a cancelled line may never send an end event, so the count leaked.)
     */
    let playing = false;
    (w as { __overlapLines?: string[] }).__overlapLines = [];
    synth.speak = (u) => {
      w.__lines! += 1;
      current = u.text;
      playing = true;
      const close = () => {
        if (current === u.text) playing = false;
      };
      u.addEventListener('end', close);
      u.addEventListener('error', close);
      speak(u);
    };
    // The recognizer's own state, not the mic button's: the button re-renders a frame later,
    // which under a loaded parallel run showed up as false overlaps. And a line counts as
    // playing until its own end event: under load, `speaking` stays true for ~50 ms after it.
    setInterval(() => {
      if (w.__fakeSpeech?.listening && synth.speaking && playing) {
        w.__overlap! += 1;
        const lines = (w as { __overlapLines?: string[] }).__overlapLines!;
        if (lines[lines.length - 1] !== current) lines.push(current);
      }
    }, 25);
  });
  await page.goto('/#/commute');
  const voices = await page.evaluate(() => window.speechSynthesis?.getVoices().length ?? 0);
  test.skip(voices === 0, 'no speech voices on this machine');
  await page.evaluate(() =>
    localStorage.setItem(
      'blindfold.commute',
      JSON.stringify({ length: 'short', skip: ['knight', 'slider', 'ghost', 'listen'], headset: false }),
    ),
  );
  await page.reload();
  await page.getByTestId('commute-start').click();

  const mic = page.getByTestId('voice-mic-btn');
  const say = (t: string) => page.evaluate((x) => (window as unknown as W).__fakeSpeech?.say(x), t);
  const progress = page.getByTestId('drill-progress');

  // Color Parity, 5: the first one wrong (a miss is read back), a "pause" / "resume" after it.
  for (let i = 0; i < 5; i++) {
    await expect(mic).toHaveAttribute('aria-pressed', 'true', { timeout: 30_000 });
    const before = await progress.innerText();
    const sq = (await page.getByTestId('color-prompt').innerText()).trim();
    const right = (sq.charCodeAt(0) - 97 + sq.charCodeAt(1) - 49) % 2 === 0 ? 'dark' : 'light';
    await say(i === 0 ? (right === 'dark' ? 'light' : 'dark') : right);
    await expect(progress).not.toHaveText(before, { timeout: 10_000 });
    if (i === 1) {
      await expect(mic).toHaveAttribute('aria-pressed', 'true', { timeout: 30_000 });
      await say('pause');
      await expect(page.getByTestId('commute-paused')).toBeVisible();
      await expect(mic).toHaveAttribute('aria-pressed', 'true', { timeout: 30_000 });
      await say('resume');
      await expect(page.getByTestId('commute-paused')).toHaveCount(0);
    }
  }

  // Relative Square, 4: "repeat" once, then the answers.
  await expect(page.getByTestId('relative-prompt')).toBeVisible({ timeout: 30_000 });
  for (let i = 0; i < 4; i++) {
    await expect(mic).toHaveAttribute('aria-pressed', 'true', { timeout: 30_000 });
    const sq = (await page.getByTestId('relative-prompt').getAttribute('data-square'))!;
    if (i === 0) {
      const lines = await page.evaluate(() => (window as unknown as W).__lines!);
      await say('repeat');
      await expect.poll(() => page.evaluate(() => (window as unknown as W).__lines!)).toBeGreaterThan(lines);
      await expect(mic).toHaveAttribute('aria-pressed', 'true', { timeout: 30_000 });
    }
    const before = await progress.count() ? await progress.innerText() : '';
    await say(`${sq[0]} ${sq[1]}`);
    if (i < 3) await expect(progress).not.toHaveText(before, { timeout: 10_000 });
  }

  await expect(page.getByTestId('commute-summary')).toHaveText('Commute done. 8 of 9 drill answers right.', { timeout: 30_000 });
  // 25 ms samples: zero means the mic was never open while a line played.
  const overlapLines = await page.evaluate(() => (window as unknown as { __overlapLines: string[] }).__overlapLines);
  expect(await page.evaluate(() => (window as unknown as W).__overlap), `mic open during: ${JSON.stringify(overlapLines)}`).toBe(0);
});
