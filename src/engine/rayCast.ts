// Pillar 1 - Ray-casting. A sparse position is given as a piece list (no board), then
// rapid spatial questions with exact answers: defended? attacks? how many attackers?
// hanging? can give check? pinned? Pure; chess.js computes the truth.

import { Chess, validateFen } from 'chess.js';
import type { Orientation, Square } from '../db/schema';
import { playLine, type PieceCode } from './chess';
import { ALL_SQUARES, chebyshev, coordsToSquare, inBounds, squareToCoords } from './geometry';
import type { Puzzle } from './ghostPly';
import { placementFromFen, placementToFen, type Placement } from './reconstruct';
import { pickOne, pickWeighted, type Rng } from './rng';

export type RayQuestionType = 'defended' | 'attacks' | 'attack_count' | 'hanging' | 'can_check' | 'pinned';
export type RayAnswerKind = 'yesno' | 'count' | 'square_or_none';
export type RayAnswer = 'yes' | 'no' | number | Square | 'none';

export interface RayQuestion {
  type: RayQuestionType;
  kind: RayAnswerKind;
  /** On-screen wording, e.g. "Is the knight on f5 defended?" */
  text: string;
  answer: RayAnswer;
  /** One line shown after answering, e.g. "Yes: the bishop on c2 defends it." */
  explanation: string;
  /** Square the question is about (for logging/heatmaps). */
  subject: Square;
  /** For 'attacks' questions: the target square being checked ("attack e5?"). */
  target?: Square;
  /** For 'hanging' questions: which side is asked about. */
  color?: Orientation;
}

const NAMES: Record<string, string> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight', P: 'pawn' };
const ORDER = 'KQRBNP';
const colorOf = (p: PieceCode): Orientation => (p[0] === 'w' ? 'white' : 'black');
const cjs = (o: Orientation) => (o === 'white' ? 'w' : 'b');
const other = (o: Orientation): Orientation => (o === 'white' ? 'black' : 'white');
const pieceName = (p: PieceCode) => NAMES[p[1]!]!;
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/**
 * "White: Kg1, Ra1, Bc4. Black: Kg8, Qd8, Nf6." (kings first, then Q R B N P, then by square).
 * M5: `first: 'black'` lists Black first, in both `text` and `spoken` ("your side first").
 */
export function describePosition(
  fen: string,
  first: Orientation = 'white',
): { white: string; black: string; text: string; spoken: string } {
  const pl = placementFromFen(fen);
  const side = (color: 'w' | 'b') =>
    (Object.entries(pl) as [Square, PieceCode][])
      .filter(([, p]) => p[0] === color)
      .sort(([sa, pa], [sb, pb]) => ORDER.indexOf(pa[1]!) - ORDER.indexOf(pb[1]!) || sa.localeCompare(sb));
  const short = (list: [Square, PieceCode][]) => list.map(([s, p]) => (p[1] === 'P' ? s : `${p[1]}${s}`)).join(', ');
  const spoken = (list: [Square, PieceCode][]) => list.map(([s, p]) => `${pieceName(p)} ${s}`).join(', ');
  const w = side('w');
  const b = side('b');
  const text = [`White: ${short(w)}.`, `Black: ${short(b)}.`];
  const said = [`White: ${spoken(w)}.`, `Black: ${spoken(b)}.`];
  if (first === 'black') {
    text.reverse();
    said.reverse();
  }
  return { white: short(w), black: short(b), text: text.join(' '), spoken: said.join(' ') };
}

/** Pieces of `by` that attack `square` (pseudo-attacks: pins ignored, like a defender count). */
export function attackersOf(fen: string, square: Square, by: Orientation): Square[] {
  return (new Chess(fen, { skipValidation: true }).attackers(square, cjs(by)) as Square[]).sort();
}

const DIRS = [
  [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1],
] as const;

/** The enemy piece pinning `square` to its own king, or null. Absolute pins only. */
export function pinnerOf(placement: Placement, square: Square): Square | null {
  const piece = placement[square];
  if (!piece || piece[1] === 'K') return null;
  const king = (Object.keys(placement) as Square[]).find((s) => placement[s] === `${piece[0]}K`);
  if (!king) return null;
  const k = squareToCoords(king);
  const t = squareToCoords(square);
  const df = Math.sign(t.file - k.file);
  const dr = Math.sign(t.rank - k.rank);
  const aligned = t.file === k.file || t.rank === k.rank || Math.abs(t.file - k.file) === Math.abs(t.rank - k.rank);
  if (!aligned) return null;
  // nothing between king and piece
  for (let f = k.file + df, r = k.rank + dr; f !== t.file || r !== t.rank; f += df, r += dr) {
    if (placement[coordsToSquare(f, r)]) return null;
  }
  const diagonal = df !== 0 && dr !== 0;
  for (let f = t.file + df, r = t.rank + dr; inBounds(f, r); f += df, r += dr) {
    const sq = coordsToSquare(f, r);
    const p = placement[sq];
    if (!p) continue;
    if (p[0] === piece[0]) return null;
    const slides = diagonal ? 'QB' : 'QR';
    return slides.includes(p[1]!) ? sq : null;
  }
  return null;
}

