// Pillar 1: Ray-Casting. A sparse position is read as a piece list (no board), then one
// spatial question. The board only appears after answering, as the learning reveal.

import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChessBoard } from '../components/ChessBoard';
import { SidePicker, readSidePref, sideFilter, writeSidePref, type SidePref } from '../components/SidePicker';
import { AnswerButton } from '../components/drill/AnswerButton';
import { DrillShell } from '../components/drill/DrillShell';
import type { InputMethod, Square } from '../db/schema';
import { createRayCastDrill, type RayPrompt } from '../drills/rayCast';
import { EMPTY_ENTRY, enterSquareKey, formatEntry, type EntryState } from '../drills/squareEntry';
import { FILES, RANKS } from '../engine/geometry';
import type { Puzzle } from '../engine/ghostPly';
import type { RayAnswer } from '../engine/rayCast';
import { parseSpokenRayAnswer } from '../engine/rayVoice';
import { useDrillSession } from '../hooks/useDrillSession';
import { useDrillVoice } from '../hooks/useDrillVoice';
import { useHotkeys } from '../hooks/useHotkeys';
import { usePuzzles } from '../hooks/usePuzzles';

const COUNTS = [0, 1, 2, 3, 4, 5] as const;
const btn = 'bg-zinc-800 text-zinc-100 hover:bg-zinc-700';

const RAY_SIDE_KEY = 'blindfold.raySide';

