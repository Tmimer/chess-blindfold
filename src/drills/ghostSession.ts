import type { GhostAttempt, InputMethod, Square } from '../db/schema';
import { PIECE_NAMES, isPromotionMove, type PieceCode, type PromotionPiece } from '../engine/chess';
import { spokenSan } from '../engine/speech';
import { gradeGhostMove, type GhostTask, type MoveGrade } from '../engine/ghostPly';

export type GhostPhase = 'study' | 'narrate' | 'check' | 'move' | 'feedback';

export interface GhostSessionState {
  task: GhostTask;
  phase: GhostPhase;
  revealedPlies: number;
  checkAnswer: PieceCode | 'empty' | null;
  checkCorrect: boolean | null;
  checkLatencyMs: number;
  selectedSquare: Square | null;
  /** A tapped pawn move to the last rank, waiting for the promotion piece. */
  pendingPromotion: { from: Square; to: Square } | null;
  moveResult: MoveGrade | null;
  moveReason: string | null;
  moveInput: string;
  moveError: string | null;
  moveLatencyMs: number;
  moveInputMethod: InputMethod;
}

export type GhostAction =
  | { type: 'start_narration' }
  | { type: 'advance_narration' }
  | { type: 'show_all' }
  | { type: 'finish_narration' }
  | { type: 'answer_check'; answer: PieceCode | 'empty'; latencyMs: number }
  | { type: 'select_square'; square: Square; latencyMs: number; inputMethod: InputMethod }
  /** Answer the promotion question; null cancels the move. */
  | { type: 'choose_promotion'; piece: PromotionPiece | null; latencyMs: number; inputMethod: InputMethod }
  | { type: 'submit_move'; input: string; latencyMs: number; inputMethod: InputMethod }
  | { type: 'give_up'; latencyMs: number; inputMethod: InputMethod };

export function createGhostSession(task: GhostTask): GhostSessionState {
  return {
    task,
    phase: 'study',
    revealedPlies: 0,
    checkAnswer: null,
    checkCorrect: null,
    checkLatencyMs: 0,
    selectedSquare: null,
    pendingPromotion: null,
    moveResult: null,
    moveReason: null,
    moveInput: '',
    moveError: null,
    moveLatencyMs: 0,
    moveInputMethod: 'keyboard',
  };
}

function applyMoveGrade(
  state: GhostSessionState,
  grade: MoveGrade,
  userInput: string,
  latencyMs: number,
  inputMethod: InputMethod,
): GhostSessionState {
  if (grade.reason === 'unparsed') {
    return {
      ...state,
      selectedSquare: null,
      pendingPromotion: null,
      moveError: 'Not a legal move in the future position',
    };
  }
  return {
    ...state,
    phase: 'feedback',
    selectedSquare: null,
    pendingPromotion: null,
    moveResult: grade,
    moveReason: grade.reason,
    moveInput: userInput,
    moveError: null,
    moveLatencyMs: latencyMs,
    moveInputMethod: inputMethod,
  };
}

