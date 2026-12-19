// Spoken input -> moves, squares, pieces and choices. Pure: no Web Speech here.
//
// Moves are matched ONLY against the legal moves of the position: every legal move is
// rendered in the ways people say it ("knight f3", "g1 f3", "e takes d5", "castles"),
// the transcript is normalised to the same token alphabet, and a weighted token edit
// distance picks the closest move. A clear winner is accepted; a near tie is reported
// as ambiguous so the UI can ask "did you mean ...?".

import { Chess } from 'chess.js';
import type { Square } from '../db/schema';
import type { PieceCode } from './chess';

/**
 * Token alphabet: files 'a'..'h', ranks '1'..'8', pieces 'K' 'Q' 'R' 'B' 'N' 'P',
 * capture 'x', promotion '=', castling 'OO' / 'OOO' / 'CASTLE' (side not said), 'b*' (the
 * b-file in "b takes ...", not a bishop), the ambiguous word 'to'
 * (filler or "two"), and '?' for an unknown word.
 */
export type Token = string;

const FILES = 'abcdefgh';
const RANKS = '12345678';

const WORDS: Record<string, Token> = {};
function words(tok: Token, ...ws: string[]) {
  for (const w of ws) WORDS[w] = tok;
}
words('a', 'a', 'ay', 'alpha', 'eh');
words('b', 'b', 'be', 'bee', 'bravo');
words('c', 'c', 'see', 'sea', 'si', 'cee', 'charlie');
words('d', 'd', 'dee', 'delta');
words('e', 'e', 'ee', 'echo');
words('f', 'f', 'ef', 'eff', 'foxtrot');
words('g', 'g', 'gee', 'jee', 'ji', 'golf');
words('h', 'h', 'aitch', 'haitch', 'age', 'each', 'hotel');
words('1', '1', 'one', 'won');
words('2', '2', 'two', 'too');
words('3', '3', 'three', 'tree', 'free');
words('4', '4', 'four', 'for', 'fore');
words('5', '5', 'five');
words('6', '6', 'six', 'sicks');
words('7', '7', 'seven');
words('8', '8', 'eight', 'ate');
words('to', 'to');
words('K', 'king', 'kings');
words('Q', 'queen', 'queens');
words('R', 'rook', 'rooks', 'rock', 'ruck', 'brook');
words('B', 'bishop', 'bishops');
words('N', 'knight', 'knights', 'night', 'nite', 'horse');
words('P', 'pawn', 'pawns', 'pond', 'porn', 'prawn', 'upon');
words('x', 'x', 'ex', 'takes', 'take', 'taking', 'taken', 'took', 'captures', 'capture', 'captured', 'capturing', 'times');
words('=', '=', 'promotes', 'promote', 'promoting', 'promotion', 'equals', 'becomes', 'underpromotes', 'underpromote', 'underpromotion');

/** Words that carry no move information. */
const FILLER = new Set([
  'check', 'checkmate', 'mate', 'plus', 'um', 'uh', 'er', 'erm', 'please', 'then', 'i', "i'll", 'play', 'move',
  'moves', 'go', 'the', 'and', 'ok', 'okay', "let's", 'lets', 'my', 'on', 'square', 'with', 'from', 'into',
  'en', 'passant', 'passing', 'double', 'discovered', 'file',
]);

