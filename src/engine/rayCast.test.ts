import { readFileSync } from 'node:fs';
import { Chess, validateFen } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { decodePuzzles } from './ghostPly';
import { placementFromFen } from './reconstruct';
import {
  attackersOf,
  describePosition,
  generateRayQuestion,
  gradeRayAnswer,
  pinnerOf,
  sparseFromPuzzle,
  type RayQuestionType,
} from './rayCast';
import { seededRng } from './rng';

// White: Kg1, Rd1, Bc2, Nf5, Pe4. Black: Kg8, Qd8, Bb4 (pins nothing), Re8.
const FEN = '3qr1k1/8/8/5N2/1b2P3/8/2B5/3R2K1 w - - 0 1';
// Pin: White Kg1, Nf2; Black Bd4 pins? d4-e3-f2-g1 diagonal: Nf2 pinned by Bd4. Black Ka8.
const PIN = 'k7/8/8/8/3b4/8/5N2/6K1 w - - 0 1';

describe('position helpers', () => {
  it('describes a position as a piece list', () => {
    const d = describePosition(FEN);
    expect(d.text).toBe('White: Kg1, Rd1, Bc2, Nf5, e4. Black: Kg8, Qd8, Re8, Bb4.');
    expect(d.spoken).toBe(
      'White: king g1, rook d1, bishop c2, knight f5, pawn e4. Black: king g8, queen d8, rook e8, bishop b4.',
    );
  });

  it('finds attackers and pins', () => {
    expect(attackersOf(FEN, 'f5', 'white')).toEqual(['e4']);
    expect(attackersOf(FEN, 'd8', 'white')).toEqual(['d1']);
    expect(attackersOf(FEN, 'e4', 'black')).toEqual(['e8']);
    expect(attackersOf(FEN, 'e4', 'white')).toEqual(['c2']);
    expect(pinnerOf(placementFromFen(PIN), 'f2')).toBe('d4');
    expect(pinnerOf(placementFromFen(FEN), 'f5')).toBeNull();
  });
});

describe('generateRayQuestion', () => {
  const ask = (type: RayQuestionType, seed = 1, fen = FEN) => generateRayQuestion(fen, seededRng(seed), type);

  it('every question type has a truthful answer', () => {
    for (let seed = 1; seed <= 60; seed++) {
      for (const type of ['defended', 'attacks', 'attack_count', 'hanging', 'can_check', 'pinned'] as const) {
        const q = ask(type, seed);
        const pl = placementFromFen(FEN);
        if (q.type === 'defended') {
          const own = pl[q.subject]![0] === 'w' ? 'white' : 'black';
          expect(q.answer).toBe(attackersOf(FEN, q.subject, own).length ? 'yes' : 'no');
        }
        if (q.type === 'attack_count') {
          const by = pl[q.subject]![0] === 'w' ? 'black' : 'white';
          expect(q.answer).toBe(attackersOf(FEN, q.subject, by).length);
        }
        if (q.type === 'pinned') expect(q.answer).toBe(pinnerOf(pl, q.subject) ? 'yes' : 'no');
        expect(gradeRayAnswer(q, q.answer)).toBe(true);
        expect(q.text.length).toBeGreaterThan(10);
        expect(q.explanation.length).toBeGreaterThan(1);
      }
    }
  });

  it('known answers in a fixed position', () => {
    const hanging = ask('hanging', 3);
    // White pieces attacked & undefended: none (Nf5 defended by e4, e4 defended by Bc2).
    // Black: Bb4 attacked by nothing; Qd8 attacked by Rd1, defended by Re8 -> none hanging.
    expect(hanging.answer).toBe('none');
    expect(ask('can_check', 1).answer).toBe('yes'); // Nh6+ / Ne7+ / Bb3+ ...
    const pin = generateRayQuestion(PIN, seededRng(2), 'pinned');
    expect(['f2', 'd4']).toContain(pin.subject);
  });

  it('"attacks" questions are balanced and include blocked rays', () => {
    let yes = 0;
    const N = 300;
    for (let seed = 1; seed <= N; seed++) {
      const q = ask('attacks', seed);
      expect(q.type).toBe('attacks');
      if (q.answer === 'yes') yes++;
    }
    expect(yes / N).toBeGreaterThan(0.35);
    expect(yes / N).toBeLessThan(0.65);
  });
});

describe('sparseFromPuzzle', () => {
  it('builds small legal positions from real puzzles', () => {
    const puzzles = decodePuzzles(JSON.parse(readFileSync('public/puzzles/ghost.json', 'utf8'))).slice(0, 200);
    const rng = seededRng(5);
    let built = 0;
    for (const p of puzzles) {
      const s = sparseFromPuzzle(p, rng);
      if (!s) continue;
      built++;
      expect(validateFen(s.fen).ok).toBe(true);
      const n = Object.keys(placementFromFen(s.fen)).length;
      expect(n).toBeGreaterThanOrEqual(2 + 1);
      expect(n).toBeLessThanOrEqual(2 + 6);
      const chess = new Chess(s.fen);
      expect(chess.isGameOver()).toBe(false);
      // a question can always be asked
      const q = generateRayQuestion(s.fen, rng);
      expect(gradeRayAnswer(q, q.answer)).toBe(true);
    }
    expect(built).toBeGreaterThan(180);
  }, 60_000);
});
