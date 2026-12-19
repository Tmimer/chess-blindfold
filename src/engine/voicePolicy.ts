// When hands-free mode reopens the microphone after the recogniser ends. Pure, so the timing
// rules can be tested without a browser; useVoice owns the timers.

import type { RecognizerError } from './speechRecognition';

/** Errors that won't fix themselves: stop until the user presses the mic button again. */
const FATAL: ReadonlySet<RecognizerError> = new Set(['not-allowed', 'unsupported', 'audio-capture', 'model-missing']);

export function isFatalVoiceError(e: RecognizerError): boolean {
  return FATAL.has(e);
}

/** Errors meaning "voice is not working right now" (the mic button must not say "Listening"). */
export function isVoiceDown(e: RecognizerError | null): boolean {
  return e === 'network' || (e !== null && isFatalVoiceError(e));
}

/**
 * Milliseconds until the next start, or null for "don't".
 * - No error (the recogniser just ended): almost at once.
 * - 'no-speech': you are thinking. At most 0.8 s, or an answer falls into the gap (the old
 *   back-off reached 6.4 s of closed mic after a few silent spells).
 * - 'network', 'aborted', 'other': doubling, so a dropped connection or another tab holding the
 *   mic is not hammered (the old rule retried every 120 ms, for ever).
 * `streak` counts consecutive errors of this kind, from 1.
 */
export function restartDelayMs(error: RecognizerError | null, streak: number): number | null {
  if (error === null) return 120;
  if (isFatalVoiceError(error)) return null;
  const doublings = Math.min(Math.max(0, streak - 1), 6);
  if (error === 'no-speech') return Math.min(800, 400 * 2 ** doublings);
  if (error === 'network') return Math.min(15_000, 1000 * 2 ** doublings);
  return Math.min(10_000, 400 * 2 ** doublings);
}
