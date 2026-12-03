import type { BlindGameRecord, ReconstructionRecord } from '../db/schema';
import type { BlindGame, GameMove, Termination } from '../engine/blindGame';
import { playLine } from '../engine/chess';

const DAY_MS = 24 * 60 * 60 * 1000;

export function recordFromBlindGame(
  game: BlindGame,
  reconstructions: ReconstructionRecord[],
  illegalAttempts: number,
  endedAt?: number,
): BlindGameRecord {
  const rec: BlindGameRecord = {
    id: game.id,
    startedAt: game.startedAt,
    userColor: game.userColor,
    engineElo: game.engineElo,
    visibility: game.visibility,
    startFen: game.startFen,
    moves: game.moves.map((m) => m.uci),
    reconstructions,
    illegalAttempts,
  };
  if (game.status === 'over') {
    rec.endedAt = endedAt ?? Date.now();
    if (game.result !== undefined) rec.result = game.result;
    if (game.termination !== undefined) rec.termination = game.termination;
  }
  return rec;
}

export function blindGameFromRecord(rec: BlindGameRecord): BlindGame {
  const played = playLine(rec.startFen, rec.moves);
  const blackStarts = rec.startFen.split(' ')[1] === 'b';
  const moves: GameMove[] = played.map((p, i) => {
    const moverColor = blackStarts ? (i % 2 === 0 ? 'black' : 'white') : i % 2 === 0 ? 'white' : 'black';
    return {
      uci: p.uci,
      san: p.san,
      by: moverColor === rec.userColor ? 'user' : 'engine',
    };
  });
  return {
    id: rec.id,
    startedAt: rec.startedAt,
    userColor: rec.userColor,
    engineElo: rec.engineElo,
    visibility: rec.visibility,
    startFen: rec.startFen,
    moves,
    checkpointsDone: rec.reconstructions.map((r) => r.move),
    status: rec.result ? 'over' : 'playing',
    ...(rec.result !== undefined ? { result: rec.result } : {}),
    ...(rec.termination !== undefined ? { termination: rec.termination as Termination } : {}),
  };
}

export function canResumeBlindGame(rec: BlindGameRecord | undefined, now = Date.now()): boolean {
  return rec !== undefined && rec.result === undefined && now - rec.startedAt < DAY_MS;
}
