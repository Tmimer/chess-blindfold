// White-box audit (2026-12-19): every coordinate, colour, orientation and ray calculation, over
// all 64 squares and both orientations, checked against sources that share no code with
// geometry.ts: board pictures typed by hand, and chess.js's own attack tables.

import { readFileSync } from 'node:fs';
import { Chess, type Color, type PieceSymbol } from 'chess.js';
import { describe, expect, it } from 'vitest';
import type { Orientation, Square } from '../db/schema';
import { playLine } from './chess';
import {
  ALL_SQUARES,
  classifyCoordinateError,
  getSquareColor,
  isBishopLinked,
  isKnightLinked,
  pointToScreenPos,
  raysFrom,
  screenToSquare,
  squareToCoords,
  squareToScreen,
} from './geometry';
import { decodePuzzles } from './ghostPly';
import { knightNeighbors } from './knightRoute';
import { attackersOf, pinnerOf } from './rayCast';
import { placementFromFen, placementToFen } from './reconstruct';
import { relativeToSquare, squareToRelative } from './relativeSquare';
import { sliderMoves } from './sliderRoute';

// What each player sees, top row first. Typed out, not computed.
const WHITE_VIEW = [
  'a8 b8 c8 d8 e8 f8 g8 h8',
  'a7 b7 c7 d7 e7 f7 g7 h7',
  'a6 b6 c6 d6 e6 f6 g6 h6',
  'a5 b5 c5 d5 e5 f5 g5 h5',
  'a4 b4 c4 d4 e4 f4 g4 h4',
  'a3 b3 c3 d3 e3 f3 g3 h3',
  'a2 b2 c2 d2 e2 f2 g2 h2',
  'a1 b1 c1 d1 e1 f1 g1 h1',
].map((r) => r.split(' ') as Square[]);
const BLACK_VIEW = [
  'h1 g1 f1 e1 d1 c1 b1 a1',
  'h2 g2 f2 e2 d2 c2 b2 a2',
  'h3 g3 f3 e3 d3 c3 b3 a3',
  'h4 g4 f4 e4 d4 c4 b4 a4',
  'h5 g5 f5 e5 d5 c5 b5 a5',
  'h6 g6 f6 e6 d6 c6 b6 a6',
  'h7 g7 f7 e7 d7 c7 b7 a7',
  'h8 g8 f8 e8 d8 c8 b8 a8',
].map((r) => r.split(' ') as Square[]);
/** '.' light, '#' dark. The same picture for both players: every board has a light right-hand corner. */
const COLOURS = ['.#.#.#.#', '#.#.#.#.', '.#.#.#.#', '#.#.#.#.', '.#.#.#.#', '#.#.#.#.', '.#.#.#.#', '#.#.#.#.'];

const VIEWS: [Orientation, Square[][]][] = [
  ['white', WHITE_VIEW],
  ['black', BLACK_VIEW],
];

describe.each(VIEWS)('%s orientation, all 64 squares', (orientation, view) => {
  it('squareToScreen and screenToSquare match the picture', () => {
    let seen = 0;
    view.forEach((cells, row) =>
      cells.forEach((sq, col) => {
        expect(squareToScreen(sq, orientation), sq).toEqual({ col, row });
        expect(screenToSquare({ col, row }, orientation), `${col},${row}`).toBe(sq);
        seen++;
      }),
    );
    expect(seen).toBe(64);
  });

  it('colours match the picture', () => {
    view.forEach((cells, row) =>
      cells.forEach((sq, col) => expect(getSquareColor(sq), sq).toBe(COLOURS[row]![col] === '#' ? 'dark' : 'light')),
    );
  });

  it('a tap anywhere inside a square finds that square, letterboxed or not', () => {
    const rects = [
      { left: 0, top: 0, width: 400, height: 400 },
      { left: 13.5, top: 70.25, width: 358, height: 358 },
      { left: 10, top: 20, width: 500, height: 320 }, // wide: 90 px bars left and right
      { left: 10, top: 20, width: 320, height: 500 }, // tall: 90 px bars above and below
    ];
    for (const rect of rects) {
      const size = Math.min(rect.width, rect.height);
      const left = rect.left + (rect.width - size) / 2;
      const top = rect.top + (rect.height - size) / 2;
      view.forEach((cells, row) =>
        cells.forEach((sq, col) => {
          for (const [dx, dy] of [[0.5, 0.5], [0.02, 0.02], [0.98, 0.98]] as const) {
            const pos = pointToScreenPos(left + ((col + dx) / 8) * size, top + ((row + dy) / 8) * size, rect);
            expect(pos && screenToSquare(pos, orientation), sq).toBe(sq);
          }
        }),
      );
    }
    // In the letterbox bars there is no square.
    expect(pointToScreenPos(50, 180, rects[2]!)).toBeNull();
    expect(pointToScreenPos(170, 60, rects[3]!)).toBeNull();
  });

  it('relative squares: ranks and files counted from this side', () => {
    // Read off the picture: your 1st rank is the bottom row, your left is column 0.
    for (let fromBottom = 1; fromBottom <= 8; fromBottom++) {
      for (let fromLeft = 1; fromLeft <= 8; fromLeft++) {
        const sq = view[8 - fromBottom]![fromLeft - 1]!;
        const grid = { side: orientation, kind: 'grid' as const, relRank: fromBottom, relFile: fromLeft };
        expect(relativeToSquare(grid), sq).toBe(sq);
        expect(squareToRelative(sq, orientation, 'grid')).toEqual(grid);
        const rank = squareToRelative(sq, orientation, 'rank');
        expect(rank.relRank).toBe(fromBottom);
        expect(relativeToSquare(rank)).toBe(sq);
      }
    }
  });
});

