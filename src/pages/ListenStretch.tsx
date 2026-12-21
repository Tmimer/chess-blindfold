// Commute stage (R30): listen to the opening of a classic game from move 1, no board, then
// answer two "what is on e5?" checks by voice. Built for a phone in a pocket.

import { useCallback, useEffect, useRef, useState } from 'react';
import { VoiceBar } from '../components/VoiceBar';
import { listPgns } from '../db/db';
import type { PieceCode } from '../engine/chess';
import { START_FEN } from '../engine/blindGame';
import {
  checkFeedbackLine,
  classicsStretchEntries,
  libraryStretchEntries,
  pickStretchFromPool,
  selectStretchPool,
  type ListenStretch,
  type StretchEntry,
} from '../drills/listenStretch';
import { isGiveUp, parseRunCommand, type ListenSource } from '../engine/commute';
import { cancelAllSpeech, speakThen } from '../engine/speech';
import { parseSpokenPiece } from '../engine/voice';
import { useSettings } from '../hooks/useAttempts';
import { useVoice, type VoiceResultEvent } from '../hooks/useVoice';
import { handlePauseCommand, useHandsFree } from '../hooks/voiceMode';

/** Pause after each spoken move before the next one. */
const GAP_MS = 800;

type Phase = 'loading' | 'listen' | 'check' | 'error';

