import { useEffect, useState, useSyncExternalStore } from 'react';
import { activeVoiceEngine, recognizerErrorMessage, subscribeVoiceEngine, type RecognizerError } from '../engine/speechRecognition';
import { isVoiceDown } from '../engine/voicePolicy';
import { useHotkeys } from '../hooks/useHotkeys';

export interface VoiceBarProps {
  supported: boolean;
  listening: boolean;
  error: RecognizerError | null;
  heard?: string | null;
  confirm?: string | null;
  hint?: string | null;
  enabled?: boolean;
  /** Say so when the browser has no speech recognition (otherwise the bar is simply absent). */
  showUnsupportedHint?: boolean;
  onStart: () => void;
  onStop: () => void;
}

export function VoiceBar({
  supported,
  listening: micOpen,
  error,
  heard,
  confirm,
  hint,
  enabled = true,
  showUnsupportedHint = false,
  onStart,
  onStop,
}: VoiceBarProps) {
  // Between retries the recogniser opens for a moment without hearing anything; "Listening"
  // beside "needs an internet connection" was a contradiction.
  const listening = micOpen && !isVoiceDown(error);
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const engine = useSyncExternalStore(subscribeVoiceEngine, activeVoiceEngine, () => null);
  /** The browser's recogniser needs the network; offline voice does not. */
  const reachable = online || engine === 'offline';

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sync = () => setOnline(navigator.onLine);
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
  }, []);

  useHotkeys(
    {
      m: () => {
        if (listening) onStop();
        else onStart();
      },
    },
    supported && enabled && (reachable || listening),
  );

  if (!supported) {
    if (!showUnsupportedHint) return null;
    return (
      <p className="text-xs text-zinc-500" data-testid="voice-unsupported">
        Voice not supported in this browser
      </p>
    );
  }

  const errorText = error ? recognizerErrorMessage(error) : null;

  return (
    <div
      className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/70 px-3 py-2 text-xs"
      data-testid="voice-bar"
    >
      <button
        type="button"
        onClick={listening ? onStop : onStart}
        disabled={!enabled || (!reachable && !listening)}
        aria-pressed={listening}
        aria-label={listening ? 'Stop microphone' : 'Start microphone'}
        data-testid="voice-mic-btn"
        className={`inline-flex min-h-12 min-w-12 shrink-0 items-center gap-2 rounded-lg border px-3 py-1 font-medium transition-colors disabled:opacity-40 ${
          listening
            ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-300'
            : 'border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
        }`}
      >
        <span
          aria-hidden="true"
          className={`h-2 w-2 rounded-full ${listening ? 'animate-pulse bg-emerald-400' : 'bg-zinc-500'}`}
        />
        <span>{listening ? 'Listening…' : 'Voice (M)'}</span>
      </button>

      {!reachable && (
        <span className="text-amber-400" data-testid="voice-offline">
          Voice needs internet
        </span>
      )}

      {heard && (
        <span className="min-w-0 truncate text-zinc-300" data-testid="voice-heard">
          Heard: {heard}
        </span>
      )}

      {confirm && (
        <span className="min-w-0 font-medium text-amber-300" data-testid="voice-confirm">
          {confirm}
        </span>
      )}

      {errorText && (
        <span className="min-w-0 text-rose-400" role="status" data-testid="voice-error">
          {errorText}
        </span>
      )}

      {hint && !confirm && !errorText && <span className="min-w-0 text-zinc-500">{hint}</span>}
    </div>
  );
}
