// "Promote to?" for a pawn moved to the last rank on a board (Ghost-Ply, games, Replay). Typing
// and voice name the piece themselves; the board used to queen without asking.

import type { InputMethod, Orientation } from '../db/schema';
import type { PromotionPiece } from '../engine/chess';
import { pointerInputMethod } from '../engine/drill';
import { useHotkeys } from '../hooks/useHotkeys';

const PIECES: readonly { piece: PromotionPiece; name: string; glyph: string }[] = [
  { piece: 'q', name: 'Queen', glyph: '♛' },
  { piece: 'r', name: 'Rook', glyph: '♜' },
  { piece: 'b', name: 'Bishop', glyph: '♝' },
  { piece: 'n', name: 'Knight', glyph: '♞' },
];

export interface PromotionPickerProps {
  color: Orientation;
  square: string;
  /** null = cancelled. */
  onPick: (piece: PromotionPiece | null, event: { timeStamp: number; inputMethod: InputMethod }) => void;
}

export function PromotionPicker({ color, square, onPick }: PromotionPickerProps) {
  const key = (piece: PromotionPiece | null) => (e: KeyboardEvent) =>
    onPick(piece, { timeStamp: e.timeStamp, inputMethod: 'keyboard' });
  useHotkeys({ q: key('q'), r: key('r'), b: key('b'), n: key('n'), Escape: key(null) });
  const tone =
    color === 'white'
      ? 'border-zinc-600 bg-zinc-800 text-white hover:bg-zinc-700'
      : 'border-zinc-400 bg-zinc-300 text-zinc-950 hover:bg-zinc-200';
  return (
    <div
      role="group"
      aria-label={`Promote on ${square}`}
      data-testid="promotion-picker"
      className="flex w-full max-w-md flex-wrap items-center justify-center gap-2 rounded-2xl border border-sky-700/60 bg-sky-950/40 p-2"
    >
      <span className="text-sm font-semibold text-sky-200">Promote on {square}:</span>
      {PIECES.map(({ piece, name, glyph }) => (
        <button
          key={piece}
          type="button"
          aria-label={name}
          data-testid={`promote-${piece}`}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            onPick(piece, { timeStamp: e.timeStamp, inputMethod: pointerInputMethod(e.pointerType) });
          }}
          className={`flex min-h-12 min-w-12 items-center justify-center rounded-xl border text-2xl leading-none ${tone}`}
        >
          {glyph}
        </button>
      ))}
      <button
        type="button"
        data-testid="promote-cancel"
        onClick={(e) => onPick(null, { timeStamp: e.timeStamp, inputMethod: 'pointer' })}
        className="min-h-12 rounded-xl px-3 text-sm text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
      >
        Cancel
      </button>
    </div>
  );
}
