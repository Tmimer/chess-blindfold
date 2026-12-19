// Offline recogniser: microphone -> Web Audio -> Vosk worker, limited to the app's vocabulary.
// Behaves like the Web Speech wrapper: one phrase per start() unless continuous, final results
// only, 'no-speech' after a quiet spell, and stop() still delivers what was already said.

import type { KaldiRecognizer, Model } from 'vosk-browser';
import { BaseRecognizer, type RecognizerError, type RecognizerOptions } from './recognizerBase';
import { voskGrammar, voskTranscript, type VoskResultBody } from './voiceVocabulary';
import { getVoskState, loadVoskModel, voskInstalled } from './voskEngine';

/** Like Chrome: give up on a single-phrase listen when nothing is said for this long. */
const NO_SPEECH_MS = 8000;

let sharedContext: AudioContext | null = null;
function audioContext(): AudioContext {
  if (!sharedContext || sharedContext.state === 'closed') {
    const Ctor =
      globalThis.AudioContext ?? (globalThis as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    sharedContext = new Ctor();
  }
  return sharedContext;
}

function micError(err: unknown): RecognizerError {
  const name = (err as { name?: string } | null)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'not-allowed';
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'NotReadableError') return 'audio-capture';
  return 'other';
}

/** One start()..stop() span, with its own decoder so late results can't leak into the next. */
interface Session {
  kaldi: KaldiRecognizer;
  stream: MediaStream;
  source: MediaStreamAudioSourceNode;
  node: ScriptProcessorNode;
  heard: boolean;
  /** stop() asked the decoder for what it had; deliver that one result. */
  awaitingFinal: boolean;
  ended: boolean;
  timer: ReturnType<typeof setTimeout> | null;
}

export class VoskRecognizer extends BaseRecognizer {
  private continuous: boolean;
  private session: Session | null = null;
  /** Bumped by stop(): a start() still waiting on the model or the mic then backs out. */
  private generation = 0;
  private starting = false;

  constructor(opts: RecognizerOptions = {}) {
    super();
    this.continuous = opts.continuous ?? false;
    // Warm the model in the background so the first tap answers quickly.
    if (voskInstalled() && getVoskState().status !== 'ready') loadVoskModel().catch(() => {});
  }

  start() {
    if (this._listening || this.starting) return;
    const status = getVoskState().status;
    // Not downloaded, and not being downloaded right now (Settings): nothing to listen with.
    if (!voskInstalled() && status !== 'ready' && status !== 'downloading') {
      this.errors.emit('model-missing');
      return;
    }
    this.starting = true;
    const gen = ++this.generation;
    void this.open(gen);
  }

  private async open(gen: number) {
    // A stop() (or a newer start) while we wait makes this call stale: it must not touch state.
    const current = () => gen === this.generation;
    let model: Model;
    let stream: MediaStream;
    try {
      model = await loadVoskModel();
    } catch {
      if (current()) {
        this.starting = false;
        this.errors.emit('other');
      }
      return;
    }
    if (!current()) return;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
      });
    } catch (err) {
      if (current()) {
        this.starting = false;
        this.errors.emit(micError(err));
      }
      return;
    }
    if (!current()) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    let ctx: AudioContext;
    let kaldi: KaldiRecognizer | null = null;
    let source: MediaStreamAudioSourceNode | null = null;
    let node: ScriptProcessorNode | null = null;
    try {
      ctx = audioContext();
      try {
        await ctx.resume();
      } catch {
        // a suspended context only delays audio
      }
      if (!current()) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      kaldi = new model.KaldiRecognizer(ctx.sampleRate, voskGrammar());
      kaldi.setWords(true);
      source = ctx.createMediaStreamSource(stream);
      // ScriptProcessorNode is deprecated but works everywhere without a separate worklet file.
      node = ctx.createScriptProcessor(4096, 1, 1);
      const s: Session = { kaldi, stream, source, node, heard: false, awaitingFinal: false, ended: false, timer: null };
      kaldi.on('partialresult', (msg) => {
        if (s.ended || msg.event !== 'partialresult') return;
        if (msg.result.partial.split(/\s+/).some((w) => w && w !== '[unk]')) {
          s.heard = true;
          if (s.timer !== null) {
            clearTimeout(s.timer);
            s.timer = null;
          }
        }
      });
      kaldi.on('result', (msg) => {
        if (msg.event !== 'result') return;
        this.handleResult(s, msg.result as VoskResultBody);
      });
      kaldi.on('error', () => {
        if (s.ended) {
          if (s.awaitingFinal) {
            s.awaitingFinal = false;
            s.kaldi.remove();
          }
          return;
        }
        this.errors.emit('other');
        this.stop();
      });
      node.onaudioprocess = (e) => {
        if (!s.ended) kaldi!.acceptWaveform(e.inputBuffer);
      };
      source.connect(node);
      node.connect(ctx.destination);
      this.session = s;
      this.starting = false;
      if (!this.continuous) {
        s.timer = setTimeout(() => {
          s.timer = null;
          if (this.session === s && !s.heard) {
            this.errors.emit('no-speech');
            this.stop();
          }
        }, NO_SPEECH_MS);
      }
      this.setListening(true);
    } catch {
      source?.disconnect();
      node?.disconnect();
      kaldi?.remove();
      stream.getTracks().forEach((t) => t.stop());
      if (current()) {
        this.starting = false;
        this.errors.emit('other');
      }
    }
  }

  private handleResult(s: Session, body: VoskResultBody) {
    const heard = voskTranscript(body);
    if (s.ended) {
      if (!s.awaitingFinal) return;
      s.awaitingFinal = false;
      s.kaldi.remove();
      if (heard) this.emitHeard(heard);
      return;
    }
    if (!heard) return;
    s.heard = false;
    this.emitHeard(heard);
    if (!this.continuous) this.stop();
  }

  private emitHeard(h: { text: string; confidence: number }) {
    this.results.emit({ alternatives: [h.text], confidence: h.confidence, isFinal: true });
  }

  private stopSession(discard: boolean) {
    this.generation++;
    this.starting = false;
    const s = this.session;
    this.session = null;
    if (s) {
      s.ended = true;
      if (s.timer !== null) clearTimeout(s.timer);
      s.node.onaudioprocess = null;
      s.source.disconnect();
      s.node.disconnect();
      s.stream.getTracks().forEach((t) => t.stop());
      if (!discard && s.heard) {
        // Mid-phrase: ask for what was said so far; handleResult delivers it, then frees the decoder.
        s.awaitingFinal = true;
        s.kaldi.retrieveFinalResult();
      } else {
        s.awaitingFinal = false;
        s.kaldi.remove();
      }
    }
    this.setListening(false);
  }

  stop() {
    this.stopSession(false);
  }

  dispose() {
    this.stopSession(true);
  }
}
