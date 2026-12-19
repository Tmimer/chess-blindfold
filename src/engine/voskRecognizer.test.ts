import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RecognizerError } from './recognizerBase';

const voskMocks = vi.hoisted(() => ({
  getVoskState: vi.fn(() => ({ status: 'ready', error: null })),
  loadVoskModel: vi.fn(),
  voskInstalled: vi.fn(() => true),
}));

vi.mock('./voskEngine', () => ({
  getVoskState: voskMocks.getVoskState,
  loadVoskModel: voskMocks.loadVoskModel,
  voskInstalled: voskMocks.voskInstalled,
}));

import { VoskRecognizer } from './voskRecognizer';

interface MockKaldi {
  setWords: ReturnType<typeof vi.fn>;
  on: ReturnType<typeof vi.fn>;
  acceptWaveform: ReturnType<typeof vi.fn>;
  retrieveFinalResult: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
  emit: (event: string, msg: unknown) => void;
}

function makeKaldi(): MockKaldi {
  const handlers = new Map<string, Array<(msg: unknown) => void>>();
  return {
    setWords: vi.fn(),
    on: vi.fn((ev: string, fn: (msg: unknown) => void) => {
      const list = handlers.get(ev) ?? [];
      list.push(fn);
      handlers.set(ev, list);
    }),
    acceptWaveform: vi.fn(),
    retrieveFinalResult: vi.fn(),
    remove: vi.fn(),
    emit(ev, msg) {
      for (const fn of handlers.get(ev) ?? []) fn(msg);
    },
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('VoskRecognizer (R37.0)', () => {
  let trackStop: ReturnType<typeof vi.fn>;
  let getUserMedia: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    trackStop = vi.fn();
    getUserMedia = vi.fn(async () => ({
      getTracks: () => [{ stop: trackStop }],
    }));
    vi.stubGlobal('navigator', {
      mediaDevices: { getUserMedia },
    });
    vi.stubGlobal(
      'AudioContext',
      class {
        state = 'running';
        sampleRate = 16000;
        destination = {};
        resume = vi.fn(async () => {});
        createMediaStreamSource = vi.fn(() => ({ connect: vi.fn(), disconnect: vi.fn() }));
        createScriptProcessor = vi.fn(() => ({ connect: vi.fn(), disconnect: vi.fn(), onaudioprocess: null }));
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('R37.0: a failure during audio/decoder setup stops mic tracks, emits "other", and does not leave starting stuck', async () => {
    const kaldi = makeKaldi();
    let calls = 0;
    voskMocks.loadVoskModel.mockResolvedValue({
      KaldiRecognizer: class {
        constructor() {
          calls++;
          if (calls === 1) throw new Error('decoder init failed');
          return kaldi;
        }
      },
    });

    const rec = new VoskRecognizer();
    const errors: RecognizerError[] = [];
    rec.onError((e) => errors.push(e));

    rec.start();
    await flush();

    expect(trackStop).toHaveBeenCalledTimes(1);
    expect(errors).toEqual(['other']);
    expect(rec.listening).toBe(false);

    // Second start() must not be stuck in `starting === true`.
    rec.start();
    await flush();
    expect(rec.listening).toBe(true);
    rec.dispose();
  });

  it('R37.0: dispose() mid-phrase removes the decoder immediately without retrieveFinalResult', async () => {
    const kaldi = makeKaldi();
    voskMocks.loadVoskModel.mockResolvedValue({
      KaldiRecognizer: class {
        constructor() {
          return kaldi;
        }
      },
    });

    const rec = new VoskRecognizer();
    rec.start();
    await flush();
    expect(rec.listening).toBe(true);

    kaldi.emit('partialresult', { event: 'partialresult', result: { partial: 'e four' } });
    rec.dispose();

    expect(kaldi.remove).toHaveBeenCalledTimes(1);
    expect(kaldi.retrieveFinalResult).not.toHaveBeenCalled();
  });

  it('R37.0: stop() while awaiting getUserMedia stops the mic track and does not enter listening', async () => {
    const kaldi = makeKaldi();
    voskMocks.loadVoskModel.mockResolvedValue({
      KaldiRecognizer: class {
        constructor() {
          return kaldi;
        }
      },
    });
    let resolveMic!: (stream: { getTracks: () => Array<{ stop: ReturnType<typeof vi.fn> }> }) => void;
    getUserMedia.mockImplementationOnce(
      () =>
        new Promise((r) => {
          resolveMic = r;
        }),
    );

    const rec = new VoskRecognizer();
    rec.start();
    await flush();
    rec.stop();
    resolveMic({ getTracks: () => [{ stop: trackStop }] });
    await flush();

    expect(trackStop).toHaveBeenCalledTimes(1);
    expect(rec.listening).toBe(false);
  });

  it('R37.0: kaldi error while awaitingFinal removes the decoder', async () => {
    const kaldi = makeKaldi();
    voskMocks.loadVoskModel.mockResolvedValue({
      KaldiRecognizer: class {
        constructor() {
          return kaldi;
        }
      },
    });

    const rec = new VoskRecognizer();
    rec.start();
    await flush();

    kaldi.emit('partialresult', { event: 'partialresult', result: { partial: 'e four' } });
    rec.stop();
    expect(kaldi.retrieveFinalResult).toHaveBeenCalledTimes(1);
    expect(kaldi.remove).not.toHaveBeenCalled();

    kaldi.emit('error', { event: 'error', error: 'worker fail' });
    expect(kaldi.remove).toHaveBeenCalledTimes(1);
  });
});
