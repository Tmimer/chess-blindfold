import { expect, test, type Page } from '@playwright/test';
import { VOICE_NOT_A_MOVE } from '../../src/drills/voiceGame';

// R33: voice-only blindfold game (commute): spoken start, moves, misheard moves, resign,
// result, and checkpoints asked aloud.

test.use({ serviceWorkers: 'block' });

type W = { __FAKE_SPEECH__?: boolean; __fakeSpeech?: { say(t: string): void }; __spoken?: string[] };

const SPOKEN: Record<string, string> = {
  wK: 'white king', wQ: 'white queen', wR: 'white rook', wB: 'white bishop', wN: 'white knight', wP: 'white pawn',
  bK: 'black king', bQ: 'black queen', bR: 'black rook', bB: 'black bishop', bN: 'black knight', bP: 'black pawn',
  empty: 'empty',
};

function pieceOnFen(fen: string, sq: string): string {
  const row = fen.split(' ')[0]!.split('/')[8 - Number(sq[1])]!;
  let file = 0;
  for (const ch of row) {
    if (ch >= '1' && ch <= '8') file += Number(ch);
    else {
      if (file === sq.charCodeAt(0) - 97) return `${ch === ch.toUpperCase() ? 'w' : 'b'}${ch.toUpperCase()}`;
      file++;
    }
  }
  return 'empty';
}

const spoken = (page: Page) => page.evaluate(() => (window as unknown as W).__spoken ?? []);
const say = (page: Page, t: string) => page.evaluate((x) => (window as unknown as W).__fakeSpeech?.say(x), t);
const listening = (page: Page) => expect(page.getByTestId('voice-mic-btn')).toHaveAttribute('aria-pressed', 'true', { timeout: 25_000 });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as W & { speechSynthesis?: SpeechSynthesis };
    w.__FAKE_SPEECH__ = true;
    w.__spoken = [];
    if (w.speechSynthesis) {
      w.speechSynthesis.speak = (u: SpeechSynthesisUtterance) => {
        // The a-file is respelled "A-8" for the voice (speech.ts, speakable); undo it to compare.
        w.__spoken!.push(u.text.replace(/A-(?=[1-8])/g, 'a').replace(/A-/g, 'a '));
        setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), 20);
      };
    }
  });
});

test('R33: a voice-only game as White: spoken start, a move, a misheard move, resign by voice', async ({ page }) => {
  await page.goto('/#/commute');
  await page.getByTestId('commute-voice-game').click();
  await expect(page.getByTestId('play-voice-only')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('play-stage-normal')).toBeHidden();
  await page.getByTestId('play-color-white').click();
  await page.getByTestId('play-elo-slider').fill('1320');
  await page.getByTestId('play-start').click();

  // Spoken start; the mic opens by itself (hands-free, whatever Settings say).
  await expect.poll(async () => (await spoken(page)).includes('You play White. Your move.'), { timeout: 25_000 }).toBe(true);
  await listening(page);
  // A voice-only game is an empty-board game, so the move list starts hidden.
  await page.getByTestId('play-toggle-movelist').click();
  await say(page, 'e four');
  await expect(page.getByTestId('play-movelist')).toHaveText(/^1\.\s+e4\s+\S+/, { timeout: 20_000 });
  // Stockfish's reply is read out.
  await expect.poll(async () => (await spoken(page)).length, { timeout: 10_000 }).toBeGreaterThan(1);

  // Not a move: said so, aloud.
  await listening(page);
  const before = (await spoken(page)).length;
  await say(page, 'banana');
  await expect.poll(async () => (await spoken(page)).slice(before).includes(VOICE_NOT_A_MOVE)).toBe(true);

  await listening(page);
  await say(page, 'resign');
  await expect.poll(async () => (await spoken(page)).includes('Resign? Say yes')).toBe(true);
  await listening(page);
  await say(page, 'yes');
  await expect(page.getByTestId('play-gameover')).toBeVisible();
  await expect.poll(async () => (await spoken(page)).includes('You resigned. Stockfish wins.')).toBe(true);
});

// The Opera Game to 12. O-O-O Rd8: 24 plies, so the move-12 checkpoint is due on resume.
const OPERA_24 =
  'e2e4 e7e5 g1f3 d7d6 d2d4 c8g4 d4e5 g4f3 d1f3 d6e5 f1c4 g8f6 f3b3 d8e7 b1c3 c7c6 c1g5 b7b5 c3b5 c6b5 c4b5 b8d7 e1c1 a8d8'.split(' ');

test('R33: a voice-only checkpoint asks 3 squares aloud and is saved as spoken checks', async ({ page }) => {
  await page.goto('/#/');
  await expect(page.getByTestId('streak-current')).toBeVisible();
  await page.evaluate(
    (moves) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('blindfold-trainer');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('blindGames', 'readwrite');
          tx.objectStore('blindGames').put({
            id: 'opera',
            startedAt: Date.now() - 60_000,
            userColor: 'white',
            engineElo: 1320,
            visibility: 'empty',
            startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
            moves,
            reconstructions: [],
            illegalAttempts: 0,
          });
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    OPERA_24,
  );
  await page.goto('/#/play?voice=1');
  await page.reload();
  await page.getByTestId('play-resume').click();

  const cp = page.getByTestId('voice-checkpoint');
  await expect(cp).toBeVisible({ timeout: 25_000 });
  await expect.poll(async () => (await spoken(page)).some((t) => t.startsWith('Checkpoint, move 12. 3 squares. What is on'))).toBe(true);
  const asked: string[] = [];
  for (let i = 0; i < 3; i++) {
    await listening(page);
    const el = page.getByTestId('voice-check-square');
    const sq = (await el.innerText()).trim();
    asked.push(sq);
    const truth = pieceOnFen((await el.getAttribute('data-fen'))!, sq);
    // The first answer is deliberately wrong.
    const answer = i === 0 ? (truth === 'empty' ? 'wQ' : 'empty') : truth;
    await say(page, SPOKEN[answer]!);
    // a-file squares are spoken "A-7" (speakable(), P1-10), so match either spelling.
    const no = new RegExp(`^No, ${sq[0]}-?${sq[1]} has`, 'i');
    await expect.poll(async () => (await spoken(page)).some((t) => t === 'Right.' || no.test(t))).toBe(true);
    if (i < 2) await expect(el).not.toHaveText(sq);
  }
  await expect.poll(async () => (await spoken(page)).includes('2 of 3 right. Back to the game.')).toBe(true);
  // Back to the game: White (you) to move.
  await expect(page.getByTestId('play-game')).toBeVisible();
  await expect(page.getByTestId('play-move-input')).toBeEnabled({ timeout: 25_000 });

  const rec = await page.evaluate(
    () =>
      new Promise<{ skipped: boolean; voice: { square: string; expected: string; answer: string | null }[] }>((resolve, reject) => {
        const req = indexedDB.open('blindfold-trainer');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const get = db.transaction('blindGames', 'readonly').objectStore('blindGames').get('opera');
          get.onsuccess = () => {
            db.close();
            resolve(get.result.reconstructions[0]);
          };
          get.onerror = () => reject(get.error);
        };
      }),
  );
  expect(rec.skipped).toBe(true);
  expect(rec.voice.map((v) => v.square)).toEqual(asked);
  expect(rec.voice.filter((v) => v.answer === v.expected)).toHaveLength(2);
});
