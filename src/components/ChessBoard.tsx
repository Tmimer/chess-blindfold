// Minimal React wrapper around chessground (no third-party React wrapper).
// Board with pieces for M2+: Ghost-Ply (frozen board + square picking) and the
// progressive-visibility blindfold games (Pillar 3).

import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import 'chessground/assets/chessground.base.css';
import 'chessground/assets/chessground.cburnett.css';
import { useEffect, useRef, useState } from 'react';
import type { Square } from '../db/schema';
import { boardConfigKey, toConfig, type ChessBoardProps } from './boardConfig';

export type { BoardMark, ChessBoardProps, Visibility } from './boardConfig';

export function ChessBoard(props: ChessBoardProps) {
  const elRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<Api | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  // Chessground has already moved the piece when it reports a user move. Re-apply the
  // config after the parent's update, whether or not it took the move.
  const [moveTick, setMoveTick] = useState(0);
  const key = `${boardConfigKey(toConfig(props))}|${moveTick}`;

  // One Chessground per board. It binds its input listeners only if created interactive,
  // so it is always created that way and viewOnly is switched with set() (P2-4: it used
  // to be destroyed and rebuilt whenever the board became interactive or view-only).
  useEffect(() => {
    if (!elRef.current) return;
    const api = Chessground(elRef.current, {
      ...toConfig(propsRef.current),
      viewOnly: false,
      events: {
        move: (orig, dest) => {
          propsRef.current.onMove?.(orig as Square, dest as Square);
          setMoveTick((n) => n + 1);
        },
        select: (key) => propsRef.current.onSquareSelect?.(key as Square),
      },
    });
    apiRef.current = api;
    return () => {
      api.destroy();
      apiRef.current = null;
    };
  }, []);

  // Update only when the config changes, not on every render (P2-4).
  useEffect(() => {
    const api = apiRef.current;
    if (!api) return;
    const config = toConfig(propsRef.current);
    // A board turning view-only drops any half-made move (rebuilding it used to do that).
    if (config.viewOnly) api.cancelMove();
    api.set(config);
    api.state.dom.elements.wrap.classList.toggle('manipulable', !config.viewOnly);
  }, [key]);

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
