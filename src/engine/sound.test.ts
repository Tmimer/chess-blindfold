import { describe, expect, it } from 'vitest';
import { playFeedbackTone, toneParams } from './sound';

describe('toneParams', () => {
  it('returns expected parameters for correct vs. miss feedback', () => {
    const ok = toneParams(true);
    const miss = toneParams(false);

    expect(ok).toEqual({
      type: 'sine',
      startHz: 660,
      endHz: 880,
      durationSec: 0.09,
      peakGain: 0.08,
    });
    expect(miss).toEqual({
      type: 'triangle',
      startHz: 220,
      endHz: 165,
      durationSec: 0.15,
      peakGain: 0.1,
    });

    // Higher pitch and shorter duration on correct; lower pitch on miss
    expect(ok.startHz).toBeGreaterThan(miss.startHz);
    expect(ok.endHz).toBeGreaterThan(ok.startHz);
    expect(ok.durationSec).toBeLessThan(miss.durationSec);
    expect(miss.endHz).toBeLessThan(miss.startHz);
  });
});

describe('playFeedbackTone', () => {
  it('does not throw in Node when window/AudioContext is absent', () => {
    expect(() => playFeedbackTone(true)).not.toThrow();
    expect(() => playFeedbackTone(false)).not.toThrow();
  });
});