describe('square colour against chess.js', () => {
  it('agrees on all 64', () => {
    const c = new Chess();
    for (const sq of ALL_SQUARES) expect(getSquareColor(sq), sq).toBe(c.squareColor(sq));
  });
});

describe('perspective errors, all 64 targets', () => {
  it('each misread lands on the square the other view shows there', () => {
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const t = WHITE_VIEW[row]![col]!;
        expect(classifyCoordinateError(t, BLACK_VIEW[row]![col]!).type, `${t} 180`).toBe('full_180_flip');
        expect(classifyCoordinateError(t, WHITE_VIEW[7 - row]![col]!).type, `${t} rank`).toBe('rank_flip');
        expect(classifyCoordinateError(t, WHITE_VIEW[row]![7 - col]!).type, `${t} file`).toBe('file_mirror');
      }
    }
  });
});

describe('rays never wrap around the a/h files or the 1st/8th ranks', () => {
  /** Squares a lone piece attacks, from chess.js. */
  function attackedBy(type: PieceSymbol, color: Color, from: Square): Set<Square> {
    const c = new Chess('8/8/8/8/8/8/8/8 w - - 0 1', { skipValidation: true });
    c.put({ type, color }, from);
    return new Set(ALL_SQUARES.filter((s) => s !== from && c.attackers(s, color).length > 0));
  }
  const sorted = (xs: Iterable<Square>) => [...xs].sort();

  it('raysFrom, sliderMoves, knightNeighbors and the link tests agree with chess.js from every square', () => {
    const none = new Set<Square>();
    for (const from of ALL_SQUARES) {
      const bishop = attackedBy('b', 'w', from);
      const knight = attackedBy('n', 'w', from);
      expect(sorted(raysFrom(from, 'bishop')), `bishop ${from}`).toEqual(sorted(bishop));
      expect(sorted(sliderMoves('bishop', from, none)), `slider bishop ${from}`).toEqual(sorted(bishop));
      expect(sorted(sliderMoves('rook', from, none)), `rook ${from}`).toEqual(sorted(attackedBy('r', 'w', from)));
      expect(sorted(sliderMoves('queen', from, none)), `queen ${from}`).toEqual(sorted(attackedBy('q', 'w', from)));
      expect(sorted(raysFrom(from, 'knight')), `knight ${from}`).toEqual(sorted(knight));
      expect(sorted(knightNeighbors(from)), `knight route ${from}`).toEqual(sorted(knight));
      for (const to of ALL_SQUARES) {
        expect(isBishopLinked(from, to)).toBe(bishop.has(to));
        expect(isKnightLinked(from, to)).toBe(knight.has(to));
      }
    }
  });

  it('attackersOf (the Ray-Casting truth) never reports an attack around an edge', () => {
    const FEN_PIECE = { N: 'knight', B: 'bishop', R: 'rook', Q: 'queen', K: 'king', P: 'pawn' } as const;
    for (const from of ALL_SQUARES) {
      const a = squareToCoords(from);
      for (const letter of Object.keys(FEN_PIECE) as (keyof typeof FEN_PIECE)[]) {
        if (letter === 'P' && (a.rank === 0 || a.rank === 7)) continue;
        for (const side of ['white', 'black'] as const) {
          const fen = placementToFen({ [from]: `${side === 'white' ? 'w' : 'b'}${letter}` });
          for (const to of ALL_SQUARES) {
            if (to === from) continue;
            const b = squareToCoords(to);
            const df = Math.abs(a.file - b.file);
            const dr = b.rank - a.rank;
            const ad = Math.abs(dr);
            const expected = {
              N: (df === 1 && ad === 2) || (df === 2 && ad === 1),
              B: df === ad,
              R: df === 0 || ad === 0,
              Q: df === ad || df === 0 || ad === 0,
              K: Math.max(df, ad) === 1,
              P: df === 1 && dr === (side === 'white' ? 1 : -1),
            }[letter];
            expect(attackersOf(fen, to, side).length > 0, `${side} ${letter} ${from}-${to}`).toBe(expected);
          }
        }
      }
    }
  }, 60_000);
});

describe('pins against a brute-force definition', () => {
  it('a piece is pinned exactly when lifting it lets a new slider hit its king', () => {
    const puzzles = decodePuzzles(JSON.parse(readFileSync('public/puzzles/ghost.json', 'utf8'))).slice(0, 400);
    let pins = 0;
    for (const p of puzzles) {
      const fen = playLine(p.fen, [p.moves[0]!]).at(-1)!.fenAfter;
      const pl = placementFromFen(fen);
      for (const sq of Object.keys(pl) as Square[]) {
        const piece = pl[sq]!;
        if (piece[1] === 'K') continue;
        const king = (Object.keys(pl) as Square[]).find((s) => pl[s] === `${piece[0]}K`)!;
        const enemy: Orientation = piece[0] === 'w' ? 'black' : 'white';
        const before = new Set(attackersOf(fen, king, enemy));
        const { [sq]: _lifted, ...rest } = pl;
        const after = attackersOf(placementToFen(rest), king, enemy).filter((s) => !before.has(s));
        expect(pinnerOf(pl, sq), `${sq} in ${fen}`).toBe(after[0] ?? null);
        if (after.length) pins++;
      }
    }
    expect(pins).toBeGreaterThan(50);
  }, 60_000);
});
