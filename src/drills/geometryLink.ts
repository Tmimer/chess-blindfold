// Diagonal & Knight drill: decide whether two squares are linked by a bishop diagonal or knight jump.

import type { PieceKind, Square } from '../db/schema';
import { geometryPair, type GeometryPair, type GeometryTrap } from '../engine/adaptive';
import type { DrillDefinition } from '../engine/drill';
import { getSquareColor, squareToCoords } from '../engine/geometry';

export type GeometryMode = 'mixed' | 'bishop' | 'knight';
export type GeometryAnswer = 'yes' | 'no';

export interface GeometryPrompt {
  key: string;
  piece: PieceKind;
  a: Square;
  b: Square;
  linked: boolean;
  trap: GeometryTrap;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/** One-line geometric explanation for a pair (used on misses). */
export function geometryFeedback(p: Pick<GeometryPrompt, 'piece' | 'a' | 'b' | 'linked'>): string {
  const pa = squareToCoords(p.a);
  const pb = squareToCoords(p.b);
  const df = Math.abs(pa.file - pb.file);
  const dr = Math.abs(pa.rank - pb.rank);

  if (p.piece === 'bishop') {
    if (p.linked) {
      return `${p.a} and ${p.b} are on the same diagonal (${plural(df, 'step')} apart)`;
    }
    const colorsDiffer = getSquareColor(p.a) !== getSquareColor(p.b);
    return `${p.a} and ${p.b} are not on a diagonal (${plural(df, 'file')} vs ${plural(dr, 'rank')}${
      colorsDiffer ? '; different colours' : ''
    })`;
  }

  if (p.linked) {
    return `${p.a} and ${p.b} are a knight move apart`;
  }
  return `${p.a} and ${p.b} are not a knight move apart (${plural(df, 'file')}, ${plural(dr, 'rank')}; a knight needs 1 and 2)`;
}

export function createGeometryDrill(mode: GeometryMode): DrillDefinition<GeometryPrompt, GeometryAnswer> {
  return {
    id: 'geometry_link',
    version: 1,
    title: 'Diagonal & Knight',

    nextPrompt({ previous, rng }) {
      let prompt: GeometryPrompt | null = null;
      for (let i = 0; i < 10; i++) {
        const piece: PieceKind = mode === 'mixed' ? (rng() < 0.5 ? 'bishop' : 'knight') : mode;
        const wantLinked = rng() < 0.5;
        const pair: GeometryPair = geometryPair(piece, wantLinked, rng);
        const key = `${pair.piece}:${pair.a}-${pair.b}`;
        prompt = {
          key,
          piece: pair.piece,
          a: pair.a,
          b: pair.b,
          linked: pair.linked,
          trap: pair.trap,
        };
        if (key !== previous?.key) break;
      }
      return prompt!;
    },

    grade(prompt, answer) {
      const expected: GeometryAnswer = prompt.linked ? 'yes' : 'no';
      const isCorrect = answer === expected;
      return {
        isCorrect,
        expected,
        errorType: isCorrect ? 'none' : 'other',
        ambiguous: false,
        feedback: isCorrect ? null : geometryFeedback(prompt),
      };
    },

    toLog(prompt, answer) {
      return {
        orientation: 'white',
        targetSquare: prompt.a,
        secondarySquare: prompt.b,
        pieceType: prompt.piece,
        userAnswer: answer,
        meta: { trap: prompt.trap, mode },
      };
    },

    speak(prompt) {
      const pieceName = prompt.piece === 'bishop' ? 'Bishop' : 'Knight';
      return `${pieceName}, ${prompt.a}, ${prompt.b}`;
    },

    feedbackMs: { correct: 0, miss: 1200 },
  };
}