/** Letters inside a SAN-like word ("nf3", "exd5", "e8q"). */
const LETTER: Record<string, Token> = { k: 'K', q: 'Q', r: 'R', n: 'N', p: 'P', x: 'x', '=': '=' };
const SAN_LIKE = /^[kqrbnpa-h1-8x=+#]{2,7}$/;

/**
 * "castle(s)/castling" in any wording -> OO or OOO. One rule instead of a list of phrases:
 * any mention of queen or long means long; a bare "castles" (token CASTLE) means short unless only
 * long is legal. ("castles queen's side" used to be heard as
 * kingside castling, because only the bare "castles" in it was recognised.)
 */
function castlingWords(s: string): string {
  if (!/\bcastl/.test(s)) return s;
  const long = /\b(queen|long|big)/.test(s);
  const short = /\b(king|short|small)/.test(s);
  const rest = s.replace(/\b(?:castl\w*|long|big|short|small|side|(?:queen|king)(?:'s|s)?(?: ?side)?)(?![a-z'])/g, ' ');
  return `${rest} ${long ? 'OOO' : short ? 'OO' : 'CASTLE'} `;
}

/** Transcript -> tokens. */
export function tokenize(transcript: string): Token[] {
  let s = castlingWords(` ${transcript.toLowerCase()} `);
  s = s
    .replace(/\b(o[- ]?o[- ]?o|0[- ]?0[- ]?0|zero[- ]zero[- ]zero|oh[- ]oh[- ]oh)\b/g, ' OOO ')
    .replace(/\b(o[- ]?o|0[- ]?0|zero[- ]zero|oh[- ]oh)\b/g, ' OO ')
    .replace(/\bbefore\b/g, ' b 4 ')
    // The article, not the a-file: "a knight to f3". "a pawn" stays: it can mean the a-pawn.
    .replace(/\ba (?=(?:king|queen|rook|bishop|knight|night)\b)/g, ' ')
    .replace(/[.,!?;:"()]/g, ' ')
    .replace(/-/g, ' ');
  const out: Token[] = [];
  for (const raw of s.split(/\s+/).filter(Boolean)) {
    if (raw === 'OO' || raw === 'OOO' || raw === 'CASTLE') {
      out.push(raw);
      continue;
    }
    if (SAN_LIKE.test(raw) && /[1-8]/.test(raw)) {
      for (const ch of raw) {
        if (ch === '+' || ch === '#') continue;
        if (FILES.includes(ch)) out.push(ch);
        else if (RANKS.includes(ch)) out.push(ch);
        else if (LETTER[ch]) out.push(LETTER[ch]!);
      }
      continue;
    }
    const tok = WORDS[raw];
    if (tok !== undefined) out.push(tok);
    else if (FILLER.has(raw)) continue;
    else if (raw.length === 1 && LETTER[raw]) out.push(LETTER[raw]!);
    else out.push('?');
  }
  // "b takes c4" is the pawn; a bishop is called a bishop. ("b c4" stays open to both.)
  return out.map((tok, i) => (tok === 'b' && out[i + 1] === 'x' && !/\bbx/.test(s) ? 'b*' : tok));
}

const isFile = (t: Token) => t.length === 1 && FILES.includes(t);
const isRank = (t: Token) => t.length === 1 && RANKS.includes(t);
const isPiece = (t: Token) => t.length === 1 && 'KQRBNP'.includes(t);
/** Files whose spoken names rhyme ("bee", "see", "dee", "ee", "gee"). */
const RHYMING_FILES = new Set(['b', 'c', 'd', 'e', 'g']);

function subCost(t: Token, f: Token): number {
  if (t === f) return 0;
  if (t === 'to' && f === '2') return 0;
  if (isFile(t) && isFile(f)) return RHYMING_FILES.has(t) && RHYMING_FILES.has(f) ? 0.7 : 1.2;
  if (t === 'b' && f === 'B') return 0.2;
  if (isPiece(t) && isPiece(f)) return 1.5; // homophones are mapped in tokenize; a different piece is a different move
  if (t === 'b*') return f === 'b' ? 0 : f === 'B' ? 0.6 : 1.2;
  // A bare "castles" may be long when only long is legal. "Castles queenside" is never short:
  // it used to cost 0.6, so it played O-O whenever that was the only castling allowed.
  if (t === 'CASTLE') return f === 'OO' ? 0 : f === 'OOO' ? 0.6 : 1.2;
  return 1.2;
}
/** Cost of a transcript token that matches nothing in the form. */
function delCost(t: Token): number {
  if (t === 'to') return 0;
  if (t === 'P') return 0.2;
  if (t === 'x') return 0.3;
  if (t === '=') return 0.2;
  if (t === '?') return 0.4;
  return 1;
}
/** Cost of a form token the speaker did not say. */
function insCost(f: Token): number {
  if (f === 'P') return 0.1;
  if (f === '=') return 0.2;
  if (f === 'x') return 0.3;
  return 1;
}

export function tokenDistance(t: readonly Token[], f: readonly Token[]): number {
  const m = t.length;
  const n = f.length;
  const d: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 1; i <= m; i++) d[i]![0] = d[i - 1]![0]! + delCost(t[i - 1]!);
  for (let j = 1; j <= n; j++) d[0]![j] = d[0]![j - 1]! + insCost(f[j - 1]!);
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      d[i]![j] = Math.min(
        d[i - 1]![j]! + delCost(t[i - 1]!),
        d[i]![j - 1]! + insCost(f[j - 1]!),
        d[i - 1]![j - 1]! + subCost(t[i - 1]!, f[j - 1]!),
      );
    }
  }
  return d[m]![n]!;
}

