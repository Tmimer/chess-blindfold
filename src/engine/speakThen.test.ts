// Testing pass (2026-12-07): speakThen's safety timer must not cut real speech short. A real
// voice (here: Microsoft David) took 5.0 s for a 35-character line; the 90 ms/char timer fired
// at 3.2 s and the mic opened while the app was still talking.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cancelAllSpeech, speak, speakThen, speechFallbackMs, speechHardCapMs, SPEECH_HARD_CAP_MS } from './speech';

class FakeUtterance {
  text: string;
  lang = '';
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(text: string) {
    this.text = text;
  }
}

interface FakeSynth {
  speaking: boolean;
  pending: boolean;
  current: FakeUtterance | null;
  getVoices: () => unknown[];
  speak: (u: FakeUtterance) => void;
  cancel: () => void;
}

let synth: FakeSynth;

beforeEach(() => {
  vi.useFakeTimers();
  synth = {
    speaking: false,
    pending: false,
    current: null,
    getVoices: () => [{ name: 'v' }],
    speak(u) {
      this.current = u;
    },
    cancel() {
      this.speaking = false;
      this.current = null;
    },
  };
  vi.stubGlobal('speechSynthesis', synth);
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  vi.stubGlobal('window', globalThis);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const TEXT = 'Color parity. Say light or dark. a1';

describe('speakThen', () => {
  it('waits past the safety timer while real speech is still playing', () => {
    const onEnd = vi.fn();
    speakThen(TEXT, onEnd);
    synth.speaking = true;
    synth.current!.onstart?.();
    vi.advanceTimersByTime(speechFallbackMs(TEXT) + 500);
    expect(onEnd).not.toHaveBeenCalled();
    // The voice finishes (onend fires).
    synth.speaking = false;
    synth.current!.onend?.();
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('also ends when speaking stops without an onend event', () => {
    const onEnd = vi.fn();
    speakThen(TEXT, onEnd);
    synth.speaking = true;
    synth.current!.onstart?.();
    vi.advanceTimersByTime(speechFallbackMs(TEXT) + 1000);
    expect(onEnd).not.toHaveBeenCalled();
    synth.speaking = false;
    vi.advanceTimersByTime(300);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('gives up at the hard cap if speaking never stops', () => {
    const onEnd = vi.fn();
    speakThen(TEXT, onEnd);
    synth.speaking = true;
    synth.current!.onstart?.();
    vi.advanceTimersByTime(speechHardCapMs(TEXT) - 1);
    expect(onEnd).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('the cap scales with the line: room for a slow voice, bounded for a stuck one', () => {
    // The measured slow voice: 35 characters in 5.0 s (143 ms/char).
    expect(speechHardCapMs(TEXT)).toBeGreaterThan(35 * 180);
    expect(speechHardCapMs(TEXT)).toBeLessThan(10_000);
    expect(speechHardCapMs('e4')).toBe(speechFallbackMs('e4') + 5_000);
    expect(speechHardCapMs('a'.repeat(1000))).toBe(SPEECH_HARD_CAP_MS);
  });

  it('waits for a line still queued (not started yet) when the safety timer runs out', () => {
    // A short prompt ("a4") gets a 400 ms timer; a cold speech engine can take longer to start.
    const onEnd = vi.fn();
    speakThen('a4', onEnd);
    synth.pending = true;
    vi.advanceTimersByTime(speechFallbackMs('a4') + 300);
    expect(onEnd).not.toHaveBeenCalled();
    synth.pending = false;
    synth.speaking = true;
    synth.current!.onstart?.();
    vi.advanceTimersByTime(1000);
    expect(onEnd).not.toHaveBeenCalled();
    synth.speaking = false;
    synth.current!.onend?.();
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('waits for a line held back with no flags set, then for its end', () => {
    // Seen with several browsers sharing the Windows speech engine: `speaking` and `pending`
    // both false for seconds, then the line plays.
    const onEnd = vi.fn();
    speakThen(TEXT, onEnd);
    vi.advanceTimersByTime(speechFallbackMs(TEXT) + 2000);
    expect(onEnd).not.toHaveBeenCalled();
    synth.speaking = true;
    synth.current!.onstart?.();
    vi.advanceTimersByTime(1000);
    expect(onEnd).not.toHaveBeenCalled();
    synth.speaking = false;
    synth.current!.onend?.();
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('goes on at the cap when the line never starts at all', () => {
    const onEnd = vi.fn();
    speakThen(TEXT, onEnd);
    vi.advanceTimersByTime(speechHardCapMs(TEXT) - 1);
    expect(onEnd).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('goes on at the safety timer when a started line went quiet without onend', () => {
    const onEnd = vi.fn();
    speakThen(TEXT, onEnd);
    synth.current!.onstart?.();
    vi.advanceTimersByTime(speechFallbackMs(TEXT) + 250);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('cancel stops the wait', () => {
    const onEnd = vi.fn();
    const cancel = speakThen(TEXT, onEnd);
    synth.speaking = true;
    synth.current!.onstart?.();
    vi.advanceTimersByTime(speechFallbackMs(TEXT) + 100);
    cancel();
    vi.advanceTimersByTime(speechHardCapMs(TEXT) + 1000);
    expect(onEnd).not.toHaveBeenCalled();
  });

  // White-box audit (2026-12-19): one line at a time, and nobody hears from a line that was cut off.

  it('a newer line silences the older one and drops its callback', () => {
    const first = vi.fn();
    const second = vi.fn();
    speakThen('Your move', first);
    const old = synth.current!;
    speakThen('Queen takes f7', second);
    // Real browsers report the cut-off line as an error; it must not count as "finished".
    old.onerror?.();
    old.onend?.();
    vi.advanceTimersByTime(SPEECH_HARD_CAP_MS);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('speak() also takes over from a waiting speakThen', () => {
    const onEnd = vi.fn();
    speakThen('Your move', onEnd);
    speak('e4');
    vi.advanceTimersByTime(SPEECH_HARD_CAP_MS);
    expect(onEnd).not.toHaveBeenCalled();
  });

  it('cancelAllSpeech (pause, route change) stops the voice and every pending callback', () => {
    const onEnd = vi.fn();
    speakThen('No, e5 has a black pawn.', onEnd);
    synth.speaking = true;
    const u = synth.current!;
    cancelAllSpeech();
    expect(synth.speaking).toBe(false);
    u.onerror?.();
    vi.advanceTimersByTime(SPEECH_HARD_CAP_MS);
    expect(onEnd).not.toHaveBeenCalled();
  });

  it('a stale cancel() does not cut off a newer line', () => {
    const cancelOld = speakThen('Your move', () => undefined);
    const onEnd = vi.fn();
    speakThen('Queen takes f7', onEnd);
    synth.speaking = true;
    cancelOld();
    expect(synth.speaking).toBe(true);
    synth.speaking = false;
    synth.current!.onend?.();
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('a long line is spoken in short parts, one after the other, with one callback at the end', () => {
    const long = Array.from({ length: 30 }, (_, i) => `pawn e${(i % 8) + 1}`).join(', ');
    const onEnd = vi.fn();
    const said: string[] = [];
    speakThen(long, onEnd);
    for (let guard = 0; guard < 20 && onEnd.mock.calls.length === 0; guard++) {
      const u = synth.current!;
      expect(u.text.length).toBeLessThanOrEqual(160);
      said.push(u.text);
      u.onstart?.();
      u.onend?.();
    }
    expect(said.length).toBeGreaterThan(1);
    expect(said.join(' ')).toBe(long);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('cancelling a long line stops the parts still to come', () => {
    const long = Array.from({ length: 30 }, (_, i) => `pawn e${(i % 8) + 1}`).join(', ');
    const onEnd = vi.fn();
    const cancel = speakThen(long, onEnd);
    const u = synth.current!;
    cancel();
    u.onend?.();
    vi.advanceTimersByTime(SPEECH_HARD_CAP_MS);
    expect(synth.current).toBeNull();
    expect(onEnd).not.toHaveBeenCalled();
  });

  it('R34.7: cancels speechSynthesis when giving up at the hard cap so a late utterance cannot speak over the mic', () => {
    const onEnd = vi.fn();
    const cancelSpy = vi.spyOn(synth, 'cancel');
    speakThen('b8', onEnd);
    expect(cancelSpy).toHaveBeenCalledTimes(1);
    synth.speaking = true;
    synth.current!.onstart?.();
    vi.advanceTimersByTime(speechHardCapMs('b8') + 500);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(cancelSpy).toHaveBeenCalledTimes(2);
    expect(synth.speaking).toBe(false);
  });
});
