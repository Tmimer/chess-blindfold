// Listening stretch (M5 commute R30 + M7 Replay library): the opening of a game read aloud
// from move 1, no board, then two "what is on e5?" checks answered by voice. Pure.

import type { PgnLibraryEntry } from '../db/schema';
import { playLine, pieceAt, type PieceCode } from '../engine/chess';
import type { ListenSource } from '../engine/commute';
import { pickSquareCheck, type SquareCheck } from '../engine/ghostPly';
import { parsePgnGames, type ParsedGame, type ReplayMove } from '../engine/repertoire';
import { pickOne, type Rng } from '../engine/rng';
import { spokenSan } from '../engine/speech';

export type StretchOrigin = 'library' | 'classics';

export interface ListenStretch {
  /** "Kasparov – Topalov" (or the library entry name when player headers are missing). */
  title: string;
  moves: ReplayMove[];
  /** One spoken line per ply: "1. e4" -> "One. e4", Black's plies just the move. */
  spoken: string[];
  /** Position after the read plies. */
  fen: string;
  checks: SquareCheck[];
  /** M7: where this game came from. */
  source?: StretchOrigin;
  /** M7: library entry name (e.g. "My Sicilian.pgn"). */
  entryName?: string;
  /** M7: true when 'library' was requested but no library game fit `plies`, so a classic was used. */
  fellBackToClassics?: boolean;
}

export interface StretchEntry {
  game: ParsedGame;
  source: StretchOrigin;
  entryName: string;
}

const NUM = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];

/** Games that are standard-start and long enough for `plies`. */
export function stretchCandidates(games: readonly ParsedGame[], plies: number, startFen: string): ParsedGame[] {
  return games.filter((g) => g.startFen === startFen && g.moves.length > plies);
}

/** Clean spoken/display title; avoids "? – ?" on headerless pasted PGNs. */
export function stretchTitle(game: ParsedGame, fallbackTitle?: string): string {
  const white = game.headers.White?.trim();
  const black = game.headers.Black?.trim();
  const hasWhite = Boolean(white && white !== '?');
  const hasBlack = Boolean(black && black !== '?');
  if (!hasWhite && !hasBlack) return fallbackTitle?.trim() || 'Opening game';
  return `${white || '?'} – ${black || '?'}`;
}

/**
 * The first `plies` plies of `game`, spoken, plus `checkCount` distinct square checks on squares
 * the moves touched (or near the last one), as in Ghost-Ply.
 */
export function buildListenStretch(
  game: ParsedGame,
  plies: number,
  rng: Rng,
  checkCount = 2,
  meta?: { source?: StretchOrigin; entryName?: string; fellBackToClassics?: boolean },
): ListenStretch {
  const moves = game.moves.slice(0, plies);
  const played = playLine(game.startFen, moves.map((m) => m.uci));
  const fen = played.length ? played[played.length - 1]!.fenAfter : game.startFen;
  const spoken = moves.map((m, i) => (i % 2 === 0 ? `${NUM[i / 2] ?? String(i / 2 + 1)}. ${spokenSan(m.san)}` : spokenSan(m.san)));
  const narration = moves.map((m) => ({ uci: m.uci, san: m.san, color: 'white' as const, label: '' }));
  const checks: SquareCheck[] = [];
  for (let i = 0; i < 20 && checks.length < checkCount; i++) {
    const c = pickSquareCheck(narration, fen, rng);
    if (!checks.some((x) => x.square === c.square)) checks.push(c);
  }
  const stretch: ListenStretch = {
    title: stretchTitle(game, meta?.entryName),
    moves,
    spoken,
    fen,
    checks,
  };
  if (meta?.source) stretch.source = meta.source;
  if (meta?.entryName) stretch.entryName = meta.entryName;
  if (meta?.fellBackToClassics) stretch.fellBackToClassics = true;
  return stretch;
}

