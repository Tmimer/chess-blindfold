import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  createRecognizer,
  getVoiceEnginePref,
  subscribeVoiceEngine,
  voiceSupported,
  type RecognitionResult,
  type Recognizer,
  type RecognizerError,
} from '../engine/speechRecognition';

export interface VoiceResultEvent {
  alternatives: string[];
  confidence: number;
  inputMethod: 'voice';
  timeStamp: number;
}

export interface UseVoiceOptions {
  enabled: boolean;
  handsFree: boolean;
  lang: string;
  onResult: (event: VoiceResultEvent) => void;
}

export interface UseVoiceState {
  supported: boolean;
  listening: boolean;
  error: RecognizerError | null;
  lastHeard: string | null;
  start: () => void;
  stop: () => void;
}

const FATAL_ERRORS = new Set<RecognizerError>(['not-allowed', 'unsupported', 'model-missing']);

/**
 * Manage Web Speech recognition lifecycle, hands-free restarts (with backoff on no-speech),
 * stopping on page hide / unmount / not-allowed, and delivering final results stamped with performance.now().
 */
export function useVoice({ enabled, handsFree, lang, onResult }: UseVoiceOptions): UseVoiceState {
  // Rebuild the recogniser when the engine is switched in Settings (browser / offline).
  const enginePref = useSyncExternalStore(subscribeVoiceEngine, getVoiceEnginePref, () => 'auto' as const);
  const supported = useMemo(() => voiceSupported(), [enginePref]);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<RecognizerError | null>(null);
  const [lastHeard, setLastHeard] = useState<string | null>(null);

  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;

  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  const handsFreeRef = useRef(handsFree);
  handsFreeRef.current = handsFree;

  const recognizerRef = useRef<Recognizer | null>(null);
  const wantListeningRef = useRef(false);
  const blockedRef = useRef(false);
  const noSpeechStreakRef = useRef(0);
  const lastErrorRef = useRef<RecognizerError | null>(null);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearRestart = useCallback(() => {
    if (restartTimerRef.current !== null) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  const scheduleRestart = useCallback(() => {
    clearRestart();
    if (!enabledRef.current || !handsFreeRef.current || !wantListeningRef.current || blockedRef.current) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    const isNoSpeech = lastErrorRef.current === 'no-speech';
    const delay = isNoSpeech ? 400 * Math.pow(2, Math.min(noSpeechStreakRef.current, 4)) : 120;
    restartTimerRef.current = setTimeout(() => {
      restartTimerRef.current = null;
      if (!enabledRef.current || !handsFreeRef.current || !wantListeningRef.current || blockedRef.current) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const rec = recognizerRef.current;
      if (rec && !rec.listening) {
        rec.start();
      }
    }, delay);
  }, [clearRestart]);

  useEffect(() => {
    if (!supported) return;
    blockedRef.current = false;
    lastErrorRef.current = null;
    setError(null);
    const rec = createRecognizer({
      continuous: handsFree,
      lang,
      interim: false,
      maxAlternatives: 5,
    });
    if (!rec) return;
    recognizerRef.current = rec;

    const offResult = rec.onResult((r: RecognitionResult) => {
      if (!r.isFinal) return;
      noSpeechStreakRef.current = 0;
      lastErrorRef.current = null;
      setError(null);
      const top = r.alternatives[0]?.trim();
      if (top) setLastHeard(top);
      onResultRef.current({
        alternatives: r.alternatives,
        confidence: r.confidence,
        inputMethod: 'voice',
        timeStamp: typeof performance !== 'undefined' ? performance.now() : Date.now(),
      });
    });

    const offError = rec.onError((err: RecognizerError) => {
      lastErrorRef.current = err;
      setError(err);
      if (err === 'no-speech') {
        noSpeechStreakRef.current += 1;
      } else if (FATAL_ERRORS.has(err)) {
        blockedRef.current = true;
        wantListeningRef.current = false;
        clearRestart();
        rec.stop();
      }
    });

    const offListening = rec.onListening((active: boolean) => {
      setListening(active);
      if (!active && enabledRef.current && handsFreeRef.current && wantListeningRef.current && !blockedRef.current) {
        scheduleRestart();
      }
    });

    return () => {
      clearRestart();
      offResult();
      offError();
      offListening();
      wantListeningRef.current = false;
      rec.stop();
      rec.dispose?.();
      if (recognizerRef.current === rec) recognizerRef.current = null;
      setListening(false);
    };
  }, [supported, enginePref, handsFree, lang, clearRestart, scheduleRestart]);

  useEffect(() => {
    if (!enabled) {
      clearRestart();
      wantListeningRef.current = false;
      recognizerRef.current?.stop();
      setListening(false);
    }
  }, [enabled, clearRestart]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        clearRestart();
        recognizerRef.current?.stop();
      } else if (
        document.visibilityState === 'visible' &&
        enabledRef.current &&
        handsFreeRef.current &&
        wantListeningRef.current &&
        !blockedRef.current
      ) {
        scheduleRestart();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [clearRestart, scheduleRestart]);

  const start = useCallback(() => {
    if (!supported || !enabledRef.current) return;
    clearRestart();
    blockedRef.current = false;
    noSpeechStreakRef.current = 0;
    lastErrorRef.current = null;
    setError(null);
    wantListeningRef.current = true;
    const rec = recognizerRef.current;
    if (rec && !rec.listening) {
      rec.start();
    }
  }, [supported, clearRestart]);

  const stop = useCallback(() => {
    clearRestart();
    wantListeningRef.current = false;
    recognizerRef.current?.stop();
  }, [clearRestart]);

  return { supported, listening, error, lastHeard, start, stop };
}
