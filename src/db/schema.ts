// Shared data model. Everything the drills, adaptive engine and diagnostics
// agree on lives here. Changing a persisted shape requires a new Dexie
// version in db.ts (never edit version(1) in place once data exists).

export type FileChar = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h';
export type RankChar = '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8';
export type Square = `${FileChar}${RankChar}`;

export type DrillType =
  | 'color_parity'
  | 'coordinate_lock'
  | 'geometry_link'
  | 'name_square'
  | 'ray_cast'
  | 'knight_route'
  | 'slider_route'
  | 'relative_square';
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

export type SessionKind = DrillType | 'warmup' | 'ghost_ply' | 'blind_game' | 'replay' | 'commute';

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
  /**
   * M4: the start position was given as a piece list, with no board at all. Optional and not
   * indexed, so no Dexie version change; missing means the classic board mode.
   */
  boardless?: boolean;
  /**
   * M5: the task was a missed-puzzle review (src/engine/ghostReview.ts). Reviews stay off the
   * difficulty ladder. Optional and not indexed, so no Dexie version change.
   */
  review?: boolean;
}

/** One reconstruction at a checkpoint of a blindfold game (Pillar 3). */
export interface ReconstructionRecord {
  /** Full-move number of the checkpoint (12, 22, 32). */
  move: number;
  /** The real position at the checkpoint. */
  fen: string;
  /** What the user placed: square -> PieceCode ('wN'). */
  placed: Record<string, string>;
  accuracy: number;
  correct: number;
  displaced: number;
  wrong: number;
  missing: number;
  phantom: number;
  /** Time spent rebuilding, ms. */
  latencyMs: number;
  /** True when the user skipped the checkpoint. */
  skipped: boolean;
  /**
   * R33 voice-only game: the checkpoint was asked aloud ("what is on e5?") instead of rebuilt.
   * Such records are also `skipped: true`, so board-reconstruction stats ignore them.
   */
  voice?: VoiceCheck[];
}

/** One spoken square check (R33). Pieces as PieceCode ('wN') or 'empty'; answer null = "don't know". */
export interface VoiceCheck {
  square: string;
  expected: string;
  answer: string | null;
}

/** A blindfold game against Stockfish (Pillar 3). Dexie version 3. */
export interface BlindGameRecord {
  id: string;
  startedAt: number;
  endedAt?: number;
  userColor: Orientation;
  engineElo: number;
  visibility: 'normal' | 'disks' | 'pawns' | 'empty';
  startFen: string;
  /** UCI moves, both sides. */
  moves: string[];
  result?: '1-0' | '0-1' | '1/2-1/2';
  termination?: string;
  reconstructions: ReconstructionRecord[];
  /** User moves rejected as illegal (a blindfold error signal). */
  illegalAttempts: number;
}

/** A PGN file the user added to their repertoire library (Pillar 4). Dexie version 4. */
export interface PgnLibraryEntry {
  id: string;
  name: string;
  pgn: string;
  addedAt: number;
  /** True for the bundled classics (public/pgn/classics.pgn), which can't be deleted. */
  builtIn?: boolean;
}

/** One audio replay of a game, with its audits and candidate-move prompts (Pillar 4). Dexie version 4. */
export interface ReplaySession {
  id: string;
  startedAt: number;
  endedAt?: number;
  libraryId: string;
  /** Index of the game inside the library entry's PGN. */
  gameIndex: number;
  /** "White - Black" for lists. */
  title: string;
  /** Plies played through. */
  pliesPlayed: number;
  /** Board peeks during playback (R14; optional, not indexed, so no Dexie version change). */
  peeks?: number;
  audits: {
    /** 0-based ply index after which the audit happened. */
    ply: number;
    quadrant: string;
    accuracy: number;
    correct: number;
    missing: number;
    displaced: number;
    wrong: number;
    phantom: number;
    skipped: boolean;
  }[];
  candidates: {
    ply: number;
    /** UCI the user proposed, or null when skipped. */
    played: string | null;
    best: string | null;
    /** The move actually played in the game. */
    gameMove: string;
    loss: number | null;
    grade: string | null;
  }[];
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
  /** Speak moves with speechSynthesis: Ghost-Ply narration and engine moves in games (M2). */
  ghostSpeak?: boolean;
  /** Blindfold games (M2): engine strength (Stockfish UCI_Elo, 1320-3190). */
  blindElo?: number;
  /** Blindfold games (M2): the user's colour. */
  blindColor?: 'white' | 'black' | 'random';
  /** Voice (M3): listen again automatically after each prompt instead of push-to-talk. */
  voiceHandsFree?: boolean;
  /** Voice (M3): recognition language (BCP-47). */
  voiceLang?: string;
  /** M3: keep the screen awake (Wake Lock) while a drill, Ghost-Ply task or game is running. */
  keepAwake?: boolean;
  /** Replay (M3): seconds between replayed moves. */
  replaySecondsPerMove?: number;
  /** Replay (M3): audit every N full moves (0 = off). */
  replayAuditEvery?: number;
  /** Replay (M4): which quadrant an audit asks about. Missing means 'weakest'. */
  replayAuditMode?: 'weakest' | 'busiest';
}

export const DEFAULT_SETTINGS: UserSettings = {
  id: 'default',
  forceBlackRatio: 'auto',
  coordinateParityUnlocked: false,
  soundEnabled: false,
  sessionLengthReps: 40,
  ghostMsPerPly: 1500,
  ghostSpeak: false,
  blindElo: 1500,
  blindColor: 'random',
  voiceHandsFree: false,
  voiceLang: 'en-US',
  keepAwake: true,
  replaySecondsPerMove: 3,
  replayAuditEvery: 5,
  replayAuditMode: 'weakest',
};
