// Every word the app listens for, as a grammar for the offline (Vosk) recogniser.
//
// With a grammar, Vosk can only hear these words (in any order), so "e four" cannot come out
// as "he for". Anything else comes back as "[unk]", which is dropped. Chrome's online
// recogniser takes no grammar; its transcripts go through the same parsers.
//
// Keep this in step with the parsers: voice.ts (squares, pieces, moves, yes/no, light/dark),
// rayVoice.ts (counts, "never", "none"), commute.ts (pause / resume / repeat, give up, start),
// voiceTurn.ts (first / second / third) and GhostPly's "next". voiceVocabulary.test.ts checks
// a spoken phrase for each parser, built from these words only.
//
// All words are in the English small model's dictionary (vosk-model-small-en-us-0.15) except
// spellings it lacks, which are left out: "aitch", "castling", "kingside", "queenside", "unpause".

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const FILE_SOUNDALIKES = ['bee', 'see', 'sea', 'dee', 'ef', 'eff', 'gee', 'age', 'each'];
const NATO = ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf', 'hotel'];
const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nil'];
const PIECES = [
  'king', 'queen', 'rook', 'bishop', 'knight', 'pawn',
  'kings', 'queens', 'rooks', 'bishops', 'knights', 'pawns',
  'white', 'black', 'empty', 'nothing', 'none', 'blank', 'vacant',
];
const MOVE_WORDS = [
  'to', 'takes', 'take', 'captures', 'capture', 'promotes', 'promote', 'equals', 'becomes',
  'check', 'checkmate', 'mate', 'castle', 'castles', 'short', 'long', 'side', 'o', 'oh',
];
const ANSWERS = [
  'yes', 'yeah', 'yep', 'yup', 'correct', 'right', 'linked', 'true',
  'no', 'nope', 'nah', 'not', 'wrong', 'false',
  'light', 'dark',
  'never', "can't", 'cannot', 'impossible',
  'first', 'second', 'third',
];
const COMMANDS = [
  'pause', 'hold', 'on', 'wait', 'resume', 'continue', 'go', 'carry',
  'repeat', 'say', 'again', 'start', 'ready', 'begin', 'okay', 'next', 'pieces',
  "don't", 'do', 'know', 'dunno', 'idea', 'give', 'up', 'pass',
  'resign', 'list', 'last', 'moves',
];
const FILLER = ['the', 'and', 'square', 'play', 'move', 'please', 'i', 'from', 'with', 'um', 'uh'];

/** The grammar's words, each once, in a fixed order. */
export const VOICE_VOCABULARY: readonly string[] = [
  ...new Set([...FILES, ...FILE_SOUNDALIKES, ...NATO, ...NUMBERS, ...PIECES, ...MOVE_WORDS, ...ANSWERS, ...COMMANDS, ...FILLER]),
];

/** Vosk grammar: a JSON list of words, plus "[unk]" so other speech is not forced onto them. */
export function voskGrammar(): string {
  return JSON.stringify([...VOICE_VOCABULARY, '[unk]']);
}

/** One Vosk "result" message body. `result` (per-word confidences) is there when words are on. */
export interface VoskResultBody {
  text?: string;
  result?: ReadonlyArray<{ conf: number }>;
}

/**
 * Vosk result -> transcript and confidence, or null when nothing was heard.
 * "[unk]" words are dropped; confidence is the mean word confidence (0 when not given).
 */
export function voskTranscript(body: VoskResultBody | null | undefined): { text: string; confidence: number } | null {
  const text = (body?.text ?? '')
    .split(/\s+/)
    .filter((w) => w && w !== '[unk]')
    .join(' ');
  if (!text) return null;
  const confs = (body?.result ?? []).map((w) => w.conf).filter((c) => Number.isFinite(c));
  const confidence = confs.length ? confs.reduce((a, b) => a + b, 0) / confs.length : 0;
  return { text, confidence: Math.max(0, Math.min(1, confidence)) };
}

// ---------------------------------------------------------------------------------------------
// Which recogniser to use.

/** 'auto': the browser's own recogniser where there is one (Chrome, Edge, Safari), else offline. */
export type VoiceEnginePref = 'auto' | 'browser' | 'offline';
export type VoiceEngine = 'browser' | 'offline';

export const VOICE_ENGINE_KEY = 'voiceEngine';

/** The engine to use, or null when neither is available. */
export function resolveVoiceEngine(pref: VoiceEnginePref, has: { browser: boolean; offline: boolean }): VoiceEngine | null {
  if (pref === 'offline') return has.offline ? 'offline' : has.browser ? 'browser' : null;
  if (has.browser) return 'browser';
  return has.offline ? 'offline' : null;
}

export function parseVoiceEnginePref(raw: string | null | undefined): VoiceEnginePref {
  return raw === 'browser' || raw === 'offline' ? raw : 'auto';
}