function sanTokens(san: string): Token[] {
  const clean = san.replace(/[+#]/g, '');
  if (clean === 'O-O-O') return ['OOO'];
  if (clean === 'O-O') return ['OO'];
  return [...clean].map((ch) => ch);
}

interface Candidate {
  uci: string;
  san: string;
  forms: Token[][];
}

/** Every legal move with the ways it can be said. */
export function spokenForms(fen: string): Candidate[] {
  const moves = new Chess(fen).moves({ verbose: true });
  return moves.map((m) => {
    const uci = `${m.from}${m.to}${m.promotion ?? ''}`;
    const piece = m.piece.toUpperCase();
    const from = [...m.from];
    const to = [...m.to];
    const promo = m.promotion ? ['=', m.promotion.toUpperCase()] : [];
    const forms: Token[][] = [sanTokens(m.san), [piece, ...from, ...to, ...promo], [...from, ...to, ...promo]];
    if (piece === 'P' && m.captured) forms.push(['P', 'x', ...to, ...promo]);
    // "knight d2" without the SAN disambiguation: deliberately ties with the other knight,
    // so the result is 'ambiguous' and the UI can ask which one.
    if (piece !== 'P') forms.push([piece, ...(m.captured ? ['x'] : []), ...to]);
    if (m.isKingsideCastle() || m.isQueensideCastle()) forms.push(['K', ...to]);
    return { uci, san: m.san, forms };
  });
}

export interface MoveMatch {
  uci: string;
  san: string;
  distance: number;
}

export type SpokenMoveResult =
  | { status: 'ok'; move: MoveMatch; alternatives: MoveMatch[] }
  | { status: 'ambiguous'; alternatives: MoveMatch[] }
  | { status: 'none'; alternatives: MoveMatch[] };

/** Accept the best move when its distance is at most this... */
export const ACCEPT_DISTANCE = 1.0;
/** ...and the runner-up is at least this much worse. */
export const MIN_MARGIN = 0.5;
/** Penalty per rank for lower recogniser alternatives (transcripts[1], [2], ...). */
export const ALTERNATIVE_PENALTY = 0.5;

/**
 * Match one or more transcripts (recogniser alternatives, best first) to a legal move.
 * Returns the top few candidates in every case (best first) for a "did you mean" prompt.
 */
export function parseSpokenMove(fen: string, transcripts: string | readonly string[]): SpokenMoveResult {
  const list = (typeof transcripts === 'string' ? [transcripts] : transcripts).filter((t) => t.trim());
  const candidates = spokenForms(fen);
  if (candidates.length === 0 || list.length === 0) return { status: 'none', alternatives: [] };
  const scored: MoveMatch[] = candidates.map((c) => {
    let best = Infinity;
    list.forEach((tr, rank) => {
      const toks = tokenize(tr);
      if (toks.length === 0) return;
      for (const f of c.forms) best = Math.min(best, tokenDistance(toks, f) + rank * ALTERNATIVE_PENALTY);
    });
    return { uci: c.uci, san: c.san, distance: Math.round(best * 100) / 100 };
  });
  scored.sort((a, b) => a.distance - b.distance || a.san.localeCompare(b.san));
  const alternatives = scored.slice(0, 3);
  const [first, second] = scored;
  if (!first || !Number.isFinite(first.distance) || first.distance > ACCEPT_DISTANCE) {
    return { status: 'none', alternatives };
  }
  if (second && second.distance - first.distance < MIN_MARGIN - 1e-9) return { status: 'ambiguous', alternatives };
  return { status: 'ok', move: first, alternatives };
}

/** "e four", "echo 4", "E4" -> 'e4'. The first file followed by a rank wins; null if none. */
export function parseSpokenSquare(transcript: string): Square | null {
  const toks = tokenize(transcript).map((t) => (t === 'to' ? '2' : t));
  for (let i = 0; i + 1 < toks.length; i++) {
    if (isFile(toks[i]!) && isRank(toks[i + 1]!)) return `${toks[i]}${toks[i + 1]}` as Square;
  }
  return null;
}

const EMPTY_WORDS = /\b(empty|nothing|none|blank|free|no piece|vacant)\b/;

/**
 * "white knight" -> 'wN', "black pawn" -> 'bP', "empty" / "nothing" -> 'empty'.
 * Null when the colour or the piece is missing or contradictory.
 */
export function parseSpokenPiece(transcript: string): PieceCode | 'empty' | null {
  const s = transcript.toLowerCase();
  if (EMPTY_WORDS.test(s)) return 'empty';
  const white = /\bwhite\b/.test(s);
  const black = /\bblack\b/.test(s);
  if (white === black) return null;
  const pieces = tokenize(s.replace(/\b(white|black)\b/g, ' ')).filter(isPiece);
  const unique = [...new Set(pieces)];
  if (unique.length !== 1) return null;
  return `${white ? 'w' : 'b'}${unique[0]}` as PieceCode;
}

/**
 * Pick one option by its spoken synonyms (whole words). Null when none or several match.
 * Example: parseSpokenChoice("yeah", { yes: ['yes', 'yeah'], no: ['no', 'nope'] }) -> 'yes'.
 */
export function parseSpokenChoice<K extends string>(transcript: string, options: Record<K, readonly string[]>): K | null {
  const s = ` ${transcript.toLowerCase().replace(/[.,!?]/g, ' ')} `;
  const hits = (Object.keys(options) as K[]).filter((k) =>
    options[k].some((w) => s.includes(` ${w.toLowerCase()} `)),
  );
  return hits.length === 1 ? hits[0]! : null;
}

export const YES_NO = {
  yes: ['yes', 'yeah', 'yep', 'yup', 'correct', 'right', 'linked', 'true', 'affirmative'],
  no: ['no', 'nope', 'nah', 'not', 'wrong', 'false', 'negative'],
} as const;

export const LIGHT_DARK = {
  light: ['light', 'white', 'lite'],
  dark: ['dark', 'black'],
} as const;
