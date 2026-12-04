import { Eraser, RotateCcw, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { Orientation, ReconstructionRecord, Square } from '../db/schema';
import { createEditor, editorReducer, pieceCounts } from '../drills/placementEditor';
import { PIECE_NAMES, type PieceCode } from '../engine/chess';
import { gradeReconstruction, placementToFen, type ReconstructionGrade } from '../engine/reconstruct';
import { QUADRANT_LABELS, gradeQuadrant, quadrantSquares, type Quadrant } from '../engine/repertoire';
import { useHotkeys } from '../hooks/useHotkeys';
import { ChessBoard, type BoardMark } from './ChessBoard';

// Same solid glyphs as GhostPly; colour carries the side, U+FE0E avoids emoji pawn on Windows.
const SOLID: Record<string, string> = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟︎' };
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

export interface ReconstructionPanelProps {
  fen: string;
  move?: number;
  orientation?: Orientation;
  onDone: (record: ReconstructionRecord) => void;
  /** Replay audits: grade only this quadrant (gradeQuadrant), highlight it, ignore placements outside it. */
  quadrant?: Quadrant;
  /** Heading override, e.g. "Audit · after 10. Nxb5". */
  title?: string;
}

export function ReconstructionPanel({ fen, move = 12, orientation = 'white', onDone, quadrant, title }: ReconstructionPanelProps) {
  const [editor, dispatch] = useReducer(editorReducer, undefined, () => createEditor('wP'));
  const [grade, setGrade] = useState<ReconstructionGrade | null>(null);
  const [submittedLatency, setSubmittedLatency] = useState(0);
  const startedAtRef = useRef(performance.now());
  const quadrantSet = useMemo(() => (quadrant ? new Set(quadrantSquares(quadrant)) : null), [quadrant]);

  const counts = pieceCounts(editor.placed);

  const handleSubmit = () => {
    if (grade !== null) return;
    setSubmittedLatency(Math.max(0, Math.round(performance.now() - startedAtRef.current)));
    setGrade(quadrant ? gradeQuadrant(fen, editor.placed, quadrant) : gradeReconstruction(fen, editor.placed));
  };

  const handleSkip = () => {
    const latencyMs = Math.max(0, Math.round(performance.now() - startedAtRef.current));
    onDone({
      move,
      fen,
      placed: {},
      accuracy: 0,
      correct: 0,
      displaced: 0,
      wrong: 0,
      missing: 0,
      phantom: 0,
      latencyMs,
      skipped: true,
    });
  };

  const handleContinue = () => {
    if (!grade) return;
    onDone({
      move,
      fen,
      placed: { ...(editor.placed as Record<string, string>) },
      accuracy: grade.accuracy,
      correct: grade.correct.length,
      displaced: grade.displaced.length,
      wrong: grade.wrong.length,
      missing: grade.missing.length,
      phantom: grade.phantom.length,
      latencyMs: submittedLatency,
      skipped: false,
    });
  };

  // Case-sensitive brush hotkeys + Enter submit/continue.
  const editorHotkeys: Record<string, () => void> = {
    x: () => dispatch({ type: 'brush', brush: 'erase' }),
    Enter: handleSubmit,
  };
  for (const [k, code] of Object.entries(PIECE_HOTKEYS)) {
    editorHotkeys[k] = () => dispatch({ type: 'brush', brush: code });
  }
  useHotkeys(editorHotkeys, grade === null, { caseSensitive: true });
  useHotkeys({ Enter: handleContinue }, grade !== null);

  // Ctrl+Z / Cmd+Z undo (useHotkeys ignores modifier keys).
  useEffect(() => {
    if (grade !== null) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        dispatch({ type: 'undo' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [grade]);

  const marks: Partial<Record<Square, BoardMark>> | undefined = grade
    ? (() => {
        const m: Partial<Record<Square, BoardMark>> = {};
        if (quadrant) for (const sq of quadrantSquares(quadrant)) m[sq] = 'zone';
        for (const sq of grade.correct) m[sq] = 'correct';
        for (const w of grade.wrong) m[w.square] = 'wrong';
        for (const miss of grade.missing) m[miss.square] = 'wrong';
        for (const d of grade.displaced) m[d.actual] = 'wrong';
        for (const p of grade.phantom) m[p.square] = 'target';
        return m;
      })()
    : quadrant
      ? Object.fromEntries(quadrantSquares(quadrant).map((sq) => [sq, 'zone' as const]))
      : undefined;

  const renderBrush = (code: PieceCode, lightButton: boolean) => {
    const active = editor.brush === code;
    const count = counts[code] ?? 0;
    const letter = code[0] === 'w' ? code[1]! : code[1]!.toLowerCase();
    return (
      <button
        key={code}
        type="button"
        data-testid={`brush-${code}`}
        title={`${PIECE_NAMES[code]} (${letter})`}
        onClick={() => dispatch({ type: 'brush', brush: code })}
        className={`relative flex min-h-12 flex-col items-center justify-center rounded-xl border text-2xl leading-none transition-colors ${
          lightButton
            ? 'border-zinc-400 bg-zinc-300 text-zinc-950 hover:bg-zinc-200'
            : 'border-zinc-600 bg-zinc-800 text-white hover:bg-zinc-700'
        } ${active ? 'ring-2 ring-sky-400' : ''}`}
      >
        <span>{SOLID[code[1]!]}</span>
        <span className={`text-[10px] font-mono ${lightButton ? 'text-zinc-700' : 'text-zinc-400'}`}>{letter}</span>
        {count > 0 && (
          <span className="absolute right-1 top-0.5 text-[10px] font-bold tabular-nums text-sky-400">{count}</span>
        )}
      </button>
    );
  };

  return (
    <div className="flex w-full flex-col items-center gap-3" data-testid="reconstruction-panel">
      <div className="text-center">
        <h2 className="text-lg font-bold">
          {title ?? (grade === null ? `Checkpoint · Move ${move}` : `Checkpoint · Move ${move} Review`)}
        </h2>
        <p className="text-xs text-zinc-400" data-testid="reconstruct-instructions">
          {grade === null
            ? quadrant
              ? `Rebuild ${QUADRANT_LABELS[quadrant]} from memory (highlighted), then submit.`
              : 'Rebuild the current position from memory, then submit.'
            : 'Green = right piece · Red = missing, wrong, or displaced · Blue = extra'}
        </p>
      </div>

      <div className="w-full max-w-[min(92vw,52vh)]">
        <ChessBoard
          fen={grade === null ? placementToFen(editor.placed) : fen}
          orientation={orientation}
          coordinates={false}
          marks={marks}
          onSquareSelect={
            grade === null
              ? (sq) => {
                  if (quadrantSet && !quadrantSet.has(sq)) return;
                  dispatch({ type: 'tap', square: sq });
                }
              : undefined
          }
          testId="reconstruct-board"
        />
      </div>

      {grade === null ? (
        <div className="flex w-full max-w-xl flex-col gap-2.5">
          <div className="grid grid-cols-6 gap-1.5">{WHITE_PIECES.map((c) => renderBrush(c, false))}</div>
          <div className="grid grid-cols-6 gap-1.5">{BLACK_PIECES.map((c) => renderBrush(c, true))}</div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="brush-erase"
              onClick={() => dispatch({ type: 'brush', brush: 'erase' })}
              className={`flex min-h-12 items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-sm font-medium hover:bg-zinc-800 ${
                editor.brush === 'erase' ? 'ring-2 ring-sky-400' : ''
              }`}
            >
              <Eraser className="h-4 w-4" /> Erase <span className="font-mono text-xs text-zinc-400">(x)</span>
            </button>
            <button
              type="button"
              data-testid="reconstruct-undo"
              disabled={editor.history.length === 0}
              onClick={() => dispatch({ type: 'undo' })}
              className="flex min-h-12 items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-sm font-medium hover:bg-zinc-800 disabled:opacity-40"
            >
              <RotateCcw className="h-4 w-4" /> Undo
            </button>
            <button
              type="button"
              data-testid="reconstruct-clear"
              disabled={Object.keys(editor.placed).length === 0}
              onClick={() => dispatch({ type: 'clear' })}
              className="flex min-h-12 items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-sm font-medium hover:bg-zinc-800 disabled:opacity-40"
            >
              <Trash2 className="h-4 w-4" /> Clear
            </button>
            <div className="ml-auto flex gap-2">
              <button
                type="button"
                data-testid="reconstruct-skip"
                onClick={handleSkip}
                className="min-h-12 rounded-xl bg-zinc-800 px-4 text-sm font-semibold text-zinc-300 hover:bg-zinc-700"
              >
                Skip
              </button>
              <button
                type="button"
                data-testid="reconstruct-submit"
                onClick={handleSubmit}
                className="min-h-12 rounded-xl bg-sky-600 px-5 text-sm font-semibold text-white hover:bg-sky-500"
              >
                Submit <span className="text-sky-200">(Enter)</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div
          className="flex w-full max-w-xl flex-col gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4"
          data-testid="reconstruct-summary"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-2xl font-bold tabular-nums">{Math.round(grade.accuracy * 100)}% accuracy</span>
            <span className="text-xs tabular-nums text-zinc-400" data-testid="reconstruct-counts">
              {grade.correct.length} correct · {grade.displaced.length} displaced · {grade.wrong.length} wrong ·{' '}
              {grade.missing.length} missing · {grade.phantom.length} extra
            </span>
          </div>

          {!grade.perfect ? (
            <ul className="flex max-h-40 flex-col gap-1 overflow-y-auto text-sm text-zinc-300">
              {grade.displaced.map((d, i) => (
                <li key={`d-${i}`}>
                  {PIECE_NAMES[d.piece]} {d.actual} → you put {d.placed}
                </li>
              ))}
              {grade.wrong.map((w) => (
                <li key={`w-${w.square}`}>
                  {PIECE_NAMES[w.expected]} {w.square} → you put {PIECE_NAMES[w.got].toLowerCase()}
                </li>
              ))}
              {grade.missing.map((m) => (
                <li key={`m-${m.square}`}>
                  Missing: {PIECE_NAMES[m.piece].toLowerCase()} {m.square}
                </li>
              ))}
              {grade.phantom.map((p) => (
                <li key={`p-${p.square}`}>
                  Extra: {PIECE_NAMES[p.piece].toLowerCase()} {p.square}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-emerald-400">Perfect reconstruction.</p>
          )}

          <button
            type="button"
            data-testid="reconstruct-continue"
            onClick={handleContinue}
            className="min-h-12 self-center rounded-xl bg-sky-600 px-6 py-2 font-semibold text-white hover:bg-sky-500"
          >
            Continue <span className="text-sky-200">(Enter)</span>
          </button>
        </div>
      )}
    </div>
  );
}
