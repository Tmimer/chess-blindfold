import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { ChessBoard, type BoardMark } from '../components/ChessBoard';
import { PromotionPicker } from '../components/PromotionPicker';
import { SidePicker, readSidePref, sideFilter, writeSidePref, type SidePref } from '../components/SidePicker';
import { VoiceBar } from '../components/VoiceBar';
import { useSearchParams } from 'react-router';
import { allGhostAttempts, finishSessionRecord, logGhostAttempt, startSessionRecord } from '../db/db';
import type { GhostAttempt, InputMethod, Orientation, Square } from '../db/schema';
import { createGhostSession, ghostFeedbackLine, ghostReducer, toGhostAttempt, type GhostSessionState } from '../drills/ghostSession';
import { GHOST_STUDY_CUE, isGiveUp, parseStudyCommand } from '../engine/commute';
import { handlePauseCommand, useHandsFree } from '../hooks/voiceMode';
import { confirmPrompt, IDLE, voiceTurnReducer, type VoiceTurnState } from '../drills/voiceTurn';
import { PIECE_NAMES, sideToMove, type PieceCode } from '../engine/chess';
import { pointerInputMethod } from '../engine/drill';
import { currentLevel, ghostHistoryFor, pickPuzzle, ratingCenter } from '../engine/ghostLadder';
import {
  BOARDLESS_MAX_PIECES,
  buildGhostTask,
  describeGhostStart,
  formatLine,
  maxPlies,
  pieceCount,
  type Puzzle,
} from '../engine/ghostPly';
import { dueCounts, dueReviews, reviewQueue, type ReviewItem } from '../engine/ghostReview';
import { playFeedbackTone } from '../engine/sound';
import { canSpeak, cancelAllSpeech, speak, speakThen, spokenSan } from '../engine/speech';
import { parseSpokenPiece } from '../engine/voice';
import { useSettings } from '../hooks/useAttempts';
import { useHotkeys } from '../hooks/useHotkeys';
import { usePuzzles } from '../hooks/usePuzzles';
import { useVoice, type VoiceResultEvent } from '../hooks/useVoice';
import { useWakeLock } from '../hooks/useWakeLock';

// Same solid shape for both sides; colour carries the side (white glyph on dark button,
// black glyph on light button). U+FE0E keeps the pawn from rendering as an emoji on Windows.
const SOLID: Record<string, string> = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟︎' };
const PIECE_GLYPHS: Record<PieceCode, string> = Object.fromEntries(
  (['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'] as const).map((c) => [c, SOLID[c[1]!]!]),
) as Record<PieceCode, string>;

const WHITE_PIECES: readonly PieceCode[] = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP'];
const BLACK_PIECES: readonly PieceCode[] = ['bK', 'bQ', 'bR', 'bB', 'bN', 'bP'];

const PIECE_HOTKEYS: Record<string, PieceCode> = {
  K: 'wK',
  Q: 'wQ',
  R: 'wR',
  B: 'wB',
  N: 'wN',
  P: 'wP',
  k: 'bK',
  q: 'bQ',
  r: 'bR',
  b: 'bB',
  n: 'bN',
  p: 'bP',
};

const GHOST_BOARDLESS_KEY = 'blindfold.ghostBoardless';
const GHOST_SIDE_KEY = 'blindfold.ghostSide';
/** Breath between spoken plies. */
const SPOKEN_PLY_GAP_MS = 300;

function readBoardlessPref(): boolean {
  try {
    return localStorage.getItem(GHOST_BOARDLESS_KEY) === '1';
  } catch {
    return false;
  }
}


