// Shared recogniser types and listener plumbing, used by the Web Speech wrapper
// (speechRecognition.ts) and the offline Vosk recogniser (voskRecognizer.ts).

export type RecognizerError =
  | 'not-allowed'
  | 'no-speech'
  | 'network'
  | 'audio-capture'
  | 'aborted'
  | 'unsupported'
  /** Offline voice was chosen but its model is not downloaded yet. */
  | 'model-missing'
  | 'other';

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
  /** Free what the recogniser holds (the offline one keeps a decoder in its worker). Optional. */
  dispose?(): void;
}

export class Emitter<T> {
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
export abstract class BaseRecognizer implements Recognizer {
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
