// R33: a blindfold-game checkpoint asked aloud: "Checkpoint, move 12. What is on e5?" x3,
// answered by voice. Replaces the board rebuild in a voice-only game.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReconstructionRecord } from '../db/schema';
import { checkFeedbackLine } from '../drills/listenStretch';
import {
  pickVoiceChecks,
  voiceCheckpointDone,
  voiceCheckpointIntro,
  voiceCheckpointRecord,
  voiceCheckQuestion,
} from '../drills/voiceGame';
import { currentFen, type BlindGame } from '../engine/blindGame';
import type { PieceCode } from '../engine/chess';
import { isGiveUp, parseRunCommand } from '../engine/commute';
import { cancelAllSpeech, speakThen } from '../engine/speech';
import { parseSpokenPiece } from '../engine/voice';
import { useVoice, type VoiceResultEvent } from '../hooks/useVoice';
import { VoiceBar } from './VoiceBar';

type Answer = PieceCode | 'empty' | null;

export function VoiceCheckpoint({
  game,
  move,
  lang,
  lead = null,
  onDone,
}: {
  game: BlindGame;
  move: number;
  lang: string;
  /** Said before the first question: the engine move that brought the checkpoint on. */
  lead?: string | null;
  onDone: (rec: ReconstructionRecord) => void;
}) {
  const [checks] = useState(() => pickVoiceChecks(game, Math.random));
  const [fen] = useState(() => currentFen(game));
  // Read once: the page counts the move as spoken right after this mounts.
  const [leadLine] = useState(lead);
  const [index, setIndex] = useState(0);
  const [feedback, setFeedback] = useState<string | null>(null);
  const answersRef = useRef<Answer[]>([]);
  const busyRef = useRef(false);
  const mountedRef = useRef(true);
  const cancelSpeechRef = useRef<(() => void) | null>(null);
  const startedAtRef = useRef(Date.now());
  const voiceRef = useRef<ReturnType<typeof useVoice> | null>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cancelSpeechRef.current?.();
      cancelSpeechRef.current = null;
    };
  }, []);

  const finish = useCallback(() => {
    const rec = voiceCheckpointRecord(move, fen, checks, answersRef.current, Date.now() - startedAtRef.current);
    voiceRef.current?.stop();
    cancelSpeechRef.current?.();
    cancelSpeechRef.current = speakThen(
      rec.voice!.length ? voiceCheckpointDone(rec.voice!) : 'Back to the game.',
      () => {
        if (mountedRef.current) onDoneRef.current(rec);
      },
      lang,
    );
  }, [move, fen, checks, lang]);

  const answer = useCallback(
    (a: Answer) => {
      const check = checks[index];
      if (!check || busyRef.current) return;
      busyRef.current = true;
      answersRef.current = [...answersRef.current, a];
      const line = checkFeedbackLine(check, a);
      setFeedback(line);
      voiceRef.current?.stop();
      cancelSpeechRef.current?.();
      cancelSpeechRef.current = speakThen(
        line,
        () => {
          if (!mountedRef.current) return;
          busyRef.current = false;
          setFeedback(null);
          if (index + 1 < checks.length) setIndex(index + 1);
          else finish();
        },
        lang,
      );
    },
    [checks, index, lang, finish],
  );

  const ask = useCallback(
    (withIntro: boolean) => {
      const check = checks[index];
      if (!check) return () => undefined;
      voiceRef.current?.stop();
      const text = [
        withIntro && leadLine ? `${leadLine}.` : null,
        withIntro ? voiceCheckpointIntro(move, checks.length) : null,
        voiceCheckQuestion(check),
      ]
        .filter(Boolean)
        .join(' ');
      cancelSpeechRef.current?.();
      const cancel = speakThen(
        text,
        () => {
          if (mountedRef.current && !busyRef.current) voiceRef.current?.start();
        },
        lang,
      );
      cancelSpeechRef.current = cancel;
      return () => {
        cancel();
        if (cancelSpeechRef.current === cancel) cancelSpeechRef.current = null;
      };
    },
    [checks, index, move, lang, leadLine],
  );

  const onResult = useCallback(
    (e: VoiceResultEvent) => {
      if (busyRef.current) return;
      if (e.alternatives.some((t) => parseRunCommand(t) === 'repeat')) {
        ask(false);
        return;
      }
      if (e.alternatives.some(isGiveUp)) {
        answer(null);
        return;
      }
      for (const alt of e.alternatives) {
        const piece = parseSpokenPiece(alt);
        if (piece) {
          answer(piece);
          return;
        }
      }
    },
    [answer, ask],
  );

  const voice = useVoice({ enabled: true, handsFree: true, lang, onResult });
  voiceRef.current = voice;

  useEffect(() => cancelAllSpeech, []);
  useEffect(() => {
    if (checks.length === 0) {
      finish();
      return;
    }
    return ask(index === 0);
    // Ask each check once, when it comes up (so `index` alone, not `ask`).
  }, [index]);

  const check = checks[index];
  return (
    <section className="flex w-full max-w-md flex-col items-center gap-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-5 text-center" data-testid="voice-checkpoint">
      <p className="text-sm font-semibold uppercase tracking-wider text-zinc-500">
        Checkpoint · move {move} · {Math.min(index + 1, checks.length)} of {checks.length}
      </p>
      {check && (
        <p className="text-xl font-semibold">
          What is on{' '}
          <strong className="font-mono text-sky-400" data-testid="voice-check-square" data-fen={fen}>
            {check.square}
          </strong>
          ?
        </p>
      )}
      {feedback && (
        <p className="text-sm text-zinc-300" data-testid="voice-check-feedback">
          {feedback}
        </p>
      )}
      <div className="w-full">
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
        data-testid="voice-check-skip"
        onClick={() => answer(null)}
        className="min-h-12 rounded-xl px-4 text-sm text-zinc-400 hover:bg-zinc-800"
      >
        Don't know
      </button>
    </section>
  );
}