function RayCastView({ puzzles, side, toolbar }: { puzzles: Puzzle[]; side: SidePref; toolbar: ReactNode }) {
  const def = useMemo(() => createRayCastDrill(puzzles, sideFilter(side)), [puzzles, side]);
  const session = useDrillSession(def, {});
  const { phase, prompt, last } = session;

  const promptRef = useRef<RayPrompt | null>(prompt);
  promptRef.current = prompt;
  const voiceBar = useDrillVoice({
    def,
    session,
    parse: (t) => (promptRef.current ? parseSpokenRayAnswer(t, promptRef.current.question.kind) : null),
  });

  const entryRef = useRef<EntryState>(EMPTY_ENTRY);
  const [entry, setEntry] = useState<EntryState>(EMPTY_ENTRY);
  // Layout effect: clears before the prompt can paint, so it never wipes a key typed after.
  useLayoutEffect(() => {
    entryRef.current = EMPTY_ENTRY;
    setEntry(EMPTY_ENTRY);
  }, [prompt]);

  type Ev = { timeStamp: number; inputMethod: InputMethod };
  const answer = (value: RayAnswer, e: Ev) => {
    if (phase === 'prompt') session.answer(value, e);
  };
  const pressSquareKey = (key: string, e: Ev) => {
    if (phase !== 'prompt') return;
    const next = enterSquareKey(entryRef.current, key, (sq) => session.answer(sq, e));
    entryRef.current = next;
    setEntry(next);
  };

  const kind = prompt?.question.kind;
  const kb = (e: KeyboardEvent): Ev => ({ timeStamp: e.timeStamp, inputMethod: 'keyboard' });
  const hotkeys: Record<string, (e: KeyboardEvent) => void> = { ' ': () => session.advance() };
  if (kind === 'yesno') {
    hotkeys.y = (e) => answer('yes', kb(e));
    hotkeys.n = (e) => answer('no', kb(e));
  } else if (kind === 'count') {
    for (const n of COUNTS) hotkeys[String(n)] = (e) => answer(n, kb(e));
  } else if (kind === 'square_or_none') {
    hotkeys['0'] = (e) => answer('none', kb(e));
    for (const k of [...FILES, ...RANKS, 'Backspace', 'Escape']) hotkeys[k] = (e) => pressSquareKey(k, kb(e));
  }
  useHotkeys(hotkeys, phase === 'prompt' || phase === 'feedback');

  const inFeedback = phase === 'feedback' && last !== null;
  const shown = inFeedback ? last.prompt : prompt;
  const missed = inFeedback && !last.grade.isCorrect;
  const lines = shown
    ? (shown.first === 'black'
        ? [['Black', shown.black], ['White', shown.white]]
        : [['White', shown.white], ['Black', shown.black]])
    : [];

  return (
    <DrillShell
      title="Ray-Casting"
      subtitle="Read the pieces, see the lines. No board until you answer."
      session={session}
      voiceBar={voiceBar}
      toolbar={toolbar}
    >
      {shown && (
        <div className="flex flex-col items-center gap-4 py-2">
          <div
            className="w-full max-w-xl space-y-1 rounded-xl bg-zinc-900 p-3 font-mono text-lg leading-snug md:text-2xl"
            data-testid="ray-prompt"
            data-fen={shown.fen}
            data-qtype={shown.question.type}
            data-subject={shown.question.subject}
            data-first={shown.first}
          >
            {lines.map(([label, text]) => (
              <div key={label} className="break-words" data-testid={`ray-line-${label!.toLowerCase()}`}>
                <span className="text-zinc-400">{label}:</span> {text}
              </div>
            ))}
          </div>
          <p className="text-center text-xl font-semibold md:text-2xl" data-testid="ray-question">
            {shown.question.text}
          </p>

          {inFeedback ? (
            <div className="flex w-full flex-col items-center gap-2" data-testid="ray-reveal">
              <p
                className={`text-center text-base ${missed ? 'text-red-300' : 'text-emerald-300'}`}
                data-testid="drill-feedback"
              >
                {last.grade.feedback}
              </p>
              <div style={{ width: 'min(70vw, 260px)' }}>
                <ChessBoard
                  fen={last.prompt.fen}
                  orientation={last.prompt.first}
                  coordinates
                  marks={{ [last.prompt.question.subject]: 'target' } as Partial<Record<Square, 'target'>>}
                  testId="ray-board"
                />
              </div>
            </div>
          ) : (
            <div className="flex w-full max-w-md flex-col gap-2">
              {kind === 'yesno' && (
                <div className="flex gap-3">
                  <AnswerButton testId="ray-yes" hint="Y" className={btn} onAnswer={(e) => answer('yes', e)}>
                    Yes
                  </AnswerButton>
                  <AnswerButton testId="ray-no" hint="N" className={btn} onAnswer={(e) => answer('no', e)}>
                    No
                  </AnswerButton>
                </div>
              )}
              {kind === 'count' && (
                <div className="flex gap-1.5">
                  {COUNTS.map((n) => (
                    <AnswerButton key={n} size="sm" testId={`ray-count-${n}`} className={btn} onAnswer={(e) => answer(n, e)}>
                      {n}
                    </AnswerButton>
                  ))}
                </div>
              )}
              {kind === 'square_or_none' && (
                <>
                  <div className="text-center font-mono text-3xl font-bold tracking-widest" data-testid="ray-entry">
                    {formatEntry(entry)}
                  </div>
                  <div className="flex gap-1">
                    {FILES.map((f) => (
                      <AnswerButton
                        key={f}
                        size="sm"
                        testId={`ray-file-${f}`}
                        className={`${btn} ${entry.file === f ? 'ring-2 ring-sky-400' : ''}`}
                        onAnswer={(e) => pressSquareKey(f, e)}
                      >
                        {f}
                      </AnswerButton>
                    ))}
                  </div>
                  <div className="flex gap-1">
                    {RANKS.map((r) => (
                      <AnswerButton
                        key={r}
                        size="sm"
                        testId={`ray-rank-${r}`}
                        disabled={entry.file === null}
                        className={btn}
                        onAnswer={(e) => pressSquareKey(r, e)}
                      >
                        {r}
                      </AnswerButton>
                    ))}
                  </div>
                  <AnswerButton size="sm" testId="ray-none" hint="0" className={btn} onAnswer={(e) => answer('none', e)}>
                    None
                  </AnswerButton>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </DrillShell>
  );
}

export function RayCastDrill() {
  const { puzzles, error } = usePuzzles();
  const [side, setSide] = useState<SidePref>(() => readSidePref(RAY_SIDE_KEY));
  if (error) return <p className="text-red-400">{error}</p>;
  if (!puzzles) return <p className="text-zinc-400">Loading positions…</p>;
  const picker = (
    <SidePicker
      label="Your side"
      value={side}
      testId="ray-side"
      onChange={(next) => {
        writeSidePref(RAY_SIDE_KEY, next);
        setSide(next);
      }}
    />
  );
  // Remount on a side change so the session restarts with the new position pool.
  return <RayCastView key={side} puzzles={puzzles} side={side} toolbar={picker} />;
}
