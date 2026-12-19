// Speech recognition: the browser's own (Web Speech API) or the offline Vosk recogniser.
// Chrome's recogniser is server-side, so it needs a network connection; Firefox has none at all.
// The offline one (voskRecognizer.ts) runs on the device after a one-time model download.
// Which one is used: the 'voiceEngine' choice in Settings (stored per browser in localStorage),
// see resolveVoiceEngine(). createRecognizer() returns null when neither is available.
//
// Tests and e2e: set `globalThis.__FAKE_SPEECH__ = true` before the app loads (Playwright
// `addInitScript`) to get a FakeRecognizer, then drive it with
// `window.__fakeSpeech.say('knight f3')`, `.fail('no-speech')` or `.end()`.

import { BaseRecognizer, type Recognizer, type RecognizerError, type RecognizerOptions } from './recognizerBase';
import { VOICE_ENGINE_KEY, parseVoiceEnginePref, resolveVoiceEngine, type VoiceEngine, type VoiceEnginePref } from './voiceVocabulary';
import { offlineVoiceCapable } from './voskEngine';
import { VoskRecognizer } from './voskRecognizer';

export type { RecognitionResult, Recognizer, RecognizerError, RecognizerOptions } from './recognizerBase';

// Minimal shape of the Web Speech API we use (not in every TS DOM lib).
interface SRAlternative {
  transcript: string;
  confidence: number;
}
interface SRResult {
  isFinal: boolean;
  length: number;
  [i: number]: SRAlternative;
}
interface SREvent {
  resultIndex: number;
  results: { length: number; [i: number]: SRResult };
}
interface SRInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  onresult: ((e: SREvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onstart: (() => void) | null;
  onend: (() => void) | null;
}
type SRConstructor = new () => SRInstance;

function nativeConstructor(): SRConstructor | null {
  const g = globalThis as unknown as { SpeechRecognition?: SRConstructor; webkitSpeechRecognition?: SRConstructor };
  return g.SpeechRecognition ?? g.webkitSpeechRecognition ?? null;
}

const KNOWN_ERRORS: readonly RecognizerError[] = ['not-allowed', 'no-speech', 'network', 'audio-capture', 'aborted'];

class BrowserRecognizer extends BaseRecognizer {
  private sr: SRInstance;
  /** start() was refused because Chrome was still stopping: start again once it has ended. */
  private startAgain = false;
  private stopping = false;
  constructor(Ctor: SRConstructor, opts: RecognizerOptions) {
    super();
    this.sr = new Ctor();
    this.sr.lang = opts.lang ?? 'en-US';
    this.sr.continuous = opts.continuous ?? false;
    this.sr.interimResults = opts.interim ?? false;
    this.sr.maxAlternatives = opts.maxAlternatives ?? 5;
    this.sr.onstart = () => this.setListening(true);
    this.sr.onend = () => {
      this.setListening(false);
      if (!this.startAgain) return;
      this.startAgain = false;
      this.start();
    };
    this.sr.onerror = (e) => {
      const code = e.error === 'service-not-allowed' ? 'not-allowed' : (e.error as RecognizerError);
      this.errors.emit(KNOWN_ERRORS.includes(code) ? code : 'other');
    };
    this.sr.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i]!;
        const alternatives: string[] = [];
        for (let k = 0; k < res.length; k++) alternatives.push(res[k]!.transcript.trim());
        this.results.emit({ alternatives, confidence: res[0]?.confidence ?? 0, isFinal: res.isFinal });
      }
    };
  }
  start() {
    if (this._listening) return;
    try {
      this.sr.start();
      this.stopping = false;
    } catch {
      // Throws while starting or stopping. Starting: onstart follows. Stopping: only onend does.
      this.startAgain = this.stopping;
    }
  }
  stop() {
    this.stopping = true;
    this.startAgain = false;
    this.sr.stop();
  }
}

/** Scriptable recogniser for unit tests and Playwright. */
export class FakeRecognizer extends BaseRecognizer {
  start() {
    this.setListening(true);
  }
  stop() {
    this.setListening(false);
  }
  /** Deliver a final result (alternatives best first). Ignored unless listening. */
  say(text: string | string[], confidence = 0.9) {
    if (!this._listening) return;
    this.results.emit({ alternatives: Array.isArray(text) ? text : [text], confidence, isFinal: true });
  }
  fail(code: RecognizerError) {
    this.errors.emit(code);
    this.setListening(false);
  }
  end() {
    this.setListening(false);
  }
}

function fakeEnabled(): boolean {
  return (globalThis as { __FAKE_SPEECH__?: boolean }).__FAKE_SPEECH__ === true;
}

/** The engine choice saved in this browser ('auto' when none). */
export function getVoiceEnginePref(): VoiceEnginePref {
  try {
    return parseVoiceEnginePref(globalThis.localStorage?.getItem(VOICE_ENGINE_KEY));
  } catch {
    return 'auto';
  }
}

const engineListeners = new Set<() => void>();

export function setVoiceEnginePref(pref: VoiceEnginePref) {
  try {
    if (pref === 'auto') localStorage.removeItem(VOICE_ENGINE_KEY);
    else localStorage.setItem(VOICE_ENGINE_KEY, pref);
  } catch {
    // private mode: nothing is stored
  }
  for (const l of [...engineListeners]) l();
}

/** Called after setVoiceEnginePref(), so open pages rebuild their recogniser. */
export function subscribeVoiceEngine(listener: () => void): () => void {
  engineListeners.add(listener);
  return () => engineListeners.delete(listener);
}

/** What this browser offers: its own recogniser, the offline one, or both. */
export function voiceEngines(): { browser: boolean; offline: boolean } {
  return { browser: nativeConstructor() !== null, offline: offlineVoiceCapable() };
}

/** The engine createRecognizer() would use now, or null. */
export function activeVoiceEngine(): VoiceEngine | null {
  return resolveVoiceEngine(getVoiceEnginePref(), voiceEngines());
}

export function voiceSupported(): boolean {
  return fakeEnabled() || activeVoiceEngine() !== null;
}

/** A new recogniser, or null when the browser has no way to recognise speech. */
export function createRecognizer(opts: RecognizerOptions = {}): Recognizer | null {
  if (fakeEnabled()) {
    const fake = new FakeRecognizer();
    (globalThis as { __fakeSpeech?: FakeRecognizer }).__fakeSpeech = fake;
    return fake;
  }
  const engine = activeVoiceEngine();
  if (engine === 'offline') return new VoskRecognizer(opts);
  const Ctor = nativeConstructor();
  return engine === 'browser' && Ctor ? new BrowserRecognizer(Ctor, opts) : null;
}

/** Human message for an error code (shown in the voice status line). */
export function recognizerErrorMessage(e: RecognizerError): string {
  switch (e) {
    case 'not-allowed':
      return 'Microphone blocked. Allow it in the browser settings for this site.';
    case 'no-speech':
      return 'Didn’t hear anything.';
    case 'network':
      return 'No internet: this browser recognises speech online. Offline voice (Settings) works without it.';
    case 'audio-capture':
      return 'No microphone found.';
    case 'unsupported':
      return 'This browser cannot recognise speech.';
    case 'model-missing':
      return 'Offline voice is not downloaded yet. Get it in Settings, under Voice.';
    case 'aborted':
      return 'Stopped.';
    default:
      return 'Voice error. Try again.';
  }
}