function canGiveCheck(fen: string): boolean {
  return new Chess(fen).moves().some((m) => m.includes('+') || m.includes('#'));
}

/**
 * A square on one of the piece's geometric rays that it does NOT attack because something
 * is in the way (the ray-casting trap), or null.
 */
function blockedTarget(fen: string, placement: Placement, from: Square, rng: Rng): Square | null {
  const p = placement[from];
  if (!p || !'QRB'.includes(p[1]!)) return null;
  const c = squareToCoords(from);
  const dirs = DIRS.filter(([df, dr]) => (p[1] === 'Q' ? true : p[1] === 'R' ? df === 0 || dr === 0 : df !== 0 && dr !== 0));
  const blocked: Square[] = [];
  for (const [df, dr] of dirs) {
    let seenBlocker = false;
    for (let f = c.file + df, r = c.rank + dr; inBounds(f, r); f += df, r += dr) {
      const sq = coordsToSquare(f, r);
      if (seenBlocker && !attackersOf(fen, sq, colorOf(p)).includes(from)) blocked.push(sq);
      if (placement[sq]) seenBlocker = true;
    }
  }
  return blocked.length ? pickOne(rng, blocked) : null;
}

const list = (fen: string, squares: Square[]) => {
  const pl = placementFromFen(fen);
  return squares.map((s) => `the ${pieceName(pl[s]!)} on ${s}`).join(' and ');
};

export const RAY_TYPE_WEIGHTS: Record<RayQuestionType, number> = {
  defended: 0.25,
  attacks: 0.25,
  attack_count: 0.15,
  hanging: 0.15,
  can_check: 0.1,
  pinned: 0.1,
};

