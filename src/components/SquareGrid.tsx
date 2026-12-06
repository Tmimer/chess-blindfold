// One SVG board for everything in M1: the label-free click board, the 8x8 heatmap,
// and the mini board with rays. (chessground joins in M2, when pieces appear.)

import type { PointerEvent as ReactPointerEvent } from 'react';
import type { Orientation, PieceKind, Square } from '../db/schema';
import {
  ALL_SQUARES,
  FILES,
  RANKS,
  getSquareColor,
  pointToScreenPos,
  screenToSquare,
  squareToScreen,
} from '../engine/geometry';

export type SquareMark = 'target' | 'correct' | 'wrong' | 'selected' | 'ray' | 'endpoint';

export interface SquareGridProps {
  orientation: Orientation;
  /** File letters / rank numbers on the edges. Off for the blindfold drills. */
  showCoordinates?: boolean;
  /** Per-square fill override (heatmap). Squares not listed use the board colour. */
  fills?: Partial<Record<Square, string>>;
  marks?: Partial<Record<Square, SquareMark>>;
  /** Small text drawn inside a square (heatmap values). */
  labels?: Partial<Record<Square, string>>;
  pieces?: Partial<Record<Square, PieceKind>>;
  /** M5: any piece glyph by square (rook, queen, pawn...), drawn like `pieces`. */
  glyphs?: Partial<Record<Square, string>>;
  onSquarePointerDown?: (square: Square, event: ReactPointerEvent<SVGSVGElement>) => void;
  onSquareHover?: (square: Square | null) => void;
  className?: string;
  ariaLabel?: string;
  /** Test hook. */
  testId?: string;
}

const LIGHT = 'var(--board-light)';
const DARK = 'var(--board-dark)';

const MARK_STYLE: Record<SquareMark, { fill: string; stroke: string }> = {
  target: { fill: 'rgba(56,189,248,0.35)', stroke: 'rgb(56,189,248)' },
  correct: { fill: 'rgba(34,197,94,0.55)', stroke: 'rgb(34,197,94)' },
  wrong: { fill: 'rgba(239,68,68,0.55)', stroke: 'rgb(239,68,68)' },
  selected: { fill: 'rgba(250,204,21,0.35)', stroke: 'rgb(250,204,21)' },
  ray: { fill: 'rgba(168,85,247,0.30)', stroke: 'transparent' },
  endpoint: { fill: 'rgba(250,204,21,0.45)', stroke: 'rgb(250,204,21)' },
};

export const PIECE_GLYPH: Record<PieceKind, string> = { bishop: '♝', knight: '♞' };

function squareFromPointer(e: { clientX: number; clientY: number; currentTarget: Element }, orientation: Orientation): Square | null {
  const r = e.currentTarget.getBoundingClientRect();
  const pos = pointToScreenPos(e.clientX, e.clientY, r);
  return pos ? screenToSquare(pos, orientation) : null;
}

export function SquareGrid({
  orientation,
  showCoordinates = false,
  fills,
  marks,
  labels,
  pieces,
  glyphs,
  onSquarePointerDown,
  onSquareHover,
  className,
  ariaLabel,
  testId,
}: SquareGridProps) {
  const interactive = onSquarePointerDown !== undefined;
  return (
    <svg
      viewBox="0 0 8 8"
      className={`block aspect-square w-full select-none ${interactive ? 'cursor-pointer touch-none' : ''} ${className ?? ''}`}
      role={interactive ? 'grid' : 'img'}
      aria-label={ariaLabel ?? 'chessboard'}
      data-testid={testId}
      data-orientation={orientation}
      onPointerDown={
        interactive
          ? (e) => {
              if (e.button !== 0) return;
              const sq = squareFromPointer(e, orientation);
              if (sq) onSquarePointerDown(sq, e);
            }
          : undefined
      }
      onPointerMove={onSquareHover ? (e) => onSquareHover(squareFromPointer(e, orientation)) : undefined}
      onPointerLeave={onSquareHover ? () => onSquareHover(null) : undefined}
    >
      {ALL_SQUARES.map((sq) => {
        const { col, row } = squareToScreen(sq, orientation);
        const base = getSquareColor(sq) === 'light' ? LIGHT : DARK;
        const mark = marks?.[sq];
        const label = labels?.[sq];
        const piece = pieces?.[sq];
        const glyph = piece ? PIECE_GLYPH[piece] : glyphs?.[sq];
        return (
          <g key={sq} data-square={sq}>
            <rect x={col} y={row} width={1} height={1} fill={fills?.[sq] ?? base} />
            {mark && (
              <rect
                x={col + 0.03}
                y={row + 0.03}
                width={0.94}
                height={0.94}
                fill={MARK_STYLE[mark].fill}
                stroke={MARK_STYLE[mark].stroke}
                strokeWidth={0.06}
              />
            )}
            {glyph && (
              <text x={col + 0.5} y={row + 0.78} textAnchor="middle" fontSize={0.8} fill="#f8fafc" stroke="#0f172a" strokeWidth={0.03}>
                {glyph}
              </text>
            )}
            {label && (
              <text x={col + 0.5} y={row + 0.62} textAnchor="middle" fontSize={0.3} fill="#f8fafc" fontWeight={600}>
                {label}
              </text>
            )}
          </g>
        );
      })}
      {showCoordinates &&
        [0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
          const file = orientation === 'white' ? FILES[i] : FILES[7 - i];
          const rank = orientation === 'white' ? RANKS[7 - i] : RANKS[i];
          return (
            <g key={`c${i}`} fontSize={0.22} fill="#0f172a" fontWeight={700} pointerEvents="none">
              <text x={i + 0.94} y={7.95} textAnchor="end">
                {file}
              </text>
              <text x={0.05} y={i + 0.24}>
                {rank}
              </text>
            </g>
          );
        })}
    </svg>
  );
}
