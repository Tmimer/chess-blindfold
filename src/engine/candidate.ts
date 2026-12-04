// Grade a proposed move with the engine: best move and score at depth 12, then the score
// after the user's move at depth 11 (negated back to the mover's point of view).

import { Chess } from 'chess.js';
import { gradeCandidate, negateScore, type CandidateGrade, type EngineScore } from './repertoire';
import type { BestMove } from './uci';

export interface CandidateEngine {
  bestMove(fen: string, opts: { depth?: number }): Promise<BestMove>;
}

export interface CandidateResult {
  played: string;
  playedSan: string;
  best: string | null;
  bestSan: string | null;
  loss: number;
  grade: CandidateGrade;
}

export function scoreOf(info: BestMove['info']): EngineScore {
  if (!info) return {};
  if (info.mate !== undefined) return { mate: info.mate };
  return { cp: info.scoreCp ?? 0 };
}

function sanOf(fen: string, uci: string | null): string | null {
  if (!uci) return null;
  try {
    return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
  } catch {
    return null;
  }
}

/** `played` must be a legal UCI move in `fen`. */
export async function gradeCandidateMove(engine: CandidateEngine, fen: string, played: string): Promise<CandidateResult> {
  const best = await engine.bestMove(fen, { depth: 12 });
  const bestScore = scoreOf(best.info);
  const chess = new Chess(fen);
  const m = chess.move({ from: played.slice(0, 2), to: played.slice(2, 4), promotion: played[4] });
  let playedScore: EngineScore;
  if (best.uci === played) playedScore = bestScore;
  else if (chess.isCheckmate()) playedScore = { mate: 1 };
  else if (chess.isDraw() || chess.isStalemate()) playedScore = { cp: 0 };
  else playedScore = negateScore(scoreOf((await engine.bestMove(chess.fen(), { depth: 11 })).info));
  const { loss, grade } = gradeCandidate(bestScore, playedScore);
  return { played, playedSan: m.san, best: best.uci, bestSan: sanOf(fen, best.uci), loss, grade };
}