/** Ask one question about `fen`. `type` forces a question type (it may fall back if impossible). */
export function generateRayQuestion(fen: string, rng: Rng, type?: RayQuestionType): RayQuestion {
  const pl = placementFromFen(fen);
  const occupied = Object.keys(pl) as Square[];
  const nonKings = occupied.filter((s) => pl[s]![1] !== 'K');
  const types = Object.keys(RAY_TYPE_WEIGHTS) as RayQuestionType[];
  const t = type ?? pickWeighted(rng, types, types.map((k) => RAY_TYPE_WEIGHTS[k]));
  const toMove: Orientation = fen.split(' ')[1] === 'b' ? 'black' : 'white';

  if (t === 'defended' && nonKings.length) {
    const sq = pickOne(rng, nonKings);
    const own = colorOf(pl[sq]!);
    const d = attackersOf(fen, sq, own);
    return {
      type: t,
      kind: 'yesno',
      text: `Is the ${own} ${pieceName(pl[sq]!)} on ${sq} defended?`,
      answer: d.length ? 'yes' : 'no',
      explanation: d.length ? `Yes: ${list(fen, d)}.` : 'No: nothing defends it.',
      subject: sq,
    };
  }

  if (t === 'attacks') {
    const sliders = occupied.filter((s) => 'QRBN'.includes(pl[s]![1]!));
    if (sliders.length) {
      const from = pickOne(rng, sliders);
      const color = colorOf(pl[from]!);
      const hits = ALL_SQUARES.filter((s) => s !== from && attackersOf(fen, s, color).includes(from));
      const wantYes = rng() < 0.5;
      let to: Square | null = wantYes && hits.length ? pickOne(rng, hits) : blockedTarget(fen, pl, from, rng);
      if (!to) {
        const misses = ALL_SQUARES.filter((s) => s !== from && !hits.includes(s) && chebyshev(s, from) <= 3);
        to = misses.length ? pickOne(rng, misses) : pickOne(rng, hits);
      }
      const yes = hits.includes(to);
      const name = pieceName(pl[from]!);
      return {
        type: t,
        kind: 'yesno',
        text: `Does the ${color} ${name} on ${from} attack ${to}?`,
        answer: yes ? 'yes' : 'no',
        explanation: yes ? `Yes: ${from} reaches ${to}.` : `No: the ${name} on ${from} does not reach ${to}.`,
        subject: from,
        target: to,
      };
    }
  }

  if (t === 'attack_count' && nonKings.length) {
    const target = pickOne(rng, nonKings);
    const by = other(colorOf(pl[target]!));
    const a = attackersOf(fen, target, by);
    return {
      type: t,
      kind: 'count',
      text: `How many ${by} pieces attack ${target}?`,
      answer: a.length,
      explanation: a.length ? `${a.length}: ${list(fen, a)}.` : '0: none.',
      subject: target,
    };
  }

  if (t === 'hanging') {
    const color = rng() < 0.5 ? 'white' : 'black';
    const hanging = nonKings.filter(
      (s) => colorOf(pl[s]!) === color && attackersOf(fen, s, other(color)).length > 0 && attackersOf(fen, s, color).length === 0,
    );
    if (hanging.length <= 1) {
      const sq = hanging[0];
      const king = occupied.find((s) => pl[s] === `${cjs(color)}K`)!;
      return {
        type: t,
        kind: 'square_or_none',
        text: `Which ${color} piece is hanging (attacked and undefended)? Say "none" if none.`,
        answer: sq ?? 'none',
        explanation: sq ? `${cap(pieceName(pl[sq]!))} on ${sq}.` : 'None.',
        subject: sq ?? king,
        color,
      };
    }
  }

  if (t === 'can_check') {
    const yes = canGiveCheck(fen);
    const king = occupied.find((s) => pl[s] === `${cjs(toMove)}K`)!;
    return {
      type: t,
      kind: 'yesno',
      text: `${cap(toMove)} to move. Can ${toMove} give check?`,
      answer: yes ? 'yes' : 'no',
      explanation: yes ? 'Yes.' : 'No check is available.',
      subject: king,
    };
  }

  if (t === 'pinned' && nonKings.length) {
    const pinned = nonKings.filter((s) => pinnerOf(pl, s));
    const sq = pinned.length && rng() < 0.5 ? pickOne(rng, pinned) : pickOne(rng, nonKings);
    const by = pinnerOf(pl, sq);
    const color = colorOf(pl[sq]!);
    return {
      type: t,
      kind: 'yesno',
      text: `Is the ${color} ${pieceName(pl[sq]!)} on ${sq} pinned to its king?`,
      answer: by ? 'yes' : 'no',
      explanation: by ? `Yes: by the ${pieceName(pl[by]!)} on ${by}.` : 'No.',
      subject: sq,
    };
  }

  // Requested type impossible here: fall back to a question that always exists.
  return generateRayQuestion(fen, rng, nonKings.length ? 'defended' : 'can_check');
}

/**
 * Deterministically rebuild a logged Ray-Casting question from its FEN and parameters,
 * recomputing the answer and explanation from chess.js so review always grades truthfully.
 */