export function pickStretch(games: readonly ParsedGame[], plies: number, startFen: string, rng: Rng): ListenStretch | null {
  const pool = stretchCandidates(games, plies, startFen);
  return pool.length ? buildListenStretch(pickOne(rng, pool), plies, rng) : null;
}

/** M7: parse user-added Replay library entries (excluding the built-in classics entry). */
export function libraryStretchEntries(
  entries: readonly Pick<PgnLibraryEntry, 'name' | 'pgn' | 'builtIn'>[],
): StretchEntry[] {
  const out: StretchEntry[] = [];
  for (const e of entries) {
    if (e.builtIn) continue;
    for (const game of parsePgnGames(e.pgn)) {
      out.push({ game, source: 'library', entryName: e.name });
    }
  }
  return out;
}

/** M7: parse bundled classics PGN into tagged stretch entries. */
export function classicsStretchEntries(pgn: string, entryName = 'Classic games'): StretchEntry[] {
  return parsePgnGames(pgn).map((game) => ({ game, source: 'classics', entryName }));
}

export interface StretchPoolSelection {
  pool: StretchEntry[];
  libraryEligible: number;
  classicsEligible: number;
  fellBackToClassics: boolean;
}

/** M7: filter user library and classics to games fitting `plies` from `startFen`, respecting `source`. */
export function selectStretchPool(opts: {
  source: ListenSource;
  library: readonly StretchEntry[];
  classics: readonly StretchEntry[];
  plies: number;
  startFen: string;
}): StretchPoolSelection {
  const fits = (e: StretchEntry) => e.game.startFen === opts.startFen && e.game.moves.length > opts.plies;
  const libraryQual = opts.library.filter(fits);
  const classicsQual = opts.classics.filter(fits);

  if (opts.source === 'classics') {
    return {
      pool: classicsQual,
      libraryEligible: libraryQual.length,
      classicsEligible: classicsQual.length,
      fellBackToClassics: false,
    };
  }
  if (opts.source === 'library') {
    if (libraryQual.length > 0) {
      return {
        pool: libraryQual,
        libraryEligible: libraryQual.length,
        classicsEligible: classicsQual.length,
        fellBackToClassics: false,
      };
    }
    return {
      pool: classicsQual,
      libraryEligible: 0,
      classicsEligible: classicsQual.length,
      fellBackToClassics: classicsQual.length > 0,
    };
  }
  return {
    pool: [...libraryQual, ...classicsQual],
    libraryEligible: libraryQual.length,
    classicsEligible: classicsQual.length,
    fellBackToClassics: false,
  };
}

/** M7: pick one listening stretch from the selected pool (library, classics, or both). */
export function pickStretchFromPool(opts: {
  source: ListenSource;
  library: readonly StretchEntry[];
  classics: readonly StretchEntry[];
  plies: number;
  startFen: string;
  rng: Rng;
}): ListenStretch | null {
  const sel = selectStretchPool(opts);
  if (sel.pool.length === 0) return null;
  const chosen = pickOne(opts.rng, sel.pool);
  return buildListenStretch(chosen.game, opts.plies, opts.rng, 2, {
    source: chosen.source,
    entryName: chosen.entryName,
    fellBackToClassics: sel.fellBackToClassics,
  });
}

const NAMES: Record<string, string> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight', P: 'pawn' };

/** "a white knight" / "nothing". */
export function spokenPiece(p: PieceCode | 'empty'): string {
  return p === 'empty' ? 'nothing' : `a ${p[0] === 'w' ? 'white' : 'black'} ${NAMES[p[1]!]}`;
}

/** What is said after a check answer. */
export function checkFeedbackLine(check: SquareCheck, answer: PieceCode | 'empty' | null): string {
  if (answer === check.answer) return 'Right.';
  return `No, ${check.square} has ${spokenPiece(check.answer)}.`;
}

/** Re-derive the answer from the FEN (used by tests and as a guard). */
export function answerAt(fen: string, square: SquareCheck['square']): PieceCode | 'empty' {
  return pieceAt(fen, square) ?? 'empty';
}
