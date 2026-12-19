import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  activeVoiceEngine,
  createRecognizer,
  getVoiceEnginePref,
  subscribeVoiceEngine,
  voiceSupported,
  type RecognitionResult,
  type Recognizer,
  type RecognizerError,
} from '../engine/speechRecognition';
import { isFatalVoiceError, isVoiceDown, restartDelayMs } from '../engine/voicePolicy';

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

/** Listening this long without an error means a dropped connection is back. */
const RECOVERED_MS = 3000;

/** No connection, and the engine in use needs one (offline voice runs on the device). */
const isOffline = () =>
  typeof navigator !== 'undefined' && navigator.onLine === false && activeVoiceEngine() !== 'offline';

/**
 * Manage Web Speech recognition lifecycle, hands-free restarts (timing rules: voicePolicy.ts),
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
  /** Consecutive errors of the same kind (lastErrorRef), for the back-off. */
  const streakRef = useRef(0);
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
    // Offline: the 'online' event restarts us. Retrying can only fail.
    if (lastErrorRef.current === 'network' && isOffline()) return;
    const delay = restartDelayMs(lastErrorRef.current, streakRef.current);
    if (delay === null) return;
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
    streakRef.current = 0;
    const rec = createRecognizer({
      continuous: handsFree,
      lang,
      interim: false,
      maxAlternatives: 5,
    });
    if (!rec) return;
    recognizerRef.current = rec;

    let recoveredTimer: ReturnType<typeof setTimeout> | null = null;
    const clearRecovered = () => {
      if (recoveredTimer !== null) clearTimeout(recoveredTimer);
      recoveredTimer = null;
    };

    const offResult = rec.onResult((r: RecognitionResult) => {
      if (!r.isFinal) return;
      // Chrome still delivers what it was working on after stop(). Hands-free closes the mic to
      // speak the next prompt, so a late result would answer a question not asked yet.
      if (handsFree && !wantListeningRef.current) return;
      streakRef.current = 0;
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
      clearRecovered();
      streakRef.current = lastErrorRef.current === err ? streakRef.current + 1 : 1;
      lastErrorRef.current = err;
      setError(err);
      if (isFatalVoiceError(err)) {
        blockedRef.current = true;
        wantListeningRef.current = false;
        clearRestart();
        rec.stop();
      } else if (!rec.listening) {
        // It never got as far as listening (offline voice failing to load, Chrome refusing to
        // start), so no "stopped" event will follow to trigger the retry.
        scheduleRestart();
      }
    });

    const offListening = rec.onListening((active: boolean) => {
      setListening(active);
      clearRecovered();
      if (active && isVoiceDown(lastErrorRef.current)) {
        recoveredTimer = setTimeout(() => {
          lastErrorRef.current = null;
          streakRef.current = 0;
          setError(null);
        }, RECOVERED_MS);
      }
      if (!active && enabledRef.current && handsFreeRef.current && wantListeningRef.current && !blockedRef.current) {
        scheduleRestart();
      }
    });

    return () => {
      clearRestart();
      clearRecovered();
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
      } else {
        scheduleRestart();
      }
    };
    const onOnline = () => {
      streakRef.current = 0;
      scheduleRestart();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
    };
  }, [clearRestart, scheduleRestart]);

  const start = useCallback(() => {
    if (!supported || !enabledRef.current) return;
    clearRestart();
    blockedRef.current = false;
    wantListeningRef.current = true;
    if (isOffline()) {
      // Say why, and (hands-free) wait for the connection.
      lastErrorRef.current = 'network';
      setError('network');
      return;
    }
    // Trying again is not news about the connection: a 'network' error (and its back-off) stays
    // until listening works again (onListening). Everything else starts fresh.
    if (lastErrorRef.current !== 'network') {
      streakRef.current = 0;
      lastErrorRef.current = null;
      setError(null);
    }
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
