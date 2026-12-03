// TODO(R2, Antigravity): implement. Spec in geometryLink.test.ts and AGENT_COLLAB.md.
//
// Rules:
// - nextPrompt: piece = mode === 'mixed' ? (rng() < 0.5 ? 'bishop' : 'knight') : mode;
//   wantLinked = rng() < 0.5; pair = geometryPair(piece, wantLinked, rng). Re-draw (up to 10 times)
//   while the key equals previous?.key. key = `${piece}:${a}-${b}`.
// - grade: expected = linked ? 'yes' : 'no'. errorType 'none' / 'other', ambiguous false.
//   Miss feedback: a short sentence naming the geometry, e.g. "b2 and g6 are not on a diagonal
//   (one file off)" / "g1 and f3 are a knight move apart". Must be non-null on a miss.
// - toLog: { orientation: 'white', targetSquare: a, secondarySquare: b, pieceType: piece,
//   userAnswer: answer, meta: { trap, mode } }.
// - speak: `${Piece}, ${a}, ${b}` e.g. "Bishop, b2, g7". feedbackMs: { correct: 0, miss: 1200 }
//   (the page lets Space skip the reveal).

import type { PieceKind, Square } from '../db/schema';
import type { GeometryTrap } from '../engine/adaptive';
import type { DrillDefinition } from '../engine/drill';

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

export function createGeometryDrill(mode: GeometryMode): DrillDefinition<GeometryPrompt, GeometryAnswer> {
  const todo = (): never => {
    throw new Error(`TODO(R2): geometry drill (${mode})`);
  };
  return {
    id: 'geometry_link',
    version: 1,
    title: 'Diagonal & Knight',
    nextPrompt: todo,
    grade: todo,
    toLog: todo,
    speak: todo,
    feedbackMs: { correct: 0, miss: 1200 },
  };
}
