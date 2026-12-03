import { afterEach, describe, expect, it } from 'vitest';
import { FakeRecognizer, createRecognizer, recognizerErrorMessage, voiceSupported, type RecognitionResult } from './speechRecognition';

const g = globalThis as { __FAKE_SPEECH__?: boolean; __fakeSpeech?: FakeRecognizer };

afterEach(() => {
  delete g.__FAKE_SPEECH__;
  delete g.__fakeSpeech;
});

describe('speech recognition wrapper', () => {
  it('is unsupported under Node without the fake flag', () => {
    expect(voiceSupported()).toBe(false);
    expect(createRecognizer()).toBeNull();
  });

  it('the fake recogniser is scriptable through the global hook', () => {
    g.__FAKE_SPEECH__ = true;
    expect(voiceSupported()).toBe(true);
    const r = createRecognizer({ continuous: true })!;
    expect(g.__fakeSpeech).toBe(r);
    const results: RecognitionResult[] = [];
    const states: boolean[] = [];
    r.onResult((x) => results.push(x));
    r.onListening((v) => states.push(v));
    g.__fakeSpeech!.say('ignored, not listening');
    r.start();
    g.__fakeSpeech!.say(['knight f3', 'night f3']);
    r.stop();
    expect(results).toEqual([{ alternatives: ['knight f3', 'night f3'], confidence: 0.9, isFinal: true }]);
    expect(states).toEqual([true, false]);
  });

  it('reports errors and stops listening', () => {
    const f = new FakeRecognizer();
    const errs: string[] = [];
    f.onError((e) => errs.push(e));
    f.start();
    f.fail('no-speech');
    expect(errs).toEqual(['no-speech']);
    expect(f.listening).toBe(false);
    expect(recognizerErrorMessage('network')).toMatch(/internet/);
  });
});
