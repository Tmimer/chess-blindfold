import type { FileChar, RankChar, Square } from '../db/schema';

export interface EntryState {
  file: FileChar | null;
}

export const EMPTY_ENTRY: EntryState = { file: null };

function isFileChar(k: string): k is FileChar {
  return k.length === 1 && k >= 'a' && k <= 'h';
}

function isRankChar(k: string): k is RankChar {
  return k.length === 1 && k >= '1' && k <= '8';
}

/** Two-step square entry buffer: file (a-h) then rank (1-8). */
export function pressEntryKey(state: EntryState, key: string): { state: EntryState; square: Square | null } {
  const k = key.toLowerCase();
  if (isFileChar(k)) {
    return { state: { file: k }, square: null };
  }
  if (isRankChar(k)) {
    if (state.file !== null) {
      return { state: EMPTY_ENTRY, square: `${state.file}${k}` as Square };
    }
    return { state, square: null };
  }
  if (k === 'backspace' || k === 'escape') {
    return { state: EMPTY_ENTRY, square: null };
  }
  return { state, square: null };
}

export function formatEntry(state: EntryState): string {
  return state.file !== null ? `${state.file}_` : '__';
}
