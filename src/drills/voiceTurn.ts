// One spoken move, as a pure state machine: listen -> hear -> accept / reject / confirm.
// The page wires a Recognizer to it and plays the move when the phase is 'accepted'.

import { spokenSan } from '../engine/speech';
import {
  MIN_MARGIN,
  YES_NO,
  parseSpokenChoice,
  parseSpokenMove,
  type MoveMatch,
} from '../engine/voice';

export type VoiceTurnState =
  | { phase: 'idle' }
  | { phase: 'listening' }
  /** The move was ambiguous: ask which one. `attempts` counts replies that matched none. */
  | { phase: 'confirm'; options: MoveMatch[]; heard: string; attempts: number }
  | { phase: 'accepted'; move: MoveMatch; heard: string }
  | { phase: 'rejected'; heard: string; reason: 'none' | 'cancelled' };

export type VoiceTurnAction =
  | { type: 'listen' }
  /** A final recogniser result for the position `fen` (alternatives best first). */
  | { type: 'heard'; fen: string; alternatives: string[] }
  | { type: 'cancel' };

export const MAX_CONFIRM_ATTEMPTS = 2;

export const IDLE: VoiceTurnState = { phase: 'idle' };

const ORDINALS = {
  first: ['first', '1st'],
  second: ['second', '2nd'],
  third: ['third', '3rd'],
} as const;

const ORDINAL_INDEX: Record<keyof typeof ORDINALS, number> = {
  first: 0,
  second: 1,
  third: 2,
};

function handleConfirmReply(
  state: Extract<VoiceTurnState, { phase: 'confirm' }>,
  fen: string,
  alternatives: readonly string[],
  heard: string,
): VoiceTurnState {
  for (const alt of alternatives) {
    const yn = parseSpokenChoice(alt, YES_NO);
    if (yn === 'yes') {
      const first = state.options[0];
      if (first) return { phase: 'accepted', move: first, heard };
    }
    if (yn === 'no') {
      return { phase: 'rejected', heard, reason: 'cancelled' };
    }
    const ord = parseSpokenChoice(alt, ORDINALS);
    if (ord !== null) {
      const chosen = state.options[ORDINAL_INDEX[ord]];
      if (chosen) return { phase: 'accepted', move: chosen, heard };
    }
  }

  const res = parseSpokenMove(fen, alternatives);
  if (res.status === 'ok') {
    const match = state.options.find((o) => o.uci === res.move.uci);
    if (match) return { phase: 'accepted', move: match, heard };
  }

  const attempts = state.attempts + 1;
  if (attempts >= MAX_CONFIRM_ATTEMPTS) {
    return { phase: 'rejected', heard, reason: 'none' };
  }
  return { phase: 'confirm', options: state.options, heard, attempts };
}

/**
 * Rules:
 * - 'listen': from idle, accepted or rejected -> listening. Otherwise unchanged.
 * - 'cancel': -> idle, from any phase.
 * - 'heard' while listening: parseSpokenMove(fen, alternatives) ->
 *     ok -> accepted (heard = alternatives[0]);
 *     ambiguous -> confirm with options = the alternatives whose distance is within
 *       MIN_MARGIN of the best (at most 3, in parseSpokenMove's order), attempts 0;
 *     none -> rejected 'none'.
 * - 'heard' while confirming, on the reply (alternatives[0] first, then the rest):
 *     yes (YES_NO)             -> accepted options[0];
 *     no (YES_NO)              -> rejected 'cancelled';
 *     "first"/"second"/"third" -> accepted options[0/1/2] (if it exists);
 *     otherwise parseSpokenMove(fen, alternatives) with status 'ok' and its move among
 *       the options -> accepted that option;
 *     otherwise attempts + 1, and once attempts reaches MAX_CONFIRM_ATTEMPTS -> rejected 'none'.
 *   `heard` in the new state is alternatives[0].
 * - 'heard' in any other phase: unchanged (late results are ignored).
 */
export function voiceTurnReducer(state: VoiceTurnState, action: VoiceTurnAction): VoiceTurnState {
  if (action.type === 'cancel') return IDLE;

  if (action.type === 'listen') {
    if (state.phase === 'idle' || state.phase === 'accepted' || state.phase === 'rejected') {
      return { phase: 'listening' };
    }
    return state;
  }

  const heard = action.alternatives[0] ?? '';

  if (state.phase === 'listening') {
    const res = parseSpokenMove(action.fen, action.alternatives);
    if (res.status === 'ok') {
      return { phase: 'accepted', move: res.move, heard };
    }
    if (res.status === 'ambiguous') {
      const best = res.alternatives[0]?.distance ?? 0;
      const options = res.alternatives
        .filter((a) => a.distance - best < MIN_MARGIN - 1e-9)
        .slice(0, 3);
      return { phase: 'confirm', options, heard, attempts: 0 };
    }
    return { phase: 'rejected', heard, reason: 'none' };
  }

  if (state.phase === 'confirm') {
    return handleConfirmReply(state, action.fen, action.alternatives, heard);
  }

  return state;
}

/**
 * The spoken question for a confirm phase, using spokenSan for each option:
 * 2 options -> "Did you mean Knight b d2 or Knight f d2?"
 * 3 options -> "Did you mean A, B or C?"
 */
export function confirmPrompt(options: readonly MoveMatch[]): string {
  const names = options.map((o) => spokenSan(o.san));
  if (names.length === 0) return '';
  if (names.length === 1) return `Did you mean ${names[0]}?`;
  const head = names.slice(0, -1).join(', ');
  const last = names[names.length - 1];
  return `Did you mean ${head} or ${last}?`;
}
