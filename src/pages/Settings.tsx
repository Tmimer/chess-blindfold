import { useCallback } from 'react';
import { OfflineVoicePanel } from '../components/OfflineVoicePanel';
import { VoiceBar } from '../components/VoiceBar';
import { saveSettings } from '../db/db';
import { orientationStatus } from '../engine/adaptive';
import { HISTORY_WINDOW } from '../engine/drill';
import { canSpeak } from '../engine/speech';
import { useRecentAttempts, useSettings } from '../hooks/useAttempts';
import { useVoice } from '../hooks/useVoice';

const fmtPct = (x: number | null) => (x === null ? '–' : `${Math.round(x * 100)}%`);
const fmtGap = (x: number | null) => (x === null ? '–' : `${x > 0 ? '+' : ''}${Math.round(x)} ms`);

export function Settings() {
  const settings = useSettings();
  const h = useRecentAttempts('coordinate_lock', HISTORY_WINDOW);
  const status = h ? orientationStatus(h, settings.forceBlackRatio, settings.coordinateParityUnlocked) : null;

  const isAuto = settings.forceBlackRatio === 'auto';
  const pct =
    typeof settings.forceBlackRatio === 'number'
      ? Math.min(100, Math.max(0, Math.round((settings.forceBlackRatio * 100) / 5) * 5))
      : 70;
  const reps = Math.min(100, Math.max(10, settings.sessionLengthReps));
  const sec = Math.min(3.0, Math.max(0.8, (settings.ghostMsPerPly ?? 1500) / 1000));
  const blindElo = Math.min(2400, Math.max(1320, Math.round((settings.blindElo ?? 1500) / 20) * 20));
  const blindColor = settings.blindColor ?? 'random';
  const replayAuditMode = settings.replayAuditMode ?? 'weakest';
  const handsFree = settings.voiceHandsFree ?? false;
  const voiceLang = settings.voiceLang ?? 'en-US';
  const keepAwake = settings.keepAwake ?? true;
  const speechAvailable = canSpeak();

  const onVoiceTestResult = useCallback(() => {}, []);
  const voice = useVoice({
    enabled: true,
    handsFree: false,
    lang: voiceLang,
    onResult: onVoiceTestResult,
  });

  return (
    <section className="flex flex-col gap-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="text-sm text-zinc-400">Orientation balance, session length, and audio feedback.</p>
      </header>

      <div className="flex flex-col gap-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-500">Orientation</h2>
          <p className="mt-1 text-sm text-zinc-400">
            Control how often Coordinate Lock and Name the Square prompt from Black&apos;s side.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            data-testid="orientation-auto"
            aria-pressed={isAuto}
            onClick={() => void saveSettings({ forceBlackRatio: 'auto' })}
            className={`min-h-12 rounded-xl border px-3 py-2 text-sm font-semibold transition-colors ${
              isAuto
                ? 'border-sky-500 bg-sky-600 text-white'
                : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-600 hover:text-white'
            }`}
          >
            Auto
          </button>
          <button
            type="button"
            data-testid="orientation-fixed"
            aria-pressed={!isAuto}
            onClick={() => {
              if (isAuto) {
                const snapped = (Math.round(((status?.blackRatio ?? 0.7) * 100) / 5) * 5) / 100;
                void saveSettings({ forceBlackRatio: snapped });
              }
            }}
            className={`min-h-12 rounded-xl border px-3 py-2 text-sm font-semibold transition-colors ${
              !isAuto
                ? 'border-sky-500 bg-sky-600 text-white'
                : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-600 hover:text-white'
            }`}
          >
            Fixed
          </button>
        </div>

        {typeof settings.forceBlackRatio === 'number' && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2 text-sm">
              <label htmlFor="black-ratio-slider" className="text-zinc-300">
                Black orientation ratio
              </label>
              <span className="font-semibold tabular-nums text-white" data-testid="black-ratio-value">
                {pct}% Black
              </span>
            </div>
            <input
              id="black-ratio-slider"
              type="range"
              min={0}
              max={100}
              step={5}
              value={pct}
              data-testid="black-ratio-slider"
              onChange={(e) => void saveSettings({ forceBlackRatio: Number(e.target.value) / 100 })}
              className="h-12 w-full cursor-pointer accent-sky-500"
            />
          </div>
        )}

        <div
          className="flex flex-col gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-sm"
          data-testid="settings-parity-status"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-zinc-400">Coordinate parity</span>
            <span
              className={`font-semibold ${
                settings.coordinateParityUnlocked ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              {settings.coordinateParityUnlocked ? 'Unlocked (50/50 in Auto)' : 'Locked (70% Black in Auto)'}
            </span>
          </div>
          {status ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-400">
              <span>
                White: <strong className="text-zinc-200">{fmtPct(status.white.accuracy)}</strong> ({status.white.n})
              </span>
              <span>
                Black: <strong className="text-zinc-200">{fmtPct(status.black.accuracy)}</strong> ({status.black.n})
              </span>
              <span>
                Gap: <strong className="tabular-nums text-zinc-200">{fmtGap(status.gapMs)}</strong>
              </span>
            </div>
          ) : (
            <div className="text-xs text-zinc-500">Loading Coordinate Lock stats…</div>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-500">Session length</h2>
            <p className="mt-1 text-sm text-zinc-400">Reps per single-drill session.</p>
          </div>
          <span className="shrink-0 text-sm font-semibold tabular-nums text-white" data-testid="session-length-value">
            {reps} reps
          </span>
        </div>
        <input
          type="range"
          min={10}
          max={100}
          step={5}
          value={reps}
          aria-label="Session length in reps"
          data-testid="session-length-slider"
          onChange={(e) => void saveSettings({ sessionLengthReps: Number(e.target.value) })}
          className="h-12 w-full cursor-pointer accent-sky-500"
        />
      </div>

      <div className="flex items-center justify-between gap-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-500">Sound</h2>
          <p className="mt-1 text-sm text-zinc-400">Audio cues on correct and missed reps.</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.soundEnabled}
          aria-label="Toggle sound"
          data-testid="sound-toggle"
          onClick={() => void saveSettings({ soundEnabled: !settings.soundEnabled })}
          className={`flex min-h-12 shrink-0 items-center gap-2 rounded-xl border px-4 text-sm font-semibold transition-colors ${
            settings.soundEnabled
              ? 'border-sky-500 bg-sky-600 text-white'
              : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
          }`}
        >
          <span>{settings.soundEnabled ? 'On' : 'Off'}</span>
        </button>
      </div>

      <div
        className="flex flex-col gap-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-4"
        data-testid="settings-ghost"
      >
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-500">Ghost-Ply</h2>
          <p className="mt-1 text-sm text-zinc-400">Narration cadence and spoken move readout.</p>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2 text-sm">
            <label htmlFor="ghost-speed-slider" className="text-zinc-300">
              Narration speed
            </label>
            <span className="font-semibold tabular-nums text-white" data-testid="ghost-speed-value">
              {sec.toFixed(1)}s / ply
            </span>
          </div>
          <input
            id="ghost-speed-slider"
            type="range"
            min={0.8}
            max={3.0}
            step={0.1}
            value={sec}
            data-testid="ghost-speed-slider"
            onChange={(e) => void saveSettings({ ghostMsPerPly: Math.round(Number(e.target.value) * 1000) })}
            className="h-12 w-full cursor-pointer accent-sky-500"
          />
        </div>

        {speechAvailable && (
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-medium text-zinc-200">Speak moves</p>
              <p className="text-xs text-zinc-400">
                Read Ghost-Ply narration and engine moves in blindfold games aloud via speech synthesis.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(settings.ghostSpeak)}
              aria-label="Speak moves"
              data-testid="ghost-speak-toggle"
              onClick={() => void saveSettings({ ghostSpeak: !settings.ghostSpeak })}
              className={`flex min-h-12 shrink-0 items-center gap-2 rounded-xl border px-4 text-sm font-semibold transition-colors ${
                settings.ghostSpeak
                  ? 'border-sky-500 bg-sky-600 text-white'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
              }`}
            >
              <span>{settings.ghostSpeak ? 'On' : 'Off'}</span>
            </button>
          </div>
        )}
      </div>

      <div
        className="flex flex-col gap-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-4"
        data-testid="settings-replay"
      >
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-500">Replay</h2>
          <p className="mt-1 text-sm text-zinc-400">Pace of replayed games and how often you rebuild a quadrant.</p>
        </div>
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2 text-sm">
            <label htmlFor="replay-pace-slider" className="text-zinc-300">
              Seconds per move
            </label>
            <span className="font-semibold tabular-nums text-white" data-testid="replay-pace-value">
              {(settings.replaySecondsPerMove ?? 3).toFixed(1)}s
            </span>
          </div>
          <input
            id="replay-pace-slider"
            type="range"
            min={1}
            max={10}
            step={0.5}
            value={Math.min(10, Math.max(1, settings.replaySecondsPerMove ?? 3))}
            data-testid="replay-pace-slider"
            onChange={(e) => void saveSettings({ replaySecondsPerMove: Number(e.target.value) })}
            className="h-12 w-full cursor-pointer accent-sky-500"
          />
        </div>
        <div className="flex items-center justify-between gap-2 text-sm">
          <label htmlFor="replay-audit-select" className="text-zinc-300">
            Audit every
          </label>
          <select
            id="replay-audit-select"
            data-testid="replay-audit-select"
            value={settings.replayAuditEvery ?? 5}
            onChange={(e) => void saveSettings({ replayAuditEvery: Number(e.target.value) })}
            className="min-h-12 rounded-lg border border-zinc-700 bg-zinc-950 px-3"
          >
            {[0, 3, 5, 8, 10].map((n) => (
              <option key={n} value={n}>
                {n === 0 ? 'Never' : `${n} moves`}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-sm text-zinc-300">Replay audits</span>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['weakest', 'Weakest quadrant'],
                ['busiest', 'Busiest quadrant'],
              ] as const
            ).map(([mode, label]) => {
              const active = replayAuditMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  data-testid={`replay-audit-mode-${mode}`}
                  aria-pressed={active}
                  onClick={() => void saveSettings({ replayAuditMode: mode })}
                  className={`min-h-12 rounded-xl border px-3 py-2 text-sm font-semibold transition-colors ${
                    active
                      ? 'border-sky-500 bg-sky-600 text-white'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-600 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div
        className="flex flex-col gap-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-4"
        data-testid="settings-blind"
      >
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-500">Blindfold games</h2>
          <p className="mt-1 text-sm text-zinc-400">Default engine strength and side for Stockfish blindfold games.</p>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2 text-sm">
            <label htmlFor="blind-elo-slider" className="text-zinc-300">
              Default Elo
            </label>
            <span className="font-semibold tabular-nums text-white" data-testid="blind-elo-value">
              {blindElo} Elo
            </span>
          </div>
          <input
            id="blind-elo-slider"
            type="range"
            min={1320}
            max={2400}
            step={20}
            value={blindElo}
            data-testid="blind-elo-slider"
            onChange={(e) => void saveSettings({ blindElo: Number(e.target.value) })}
            className="h-12 w-full cursor-pointer accent-sky-500"
          />
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-sm text-zinc-300">Default colour</span>
          <div className="grid grid-cols-3 gap-2">
            {(['white', 'black', 'random'] as const).map((color) => {
              const active = blindColor === color;
              const label = color === 'white' ? 'White' : color === 'black' ? 'Black' : 'Random';
              return (
                <button
                  key={color}
                  type="button"
                  data-testid={`blind-color-${color}`}
                  aria-pressed={active}
                  onClick={() => void saveSettings({ blindColor: color })}
                  className={`min-h-12 rounded-xl border px-3 py-2 text-sm font-semibold transition-colors ${
                    active
                      ? 'border-sky-500 bg-sky-600 text-white'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-600 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div
        className="flex flex-col gap-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-4"
        data-testid="settings-voice"
      >
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-500">Voice</h2>
          <p className="mt-1 text-sm text-zinc-400">
            Voice input for moves and commands. The browser&rsquo;s own recogniser needs internet; offline voice works anywhere once downloaded.
          </p>
        </div>

        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-medium text-zinc-200">Hands-free listening</p>
            <p className="text-xs text-zinc-400">
              Automatically listen again on your turn instead of push-to-talk.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={handsFree}
            aria-label="Hands-free listening"
            data-testid="voice-hands-free-toggle"
            onClick={() => void saveSettings({ voiceHandsFree: !handsFree })}
            className={`flex min-h-12 shrink-0 items-center gap-2 rounded-xl border px-4 text-sm font-semibold transition-colors ${
              handsFree
                ? 'border-sky-500 bg-sky-600 text-white'
                : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
            }`}
          >
            <span>{handsFree ? 'On' : 'Off'}</span>
          </button>
        </div>

        <OfflineVoicePanel />

        <div className="flex flex-col gap-2">
          <span className="text-sm text-zinc-300">Language</span>
          <div className="grid grid-cols-2 gap-2">
            {(['en-US', 'en-GB'] as const).map((lang) => {
              const active = voiceLang === lang;
              const label = lang === 'en-US' ? 'English (US)' : 'English (UK)';
              return (
                <button
                  key={lang}
                  type="button"
                  data-testid={`voice-lang-${lang}`}
                  aria-pressed={active}
                  onClick={() => void saveSettings({ voiceLang: lang })}
                  className={`min-h-12 rounded-xl border px-3 py-2 text-sm font-semibold transition-colors ${
                    active
                      ? 'border-sky-500 bg-sky-600 text-white'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-600 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-medium text-zinc-200">Keep the screen awake</p>
            <p className="text-xs text-zinc-400">
              Prevent screen sleep while a drill, Ghost-Ply task, or blindfold game is running.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={keepAwake}
            aria-label="Keep the screen awake"
            data-testid="keep-awake-toggle"
            onClick={() => void saveSettings({ keepAwake: !keepAwake })}
            className={`flex min-h-12 shrink-0 items-center gap-2 rounded-xl border px-4 text-sm font-semibold transition-colors ${
              keepAwake
                ? 'border-sky-500 bg-sky-600 text-white'
                : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'
            }`}
          >
            <span>{keepAwake ? 'On' : 'Off'}</span>
          </button>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-medium text-zinc-200">Test microphone</p>
              <p className="text-xs text-zinc-400">Listen once and show the recognized transcript.</p>
            </div>
            <button
              type="button"
              data-testid="settings-voice-test"
              disabled={!voice.supported}
              aria-pressed={voice.listening}
              onClick={() => (voice.listening ? voice.stop() : voice.start())}
              className={`min-h-12 shrink-0 rounded-xl border px-4 text-sm font-semibold transition-colors disabled:opacity-40 ${
                voice.listening
                  ? 'border-emerald-500 bg-emerald-600 text-white'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-200 hover:border-zinc-600 hover:text-white'
              }`}
            >
              {voice.listening ? 'Stop test' : 'Test microphone'}
            </button>
          </div>
          <VoiceBar
            supported={voice.supported}
            listening={voice.listening}
            error={voice.error}
            heard={voice.lastHeard}
            showUnsupportedHint
            onStart={voice.start}
            onStop={voice.stop}
          />
        </div>
      </div>
    </section>
  );
}
