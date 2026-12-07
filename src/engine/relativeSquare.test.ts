import { describe, expect, it } from 'vitest';
import { ALL_SQUARES } from './geometry';
import {
  buildRelativePrompt,
  createRelativeSquareDrill,
  relativeBlackShare,
  relativeGridShare,
} from '../drills/relativeSquare';
import { makeAttempt } from '../test/factories';
import { makeCtx } from '../test/drillContext';
import { describeRelative, relativeExplanation, relativeToSquare, squareToRelative, type RelativeKind } from './relativeSquare';
import { seededRng } from './rng';
import type { Orientation } from '../db/schema';

describe('relativeToSquare', () => {
  it('counts ranks from each side and files from each side\'s left', () => {
    expect(relativeToSquare({ side: 'black', kind: 'rank', relRank: 3, relFile: 3 })).toBe('c6');
    expect(relativeToSquare({ side: 'white', kind: 'rank', relRank: 3, relFile: 3 })).toBe('c3');
    expect(relativeToSquare({ side: 'black', kind: 'grid', relRank: 3, relFile: 2 })).toBe('g6');
    expect(relativeToSquare({ side: 'white', kind: 'grid', relRank: 3, relFile: 2 })).toBe('b3');
    expect(relativeToSquare({ side: 'black', kind: 'grid', relRank: 1, relFile: 1 })).toBe('h8');
    expect(relativeToSquare({ side: 'black', kind: 'grid', relRank: 8, relFile: 8 })).toBe('a1');
  });

  it('round-trips with squareToRelative for every square, side and kind', () => {
    for (const sq of ALL_SQUARES) {
      for (const side of ['white', 'black'] as Orientation[]) {
        for (const kind of ['rank', 'grid'] as RelativeKind[]) {
          expect(relativeToSquare(squareToRelative(sq, side, kind))).toBe(sq);
        }
      }
    }
  });
});

describe('describeRelative and the explanation', () => {
  it('reads naturally on screen and aloud', () => {
    expect(describeRelative({ side: 'black', kind: 'rank', relRank: 3, relFile: 3 })).toEqual({
      text: "Black's 3rd rank, c-file",
      spoken: "Black's third rank, c file.",
    });
    expect(describeRelative({ side: 'black', kind: 'grid', relRank: 3, relFile: 2 }).text).toBe(
      'As Black: 2nd file from your left, 3rd rank',
    );
  });

  it('explains the subtraction and the left side', () => {
    expect(relativeExplanation({ side: 'black', kind: 'rank', relRank: 3, relFile: 3 })).toBe(
      "Black's 3rd rank is rank 6 (9 − 3), so c6.",
    );
    expect(relativeExplanation({ side: 'black', kind: 'grid', relRank: 3, relFile: 2 })).toBe(
      "Black's left is the h-file, so file 2 from the left is g; Black's 3rd rank is rank 6 (9 − 3). g6.",
    );
  });
});

describe('Relative Square drill', () => {
  const def = createRelativeSquareDrill();

  it('grades with the coordinate error classifier and logs the side as orientation', () => {
    const p = buildRelativePrompt({ side: 'black', kind: 'rank', relRank: 3, relFile: 3 }); // c6
    expect(def.grade(p, 'c6')).toMatchObject({ isCorrect: true, errorType: 'none' });
    const flip = def.grade(p, 'c3');
    expect(flip).toMatchObject({ isCorrect: false, errorType: 'rank_flip' });
    expect(flip.feedback).toContain('Rank flip: you said c3.');
    expect(def.toLog(p, 'c3')).toMatchObject({ orientation: 'black', targetSquare: 'c6', meta: { kind: 'rank', relRank: 3, relFile: 3 } });
  });

  it('mostly asks from Black, mixes both kinds, never repeats the previous square', () => {
    const rng = seededRng(4);
    let previous = null as ReturnType<typeof def.nextPrompt> | null;
    let black = 0;
    let grid = 0;
    for (let i = 0; i < 400; i++) {
      const p = def.nextPrompt(makeCtx({ rng, previous }));
      expect(relativeToSquare(p)).toBe(p.square);
      if (previous) expect(p.square).not.toBe(previous.square);
      black += p.side === 'black' ? 1 : 0;
      grid += p.kind === 'grid' ? 1 : 0;
      previous = p;
    }
    expect(black / 400).toBeGreaterThan(0.6);
    expect(black / 400).toBeLessThan(0.8);
    expect(grid / 400).toBeGreaterThan(0.4);
    expect(grid / 400).toBeLessThan(0.6);
  });

  it('shares lean toward what you miss, within bounds', () => {
    const missGridBlack = makeAttempt({ drill: 'relative_square', isCorrect: false, orientation: 'black', meta: { kind: 'grid' } });
    const missRankWhite = makeAttempt({ drill: 'relative_square', isCorrect: false, orientation: 'white', meta: { kind: 'rank' } });
    expect(relativeGridShare([missGridBlack, missGridBlack])).toBeCloseTo(0.6);
    expect(relativeBlackShare([missRankWhite, missRankWhite])).toBeCloseTo(0.6);
    expect(relativeGridShare(Array(30).fill(missGridBlack))).toBe(0.8);
    expect(relativeBlackShare(Array(30).fill(missRankWhite))).toBe(0.55);
  });
});
