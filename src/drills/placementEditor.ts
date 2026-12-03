// Reconstruction editor: the user rebuilds a position on an empty board by choosing a
// "brush" (a piece or the eraser) and tapping squares.
// TODO(R9, Antigravity): implement. Spec: placementEditor.test.ts.

import type { Square } from '../db/schema';
import type { PieceCode } from '../engine/chess';
import type { Placement } from '../engine/reconstruct';

export type Brush = PieceCode | 'erase';

export interface EditorState {
  placed: Placement;
  brush: Brush;
  /** Previous placements, most recent last (for undo). At most HISTORY_LIMIT. */
  history: Placement[];
}

export const HISTORY_LIMIT = 50;

export type EditorAction =
  | { type: 'brush'; brush: Brush }
  | { type: 'tap'; square: Square }
  | { type: 'undo' }
  | { type: 'clear' };

export function createEditor(brush: Brush = 'wP'): EditorState {
  return { placed: {}, brush, history: [] };
}

/**
 * Rules (each change pushes the previous `placed` onto history; no-ops push nothing):
 * - 'brush': set the brush. Not a change (history untouched).
 * - 'tap' with a piece brush:
 *     - the same piece already on the square -> remove it (toggle);
 *     - a pawn on rank 1 or 8 -> no-op;
 *     - a king when that colour's king is elsewhere -> the king MOVES (old square emptied);
 *     - otherwise set the square to the piece (replacing anything there).
 * - 'tap' with 'erase': remove the piece; no-op on an empty square.
 * - 'undo': restore the last history entry and drop it; no-op when history is empty.
 * - 'clear': empty the board; no-op when already empty.
 * - History keeps only the last HISTORY_LIMIT entries.
 * Never mutate the input state.
 */
export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  void state;
  void action;
  throw new Error('TODO(R9): editorReducer');
}

/** Count of each piece code on the board (codes with zero omitted). */
export function pieceCounts(placed: Placement): Partial<Record<PieceCode, number>> {
  void placed;
  throw new Error('TODO(R9): pieceCounts');
}
