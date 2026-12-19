// Web Speech API wrapper. Chrome's recogniser is server-side, so voice input needs a
// network connection (everything else in the app works offline). Feature-detected:
// createRecognizer() returns null where unsupported (e.g. Firefox).
//
// Tests and e2e: set `globalThis.__FAKE_SPEECH__ = true` before the app loads (Playwright
// `addInitScript`) to get a FakeRecognizer, then drive it with
// `window.__fakeSpeech.say('knight f3')`, `.fail('no-speech')` or `.end()`.

export type RecognizerError = 'not-allowed' | 'no-speech' | 'network' | 'audio-capture' | 'aborted' | 'unsupported' | 'other';

export interface RecognitionResult {
  /** Transcripts, best first. */
  alternatives: string[];
  /** The recogniser's confidence in alternatives[0], 0..1 (0 when unknown). */
  confidence: number;
  /** false for interim (partial) results. */
  isFinal: boolean;
}

export interface RecognizerOptions {
  /** BCP-47 language. Default 'en-US'. */
  lang?: string;
  /** Keep listening across phrases (hands-free mode). Default false. */
  continuous?: boolean;
  /** Emit partial results while speaking. Default false. */
  interim?: boolean;
  /** How many alternatives to ask for. Default 5. */
  maxAlternatives?: number;
}

export interface Recognizer {
  start(): void;
  stop(): void;
  readonly listening: boolean;
  onResult(listener: (r: RecognitionResult) => void): () => void;
  onError(listener: (e: RecognizerError) => void): () => void;
  /** Fires on start (true) and when the recogniser ends (false), including after stop(). */
  onListening(listener: (listening: boolean) => void): () => void;
}

class Emitter<T> {
  private ls = new Set<(v: T) => void>();
  on(l: (v: T) => void) {
    this.ls.add(l);
    return () => this.ls.delete(l);
  }
  emit(v: T) {
    for (const l of [...this.ls]) l(v);
  }
}

/** Base with the listener plumbing; the browser and fake recognisers extend it. */
abstract class BaseRecognizer implements Recognizer {
  protected results = new Emitter<RecognitionResult>();
  protected errors = new Emitter<RecognizerError>();
  protected states = new Emitter<boolean>();
  protected _listening = false;
  get listening() {
    return this._listening;
  }
  protected setListening(v: boolean) {
    if (this._listening === v) return;
    this._listening = v;
    this.states.emit(v);
  }
  onResult(l: (r: RecognitionResult) => void) {
    return this.results.on(l);
  }
  onError(l: (e: RecognizerError) => void) {
    return this.errors.on(l);
  }
  onListening(l: (v: boolean) => void) {
    return this.states.on(l);
  }
  abstract start(): void;
  abstract stop(): void;
}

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

export function voiceSupported(): boolean {
  return fakeEnabled() || nativeConstructor() !== null;
}

/** A new recogniser, or null when the browser has no speech recognition. */
export function createRecognizer(opts: RecognizerOptions = {}): Recognizer | null {
  if (fakeEnabled()) {
    const fake = new FakeRecognizer();
    (globalThis as { __fakeSpeech?: FakeRecognizer }).__fakeSpeech = fake;
    return fake;
  }
  const Ctor = nativeConstructor();
  return Ctor ? new BrowserRecognizer(Ctor, opts) : null;
}

/** Human message for an error code (shown in the voice status line). */
export function recognizerErrorMessage(e: RecognizerError): string {
  switch (e) {
    case 'not-allowed':
      return 'Microphone blocked. Allow it in the browser settings for this site.';
    case 'no-speech':
      return 'Didn’t hear anything.';
    case 'network':
      return 'Voice needs an internet connection (Chrome recognises speech online).';
    case 'audio-capture':
      return 'No microphone found.';
    case 'unsupported':
      return 'This browser has no speech recognition. Try Chrome.';
    case 'aborted':
      return 'Stopped.';
    default:
      return 'Voice error. Try again.';
  }
}
