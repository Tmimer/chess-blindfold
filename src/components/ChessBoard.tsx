// Minimal React wrapper around chessground (no third-party React wrapper).
// Board with pieces for M2+: Ghost-Ply (frozen board + square picking) and the
// progressive-visibility blindfold games (Pillar 3).

import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Config } from 'chessground/config';
import type { Key } from 'chessground/types';
import 'chessground/assets/chessground.base.css';
import 'chessground/assets/chessground.cburnett.css';
import { useEffect, useRef } from 'react';
import type { Orientation, Square } from '../db/schema';
import { sideToMove } from '../engine/chess';

/** How much of the position is drawn. Pillar 3 fades from normal to empty. */
export type Visibility = 'normal' | 'disks' | 'pawns' | 'empty';

export type BoardMark = 'selected' | 'correct' | 'wrong' | 'target' | 'zone';

export interface ChessBoardProps {
  fen: string;
  orientation: Orientation;
  visibility?: Visibility;
  /** File/rank labels. Off by default (blindfold training). */
  coordinates?: boolean;
  lastMove?: readonly [Square, Square];
  marks?: Partial<Record<Square, BoardMark>>;
  /**
   * Legal moves the user may make by drag or click (Pillar 3). Omit for a view-only board.
   * `color` is the side allowed to move.
   */
  movable?: { color: Orientation; dests: ReadonlyMap<Square, readonly Square[]> };
  /** Destination dots; never shown on a faded board, whatever this says. */
  showDests?: boolean;
  onMove?: (from: Square, to: Square) => void;
  /** Every square click/tap, pieces or not (two-click move entry on a frozen board). */
  onSquareSelect?: (square: Square) => void;
  className?: string;
  testId?: string;
}

function toConfig(p: ChessBoardProps): Config {
  const custom = new Map<Key, string>();
  for (const [sq, mark] of Object.entries(p.marks ?? {})) if (mark) custom.set(sq as Key, `bt-${mark}`);
  const interactive = p.movable !== undefined || p.onSquareSelect !== undefined;
  // What a faded board must not give away: the drag ghost is the real piece drawn at 30%, the
  // destination dots show what stands there and how it moves, and on the empty board the
  // last-move squares mark pieces too.
  const visibility = p.visibility ?? 'normal';
  const faded = visibility !== 'normal';
  return {
    fen: p.fen,
    turnColor: sideToMove(p.fen),
    orientation: p.orientation,
    coordinates: p.coordinates ?? false,
    viewOnly: !interactive,
    lastMove: p.lastMove && visibility !== 'empty' ? ([...p.lastMove] as Key[]) : undefined,
    highlight: { lastMove: true, check: true, custom },
    animation: { enabled: true, duration: 150 },
    selectable: { enabled: p.movable !== undefined },
    draggable: { enabled: p.movable !== undefined, showGhost: !faded },
    movable: p.movable
      ? {
          free: false,
          color: p.movable.color,
          dests: new Map([...p.movable.dests].map(([k, v]) => [k as Key, [...v] as Key[]])),
          showDests: !faded && (p.showDests ?? true),
        }
      : { free: false, color: undefined, dests: new Map() },
    premovable: { enabled: false },
    drawable: { enabled: false, visible: true },
  };
}

export function ChessBoard(props: ChessBoardProps) {
  const elRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<Api | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  const interactive = props.movable !== undefined || props.onSquareSelect !== undefined;

  useEffect(() => {
    if (!elRef.current) return;
    const api = Chessground(elRef.current, {
      ...toConfig(propsRef.current),
      events: {
        move: (orig, dest) => propsRef.current.onMove?.(orig as Square, dest as Square),
        select: (key) => propsRef.current.onSquareSelect?.(key as Square),
      },
    });
    apiRef.current = api;
    return () => {
      api.destroy();
      apiRef.current = null;
    };
  }, [interactive]);

  useEffect(() => {
    apiRef.current?.set(toConfig(props));
  });

  return (
    <div
      className={`bt-board bt-vis-${props.visibility ?? 'normal'} aspect-square w-full ${props.className ?? ''}`}
      data-testid={props.testId}
      data-orientation={props.orientation}
      data-visibility={props.visibility ?? 'normal'}
    >
      <div ref={elRef} className="h-full w-full" />
    </div>
  );
}
