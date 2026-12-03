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
function pushHistory(history: Placement[], prev: Placement): Placement[] {
  return [...history, prev].slice(-HISTORY_LIMIT);
}

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case 'brush':
      return { ...state, brush: action.brush };

    case 'tap': {
      const { brush, placed } = state;
      if (brush === 'erase') {
        if (!placed[action.square]) return state;
        const next = { ...placed };
        delete next[action.square];
        return { ...state, placed: next, history: pushHistory(state.history, placed) };
      }

      if (placed[action.square] === brush) {
        const next = { ...placed };
        delete next[action.square];
        return { ...state, placed: next, history: pushHistory(state.history, placed) };
      }

      if (brush[1] === 'P' && (action.square[1] === '1' || action.square[1] === '8')) {
        return state;
      }

      if (brush[1] === 'K') {
        const next: Placement = {};
        for (const [sq, piece] of Object.entries(placed)) {
          if (piece && piece !== brush) {
            next[sq as Square] = piece;
          }
        }
        next[action.square] = brush;
        return { ...state, placed: next, history: pushHistory(state.history, placed) };
      }

      return {
        ...state,
        placed: { ...placed, [action.square]: brush },
        history: pushHistory(state.history, placed),
      };
    }

    case 'undo': {
      if (state.history.length === 0) return state;
      const prev = state.history[state.history.length - 1]!;
      return { ...state, placed: prev, history: state.history.slice(0, -1) };
    }

    case 'clear': {
      if (Object.keys(state.placed).length === 0) return state;
      return { ...state, placed: {}, history: pushHistory(state.history, state.placed) };
    }
  }
}

/** Count of each piece code on the board (codes with zero omitted). */
export function pieceCounts(placed: Placement): Partial<Record<PieceCode, number>> {
  const counts: Partial<Record<PieceCode, number>> = {};
  for (const piece of Object.values(placed)) {
    if (piece) {
      counts[piece] = (counts[piece] ?? 0) + 1;
    }
  }
  return counts;
}