function newSessionId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `g-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function nextTaskForHistory(
  puzzles: readonly Puzzle[],
  history: readonly GhostAttempt[],
  boardless: boolean,
  avoidIds: Iterable<string> = [],
  side?: Orientation,
) {
  const modeHistory = ghostHistoryFor(history, boardless);
  const recent200 = modeHistory.slice(-200);
  const level = currentLevel(recent200);
  const center = ratingCenter(recent200);
  // Puzzles waiting in the review queue come back through review only, not by chance.
  const recentIds = new Set([...modeHistory.slice(-300).map((a) => a.puzzleId), ...avoidIds]);
  const puzzle =
    pickPuzzle(puzzles, level, {
      recentIds,
      rng: Math.random,
      ratingCenter: center,
      maxPieces: boardless ? BOARDLESS_MAX_PIECES : undefined,
      side,
    }) ??
    // A side filter that leaves nothing at this level: drop the side before anything else.
    (side
      ? pickPuzzle(puzzles, level, {
          recentIds,
          rng: Math.random,
          ratingCenter: center,
          maxPieces: boardless ? BOARDLESS_MAX_PIECES : undefined,
        })
      : null) ??
    (boardless ? puzzles.find((p) => pieceCount(p.fen) <= BOARDLESS_MAX_PIECES) : undefined) ??
    puzzles[0]!;
  return buildGhostTask(puzzle, Math.min(level, maxPlies(puzzle)), Math.random);
}

function GhostTaskView({
  initialState,
  boardless,
  onToggleBoardless,
  onCompleted,
  onNext,
  showModeToggle = true,
  intro = null,
  yourSideFirst = false,
}: {
  /** M5 "Solve as": list the solver's pieces first. */
  yourSideFirst?: boolean;
  initialState: GhostSessionState;
  boardless: boolean;
  onToggleBoardless: (next: boolean) => void;
  onCompleted: (state: GhostSessionState, isBoardless: boolean) => void;
  onNext: () => void;
  /** Commute mode (M5) fixes the mode to no board. */
  showModeToggle?: boolean;
  /** Commute mode: spoken before the piece list of the stage's first task. */
  intro?: string | null;
}) {
  const settings = useSettings();
  const { handsFree, onPause } = useHandsFree();
  const onPauseRef = useRef(onPause);
  onPauseRef.current = onPause;
  const [state, dispatch] = useReducer(ghostReducer, initialState);
  const [moveText, setMoveText] = useState('');
  const checkShownAtRef = useRef<number | null>(null);
  const moveShownAtRef = useRef<number | null>(null);
  const spokenStartRef = useRef(false);

  const loggedRef = useRef(false);
  const boardInputRef = useRef<InputMethod>('pointer');
  const moveInputElRef = useRef<HTMLInputElement>(null);

  const voiceLang = settings.voiceLang ?? 'en-US';
  const [voiceTurn, setVoiceTurn] = useState<VoiceTurnState>(IDLE);
  const voiceTurnRef = useRef<VoiceTurnState>(IDLE);
  const setVoiceTurnState = useCallback((s: VoiceTurnState) => {
    voiceTurnRef.current = s;
    setVoiceTurn(s);
  }, []);

  const { task, phase } = state;
  const stateRef = useRef(state);
  stateRef.current = state;
  // M5: with a "Solve as" side picked, your side's pieces are listed (and read) first.
  const startDesc = describeGhostStart(task, yourSideFirst ? task.orientation : 'white');
  const pieceLines: [string, string][] =
    startDesc.first === 'black'
      ? [['Black', startDesc.black], ['White', startDesc.white]]
      : [['White', startDesc.white], ['Black', startDesc.black]];

  // Measure paint times for check and initial entry to move phase.
  useLayoutEffect(() => {
    if (phase === 'check') {
      checkShownAtRef.current = null;
      const raf = requestAnimationFrame(() => {
        checkShownAtRef.current = performance.now();
      });
      return () => cancelAnimationFrame(raf);
    }
    if (phase === 'move') {
      moveShownAtRef.current = null;
      const raf = requestAnimationFrame(() => {
        moveShownAtRef.current = performance.now();
        moveInputElRef.current?.focus();
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [phase]);

  // Narration: each ply stays for the set time, and when it is spoken, until it has been said.
  // (A fixed timer alone cut the voice off: "Knight takes f7, check" takes about 3 s, a ply 1.5.)
  const speakPlies = Boolean(settings.ghostSpeak) || handsFree;
  useEffect(() => {
    if (phase !== 'narrate') return;
    const ms = settings.ghostMsPerPly ?? 1500;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const advanceIn = (wait: number) => {
      timer = setTimeout(() => dispatch({ type: 'advance_narration' }), wait);
    };
    const ply = task.narration[state.revealedPlies - 1];
    let cancelSpeech: (() => void) | null = null;
    if (speakPlies && ply) {
      const startedAt = Date.now();
      cancelSpeech = speakThen(
        spokenSan(ply.san),
        () => advanceIn(Math.max(SPOKEN_PLY_GAP_MS, ms - (Date.now() - startedAt))),
        voiceLang,
      );
    } else {
      advanceIn(ms);
    }
    return () => {
      cancelSpeech?.();
      if (timer !== null) clearTimeout(timer);
    };
  }, [phase, state.revealedPlies, settings.ghostMsPerPly, speakPlies, task.narration, voiceLang]);

  // Speak starting piece list once in boardless study phase (hands-free: see the phase effect).
  useEffect(() => {
    if (!boardless || phase !== 'study' || handsFree || !settings.ghostSpeak) return;
    if (spokenStartRef.current) return;
    spokenStartRef.current = true;
    speak(startDesc.spoken, voiceLang);
  }, [boardless, phase, settings.ghostSpeak, handsFree, startDesc.spoken, voiceLang]);


  // Persist & play sound once when feedback is reached.
  useEffect(() => {
    if (phase !== 'feedback' || loggedRef.current) return;
    loggedRef.current = true;
    if (settings.soundEnabled) {
      playFeedbackTone(Boolean(state.checkCorrect && state.moveResult?.correct));
    }
    onCompleted(state, boardless);
  }, [phase, state, boardless, settings.soundEnabled, onCompleted]);

  const submitCheck = (answer: PieceCode | 'empty', timeStamp: number) => {
    const shown = checkShownAtRef.current;
    const latencyMs = shown === null ? 0 : Math.max(0, Math.round(timeStamp - shown));
    dispatch({ type: 'answer_check', answer, latencyMs });
  };

  const currentMoveLatency = (timeStamp: number) => {
    const shown = moveShownAtRef.current;
    return shown === null ? 0 : Math.max(0, Math.round(timeStamp - shown));
  };

  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const taskRef = useRef(task);
  taskRef.current = task;
  const onNextRef = useRef(onNext);
  onNextRef.current = onNext;
  const voiceRef = useRef<ReturnType<typeof useVoice> | null>(null);

  const studySpeechRef = useRef('');
  studySpeechRef.current = startDesc.spoken;

  /** Read the pieces again. Hands-free, the mic has to open again afterwards. */
  const repeatPieces = useCallback(() => {
    if (!handsFree) {
      speak(studySpeechRef.current, voiceLang);
      return;
    }
    voiceRef.current?.stop();
    speakThen(
      `${studySpeechRef.current} ${GHOST_STUDY_CUE}`,
      () => {
        if (phaseRef.current === 'study') voiceRef.current?.start();
      },
      voiceLang,
    );
  }, [handsFree, voiceLang]);

  const onVoiceResult = useCallback(
    (event: VoiceResultEvent) => {
      const p = phaseRef.current;
      const t = taskRef.current;
      // R31: "pause" ends this task in commute mode (it restarts with a fresh puzzle on resume).
      if (handlePauseCommand(onPauseRef.current, event.alternatives)) return;
      if (p === 'study') {
        // M5: hands-free no-board study: "start" begins the narration, "repeat" rereads the pieces.
        for (const alt of event.alternatives) {
          const cmd = parseStudyCommand(alt);
          if (cmd === 'start') {
            dispatch({ type: 'start_narration' });
            return;
          }
          if (cmd === 'repeat') {
            repeatPieces();
            return;
          }
        }
        return;
      }
      if (p === 'check') {
        for (const alt of event.alternatives) {
          const piece = parseSpokenPiece(alt);
          if (piece) {
            const shown = checkShownAtRef.current;
            const latencyMs = shown === null ? 0 : Math.max(0, Math.round(event.timeStamp - shown));
            dispatch({ type: 'answer_check', answer: piece, latencyMs });
            return;
          }
        }
        return;
      }
      if (p === 'move') {
        // Testing pass: "don't know" / "give up" by voice, as the Give up button.
        if (event.alternatives.some(isGiveUp)) {
          const shown = moveShownAtRef.current;
          dispatch({ type: 'give_up', latencyMs: shown === null ? 0 : Math.max(0, Math.round(event.timeStamp - shown)), inputMethod: 'voice' });
          setVoiceTurnState(IDLE);
          return;
        }
        const base = voiceTurnRef.current.phase === 'confirm' ? voiceTurnRef.current : { phase: 'listening' as const };
        const next = voiceTurnReducer(base, { type: 'heard', fen: t.futureFen, alternatives: event.alternatives });
        setVoiceTurnState(next);
        if (next.phase === 'accepted') {
          const shown = moveShownAtRef.current;
          const latencyMs = shown === null ? 0 : Math.max(0, Math.round(event.timeStamp - shown));
          dispatch({ type: 'submit_move', input: next.move.uci, latencyMs, inputMethod: 'voice' });
          setVoiceTurnState(IDLE);
        } else if (next.phase === 'confirm') {
          const q = confirmPrompt(next.options);
          voiceRef.current?.stop();
          speakThen(
            q,
            () => {
              if (phaseRef.current === 'move') voiceRef.current?.start();
            },
            voiceLang,
          );
        }
        return;
      }
      if (p === 'feedback') {
        for (const alt of event.alternatives) {
          if (/\b(next|continue)\b/i.test(alt)) {
            onNextRef.current();
            return;
          }
        }
      }
    },
    [setVoiceTurnState, voiceLang, repeatPieces],
  );

  const voice = useVoice({
    enabled: phase === 'check' || phase === 'move' || phase === 'feedback' || (phase === 'study' && boardless && handsFree),
    handsFree,
    lang: voiceLang,
    onResult: onVoiceResult,
  });
  voiceRef.current = voice;

  useEffect(() => {
    setVoiceTurnState(IDLE);
    voiceRef.current?.stop();
    if (!handsFree) return;
    if (phase === 'study') {
      if (!boardless) return;
      return speakThen(
        [intro, studySpeechRef.current, GHOST_STUDY_CUE].filter(Boolean).join(' '),
        () => {
          if (phaseRef.current === 'study') voiceRef.current?.start();
        },
        voiceLang,
      );
    }
    if (phase === 'check') {
      return speakThen(
        `What is on ${task.check.square}?`,
        () => {
          if (phaseRef.current === 'check') voiceRef.current?.start();
        },
        voiceLang,
      );
    }
    if (phase === 'move') {
      return speakThen(
        'Your move',
        () => {
          if (phaseRef.current === 'move') voiceRef.current?.start();
        },
        voiceLang,
      );
    }
    if (phase === 'feedback') {
      // Eyes-free: say how it went, then listen for "next".
      return speakThen(
        ghostFeedbackLine(stateRef.current),
        () => {
          if (phaseRef.current === 'feedback') voiceRef.current?.start();
        },
        voiceLang,
      );
    }
  }, [phase, handsFree, boardless, intro, task.check.square, voiceLang, setVoiceTurnState]);

  // Phase hotkeys: study, narrate, feedback.
  useHotkeys(
    {
      ' ': () => {
        if (phase === 'study') dispatch({ type: 'start_narration' });
        else if (phase === 'narrate') dispatch({ type: 'finish_narration' });
        else if (phase === 'feedback') onNext();
      },
      Enter: () => {
        if (phase === 'study') dispatch({ type: 'start_narration' });
        else if (phase === 'narrate') dispatch({ type: 'finish_narration' });
        else if (phase === 'feedback') onNext();
      },
      a: () => {
        if (phase === 'narrate') dispatch({ type: 'show_all' });
      },
      r: () => {
        if (phase === 'study' && boardless && canSpeak()) repeatPieces();
      },
    },
    phase === 'study' || phase === 'narrate' || phase === 'feedback',
  );

  // Case-sensitive hotkeys for check phase.
  const checkHotkeys: Record<string, (e: KeyboardEvent) => void> = {
    '-': (e) => submitCheck('empty', e.timeStamp),
    '0': (e) => submitCheck('empty', e.timeStamp),
  };
  for (const [k, code] of Object.entries(PIECE_HOTKEYS)) {
    checkHotkeys[k] = (e) => submitCheck(code, e.timeStamp);
  }
  useHotkeys(checkHotkeys, phase === 'check', { caseSensitive: true });

  const startSide = sideToMove(task.startFen) === 'white' ? 'White' : 'Black';
  const sideText = task.orientation === 'white' ? 'White' : 'Black';
  const pillText =
    phase === 'study'
      ? `YOU ARE ${task.orientation.toUpperCase()} · ${startSide} to move`
      : `YOU ARE ${task.orientation.toUpperCase()}`;

  const boardMarks: Partial<Record<Square, BoardMark>> | undefined =
    phase === 'move' && state.selectedSquare
      ? { [state.selectedSquare]: 'selected' }
      : phase === 'feedback'
        ? { [task.check.square]: state.checkCorrect ? 'correct' : 'wrong' }
        : undefined;

  const expectedLastMove =
    phase === 'feedback'
      ? ([task.expected.uci.slice(0, 2) as Square, task.expected.uci.slice(2, 4) as Square] as const)
      : undefined;

  const visibleNarration = formatLine(task.narration.slice(0, state.revealedPlies));

  return (
    <section className="flex flex-col items-center gap-3" data-testid="ghost-page" data-phase={phase}>
      <div className="flex w-full flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="rounded-full bg-sky-950 px-3 py-1 text-xs font-bold tracking-wider text-sky-300 ring-1 ring-sky-700/60"
            data-testid="ghost-level-badge"
          >
            Ghost-Ply {task.plies}
          </span>
          <span
            className={`rounded-full px-3 py-1 text-xs font-bold tracking-wider ${
              task.orientation === 'white'
                ? 'bg-zinc-100 text-zinc-900'
                : 'bg-zinc-950 text-zinc-100 ring-1 ring-zinc-400'
            }`}
            data-testid="ghost-perspective-pill"
          >
            {pillText}
          </span>
        </div>

        {showModeToggle && (
        <div
          role="group"
          aria-label="Ghost-Ply display mode"
          data-testid="ghost-mode-toggle"
          className="inline-flex rounded-xl border border-zinc-700 bg-zinc-900 p-0.5 text-xs font-semibold"
        >
          <button
            type="button"
            data-testid="ghost-mode-board"
            aria-pressed={!boardless}
            onClick={() => onToggleBoardless(false)}
            className={`min-h-12 min-w-12 rounded-lg px-3 py-1 transition-colors ${
              !boardless ? 'bg-sky-600 text-white' : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            Board
          </button>
          <button
            type="button"
            data-testid="ghost-mode-boardless"
            aria-pressed={boardless}
            onClick={() => onToggleBoardless(true)}
            className={`min-h-12 min-w-12 rounded-lg px-3 py-1 transition-colors ${
              boardless ? 'bg-sky-600 text-white' : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            No board
          </button>
        </div>
        )}
      </div>

      {boardless && phase !== 'feedback' ? (
        <div
          data-testid="ghost-piece-list"
          className="w-full max-w-xl space-y-1.5 rounded-2xl border border-zinc-800 bg-zinc-900 p-4 font-mono text-lg leading-snug md:text-2xl"
        >
          {pieceLines.map(([label, text]) => (
            <div key={label} className="break-words" data-testid={`ghost-line-${label.toLowerCase()}`}>
              <span className="text-zinc-400">{label}:</span> {text}
            </div>
          ))}
          <div className="font-sans text-base font-medium text-sky-300">{startDesc.toPlay}</div>
        </div>
      ) : (
        <div
          className="w-full max-w-[min(92vw,52vh)]"
          onPointerDownCapture={(e) => {
            boardInputRef.current = pointerInputMethod(e.pointerType);
          }}
        >
          <ChessBoard
            fen={phase === 'feedback' ? task.futureFen : task.startFen}
            orientation={task.orientation}
            coordinates={false}
            lastMove={expectedLastMove}
            marks={boardMarks}
            onSquareSelect={
              phase === 'move' && !boardless
                ? (sq) =>
                    dispatch({
                      type: 'select_square',
                      square: sq,
                      latencyMs: currentMoveLatency(performance.now()),
                      inputMethod: boardInputRef.current,
                    })
                : undefined
            }
            testId="ghost-board"
          />
        </div>
      )}

      {phase === 'study' && (
        <div className="flex flex-col items-center gap-2 py-2 text-center">
          <p className="text-sm text-zinc-400">
            {boardless
              ? 'Read the starting position. No board until you answer.'
              : 'Study the starting position. The board stays frozen during narration.'}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {boardless && canSpeak() && (
              <button
                type="button"
                data-testid="ghost-repeat-pieces"
                onClick={repeatPieces}
                className="min-h-12 rounded-xl bg-zinc-800 px-4 py-3 text-sm font-semibold text-zinc-100 hover:bg-zinc-700"
              >
                Repeat pieces <span className="text-zinc-400">(R)</span>
              </button>
            )}
            <button
              type="button"
              data-testid="ghost-start"
              onClick={() => dispatch({ type: 'start_narration' })}
              className="min-h-12 rounded-xl bg-sky-600 px-6 py-3 font-semibold text-white hover:bg-sky-500"
            >
              Start <span className="text-sky-200">(Space / Enter)</span>
            </button>
          </div>
        </div>
      )}

      {phase === 'narrate' && (
        <div className="flex w-full max-w-xl flex-col items-center gap-3 py-2 text-center">
          <div className="font-mono text-2xl font-bold tracking-tight text-zinc-100 md:text-3xl" data-testid="ghost-narration">
            {visibleNarration}
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              data-testid="ghost-show-all"
              onClick={() => dispatch({ type: 'show_all' })}
              className="min-h-12 rounded-xl bg-zinc-800 px-4 py-2 text-sm font-semibold text-zinc-100 hover:bg-zinc-700"
            >
              {state.revealedPlies < task.narration.length ? 'Show all (A)' : 'Continue (A)'}
            </button>
            <button
              type="button"
              data-testid="ghost-skip-narration"
              onClick={() => dispatch({ type: 'finish_narration' })}
              className="min-h-12 rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-500"
            >
              Ready <span className="text-sky-200">(Space)</span>
            </button>
          </div>
        </div>
      )}

      {(phase === 'check' || phase === 'move') && (
        <div className="font-mono text-lg text-zinc-400" data-testid="ghost-narration">
          {formatLine(task.narration)}
        </div>
      )}

      {phase === 'check' && (
        <div className="flex w-full max-w-xl flex-col items-center gap-3">
          <p className="text-lg font-semibold">
            What is on{' '}
            <strong className="font-mono text-sky-400" data-testid="ghost-check-square">
              {task.check.square}
            </strong>{' '}
            now?
          </p>
          <div className="grid w-full grid-cols-6 gap-1.5">
            {WHITE_PIECES.map((code) => (
              <button
                key={code}
                type="button"
                data-testid={`check-btn-${code}`}
                title={`${PIECE_NAMES[code]} (${code[1]})`}
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  e.preventDefault();
                  submitCheck(code, e.timeStamp);
                }}
                className="flex min-h-12 flex-col items-center justify-center rounded-xl border border-zinc-600 bg-zinc-800 text-2xl leading-none text-white hover:bg-zinc-700"
              >
                <span>{PIECE_GLYPHS[code]}</span>
                <span className="text-[10px] font-mono text-zinc-400">{code[1]}</span>
              </button>
            ))}
            {BLACK_PIECES.map((code) => (
              <button
                key={code}
                type="button"
                data-testid={`check-btn-${code}`}
                title={`${PIECE_NAMES[code]} (${code[1]!.toLowerCase()})`}
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  e.preventDefault();
                  submitCheck(code, e.timeStamp);
                }}
                className="flex min-h-12 flex-col items-center justify-center rounded-xl border border-zinc-400 bg-zinc-300 text-2xl leading-none text-zinc-950 hover:bg-zinc-200"
              >
                <span>{PIECE_GLYPHS[code]}</span>
                <span className="text-[10px] font-mono text-zinc-600">{code[1]!.toLowerCase()}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            data-testid="check-btn-empty"
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.preventDefault();
              submitCheck('empty', e.timeStamp);
            }}
            className="min-h-12 w-full rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 text-sm font-semibold text-zinc-200 hover:bg-zinc-800"
          >
            Empty <span className="font-mono text-zinc-400">(- / 0)</span>
          </button>
        </div>
      )}

      {phase === 'move' && (
        <div className="flex w-full max-w-md flex-col items-center gap-2">
          <p className="text-base font-semibold">Your move (you are {sideText})</p>
          {state.pendingPromotion && (
            <PromotionPicker
              color={task.orientation}
              square={state.pendingPromotion.to}
              onPick={(piece, e) =>
                dispatch({
                  type: 'choose_promotion',
                  piece,
                  latencyMs: currentMoveLatency(e.timeStamp),
                  inputMethod: e.inputMethod,
                })
              }
            />
          )}
          <form
            className="flex w-full gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              dispatch({
                type: 'submit_move',
                input: moveText,
                latencyMs: currentMoveLatency(e.timeStamp),
                inputMethod: 'keyboard',
              });
            }}
          >
            <input
              ref={moveInputElRef}
              type="text"
              value={moveText}
              onChange={(e) => setMoveText(e.target.value)}
              placeholder={boardless ? 'e.g. Qxf7+ or UCI (e2e4)' : 'e.g. Qxf7+ or click 2 squares'}
              autoCapitalize="off"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              data-testid="ghost-move-input"
              className="min-h-12 flex-1 rounded-xl border border-zinc-700 bg-zinc-900 px-3 font-mono text-base text-white placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none"
            />
            <button
              type="submit"
              data-testid="ghost-move-submit"
              className="min-h-12 rounded-xl bg-sky-600 px-4 font-semibold text-white hover:bg-sky-500"
            >
              Play
            </button>
          </form>
          {state.moveError && (
            <p className="text-sm text-red-400" data-testid="ghost-move-error">
              {state.moveError}
            </p>
          )}
          <div className="flex w-full items-center justify-between text-xs text-zinc-500">
            <span>
              {boardless
                ? 'Type SAN/UCI (or use voice)'
                : state.selectedSquare
                  ? `From ${state.selectedSquare} — click target`
                  : 'Type SAN/UCI or click from → to'}
            </span>
            <button
              type="button"
              data-testid="ghost-give-up"
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.preventDefault();
                dispatch({
                  type: 'give_up',
                  latencyMs: currentMoveLatency(e.timeStamp),
                  inputMethod: pointerInputMethod(e.pointerType),
                });
              }}
              className="min-h-12 rounded-lg px-3 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
            >
              Give up
            </button>
          </div>
        </div>
      )}

      {phase === 'feedback' && (
        <div className="flex w-full max-w-xl flex-col items-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4 text-center">
          <div className="font-mono text-base text-zinc-200" data-testid="ghost-solution">
            {formatLine(task.narration)}{' '}
            <span className="font-bold text-sky-400">{task.expected.san}</span>
          </div>
          <div className="flex flex-wrap justify-center gap-4 text-sm">
            <span data-testid="ghost-feedback-check" className={state.checkCorrect ? 'text-emerald-400' : 'text-red-400'}>
              Check ({task.check.square}): {state.checkCorrect ? '✓' : '✗'}{' '}
              {!state.checkCorrect && (
                <span className="text-zinc-400">
                  (was {task.check.answer === 'empty' ? 'empty' : PIECE_NAMES[task.check.answer]})
                </span>
              )}
            </span>
            <span data-testid="ghost-feedback-move" className={state.moveResult?.correct ? 'text-emerald-400' : 'text-red-400'}>
              Move: {state.moveResult?.correct ? '✓' : '✗'}{' '}
              {state.moveReason === 'alt_mate' && <span className="text-zinc-400">(alt mate)</span>}
              {state.moveReason === 'gave_up' && <span className="text-zinc-400">(gave up)</span>}
            </span>
          </div>
          <button
            type="button"
            data-testid="ghost-next"
            onClick={onNext}
            className="min-h-12 rounded-xl bg-sky-600 px-6 py-2.5 font-semibold text-white hover:bg-sky-500"
          >
            Next <span className="text-sky-200">(Enter)</span>
          </button>
        </div>
      )}

      {(phase === 'check' || phase === 'move' || phase === 'feedback' || (phase === 'study' && boardless && handsFree)) && (
        <div className="w-full max-w-md">
          <VoiceBar
            supported={voice.supported}
            listening={voice.listening}
            error={voice.error}
            heard={voice.lastHeard}
            confirm={phase === 'move' && voiceTurn.phase === 'confirm' ? confirmPrompt(voiceTurn.options) : null}
            hint={
              phase === 'move' && voiceTurn.phase === 'rejected'
                ? "Didn't catch a legal move"
                : phase === 'feedback'
                  ? 'Say "next" to continue'
                  : phase === 'study'
                    ? 'Say "start" or "repeat"'
                    : null
            }
            enabled={phase === 'check' || phase === 'move' || phase === 'feedback' || phase === 'study'}
            onStart={() => {
              setVoiceTurnState({ phase: 'listening' });
              voice.start();
            }}
            onStop={() => {
              setVoiceTurnState(IDLE);
              voice.stop();
            }}
          />
        </div>
      )}
    </section>
  );
}

function ReviewBar({
  active,
  due,
  notice,
  onStart,
  onStop,
}: {
  active: boolean;
  due: number;
  notice: string | null;
  onStart: () => void;
  onStop: () => void;
}) {
  if (active) {
    return (
      <div className="flex w-full flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-700/60 bg-amber-950/40 px-3 py-1.5">
        <span className="text-sm font-semibold text-amber-300" data-testid="ghost-review-status">
          Review: a puzzle you missed · {due} left
        </span>
        <button
          type="button"
          data-testid="ghost-review-stop"
          onClick={onStop}
          className="min-h-12 rounded-xl px-3 text-sm font-semibold text-amber-200 hover:bg-amber-900/50"
        >
          Stop review
        </button>
      </div>
    );
  }
  if (due > 0) {
    return (
      <button
        type="button"
        data-testid="ghost-review-start"
        onClick={onStart}
        className="min-h-12 w-full rounded-2xl border border-amber-700/60 bg-amber-950/40 px-4 text-sm font-semibold text-amber-200 hover:bg-amber-900/50"
      >
        Review missed puzzles ({due} due)
      </button>
    );
  }
  if (notice) {
    return (
      <p className="text-center text-sm text-emerald-400" data-testid="ghost-review-notice">
        {notice}
      </p>
    );
  }
  return null;
}

/** Commute mode (M5): a fixed number of no-board tasks, then hand back. */
export interface GhostCommute {
  /** Tasks in this mount (after a pause: what is left). */
  tasks: number;
  /** R31: tasks of this stage done before a pause; the label counts on from them. */
  done?: number;
  intro: string;
  /** R31: called as each task finishes (check and move right). */
  onTaskDone?: (solved: boolean) => void;
  /** Called on "next" after the last task, with each task's success (check and move right). */
  onFinished: (results: boolean[]) => void;
}

export function GhostPly({ commute }: { commute?: GhostCommute } = {}) {
  const { puzzles, error } = usePuzzles();
  const [searchParams] = useSearchParams();
  const [boardless, setBoardless] = useState<boolean>(() => (commute ? true : readBoardlessPref()));
  const commuteRef = useRef(commute);
  commuteRef.current = commute;
  const [side, setSide] = useState<SidePref>(() => readSidePref(GHOST_SIDE_KEY));
  const sideRef = useRef(side);
  sideRef.current = side;
  const commuteResultsRef = useRef<boolean[]>([]);
  /** Commute: 1-based number of the puzzle on screen (counts tasks shown, not finished). */
  const [commuteTask, setCommuteTask] = useState(0);
  const [taskState, setTaskState] = useState<GhostSessionState | null>(null);
  const [taskKey, setTaskKey] = useState(0);
  const [queue, setQueue] = useState<ReviewItem[]>([]);
  const [reviewItem, setReviewItem] = useState<ReviewItem | null>(null);
  const [reviewNotice, setReviewNotice] = useState<string | null>(null);
  useWakeLock(Boolean(puzzles && taskState && !error));

  const boardlessRef = useRef(boardless);
  boardlessRef.current = boardless;
  /** Every Ghost-Ply attempt, oldest first: the review queue needs more than the ladder's 300. */
  const allHistoryRef = useRef<GhostAttempt[]>([]);
  const queueRef = useRef<ReviewItem[]>([]);
  const reviewItemRef = useRef<ReviewItem | null>(null);
  const sessionIdRef = useRef(newSessionId());
  const sessionStartedRef = useRef(false);
  const statsRef = useRef({ reps: 0, correct: 0 });
  const wantReviewRef = useRef(!commute && searchParams.get('review') === '1');

  useEffect(() => () => cancelAllSpeech(), []);

  /** The next task: a due review when `review` is set and one is left, else the ladder's pick. */
  const showNext = useCallback(
    (mode: boolean, review: boolean) => {
      if (!puzzles || puzzles.length === 0) return;
      cancelAllSpeech();
      let item: ReviewItem | null = null;
      let task: ReturnType<typeof buildGhostTask> | null = null;
      if (review) {
        for (const due of dueReviews(queueRef.current, mode, Date.now())) {
          const p = puzzles.find((x) => x.id === due.puzzleId);
          if (!p) continue;
          item = due;
          task = buildGhostTask(p, Math.min(due.plies, maxPlies(p)), Math.random);
          break;
        }
        setReviewNotice(task ? null : 'All due reviews done. Back to the ladder.');
      }
      if (!task) {
        const avoid = queueRef.current.filter((i) => i.boardless === mode).map((i) => i.puzzleId);
        task = nextTaskForHistory(puzzles, allHistoryRef.current, mode, avoid, sideFilter(sideRef.current));
      }
      reviewItemRef.current = item;
      setReviewItem(item);
      if (commuteRef.current) setCommuteTask((n) => n + 1);
      setTaskState(createGhostSession(task));
      setTaskKey((k) => k + 1);
    },
    [puzzles],
  );

  useEffect(() => {
    if (!puzzles || puzzles.length === 0) return;
    let cancelled = false;
    (async () => {
      const history = await allGhostAttempts();
      if (cancelled) return;
      allHistoryRef.current = history;
      queueRef.current = reviewQueue(history);
      setQueue(queueRef.current);
      if (!sessionStartedRef.current) {
        sessionStartedRef.current = true;
        void startSessionRecord({
          id: sessionIdRef.current,
          kind: 'ghost_ply',
          startedAt: Date.now(),
          reps: 0,
          correct: 0,
        }).catch((e) => console.error('ghost startSessionRecord failed', e));
      }
      // Dashboard link (#/ghost?review=1): open the mode that has reviews due.
      let mode = boardlessRef.current;
      const review = wantReviewRef.current;
      if (review) {
        const counts = dueCounts(queueRef.current, Date.now());
        const here = mode ? counts.boardless : counts.board;
        const there = mode ? counts.board : counts.boardless;
        if (here === 0 && there > 0) {
          mode = !mode;
          boardlessRef.current = mode;
          setBoardless(mode);
        }
      }
      showNext(mode, review);
    })().catch((e) => console.error('ghost load history failed', e));
    return () => {
      cancelled = true;
    };
  }, [puzzles, showNext]);

  const handleToggleBoardless = useCallback(
    (next: boolean) => {
      if (next === boardlessRef.current) return;
      boardlessRef.current = next;
      setBoardless(next);
      try {
        localStorage.setItem(GHOST_BOARDLESS_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage errors.
      }
      setReviewNotice(null);
      // Switching mode leaves review: each mode has its own queue and its own button.
      showNext(next, false);
    },
    [showNext],
  );

  const handleCompleted = useCallback((finished: GhostSessionState, isBoardless: boolean) => {
    const isReview = reviewItemRef.current !== null;
    const attempt = toGhostAttempt(finished, sessionIdRef.current, Date.now(), isBoardless, isReview);
    allHistoryRef.current = [...allHistoryRef.current, attempt];
    queueRef.current = reviewQueue(allHistoryRef.current);
    setQueue(queueRef.current);
    if (commuteRef.current) {
      commuteResultsRef.current = [...commuteResultsRef.current, attempt.checkCorrect && attempt.moveCorrect];
      commuteRef.current.onTaskDone?.(attempt.checkCorrect && attempt.moveCorrect);
    }
    statsRef.current = {
      reps: statsRef.current.reps + 1,
      correct: statsRef.current.correct + (attempt.checkCorrect && attempt.moveCorrect ? 1 : 0),
    };
    void logGhostAttempt(attempt).catch((e) => console.error('logGhostAttempt failed', e));
    void finishSessionRecord(sessionIdRef.current, statsRef.current).catch((e) =>
      console.error('ghost finishSessionRecord failed', e),
    );
  }, []);

  const handleNext = useCallback(() => {
    const c = commuteRef.current;
    if (c && commuteResultsRef.current.length >= c.tasks) {
      cancelAllSpeech();
      c.onFinished(commuteResultsRef.current);
      return;
    }
    showNext(boardlessRef.current, reviewItemRef.current !== null);
  }, [showNext]);

  const puzzleIds = useMemo(() => new Set(puzzles?.map((p) => p.id)), [puzzles]);
  const due = dueReviews(queue, boardless, Date.now()).filter((i) => puzzleIds.has(i.puzzleId)).length;

  if (error) {
    return (
      <section className="py-16 text-center text-red-400" data-testid="ghost-error">
        Failed to load puzzles: {error}
      </section>
    );
  }

  if (!puzzles || !taskState) {
    return (
      <p className="py-16 text-center text-zinc-500" data-testid="ghost-loading">
        Loading Ghost-Ply puzzles…
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {!commute && (
        <ReviewBar
          active={reviewItem !== null}
          due={due}
          notice={reviewNotice}
          onStart={() => showNext(boardlessRef.current, true)}
          onStop={() => showNext(boardlessRef.current, false)}
        />
      )}
      {!commute && (
        <SidePicker
          label="Solve as"
          value={side}
          testId="ghost-side"
          onChange={(next) => {
            if (next === sideRef.current) return;
            writeSidePref(GHOST_SIDE_KEY, next);
            sideRef.current = next;
            setSide(next);
            showNext(boardlessRef.current, false);
          }}
        />
      )}
      {commute && (
        <p className="text-sm font-semibold text-sky-300" data-testid="commute-ghost-progress">
          Puzzle {(commute.done ?? 0) + commuteTask} of {(commute.done ?? 0) + commute.tasks}
        </p>
      )}
      <GhostTaskView
        key={taskKey}
        initialState={taskState}
        boardless={boardless}
        onToggleBoardless={handleToggleBoardless}
        onCompleted={handleCompleted}
        onNext={handleNext}
        showModeToggle={!commute}
        intro={commute && commuteTask === 1 ? commute.intro : null}
        yourSideFirst={side !== 'either'}
      />
    </div>
  );
}
