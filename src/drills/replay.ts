// Pillar 4 replay plan: where playback stops for a quadrant audit or a candidate-move
// prompt. Pure; the Replay page drives the timer and the UI.

import { Chess } from 'chess.js';
import type { ParsedGame } from '../engine/repertoire';
import {
  QUADRANTS,
  WEAKEST_QUADRANT,
  auditSchedule,
  busiestQuadrant,
  quadrantSquares,
  weakestQuadrant,
  type PastAudit,
  type Quadrant,
} from '../engine/repertoire';
import { placementFromFen } from '../engine/reconstruct';

export type Side = 'w' | 'b';

export interface ReplayPlan {
  /** Ply indices after which an audit happens (see auditSchedule). */
  audits: number[];
  /**
   * Ply indices of moves the user is asked to predict BEFORE they are revealed.
   * One for every other audit (the 1st, 3rd, ...): the first move by the followed side
   * after that audit.
   */
  candidates: number[];
  /** fens[k] = position after k plies (fens[0] = start). */
  fens: string[];
}

export function moverOfPly(startFen: string, ply: number): Side {
  const first: Side = startFen.split(' ')[1] === 'b' ? 'b' : 'w';
  return ply % 2 === 0 ? first : first === 'w' ? 'b' : 'w';
}

export function positionsOf(game: ParsedGame): string[] {
  const chess = new Chess(game.startFen);
  const fens = [chess.fen()];
  for (const m of game.moves) {
    chess.move(m.san);
    fens.push(chess.fen());
  }
  return fens;
}

export function replayPlan(game: ParsedGame, follow: Side, auditEvery: number): ReplayPlan {
  const total = game.moves.length;
  const audits = auditSchedule(total, auditEvery);
  const candidates: number[] = [];
  audits.forEach((p, i) => {
    if (i % 2 !== 0) return;
    const c = moverOfPly(game.startFen, p + 1) === follow ? p + 1 : p + 2;
    if (c < total) candidates.push(c);
  });
  return { audits, candidates, fens: positionsOf(game) };
}

export type ReplayStop = { kind: 'audit'; ply: number } | { kind: 'candidate'; ply: number } | null;

/**
 * What must happen before the next move is revealed, given `revealed` plies shown so far
 * and the stops already done. Audits come first (they are about the position after the
 * last revealed ply), then a candidate prompt for the next move.
 */
export function pendingStop(
  plan: Pick<ReplayPlan, 'audits' | 'candidates'>,
  revealed: number,
  done: { audits: ReadonlySet<number>; candidates: ReadonlySet<number> },
): ReplayStop {
  const last = revealed - 1;
  if (plan.audits.includes(last) && !done.audits.has(last)) return { kind: 'audit', ply: last };
  if (plan.candidates.includes(revealed) && !done.candidates.has(revealed)) return { kind: 'candidate', ply: revealed };
  return null;
}

export type AuditReason = 'Your weakest area lately' | 'Not audited yet' | 'Most pieces';

/** Pick which quadrant an audit should test and explain why it was chosen. */
export function chooseAuditQuadrant(
  fen: string,
  follow: Side,
  mode: 'weakest' | 'busiest' | undefined,
  pastAudits: readonly PastAudit[],
): { quadrant: Quadrant; reason: AuditReason } {
  if (mode === 'busiest') {
    return { quadrant: busiestQuadrant(fen, follow), reason: 'Most pieces' };
  }
  const placed = placementFromFen(fen);
  const hasCandidate = QUADRANTS.some(
    (q) => quadrantSquares(q).filter((s) => placed[s]).length >= WEAKEST_QUADRANT.minPieces,
  );
  if (!hasCandidate) {
    return { quadrant: busiestQuadrant(fen, follow), reason: 'Most pieces' };
  }
  const quadrant = weakestQuadrant(fen, follow, pastAudits);
  const audited = pastAudits.some((a) => a.quadrant === quadrant);
  return { quadrant, reason: audited ? 'Your weakest area lately' : 'Not audited yet' };
}

/**
 * An audit that earns credit: every piece right and none invented. `phantom` is checked as well as
 * the accuracy because audits stored before 2026-12-19 scored 100% in spite of extra pieces.
 */
export function isPerfectAudit(a: { accuracy: number; phantom: number; skipped: boolean }): boolean {
  return !a.skipped && a.accuracy === 1 && a.phantom === 0;
}

/** Library name for pasted games: "Morphy – Anderssen" / "Morphy – Anderssen (+2 more)". */
export function pastedName(games: readonly ParsedGame[]): string {
  const h = games[0]?.headers;
  if (!h?.White && !h?.Black) return games.length > 1 ? `Pasted games (${games.length})` : 'Pasted game';
  const first = `${h.White ?? '?'} – ${h.Black ?? '?'}`;
  return games.length > 1 ? `${first} (+${games.length - 1} more)` : first;
}

/** "1. e4 e5 2. Nf3" style text for the first `revealed` moves. */
export function moveListText(game: ParsedGame, revealed: number): string {
  const first = moverOfPly(game.startFen, 0);
  let moveNo = Number(game.startFen.split(' ')[5] ?? '1') || 1;
  const parts: string[] = [];
  for (let k = 0; k < revealed && k < game.moves.length; k++) {
    const side = moverOfPly(game.startFen, k);
    if (side === 'w') parts.push(`${moveNo}. ${game.moves[k]!.san}`);
    else parts.push(k === 0 && first === 'b' ? `${moveNo}... ${game.moves[k]!.san}` : game.moves[k]!.san);
    if (side === 'b') moveNo++;
  }
  return parts.join(' ');
}
