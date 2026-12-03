// Shared data model. Everything the drills, adaptive engine and diagnostics
// agree on lives here. Changing a persisted shape requires a new Dexie
// version in db.ts (never edit version(1) in place once data exists).

export type FileChar = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h';
export type RankChar = '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8';
export type Square = `${FileChar}${RankChar}`;

export type DrillType = 'color_parity' | 'coordinate_lock' | 'geometry_link' | 'name_square';
export type Orientation = 'white' | 'black';
export type SquareColor = 'light' | 'dark';
export type PieceKind = 'bishop' | 'knight';

/** How the answer was given. Gates only compare like with like (M3 voice is much slower). */
export type InputMethod = 'keyboard' | 'pointer' | 'touch' | 'voice';

export type InversionErrorType =
  | 'none'
  | 'rank_flip' // same file, rank mirrored (e3 vs e6)
  | 'file_mirror' // same rank, file mirrored (c4 vs f4)
  | 'full_180_flip' // both mirrored (c3 vs f6)
  | 'adjacent_slip' // Chebyshev distance 1, and not one of the above
  | 'other';

export interface AttemptLog {
  id?: number;
  sessionId: string;
  timestamp: number; // Date.now() when answered
  drill: DrillType;
  /** Bump in the drill definition when its rules change, so stats can separate eras. */
  drillVersion: number;
  /** Board perspective of the prompt. Boardless drills log 'white'. */
  orientation: Orientation;
  inputMethod: InputMethod;
  targetSquare: Square;
  secondarySquare?: Square; // geometry_link
  pieceType?: PieceKind; // geometry_link
  /** Canonical correct answer, e.g. 'dark', 'e3', 'yes'. */
  expected: string;
  /** What the user gave, same vocabulary as `expected`. */
  userAnswer: string;
  isCorrect: boolean;
  errorType: InversionErrorType;
  /** True when errorType is a flip/mirror that is ALSO an adjacent slip (centre squares). */
  ambiguous: boolean;
  /** Prompt paint -> input event, ms. */
  latencyMs: number;
  /** False when the tab was hidden or the rep took too long; such reps count for accuracy only. */
  latencyValid: boolean;
  /** Drill-specific extras (e.g. geometry trap kind). Never required by shared code. */
  meta?: Record<string, unknown>;
}

export type SessionKind = DrillType | 'warmup' | 'ghost_ply';

export interface SessionRecord {
  id: string;
  kind: SessionKind;
  startedAt: number;
  endedAt?: number;
  reps: number;
  correct: number;
}

/** One Ghost-Ply task (Pillar 2). Stored in its own table (Dexie version 2). */
export interface GhostAttempt {
  id?: number;
  sessionId: string;
  timestamp: number;
  puzzleId: string;
  puzzleRating: number;
  themes: string[];
  /** Narrated plies (odd). */
  plies: number;
  /** The solver's side (board orientation). */
  orientation: Orientation;
  checkSquare: Square;
  /** PieceCode ('wN') or 'empty'. */
  checkExpected: string;
  checkAnswer: string;
  checkCorrect: boolean;
  checkLatencyMs: number;
  expectedUci: string;
  /** Parsed move, or null when the input was not a legal move. */
  userUci: string | null;
  userInput: string;
  moveCorrect: boolean;
  /** 'match' | 'alt_mate' | 'wrong' | 'unparsed' | 'gave_up' */
  moveReason: string;
  /** From the end of the narration to the move answer. */
  moveLatencyMs: number;
  inputMethod: InputMethod;
}

export interface UserSettings {
  id: 'default';
  /** 'auto' = 70% Black until the parity gate is met, then 50/50 (see adaptive.ts). */
  forceBlackRatio: number | 'auto';
  /** Persisted hysteresis state for the auto orientation ratio. */
  coordinateParityUnlocked: boolean;
  soundEnabled: boolean;
  sessionLengthReps: number;
  /** Ghost-Ply: milliseconds between narrated plies (M2). Optional so old rows stay valid. */
  ghostMsPerPly?: number;
  /** Ghost-Ply: speak the narration with speechSynthesis (M2). */
  ghostSpeak?: boolean;
}

export const DEFAULT_SETTINGS: UserSettings = {
  id: 'default',
  forceBlackRatio: 'auto',
  coordinateParityUnlocked: false,
  soundEnabled: false,
  sessionLengthReps: 40,
  ghostMsPerPly: 1500,
  ghostSpeak: false,
};