function moveList(s: ListenStretch, revealed: number): string {
  return s.moves
    .slice(0, revealed)
    .map((m, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${m.san}` : m.san))
    .join(' ');
}

export function ListenStretchView({
  plies,
  intro,
  source = 'all',
  onFinished,
}: {
  plies: number;
  intro: string;
  source?: ListenSource;
  onFinished: (results: boolean[]) => void;
}) {
  const settings = useSettings();
  const lang = settings.voiceLang ?? 'en-US';
  const { onPause } = useHandsFree();
  const onPauseRef = useRef(onPause);
  onPauseRef.current = onPause;
  const [stretch, setStretch] = useState<ListenStretch | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [revealed, setRevealed] = useState(0);
  const [checkIndex, setCheckIndex] = useState(0);
  const [feedback, setFeedback] = useState<string | null>(null);
  const resultsRef = useRef<boolean[]>([]);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const busyRef = useRef(false);
  const mountedRef = useRef(true);
  const cancelSpeechRef = useRef<(() => void) | null>(null);
  const voiceRef = useRef<ReturnType<typeof useVoice> | null>(null);

  // A check's feedback line must not end the stage after a pause or Stop took it off the screen.
  useEffect(() => cancelAllSpeech, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cancelSpeechRef.current?.();
      cancelSpeechRef.current = null;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const entries = await listPgns().catch(() => []);
      const library = libraryStretchEntries(entries);
      const libraryFits = selectStretchPool({ source: 'library', library, classics: [], plies, startFen: START_FEN }).libraryEligible > 0;
      const needClassics = source !== 'library' || !libraryFits;

      let classics: StretchEntry[] = [];
      if (needClassics) {
        try {
          const res = await fetch(`${import.meta.env.BASE_URL}pgn/classics.pgn`);
          if (!res.ok) throw new Error(`classics.pgn: ${res.status}`);
          classics = classicsStretchEntries(await res.text());
        } catch (fetchErr) {
          const cached = entries.find((e) => e.builtIn);
          if (cached) {
            classics = classicsStretchEntries(cached.pgn, cached.name);
          } else if (!libraryFits || source === 'classics') {
            throw fetchErr;
          }
        }
      }

      const s = pickStretchFromPool({ source, library, classics, plies, startFen: START_FEN, rng: Math.random });
      if (cancelled) return;
      if (!s) throw new Error('no game long enough');
      setStretch(s);
      setPhase('listen');
    })().catch((e) => {
      console.error('listen stretch failed', e);
      if (!cancelled) setPhase('error');
    });
    return () => {
      cancelled = true;
    };
  }, [plies, source]);

  // Read the moves one by one; then move on to the checks.
  useEffect(() => {
    if (phase !== 'listen' || !stretch) return;
    if (revealed >= stretch.moves.length) {
      setPhase('check');
      return;
    }
    let timer: number | null = null;
    const text = revealed === 0 ? `${intro} ${stretch.title}. ${stretch.spoken[0]}` : stretch.spoken[revealed]!;
    const cancel = speakThen(
      text,
      () => {
        timer = window.setTimeout(() => setRevealed((r) => r + 1), GAP_MS);
      },
      lang,
    );
    return () => {
      cancel();
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [phase, stretch, revealed, intro, lang]);

  const finishCheck = useCallback(
    (answer: PieceCode | 'empty' | null) => {
      if (!stretch || busyRef.current) return;
      busyRef.current = true;
      const check = stretch.checks[checkIndex]!;
      resultsRef.current = [...resultsRef.current, answer === check.answer];
      const line = checkFeedbackLine(check, answer);
      setFeedback(line);
      voiceRef.current?.stop();
      cancelSpeechRef.current?.();
      cancelSpeechRef.current = speakThen(
        line,
        () => {
          if (!mountedRef.current) return;
          busyRef.current = false;
          setFeedback(null);
          if (checkIndex + 1 < stretch.checks.length) setCheckIndex(checkIndex + 1);
          else onFinished(resultsRef.current);
        },
        lang,
      );
    },
    [stretch, checkIndex, lang, onFinished],
  );

  const askCheck = useCallback(() => {
    if (!stretch) return () => undefined;
    const check = stretch.checks[checkIndex];
    if (!check) return () => undefined;
    voiceRef.current?.stop();
    cancelSpeechRef.current?.();
    const cancel = speakThen(
      `What is on ${check.square}?`,
      () => {
        if (mountedRef.current && phaseRef.current === 'check' && !busyRef.current) voiceRef.current?.start();
      },
      lang,
    );
    cancelSpeechRef.current = cancel;
    return () => {
      cancel();
      if (cancelSpeechRef.current === cancel) cancelSpeechRef.current = null;
    };
  }, [stretch, checkIndex, lang]);

  const onResult = useCallback(
    (event: VoiceResultEvent) => {
      if (phaseRef.current !== 'check' || busyRef.current) return;
      if (handlePauseCommand(onPauseRef.current, event.alternatives)) return;
      if (event.alternatives.some((t) => parseRunCommand(t) === 'repeat')) {
        askCheck();
        return;
      }
      // Testing pass: "don't know" by voice, as the button.
      if (event.alternatives.some(isGiveUp)) {
        finishCheck(null);
        return;
      }
      for (const alt of event.alternatives) {
        const piece = parseSpokenPiece(alt);
        if (piece) {
          finishCheck(piece);
          return;
        }
      }
    },
    [finishCheck, askCheck],
  );

  const voice = useVoice({ enabled: phase === 'check', handsFree: true, lang, onResult });
  voiceRef.current = voice;

  // Ask each check aloud, then listen.
  useEffect(() => {
    if (phase !== 'check' || !stretch) return;
    return askCheck();
  }, [phase, stretch, askCheck]);

  if (phase === 'loading') return <p className="py-8 text-center text-zinc-500">Picking a game…</p>;
  if (phase === 'error' || !stretch) {
    return (
      <div className="flex flex-col items-center gap-3 py-8 text-center">
        <p className="text-sm text-red-400">Couldn't load a game for the listening stretch.</p>
        <button type="button" onClick={() => onFinished([])} className="min-h-12 rounded-xl bg-zinc-800 px-4 font-semibold">
          Skip this stage
        </button>
      </div>
    );
  }

  const check = phase === 'check' ? stretch.checks[checkIndex]! : null;
  const sourceLabel =
    stretch.source === 'library' && stretch.entryName && stretch.entryName !== stretch.title ? ` · ${stretch.entryName}` : '';
  return (
    <section
      className="flex flex-col items-center gap-4"
      data-testid="listen-stretch"
      data-phase={phase}
      data-source={stretch.source ?? 'classics'}
      data-title={stretch.title}
      data-fallback={stretch.fellBackToClassics ? 'true' : undefined}
    >
      <p className="text-center text-sm text-zinc-400">
        {stretch.title}
        {sourceLabel} · from move 1, no board
      </p>
      {stretch.fellBackToClassics && (
        <p className="text-center text-xs text-amber-300" data-testid="listen-fallback">
          No game in your Replay library is long enough for {plies / 2} moves — using a classic.
        </p>
      )}
      <p className="w-full max-w-xl break-words rounded-xl bg-zinc-900 p-3 font-mono text-base text-zinc-300" data-testid="listen-moves">
        {moveList(stretch, revealed) || '…'}
      </p>
      {check && (
        <>
          <p className="text-xl font-semibold">
            What is on{' '}
            <strong className="font-mono text-sky-400" data-testid="listen-check-square" data-fen={stretch.fen}>
              {check.square}
            </strong>
            ?
          </p>
          {feedback && (
            <p className="text-sm text-zinc-300" data-testid="listen-feedback">
              {feedback}
            </p>
          )}
          <div className="w-full max-w-md">
            <VoiceBar
              supported={voice.supported}
              listening={voice.listening}
              error={voice.error}
              heard={voice.lastHeard}
              hint={'Say "white knight", "black pawn", "empty" or "don’t know"'}
              enabled={!busyRef.current}
              onStart={voice.start}
              onStop={voice.stop}
            />
          </div>
          <button
            type="button"
            data-testid="listen-skip"
            onClick={() => finishCheck(null)}
            className="min-h-12 rounded-xl px-4 text-sm text-zinc-400 hover:bg-zinc-800"
          >
            Don't know
          </button>
        </>
      )}
    </section>
  );
}
