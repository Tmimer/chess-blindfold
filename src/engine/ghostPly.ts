// Pillar 2 - Ghost-Ply. A real tactical position is shown; N forced plies are narrated
// WITHOUT updating the board; the user answers a square-state check about the future
// position, then plays the winning move from it.
//
// Lichess puzzle convention: `moves[0]` is the opponent's move played on `fen`; the
// solver's moves are at odd indices. We narrate moves[0..plies-1] (plies is odd), so
// the next move, moves[plies], is always the solver's.

import type { Orientation, Square } from '../db/schema';
import { ALL_SQUARES, chebyshev } from './geometry';
import {
  isCheckmateAfter,
  moveNumber,
  parseMoveInput,
  pieceAt,
  playLine,
  sideToMove,
  type PieceCode,
} from './chess';
import { describePosition } from './rayCast';
import { pickOne, type Rng } from './rng';

export interface Puzzle {
  id: string;
  /** Position before the opponent's first move. */
  fen: string;
  /** UCI moves; [0] is the opponent's, then solver/opponent alternate. */
  moves: string[];
  rating: number;
  themes: string[];
}

/** Narration lengths the ladder uses (always odd). */
export const GHOST_LEVELS = [1, 3, 5, 7, 9] as const;

/** Largest odd number of plies we can narrate and still ask for a solver move. */
export function maxPlies(p: Puzzle): number {
  const n = p.moves.length - 1;
  return n % 2 === 1 ? n : n - 1;
}

export interface NarratedPly {
  uci: string;
  san: string;
  color: Orientation;
  /** "24." for White, "24..." for Black. */
  label: string;
}

export interface SquareCheck {
  square: Square;
  /** What is on the square in the future position. */
  answer: PieceCode | 'empty';
}

export interface GhostTask {
  puzzle: Puzzle;
  plies: number;
  /** The position shown on the (frozen) board. */
  startFen: string;
  /** The solver's side: the board is shown from here. */
  orientation: Orientation;
  narration: NarratedPly[];
  /** Position after the narrated plies; the solver is to move. */
  futureFen: string;
  expected: { uci: string; san: string };
  check: SquareCheck;
}

/** "24...Qxe5 25.Rxe5 Nf3+" */
export function formatLine(narration: readonly NarratedPly[]): string {
  return narration
    .map((m, i) => (m.color === 'white' || i === 0 ? `${m.label}${m.san}` : m.san))
    .join(' ');
}

function narrate(fen: string, ucis: readonly string[]): { narration: NarratedPly[]; fenAfter: string } {
  const played = playLine(fen, ucis);
  let num = moveNumber(fen);
  let color = sideToMove(fen);
  const narration: NarratedPly[] = [];
  played.forEach((p) => {
    narration.push({ uci: p.uci, san: p.san, color, label: color === 'white' ? `${num}.` : `${num}...` });
    if (color === 'black') num++;
    color = color === 'white' ? 'black' : 'white';
  });
  return { narration, fenAfter: played.length ? played[played.length - 1]!.fenAfter : fen };
}

/**
 * Square check. 75%: a square touched by the narrated moves (from or to).
 * 25%: a square within distance 2 of the last narrated destination that was not touched.
 */
export function pickSquareCheck(narration: readonly NarratedPly[], futureFen: string, rng: Rng): SquareCheck {
  const touched = [...new Set(narration.flatMap((m) => [m.uci.slice(0, 2), m.uci.slice(2, 4)]))] as Square[];
  const lastTo = narration[narration.length - 1]?.uci.slice(2, 4) as Square | undefined;
  const near = lastTo ? ALL_SQUARES.filter((s) => chebyshev(s, lastTo) <= 2 && !touched.includes(s)) : [];
  const square = near.length > 0 && rng() < 0.25 ? pickOne(rng, near) : pickOne(rng, touched);
  return { square, answer: pieceAt(futureFen, square) ?? 'empty' };
}

