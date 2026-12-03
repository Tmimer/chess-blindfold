export interface ToneParams {
  type: OscillatorType;
  startHz: number;
  endHz: number;
  durationSec: number;
  peakGain: number;
}

/** Pure tone parameters for correct vs. miss feedback. */
export function toneParams(correct: boolean): ToneParams {
  if (correct) {
    return { type: 'sine', startHz: 660, endHz: 880, durationSec: 0.09, peakGain: 0.08 };
  }
  return { type: 'triangle', startHz: 220, endHz: 165, durationSec: 0.15, peakGain: 0.1 };
}

let audioCtx: AudioContext | null = null;

/** Play a subtle WebAudio feedback cue on answer; no-op when WebAudio is unavailable. */
export function playFeedbackTone(correct: boolean): void {
  if (typeof window === 'undefined' || typeof window.AudioContext === 'undefined') {
    return;
  }
  try {
    if (!audioCtx) {
      audioCtx = new window.AudioContext();
    }
    const ctx = audioCtx;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    const p = toneParams(correct);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = p.type;
    osc.frequency.setValueAtTime(p.startHz, now);
    osc.frequency.exponentialRampToValueAtTime(p.endHz, now + p.durationSec);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(p.peakGain, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + p.durationSec);
    osc.start(now);
    osc.stop(now + p.durationSec);
  } catch {
    // Ignore audio failures in restricted or non-browser environments.
  }
}