export function ghostReducer(state: GhostSessionState, action: GhostAction): GhostSessionState {
  const totalPlies = state.task.narration.length;

  switch (action.type) {
    case 'start_narration':
      if (state.phase !== 'study') return state;
      return { ...state, phase: 'narrate', revealedPlies: Math.min(1, totalPlies) };

    case 'advance_narration':
      if (state.phase !== 'narrate') return state;
      if (state.revealedPlies < totalPlies) {
        return { ...state, revealedPlies: state.revealedPlies + 1 };
      }
      return { ...state, phase: 'check' };

    case 'show_all':
      if (state.phase !== 'narrate') return state;
      if (state.revealedPlies < totalPlies) {
        return { ...state, revealedPlies: totalPlies };
      }
      return { ...state, phase: 'check' };

    case 'finish_narration':
      if (state.phase !== 'narrate') return state;
      return { ...state, phase: 'check', revealedPlies: totalPlies };

    case 'answer_check': {
      if (state.phase !== 'check') return state;
      const checkCorrect = action.answer === state.task.check.answer;
      return {
        ...state,
        phase: 'move',
        checkAnswer: action.answer,
        checkCorrect,
        checkLatencyMs: action.latencyMs,
      };
    }

    case 'select_square': {
      if (state.phase !== 'move') return state;
      if (state.selectedSquare === null) {
        return { ...state, selectedSquare: action.square, pendingPromotion: null, moveError: null };
      }
      if (state.selectedSquare === action.square) {
        return { ...state, selectedSquare: null };
      }
      const from = state.selectedSquare;
      const to = action.square;
      if (isPromotionMove(state.task.futureFen, from, to)) {
        // Ask which piece: always queening made the bundled knight-promotion puzzles unsolvable by tapping.
        return { ...state, selectedSquare: null, pendingPromotion: { from, to }, moveError: null };
      }
      const uci = `${from}${to}`;
      const grade = gradeGhostMove(state.task, uci);
      return applyMoveGrade(state, grade, uci, action.latencyMs, action.inputMethod);
    }

    case 'choose_promotion': {
      if (state.phase !== 'move' || !state.pendingPromotion) return state;
      const { from, to } = state.pendingPromotion;
      if (action.piece === null) return { ...state, pendingPromotion: null };
      const uci = `${from}${to}${action.piece}`;
      const grade = gradeGhostMove(state.task, uci);
      return applyMoveGrade(state, grade, uci, action.latencyMs, action.inputMethod);
    }

    case 'submit_move': {
      if (state.phase !== 'move') return state;
      const grade = gradeGhostMove(state.task, action.input);
      return applyMoveGrade(state, grade, action.input.trim(), action.latencyMs, action.inputMethod);
    }

    case 'give_up':
      if (state.phase !== 'move') return state;
      return {
        ...state,
        phase: 'feedback',
        selectedSquare: null,
        pendingPromotion: null,
        moveResult: { correct: false, reason: 'wrong', uci: null, san: null },
        moveReason: 'gave_up',
        moveInput: '',
        moveError: null,
        moveLatencyMs: action.latencyMs,
        moveInputMethod: action.inputMethod,
      };
  }
}

/**
 * M5 eyes-free feedback, spoken in hands-free mode: "e4 had a white knight. The move was Queen
 * takes b2, check. Say next." Correct parts are short ("Square right. Correct move.").
 */
export function ghostFeedbackLine(state: GhostSessionState): string {
  const { task } = state;
  const check = state.checkCorrect
    ? 'Square right.'
    : `${task.check.square} had ${task.check.answer === 'empty' ? 'nothing' : `a ${PIECE_NAMES[task.check.answer].toLowerCase()}`}.`;
  const move = state.moveResult?.correct ? 'Correct move.' : `The move was ${spokenSan(task.expected.san)}.`;
  return `${check} ${move} Say next.`;
}

export function toGhostAttempt(
  state: GhostSessionState,
  sessionId: string,
  now = Date.now(),
  boardless?: boolean,
  review?: boolean,
): GhostAttempt {
  return {
    sessionId,
    timestamp: now,
    puzzleId: state.task.puzzle.id,
    puzzleRating: state.task.puzzle.rating,
    themes: state.task.puzzle.themes,
    plies: state.task.plies,
    orientation: state.task.orientation,
    checkSquare: state.task.check.square,
    checkExpected: state.task.check.answer,
    checkAnswer: state.checkAnswer ?? 'empty',
    checkCorrect: state.checkCorrect ?? false,
    checkLatencyMs: Math.max(0, Math.round(state.checkLatencyMs)),
    expectedUci: state.task.expected.uci,
    userUci: state.moveResult?.uci ?? null,
    userInput: state.moveInput,
    moveCorrect: state.moveResult?.correct ?? false,
    moveReason: state.moveReason ?? 'gave_up',
    moveLatencyMs: Math.max(0, Math.round(state.moveLatencyMs)),
    inputMethod: state.moveInputMethod,
    ...(boardless ? { boardless: true } : {}),
    ...(review ? { review: true } : {}),
  };
}
