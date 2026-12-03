import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

const PUZZLE_0I01N = {
  v: 1,
  puzzles: [['0I01N', 'r1r3k1/3p1p1p/pq2p1p1/4P1N1/4Q2P/8/PPn2PP1/1K1R3R w - - 0 21', 'd1c1 b6b2 b1b2 a8b8 e4b4 b8b4', 2048, 'mateIn3']],
};

const LEVEL1_FUTURE_FEN = 'r1r3k1/3p1p1p/pq2p1p1/4P1N1/4Q2P/8/PPn2PP1/1KR4R b - - 1 21';

const SPOKEN_PIECE: Record<string, string> = {
  wK: 'white king',
  wQ: 'white queen',
  wR: 'white rook',
  wB: 'white bishop',
  wN: 'white knight',
  wP: 'white pawn',
  bK: 'black king',
  bQ: 'black queen',
  bR: 'black rook',
  bB: 'black bishop',
  bN: 'black knight',
  bP: 'black pawn',
  empty: 'empty',
};

interface FakeSpeechGlobal {
  __FAKE_SPEECH__?: boolean;
  __fakeSpeech?: {
    say(text: string | string[], confidence?: number): void;
    fail(code: string): void;
  };
}

function pieceOnFen(fen: string, sq: string): string {
  const rows = fen.split(' ')[0]!.split('/');
  const targetFile = sq.charCodeAt(0) - 97;
  const targetRank = 8 - Number(sq[1]);
  const row = rows[targetRank]!;
  let file = 0;
  for (const ch of row) {
    if (ch >= '1' && ch <= '8') {
      file += Number(ch);
    } else {
      if (file === targetFile) {
        const color = ch === ch.toUpperCase() ? 'w' : 'b';
        return `${color}${ch.toUpperCase()}`;
      }
      file++;
    }
  }
  return 'empty';
}

function isDarkSquare(sq: string): boolean {
  const file = sq.charCodeAt(0) - 97;
  const rank = sq.charCodeAt(1) - 49;
  return (file + rank) % 2 === 0;
}

async function waitForPaint(page: Page): Promise<void> {
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
}

async function say(page: Page, transcript: string | string[]): Promise<void> {
  await page.evaluate((t) => {
    (window as unknown as FakeSpeechGlobal).__fakeSpeech?.say(t);
  }, transcript);
}

async function failSpeech(page: Page, code: string): Promise<void> {
  await page.evaluate((c) => {
    (window as unknown as FakeSpeechGlobal).__fakeSpeech?.fail(c);
  }, code);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as FakeSpeechGlobal).__FAKE_SPEECH__ = true;
  });
});

test('Blindfold Game: speak e four on normal stage as White and get engine reply', async ({ page }) => {
  await page.goto('/#/play');
  await page.getByTestId('play-color-white').click();
  await page.getByTestId('play-elo-slider').fill('1320');
  await page.getByTestId('play-stage-normal').click();
  await page.getByTestId('play-start').click();

  await expect(page.getByTestId('play-move-input')).toBeEnabled({ timeout: 25_000 });
  await expect(page.getByTestId('voice-bar')).toBeVisible();

  await page.getByTestId('voice-mic-btn').click();
  await expect(page.getByTestId('voice-mic-btn')).toHaveAttribute('aria-pressed', 'true');
  await say(page, 'e four');

  await expect(page.getByTestId('play-movelist')).toHaveText(/^1\.\s+e4\s+\S+/, { timeout: 20_000 });
});

test('Ghost-Ply: answer check and move by voice for ✓ ✓', async ({ page }) => {
  await page.route('**/puzzles/ghost.json', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(PUZZLE_0I01N),
    });
  });

  await page.goto('/#/ghost');
  await expect(page.getByTestId('ghost-page')).toHaveAttribute('data-phase', 'study');
  await page.getByTestId('ghost-start').click();
  await expect(page.getByTestId('ghost-page')).toHaveAttribute('data-phase', 'narrate');
  await page.getByTestId('ghost-show-all').click();
  await expect(page.getByTestId('ghost-page')).toHaveAttribute('data-phase', 'check');
  await waitForPaint(page);

  const sq = (await page.getByTestId('ghost-check-square').innerText()).trim();
  const piece = pieceOnFen(LEVEL1_FUTURE_FEN, sq);
  const spoken = SPOKEN_PIECE[piece] ?? 'empty';

  await page.getByTestId('voice-mic-btn').click();
  await say(page, spoken);

  await expect(page.getByTestId('ghost-page')).toHaveAttribute('data-phase', 'move');
  await waitForPaint(page);

  await page.getByTestId('voice-mic-btn').click();
  await say(page, 'queen takes b two');

  await expect(page.getByTestId('ghost-page')).toHaveAttribute('data-phase', 'feedback');
  await expect(page.getByTestId('ghost-feedback-check')).toContainText('✓');
  await expect(page.getByTestId('ghost-feedback-move')).toContainText('✓');
});

test('Color Parity: 3 spoken answers log inputMethod voice in IndexedDB', async ({ page }) => {
  await page.goto('/#/drill/color');
  await expect(page.getByTestId('color-prompt')).toHaveText(/^[a-h][1-8]$/);
  await expect(page.getByTestId('voice-bar')).toBeVisible();

  for (let i = 1; i <= 3; i++) {
    await waitForPaint(page);
    const sq = (await page.getByTestId('color-prompt').innerText()).trim();
    const answerWord = isDarkSquare(sq) ? 'dark' : 'light';
    await page.getByTestId('voice-mic-btn').click();
    await say(page, answerWord);
    await expect(page.getByTestId('drill-progress')).toHaveText(`${i}/40 · ${i} ✓`);
  }

  const methods = await page.evaluate(
    () =>
      new Promise<string[]>((resolve, reject) => {
        const req = indexedDB.open('blindfold-trainer');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('attempts', 'readonly');
          const getAll = tx.objectStore('attempts').getAll();
          getAll.onerror = () => reject(getAll.error);
          getAll.onsuccess = () => {
            db.close();
            resolve((getAll.result as Array<{ inputMethod: string }>).map((r) => r.inputMethod));
          };
        };
      }),
  );

  expect(methods).toHaveLength(3);
  expect(methods.every((m) => m === 'voice')).toBe(true);
});

test('Voice error not-allowed shows blocked microphone message', async ({ page }) => {
  await page.goto('/#/drill/color');
  await expect(page.getByTestId('voice-bar')).toBeVisible();
  await page.getByTestId('voice-mic-btn').click();
  await failSpeech(page, 'not-allowed');

  await expect(page.getByTestId('voice-error')).toContainText('Microphone blocked');
});

test('No horizontal overflow at 390px with VoiceBar visible', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/drill/color');
  await expect(page.getByTestId('voice-bar')).toBeVisible();
  await waitForPaint(page);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(overflow).toBe(false);
});