export function rebuildRayQuestion(
  fen: string,
  spec: { type: RayQuestionType; subject: Square; target?: Square; color?: Orientation },
): RayQuestion | null {
  try {
    if (!validateFen(fen).ok) return null;
    const pl = placementFromFen(fen);
    const occupied = Object.keys(pl) as Square[];
    const nonKings = occupied.filter((s) => pl[s]![1] !== 'K');
    const toMove: Orientation = fen.split(' ')[1] === 'b' ? 'black' : 'white';
    const piece = pl[spec.subject];

    if (spec.type === 'defended') {
      if (!piece || piece[1] === 'K') return null;
      const own = colorOf(piece);
      const d = attackersOf(fen, spec.subject, own);
      return {
        type: 'defended',
        kind: 'yesno',
        text: `Is the ${own} ${pieceName(piece)} on ${spec.subject} defended?`,
        answer: d.length ? 'yes' : 'no',
        explanation: d.length ? `Yes: ${list(fen, d)}.` : 'No: nothing defends it.',
        subject: spec.subject,
      };
    }

    if (spec.type === 'attacks') {
      if (!piece || !'QRBN'.includes(piece[1]!) || !spec.target || spec.target === spec.subject) return null;
      const color = colorOf(piece);
      const yes = attackersOf(fen, spec.target, color).includes(spec.subject);
      const name = pieceName(piece);
      return {
        type: 'attacks',
        kind: 'yesno',
        text: `Does the ${color} ${name} on ${spec.subject} attack ${spec.target}?`,
        answer: yes ? 'yes' : 'no',
        explanation: yes ? `Yes: ${spec.subject} reaches ${spec.target}.` : `No: the ${name} on ${spec.subject} does not reach ${spec.target}.`,
        subject: spec.subject,
        target: spec.target,
      };
    }

    if (spec.type === 'attack_count') {
      if (!piece || piece[1] === 'K') return null;
      const by = other(colorOf(piece));
      const a = attackersOf(fen, spec.subject, by);
      return {
        type: 'attack_count',
        kind: 'count',
        text: `How many ${by} pieces attack ${spec.subject}?`,
        answer: a.length,
        explanation: a.length ? `${a.length}: ${list(fen, a)}.` : '0: none.',
        subject: spec.subject,
      };
    }

    if (spec.type === 'hanging') {
      const color = spec.color ?? (piece ? colorOf(piece) : null);
      if (!color) return null;
      const king = occupied.find((s) => pl[s] === `${cjs(color)}K`);
      if (!king) return null;
      const hanging = nonKings.filter(
        (s) => colorOf(pl[s]!) === color && attackersOf(fen, s, other(color)).length > 0 && attackersOf(fen, s, color).length === 0,
      );
      if (hanging.length > 1) return null;
      const sq = hanging[0];
      return {
        type: 'hanging',
        kind: 'square_or_none',
        text: `Which ${color} piece is hanging (attacked and undefended)? Say "none" if none.`,
        answer: sq ?? 'none',
        explanation: sq ? `${cap(pieceName(pl[sq]!))} on ${sq}.` : 'None.',
        subject: sq ?? king,
        color,
      };
    }

    if (spec.type === 'can_check') {
      const king = occupied.find((s) => pl[s] === `${cjs(toMove)}K`);
      if (!king || king !== spec.subject) return null;
      const yes = canGiveCheck(fen);
      return {
        type: 'can_check',
        kind: 'yesno',
        text: `${cap(toMove)} to move. Can ${toMove} give check?`,
        answer: yes ? 'yes' : 'no',
        explanation: yes ? 'Yes.' : 'No check is available.',
        subject: king,
      };
    }

    if (spec.type === 'pinned') {
      if (!piece || piece[1] === 'K') return null;
      const by = pinnerOf(pl, spec.subject);
      const color = colorOf(piece);
      return {
        type: 'pinned',
        kind: 'yesno',
        text: `Is the ${color} ${pieceName(piece)} on ${spec.subject} pinned to its king?`,
        answer: by ? 'yes' : 'no',
        explanation: by ? `Yes: by the ${pieceName(pl[by]!)} on ${by}.` : 'No.',
        subject: spec.subject,
      };
    }

    return null;
  } catch {
    return null;
  }
}

export function gradeRayAnswer(q: RayQuestion, answer: RayAnswer): boolean {
  return q.answer === answer;
}

/**
 * A sparse, legal position from a puzzle: both kings plus `min`..`max` other pieces, chosen
 * from the pieces nearest the puzzle's key squares (the first move's from/to). The side to
 * move is the puzzle solver. Returns null if no legal sparse position is found.
 */
export function sparseFromPuzzle(
  puzzle: Puzzle,
  rng: Rng,
  opts: { min?: number; max?: number } = {},
): { fen: string; sourceId: string } | null {
  const min = opts.min ?? 3;
  const max = opts.max ?? 6;
  const start = playLine(puzzle.fen, [puzzle.moves[0]!]).at(-1)!.fenAfter;
  const full = placementFromFen(start);
  const turn = start.split(' ')[1]!;
  const key = (puzzle.moves[1] ?? puzzle.moves[0]!).slice(0, 4);
  const anchors = [key.slice(0, 2), key.slice(2, 4)] as Square[];
  const pieces = (Object.keys(full) as Square[]).filter((s) => full[s]![1] !== 'K');
  const byNearness = [...pieces].sort(
    (a, b) => Math.min(...anchors.map((x) => chebyshev(a, x))) - Math.min(...anchors.map((x) => chebyshev(b, x))),
  );
  const pool = byNearness.slice(0, Math.max(max + 2, 8));
  for (let attempt = 0; attempt < 20; attempt++) {
    const n = Math.min(pool.length, min + Math.floor(rng() * (max - min + 1)));
    const chosen = [...pool].sort(() => rng() - 0.5).slice(0, n);
    const pl: Placement = {};
    for (const s of Object.keys(full) as Square[]) if (full[s]![1] === 'K' || chosen.includes(s)) pl[s] = full[s];
    const fen = placementToFen(pl).replace(' w - - 0 1', ` ${turn} - - 0 1`);
    if (!validateFen(fen).ok) continue;
    const chess = new Chess(fen);
    const notToMove = turn === 'w' ? 'b' : 'w';
    const theirKing = (Object.keys(pl) as Square[]).find((s) => pl[s] === `${notToMove}K`)!;
    if (chess.isAttacked(theirKing, turn as 'w' | 'b')) continue; // side not to move in check: illegal
    if (chess.isGameOver()) continue;
    return { fen, sourceId: puzzle.id };
  }
  return null;
}
