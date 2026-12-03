// One spoken move, as a pure state machine: listen -> hear -> accept / reject / confirm.
// The page wires a Recognizer to it and plays the move when the phase is 'accepted'.
// TODO(R12, Antigravity): implement. Spec: voiceTurn.test.ts.

import type { MoveMatch } from '../engine/voice';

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
  void state;
  void action;
  throw new Error('TODO(R12): voiceTurnReducer');
}

/**
 * The spoken question for a confirm phase, using spokenSan for each option:
 * 2 options -> "Did you mean Knight b d2 or Knight f d2?"
 * 3 options -> "Did you mean A, B or C?"
 */
export function confirmPrompt(options: readonly MoveMatch[]): string {
  void options;
  throw new Error('TODO(R12): confirmPrompt');
}