/** Build a task narrating `plies` (odd, 1..maxPlies) plies. Throws when the puzzle is too short. */
export function buildGhostTask(puzzle: Puzzle, plies: number, rng: Rng): GhostTask {
  if (plies < 1 || plies % 2 === 0 || plies > maxPlies(puzzle)) {
    throw new Error(`Puzzle ${puzzle.id} cannot narrate ${plies} plies (max ${maxPlies(puzzle)})`);
  }
  const { narration, fenAfter } = narrate(puzzle.fen, puzzle.moves.slice(0, plies));
  const expectedUci = puzzle.moves[plies]!;
  const [expected] = playLine(fenAfter, [expectedUci]);
  return {
    puzzle,
    plies,
    startFen: puzzle.fen,
    orientation: sideToMove(fenAfter),
    narration,
    futureFen: fenAfter,
    expected: { uci: expectedUci, san: expected!.san },
    check: pickSquareCheck(narration, fenAfter, rng),
  };
}

export type MoveGradeReason = 'match' | 'alt_mate' | 'wrong' | 'unparsed';

export interface MoveGrade {
  correct: boolean;
  reason: MoveGradeReason;
  /** The parsed move, null when the input was not a legal move. */
  uci: string | null;
  san: string | null;
}

/**
 * Grade the solver's move in the future position. Correct when it is the puzzle move or,
 * like Lichess, any other move that mates immediately.
 */
export function gradeGhostMove(task: GhostTask, input: string): MoveGrade {
  const parsed = parseMoveInput(task.futureFen, input);
  if (!parsed) return { correct: false, reason: 'unparsed', uci: null, san: null };
  if (parsed.uci === task.expected.uci) return { correct: true, reason: 'match', uci: parsed.uci, san: parsed.san };
  if (isCheckmateAfter(parsed.fenAfter)) return { correct: true, reason: 'alt_mate', uci: parsed.uci, san: parsed.san };
  return { correct: false, reason: 'wrong', uci: parsed.uci, san: parsed.san };
}

// ---------------------------------------------------------------------------
// Boardless mode (M4): the start position is a piece list; no board is ever shown.
// ---------------------------------------------------------------------------

/** Pieces on the board in a FEN (kings included). */
export function pieceCount(fen: string): number {
  return fen.split(' ')[0]!.replace(/[^a-zA-Z]/g, '').length;
}

/**
 * Boardless tasks use puzzles with at most this many pieces. About 40% of the bundled
 * 8,000 puzzles qualify (3,170 at <= 16), so every ladder level still has plenty.
 */
export const BOARDLESS_MAX_PIECES = 16;

export interface GhostStartDescription {
  /** "White: Kg1, Rd1, a2. Black: Kg8, Qd8, f7." */
  text: string;
  /** "White: king g1, rook d1, pawn a2. Black: ..." */
  spoken: string;
  /** "Black to play." (the side making the first narrated move) */
  toPlay: string;
  /** The two piece lists alone ("Kg1, Rd1, a2") and which is listed first (M5). */
  white: string;
  black: string;
  first: Orientation;
}

/**
 * The side that solves a puzzle: `moves[0]` is the opponent's, so the solver is the side NOT to
 * move in `fen` (M5 "Solve as" filter).
 */
export function puzzleSolverSide(p: Pick<Puzzle, 'fen'>): Orientation {
  return sideToMove(p.fen) === 'white' ? 'black' : 'white';
}

/** The start position of a task as a piece list, for boardless mode. `first` = side listed first. */
export function describeGhostStart(task: Pick<GhostTask, 'startFen'>, first: Orientation = 'white'): GhostStartDescription {
  const d = describePosition(task.startFen, first);
  const toPlay = `${sideToMove(task.startFen) === 'white' ? 'White' : 'Black'} to play.`;
  return { text: d.text, spoken: `${d.spoken} ${toPlay}`, toPlay, white: d.white, black: d.black, first };
}

/** Compact file format written by scripts/build-puzzles.mjs. */
export interface PuzzleFile {
  v: 1;
  /** [id, fen, "uci uci ...", rating, "theme theme ..."] */
  puzzles: [string, string, string, number, string][];
}

export function decodePuzzles(file: PuzzleFile): Puzzle[] {
  if (file.v !== 1 || !Array.isArray(file.puzzles)) throw new Error('Unknown puzzle file format');
  return file.puzzles.map(([id, fen, moves, rating, themes]) => ({
    id,
    fen,
    moves: moves.split(' '),
    rating,
    themes: themes ? themes.split(' ') : [],
  }));
}
