import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  activeVoiceEngine,
  getVoiceEnginePref,
  setVoiceEnginePref,
  subscribeVoiceEngine,
  voiceEngines,
} from '../engine/speechRecognition';
import type { VoiceEnginePref } from '../engine/voiceVocabulary';
import {
  VOSK_MODEL_MB,
  getVoskState,
  loadVoskModel,
  removeVoskModel,
  subscribeVosk,
  voskInstalled,
} from '../engine/voskEngine';

const ENGINE_LABELS: Record<VoiceEnginePref, string> = {
  auto: 'Auto',
  browser: 'Browser (online)',
  offline: 'Offline',
};

/** Settings: which recogniser to use, and the one-time offline model download. */
export function OfflineVoicePanel() {
  const pref = useSyncExternalStore(subscribeVoiceEngine, getVoiceEnginePref, () => 'auto' as const);
  const vosk = useSyncExternalStore(subscribeVosk, getVoskState, getVoskState);
  const engines = voiceEngines();
  const active = activeVoiceEngine();
  const installed = voskInstalled();
  const busy = vosk.status === 'downloading' || vosk.status === 'loading';

  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!busy) return;
    const t0 = Date.now();
    setElapsed(0);
    const id = setInterval(() => setElapsed(Math.round((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(id);
  }, [busy]);

  if (!engines.offline && !engines.browser) return null;

  let status: string;
  if (vosk.status === 'downloading') status = `Downloading and unpacking (${VOSK_MODEL_MB} MB)… ${elapsed} s`;
  else if (vosk.status === 'loading') status = `Loading the voice model… ${elapsed} s`;
  else if (vosk.status === 'error') status = vosk.error ?? 'Could not load offline voice.';
  else if (installed || vosk.status === 'ready') status = 'Downloaded. Voice works without internet.';
  else status = `Not downloaded. One-time download of ${VOSK_MODEL_MB} MB, best on Wi-Fi.`;
  const state = busy ? vosk.status : vosk.status === 'error' ? 'error' : installed || vosk.status === 'ready' ? 'ready' : 'absent';

  return (
    <div className="flex flex-col gap-3" data-testid="voice-engine-panel">
      <div className="flex flex-col gap-2">
        <span className="text-sm text-zinc-300">Speech recognition</span>
        <div className="grid grid-cols-3 gap-2">
          {(['auto', 'browser', 'offline'] as const).map((p) => {
            const selected = pref === p;
            const unavailable = (p === 'browser' && !engines.browser) || (p === 'offline' && !engines.offline);
            return (
              <button
                key={p}
                type="button"
                data-testid={`voice-engine-${p}`}
                aria-pressed={selected}
                disabled={unavailable}
                onClick={() => setVoiceEnginePref(p)}
                className={`min-h-12 rounded-xl border px-2 py-2 text-sm font-semibold transition-colors disabled:opacity-40 ${
                  selected
                    ? 'border-sky-500 bg-sky-600 text-white'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-600 hover:text-white'
                }`}
              >
                {ENGINE_LABELS[p]}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-zinc-400" data-testid="voice-engine-active" data-engine={active ?? 'none'}>
          {active === 'offline'
            ? 'Using offline voice: recognised on this device, no internet needed, only the words the app expects.'
            : active === 'browser'
              ? 'Using the browser’s recogniser: it sends audio to an online service and needs internet.'
              : 'No speech recognition in this browser.'}
          {!engines.browser && engines.offline ? ' This browser has no recogniser of its own, so it uses offline voice.' : ''}
        </p>
      </div>

      {engines.offline && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950 p-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-zinc-200">Offline voice</p>
            <p
              className={`text-xs ${vosk.status === 'error' ? 'text-rose-400' : 'text-zinc-400'}`}
              data-testid="voice-offline-status"
              data-state={state}
              aria-live="polite"
            >
              {status}
            </p>
          </div>
          {state === 'ready' ? (
            <button
              type="button"
              data-testid="voice-offline-remove"
              onClick={() => void removeVoskModel()}
              className="min-h-12 shrink-0 rounded-xl border border-zinc-800 bg-zinc-900 px-4 text-sm font-semibold text-zinc-300 hover:border-rose-500/60 hover:text-rose-200"
            >
              Remove
            </button>
          ) : (
            <button
              type="button"
              data-testid="voice-offline-download"
              disabled={busy}
              onClick={() => void loadVoskModel().catch(() => {})}
              className="min-h-12 shrink-0 rounded-xl border border-sky-600 bg-sky-700 px-4 text-sm font-semibold text-white hover:bg-sky-600 disabled:opacity-50"
            >
              {vosk.status === 'error' ? 'Try again' : busy ? 'Working…' : 'Download'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
