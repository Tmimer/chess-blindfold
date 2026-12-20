import { Check, Copy, Eye, EyeOff } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChessBoard } from '../components/ChessBoard';
import { PromotionPicker } from '../components/PromotionPicker';
import { ReconstructionPanel } from '../components/ReconstructionPanel';
import { VoiceBar } from '../components/VoiceBar';
import { VoiceNotice } from '../components/VoiceNotice';
import { finishSessionRecord, saveBlindGame, saveSettings, startSessionRecord } from '../db/db';
import type { BlindGameRecord, Orientation, ReconstructionRecord, Square } from '../db/schema';
import { blindGameFromRecord, canResumeBlindGame, recordFromBlindGame } from '../drills/blindGameRecord';
import { confirmPrompt, IDLE, voiceTurnReducer, type VoiceTurnState } from '../drills/voiceTurn';
import {
  applyEngineMove,
  applyUserMove,
  currentFen,
  dueCheckpoint,
  isEngineTurn,
  isUserTurn,
  markCheckpointDone,
  moveText,
  newBlindGame,
  resign,
  toPgn,
  type BlindGame as BlindGameState,
  type GameVisibility,
} from '../engine/blindGame';
import { STAGE_ORDER, suggestedStage } from '../engine/blindStats';
import { boardMoveToUci, isPromotionMove, legalDests } from '../engine/chess';
import { cancelAllSpeech, speakThen, spokenSan } from '../engine/speech';
import { getEngine } from '../engine/stockfishWorker';
import { parseSpokenChoice, YES_NO } from '../engine/voice';
import { useBlindGames, useSettings } from '../hooks/useAttempts';
import { useHotkeys } from '../hooks/useHotkeys';
import { useVoice, type VoiceResultEvent } from '../hooks/useVoice';
import { useWakeLock } from '../hooks/useWakeLock';
import { useSearchParams } from 'react-router';
import { VoiceCheckpoint } from '../components/VoiceCheckpoint';
import { gameOverLine, VOICE_CANCELLED, VOICE_NOT_A_MOVE, voiceChecksRight, voiceGameStartLine } from '../drills/voiceGame';

type PlayPhase = 'setup' | 'starting' | 'error' | 'playing' | 'gameover';
type ColorChoice = 'white' | 'black' | 'random';

const STAGE_LABEL: Record<GameVisibility, string> = {
  normal: 'Normal',
  disks: 'Blank Disks',
  pawns: 'Pawn Skeleton',
  empty: 'Empty Board',
};

function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `bg-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** The engine's latest move in words, if it has not been read out yet. */
function lastMoveToSay(g: BlindGameState, spokenPlies: number): string | null {
  const last = g.moves.at(-1);
  return last?.by === 'engine' && g.moves.length > spokenPlies ? spokenSan(last.san) : null;
}

const VOICE_ONLY_KEY = 'blindfold.voiceGame';

function readVoiceOnly(): boolean {
  try {
    return localStorage.getItem(VOICE_ONLY_KEY) === '1';
  } catch {
    return false;
  }
}

function writeVoiceOnly(v: boolean): void {
  try {
    localStorage.setItem(VOICE_ONLY_KEY, v ? '1' : '0');
  } catch {
    // Ignore storage errors.
  }
}

export function BlindGame() {
  const settings = useSettings();
  const recentGames = useBlindGames(50);

  const [phase, setPhase] = useState<PlayPhase>('setup');
  const [colorChoice, setColorChoice] = useState<ColorChoice>('random');
  const [elo, setElo] = useState<number>(1500);
  const [stage, setStage] = useState<GameVisibility>('disks');
  const [setupSynced, setSetupSynced] = useState(false);

  const [game, setGame] = useState<BlindGameState | null>(null);
  const [reconstructions, setReconstructions] = useState<ReconstructionRecord[]>([]);
  const [illegalAttempts, setIllegalAttempts] = useState(0);
  const [illegalMsg, setIllegalMsg] = useState<string | null>(null);
  const [moveInput, setMoveInput] = useState('');
  /** A pawn dragged or tapped to the last rank, waiting for the piece. */
  const [promotion, setPromotion] = useState<{ from: Square; to: Square } | null>(null);
  const [announcement, setAnnouncement] = useState<string | null>(null);
  const [hideMoveList, setHideMoveList] = useState(false);
  const [resignConfirm, setResignConfirm] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [copiedPgn, setCopiedPgn] = useState(false);
  const [engineError, setEngineError] = useState<string | null>(null);
  const [engineThinking, setEngineThinking] = useState(false);

  const sessionIdRef = useRef('');
  const moveInputElRef = useRef<HTMLInputElement>(null);
  const lastSpokenPlyRef = useRef(-1);
  const cancelSpeechRef = useRef<(() => void) | null>(null);

  useEffect(
    () => () => {
      cancelSpeechRef.current?.();
      cancelSpeechRef.current = null;
      try {
        window.speechSynthesis?.cancel();
      } catch {
        // Ignore cancellation errors.
      }
    },
    [],
  );

  // R33: voice-only (commute) game: hands-free, every move spoken, checkpoints asked aloud.
  const [searchParams] = useSearchParams();
  const [voiceOnly, setVoiceOnlyState] = useState<boolean>(() => searchParams.get('voice') === '1' || readVoiceOnly());
  const setVoiceOnly = (v: boolean) => {
    setVoiceOnlyState(v);
    writeVoiceOnly(v);
  };
  const voiceOnlyRef = useRef(voiceOnly);
  voiceOnlyRef.current = voiceOnly;
  const startSpokenRef = useRef(false);
  const overSpokenRef = useRef(false);
  const handsFree = voiceOnly || (settings.voiceHandsFree ?? false);
  const speakEngine = voiceOnly || settings.ghostSpeak;
  const voiceLang = settings.voiceLang ?? 'en-US';
  const [voiceTurn, setVoiceTurn] = useState<VoiceTurnState>(IDLE);
  const voiceTurnRef = useRef<VoiceTurnState>(IDLE);
  const setVoiceTurnState = useCallback((s: VoiceTurnState) => {
    voiceTurnRef.current = s;
    setVoiceTurn(s);
  }, []);

  const [voiceResignPending, setVoiceResignPending] = useState(false);
  const voiceResignRef = useRef(false);
  const setVoiceResignState = useCallback((v: boolean) => {
    voiceResignRef.current = v;
    setVoiceResignPending(v);
  }, []);

  useWakeLock(phase === 'playing');
  useEffect(() => cancelAllSpeech, []);

  const suggested = useMemo(() => (recentGames ? suggestedStage(recentGames) : 'disks'), [recentGames]);
  const lastGameRecord = recentGames && recentGames.length > 0 ? recentGames[recentGames.length - 1] : undefined;
  const resumable = canResumeBlindGame(lastGameRecord) ? lastGameRecord : undefined;

  // Sync setup defaults once history & settings arrive.
  useEffect(() => {
    if (setupSynced || !recentGames) return;
    setColorChoice(settings.blindColor ?? 'random');
    setElo(Math.min(2400, Math.max(1320, settings.blindElo ?? 1500)));
    setStage(suggestedStage(recentGames));
    setSetupSynced(true);
  }, [setupSynced, recentGames, settings.blindColor, settings.blindElo]);

  const persistGame = useCallback(
    (g: BlindGameState, recons: ReconstructionRecord[], illegals: number) => {
      void saveBlindGame(recordFromBlindGame(g, recons, illegals)).catch((e) => console.error('saveBlindGame failed', e));
      if (g.status === 'over' && sessionIdRef.current) {
        const won =
          (g.result === '1-0' && g.userColor === 'white') || (g.result === '0-1' && g.userColor === 'black');
        void finishSessionRecord(sessionIdRef.current, {
          reps: g.moves.filter((m) => m.by === 'user').length,
          correct: won ? 1 : 0,
        }).catch((e) => console.error('blind finishSessionRecord failed', e));
      }
    },
    [],
  );

  const bootEngineAndStart = useCallback(
    async (g: BlindGameState, recons: ReconstructionRecord[], illegals: number) => {
      setGame(g);
      setReconstructions(recons);
      setIllegalAttempts(illegals);
      setIllegalMsg(null);
      setMoveInput('');
      setPromotion(null);
      setAnnouncement(null);
      setHideMoveList(g.visibility === 'empty');
      setResignConfirm(false);
      setRevealed(false);
      setCopiedPgn(false);
      setEngineError(null);
      lastSpokenPlyRef.current = g.moves.length;
      startSpokenRef.current = g.moves.length > 0;
      overSpokenRef.current = g.status === 'over';
      setVoiceTurnState(IDLE);
      setVoiceResignState(false);
      setPhase('starting');

      try {
        const engine = await getEngine();
        await engine.setStrength(g.engineElo);
        await engine.newGame();
        const sid = newId();
        sessionIdRef.current = sid;
        void startSessionRecord({
          id: sid,
          kind: 'blind_game',
          startedAt: Date.now(),
          reps: 0,
          correct: 0,
        }).catch((e) => console.error('blind startSessionRecord failed', e));
        void saveBlindGame(recordFromBlindGame(g, recons, illegals)).catch((e) =>
          console.error('saveBlindGame failed', e),
        );
        setPhase(g.status === 'over' ? 'gameover' : 'playing');
      } catch (e) {
        setEngineError(String(e));
        setPhase('error');
      }
    },
    [],
  );

  const startNewGame = useCallback(() => {
    void saveSettings({ blindElo: elo, blindColor: colorChoice });
    const userColor: Orientation =
      colorChoice === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : colorChoice;
    const g = newBlindGame({
      id: newId(),
      userColor,
      engineElo: elo,
      // A voice-only game has no board to look at.
      visibility: voiceOnly ? 'empty' : stage,
    });
    void bootEngineAndStart(g, [], 0);
  }, [elo, colorChoice, stage, voiceOnly, bootEngineAndStart]);

  const resumeSavedGame = useCallback(
    (rec: BlindGameRecord) => {
      const restored = blindGameFromRecord(rec);
      void bootEngineAndStart(restored, rec.reconstructions, rec.illegalAttempts);
    },
    [bootEngineAndStart],
  );

  useHotkeys({ Enter: startNewGame }, phase === 'setup');

  // Engine turn loop.
  useEffect(() => {
    if (phase !== 'playing' || !game || !isEngineTurn(game)) return;
    let cancelled = false;
    setEngineThinking(true);
    (async () => {
      try {
        const engine = await getEngine();
        const movetimeMs = 300 + Math.floor(Math.random() * 501);
        const res = await engine.bestMove(currentFen(game), { movetimeMs });
        if (cancelled || !res.uci) return;
        const next = applyEngineMove(game, res.uci);
        const lastMove = next.moves[next.moves.length - 1];
        if (lastMove) {
          const engineSide = next.userColor === 'white' ? 'Black' : 'White';
          setAnnouncement(`${engineSide}: ${lastMove.san}`);
        }
        setGame(next);
        persistGame(next, reconstructions, illegalAttempts);
        if (next.status === 'over') setPhase('gameover');
      } catch (e) {
        if (!cancelled) {
          setEngineError(String(e));
          setPhase('error');
        }
      } finally {
        if (!cancelled) setEngineThinking(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [phase, game, reconstructions, illegalAttempts, persistGame]);

  const checkpointDue = game && phase === 'playing' ? dueCheckpoint(game) : null;
  const userTurn = Boolean(game && phase === 'playing' && isUserTurn(game));
  const fenNow = game ? currentFen(game) : '';
  const dests = useMemo(() => (userTurn && fenNow ? legalDests(fenNow) : new Map<Square, Square[]>()), [userTurn, fenNow]);

  // Autofocus move box on the user's turn (not in a voice-only game: it would pop up a phone keyboard).
  useEffect(() => {
    if (userTurn && !voiceOnly) {
      moveInputElRef.current?.focus();
    }
  }, [userTurn, voiceOnly]);

  const submitUserMove = (raw: string) => {
    if (!game || phase !== 'playing' || !isUserTurn(game)) return;
    const res = applyUserMove(game, raw);
    if (res.error === 'illegal') {
      const nextIllegals = illegalAttempts + 1;
      setIllegalAttempts(nextIllegals);
      setIllegalMsg(`Illegal: ${raw.trim()} — check the position`);
      persistGame(game, reconstructions, nextIllegals);
      return;
    }
    if (res.error) return;
    setIllegalMsg(null);
    setMoveInput('');
    setPromotion(null);
    setResignConfirm(false);
    setGame(res.game);
    persistGame(res.game, reconstructions, illegalAttempts);
    if (res.game.status === 'over') setPhase('gameover');
  };

  const handleCheckpointDone = (rec: ReconstructionRecord) => {
    if (!game || checkpointDue === null) return;
    const nextRecons = [...reconstructions, rec];
    const nextGame = markCheckpointDone(game, checkpointDue);
    setReconstructions(nextRecons);
    setGame(nextGame);
    persistGame(nextGame, nextRecons, illegalAttempts);
  };

  const handleResignClick = () => {
    if (!game || phase !== 'playing') return;
    if (!resignConfirm) {
      setResignConfirm(true);
      return;
    }
    const ended = resign(game);
    setGame(ended);
    setResignConfirm(false);
    setVoiceResignState(false);
    setVoiceTurnState(IDLE);
    persistGame(ended, reconstructions, illegalAttempts);
    setPhase('gameover');
  };

  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const gameRef = useRef(game);
  gameRef.current = game;
  const fenNowRef = useRef(fenNow);
  fenNowRef.current = fenNow;
  const userTurnRef = useRef(userTurn);
  userTurnRef.current = userTurn;
  const checkpointDueRef = useRef(checkpointDue);
  checkpointDueRef.current = checkpointDue;
  const handsFreeRef = useRef(handsFree);
  handsFreeRef.current = handsFree;
  const reconstructionsRef = useRef(reconstructions);
  reconstructionsRef.current = reconstructions;
  const illegalAttemptsRef = useRef(illegalAttempts);
  illegalAttemptsRef.current = illegalAttempts;

  const submitUserMoveRef = useRef(submitUserMove);
  submitUserMoveRef.current = submitUserMove;

  const voiceRef = useRef<ReturnType<typeof useVoice> | null>(null);

  const onVoiceResult = useCallback(
    (event: VoiceResultEvent) => {
      const g = gameRef.current;
      if (phaseRef.current !== 'playing' || !g || !isUserTurn(g) || checkpointDueRef.current !== null) return;

      if (voiceResignRef.current) {
        for (const alt of event.alternatives) {
          const choice = parseSpokenChoice(alt, YES_NO);
          if (choice === 'yes') {
            const ended = resign(g);
            setGame(ended);
            setResignConfirm(false);
            setVoiceResignState(false);
            setVoiceTurnState(IDLE);
            persistGame(ended, reconstructionsRef.current, illegalAttemptsRef.current);
            setPhase('gameover');
            return;
          }
          if (choice === 'no') {
            setVoiceResignState(false);
            setVoiceTurnState(IDLE);
            if (voiceOnlyRef.current) {
              voiceRef.current?.stop();
              cancelSpeechRef.current?.();
              cancelSpeechRef.current = speakThen(
                VOICE_CANCELLED,
                () => {
                  if (phaseRef.current === 'playing' && userTurnRef.current) voiceRef.current?.start();
                },
                voiceLang,
              );
            }
            return;
          }
        }
        return;
      }

      const top = event.alternatives[0] ?? '';
      if (/\b(repeat|say again)\b/i.test(top)) {
        const lastEngine = [...g.moves].reverse().find((m) => m.by === 'engine');
        const msg = lastEngine ? spokenSan(lastEngine.san) : 'No engine move yet';
        voiceRef.current?.stop();
        cancelSpeechRef.current?.();
        cancelSpeechRef.current = speakThen(
          msg,
          () => {
            if (handsFreeRef.current && phaseRef.current === 'playing' && userTurnRef.current) {
              voiceRef.current?.start();
            }
          },
          voiceLang,
        );
        return;
      }

      if (/\b(move list|movelist|last moves)\b/i.test(top)) {
        const lastSix = g.moves
          .slice(-6)
          .map((m) => spokenSan(m.san))
          .join(', ');
        voiceRef.current?.stop();
        cancelSpeechRef.current?.();
        cancelSpeechRef.current = speakThen(
          lastSix || 'No moves yet',
          () => {
            if (handsFreeRef.current && phaseRef.current === 'playing' && userTurnRef.current) {
              voiceRef.current?.start();
            }
          },
          voiceLang,
        );
        return;
      }

      if (/\bresign\b/i.test(top)) {
        setVoiceResignState(true);
        setVoiceTurnState(IDLE);
        voiceRef.current?.stop();
        cancelSpeechRef.current?.();
        cancelSpeechRef.current = speakThen(
          'Resign? Say yes',
          () => {
            if (phaseRef.current === 'playing' && userTurnRef.current) {
              voiceRef.current?.start();
            }
          },
          voiceLang,
        );
        return;
      }

      const base = voiceTurnRef.current.phase === 'confirm' ? voiceTurnRef.current : { phase: 'listening' as const };
      const next = voiceTurnReducer(base, { type: 'heard', fen: fenNowRef.current, alternatives: event.alternatives });
      setVoiceTurnState(next);

      if (next.phase === 'accepted') {
        if (!handsFreeRef.current) voiceRef.current?.stop();
        submitUserMoveRef.current(next.move.san);
        setVoiceTurnState(IDLE);
      } else if (next.phase === 'confirm') {
        const q = confirmPrompt(next.options);
        voiceRef.current?.stop();
        cancelSpeechRef.current?.();
        cancelSpeechRef.current = speakThen(
          q,
          () => {
            if (phaseRef.current === 'playing' && userTurnRef.current) {
              voiceRef.current?.start();
            }
          },
          voiceLang,
        );
      } else if (next.phase === 'rejected' && voiceOnlyRef.current && next.heard.trim()) {
        // R33: with no screen, silence after a misheard move (or a "no" to "did you mean")
        // would leave you guessing.
        voiceRef.current?.stop();
        cancelSpeechRef.current?.();
        cancelSpeechRef.current = speakThen(
          next.reason === 'cancelled' ? VOICE_CANCELLED : VOICE_NOT_A_MOVE,
          () => {
            if (phaseRef.current === 'playing' && userTurnRef.current) voiceRef.current?.start();
          },
          voiceLang,
        );
      }
    },
    [persistGame, setVoiceResignState, setVoiceTurnState, voiceLang],
  );

  const voice = useVoice({
    enabled: phase === 'playing' && userTurn && checkpointDue === null,
    handsFree,
    lang: voiceLang,
    onResult: onVoiceResult,
  });
  voiceRef.current = voice;

  useEffect(() => {
    setVoiceTurnState(IDLE);
    setVoiceResignState(false);
  }, [fenNow, phase, setVoiceTurnState, setVoiceResignState]);

  useEffect(() => {
    if (!game) {
      lastSpokenPlyRef.current = -1;
      return;
    }
    const plyCount = game.moves.length;
    const lastMove = plyCount > 0 ? game.moves[plyCount - 1]! : null;
    const canListen = phase === 'playing' && userTurn && checkpointDue === null && handsFree;
    const listenAfter = () => {
      if (handsFreeRef.current && phaseRef.current === 'playing' && userTurnRef.current && checkpointDueRef.current === null) {
        voiceRef.current?.start();
      }
    };

    const lines: string[] = [];
    if ((phase === 'playing' || phase === 'gameover') && lastMove?.by === 'engine' && plyCount > lastSpokenPlyRef.current) {
      lastSpokenPlyRef.current = plyCount;
      // A spoken checkpoint starts with this move itself (its `lead`): two lines at once would
      // silence the question, and with it the microphone.
      if (speakEngine && !(voiceOnly && checkpointDue !== null)) {
        // R33: a fresh voice-only game as Black opens with who plays what.
        const first = voiceOnly && !startSpokenRef.current && plyCount === 1;
        if (first) startSpokenRef.current = true;
        lines.push(first ? voiceGameStartLine(game.userColor, spokenSan(lastMove.san)) : spokenSan(lastMove.san));
      }
    }
    if (voiceOnly && phase === 'playing' && plyCount === 0 && !startSpokenRef.current) {
      startSpokenRef.current = true;
      lines.push(voiceGameStartLine(game.userColor));
    }
    if (voiceOnly && phase === 'gameover' && !overSpokenRef.current) {
      overSpokenRef.current = true;
      lines.push(gameOverLine(game));
    }
    if (lines.length > 0) {
      voiceRef.current?.stop();
      return speakThen(lines.join(' '), listenAfter, voiceLang);
    }

    if (canListen) {
      voiceRef.current?.start();
    } else if (handsFree) {
      voiceRef.current?.stop();
    }
  }, [phase, game, userTurn, checkpointDue, handsFree, speakEngine, voiceOnly, voiceLang]);

  if (phase === 'setup') {
    return (
      <section className="flex flex-col gap-6" data-testid="play-setup">
        <header>
          <h1 className="text-2xl font-bold tracking-tight">Blindfold Game</h1>
          <p className="text-sm text-zinc-400">Play Elo-limited Stockfish with progressive visibility and checkpoints at moves 12, 22, and 32.</p>
        </header>

        {resumable && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-700/60 bg-sky-950/30 p-4">
            <div className="text-sm">
              <div className="font-semibold text-sky-200">Unfinished game available</div>
              <div className="text-zinc-400">
                {resumable.userColor} vs {resumable.engineElo} Elo · {STAGE_LABEL[resumable.visibility]} ·{' '}
                {Math.ceil(resumable.moves.length / 2)} {Math.ceil(resumable.moves.length / 2) === 1 ? 'move' : 'moves'}
              </div>
            </div>
            <button
              type="button"
              data-testid="play-resume"
              onClick={() => resumeSavedGame(resumable)}
              className="min-h-12 rounded-xl bg-sky-600 px-4 font-semibold text-white hover:bg-sky-500"
            >
              Resume game
            </button>
          </div>
        )}

        <div className="flex flex-col gap-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          <div>
            <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-zinc-500">Your colour</h2>
            <div className="grid grid-cols-3 gap-2">
              {(['white', 'black', 'random'] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  data-testid={`play-color-${c}`}
                  onClick={() => setColorChoice(c)}
                  className={`min-h-12 rounded-xl border px-3 text-sm font-semibold capitalize transition-colors ${
                    colorChoice === c
                      ? 'border-sky-500 bg-sky-600 text-white'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-600'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-sm">
              <label htmlFor="play-elo-slider" className="font-semibold uppercase tracking-wider text-zinc-500">
                Engine strength
              </label>
              <span className="font-semibold tabular-nums text-white" data-testid="play-elo-value">
                {elo} Elo
              </span>
            </div>
            <input
              id="play-elo-slider"
              type="range"
              min={1320}
              max={2400}
              step={20}
              value={elo}
              data-testid="play-elo-slider"
              onChange={(e) => setElo(Number(e.target.value))}
              className="h-12 w-full cursor-pointer accent-sky-500"
            />
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={voiceOnly}
            data-testid="play-voice-only"
            onClick={() => setVoiceOnly(!voiceOnly)}
            className={`flex min-h-12 items-center justify-between gap-3 rounded-xl border px-4 py-2 text-left ${
              voiceOnly ? 'border-sky-500 bg-sky-950/50' : 'border-zinc-800 bg-zinc-950 hover:border-zinc-600'
            }`}
          >
            <span>
              <span className="block text-sm font-semibold">Voice only (commute)</span>
              <span className="block text-xs text-zinc-400">
                No board. Every move is read aloud and you answer by voice; checkpoints ask &ldquo;what is on e5?&rdquo;.
              </span>
            </span>
            <span className="text-sm font-semibold text-zinc-300">{voiceOnly ? 'On' : 'Off'}</span>
          </button>
          {voiceOnly && <VoiceNotice />}

          <div className={voiceOnly ? 'hidden' : undefined}>
            <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-zinc-500">Visibility stage</h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {STAGE_ORDER.map((s) => (
                <button
                  key={s}
                  type="button"
                  data-testid={`play-stage-${s}`}
                  onClick={() => setStage(s)}
                  className={`flex min-h-12 flex-col items-center justify-center rounded-xl border px-3 py-2 text-sm font-semibold transition-colors ${
                    stage === s
                      ? 'border-sky-500 bg-sky-600 text-white'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-600'
                  }`}
                >
                  <span>{STAGE_LABEL[s]}</span>
                  {s === suggested && (
                    <span className={`text-[10px] ${stage === s ? 'text-sky-100' : 'text-sky-400'}`}>suggested</span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>

        <button
          type="button"
          data-testid="play-start"
          onClick={startNewGame}
          className="min-h-12 self-start rounded-xl bg-sky-600 px-6 py-3 font-semibold text-white hover:bg-sky-500"
        >
          Start Game <span className="text-sky-200">(Enter)</span>
        </button>
      </section>
    );
  }

  if (phase === 'starting') {
    return (
      <section className="py-16 text-center text-zinc-400" data-testid="play-engine-loading">
        Starting engine…
      </section>
    );
  }

  if (phase === 'error') {
    return (
      <section className="flex flex-col items-center gap-4 py-16 text-center" data-testid="play-engine-error">
        <p className="text-red-400">Engine error: {engineError}</p>
        <div className="flex gap-2">
          <button
            type="button"
            data-testid="play-engine-retry"
            onClick={() => game && void bootEngineAndStart(game, reconstructions, illegalAttempts)}
            className="min-h-12 rounded-xl bg-sky-600 px-5 font-semibold text-white hover:bg-sky-500"
          >
            Retry
          </button>
          <button
            type="button"
            onClick={() => setPhase('setup')}
            className="min-h-12 rounded-xl bg-zinc-800 px-5 font-semibold text-zinc-200 hover:bg-zinc-700"
          >
            Back to setup
          </button>
        </div>
      </section>
    );
  }

  if (!game) return null;

  if (checkpointDue !== null && voiceOnly) {
    return (
      <section className="flex flex-col items-center gap-3" data-testid="play-checkpoint" data-voice="true">
        <VoiceCheckpoint
          key={checkpointDue}
          game={game}
          move={checkpointDue}
          lang={voiceLang}
          lead={lastMoveToSay(game, lastSpokenPlyRef.current)}
          onDone={handleCheckpointDone}
        />
      </section>
    );
  }

  if (checkpointDue !== null) {
    return (
      <section className="flex flex-col items-center gap-3" data-testid="play-checkpoint">
        <ReconstructionPanel
          key={checkpointDue}
          fen={fenNow}
          move={checkpointDue}
          orientation={game.userColor}
          onDone={handleCheckpointDone}
        />
      </section>
    );
  }

  const lastMv = game.moves.length > 0 ? game.moves[game.moves.length - 1]! : null;
  const lastMovePair = lastMv
    ? ([lastMv.uci.slice(0, 2) as Square, lastMv.uci.slice(2, 4) as Square] as const)
    : undefined;
  const pgn = phase === 'gameover' ? toPgn(game) : '';

  const moveForm = (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        submitUserMove(moveInput);
      }}
    >
      <input
        ref={moveInputElRef}
        type="text"
        value={moveInput}
        onChange={(e) => setMoveInput(e.target.value)}
        disabled={!userTurn}
        placeholder={userTurn ? 'Your move (SAN or UCI)' : engineThinking ? 'Engine thinking…' : 'Wait…'}
        autoCapitalize="off"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
        data-testid="play-move-input"
        className="min-h-12 flex-1 rounded-xl border border-zinc-700 bg-zinc-900 px-3 font-mono text-base text-white placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none disabled:opacity-50"
      />
      <button
        type="submit"
        disabled={!userTurn}
        data-testid="play-move-submit"
        className="min-h-12 rounded-xl bg-sky-600 px-4 font-semibold text-white hover:bg-sky-500 disabled:opacity-40"
      >
        Play
      </button>
    </form>
  );

  return (
    <section className="flex flex-col items-center gap-3" data-testid="play-game" data-phase={phase}>
      <div className="flex w-full flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-zinc-800 px-3 py-1 font-semibold text-zinc-200">
            You: {game.userColor} · Elo {game.engineElo}
          </span>
          <span className="rounded-full bg-sky-950 px-3 py-1 font-semibold text-sky-300 ring-1 ring-sky-700/60">
            {STAGE_LABEL[revealed ? 'normal' : game.visibility]}
          </span>
        </div>
        {phase === 'playing' && (
          <button
            type="button"
            data-testid={resignConfirm ? 'play-resign-confirm' : 'play-resign'}
            onClick={handleResignClick}
            className={`min-h-12 min-w-12 rounded-lg px-3 py-1.5 font-semibold transition-colors ${
              resignConfirm ? 'bg-red-700 text-white hover:bg-red-600' : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
            }`}
          >
            {resignConfirm ? 'Confirm resign' : 'Resign'}
          </button>
        )}
      </div>

      {announcement && phase === 'playing' && (
        <div className="font-mono text-xl font-bold text-sky-300" data-testid="play-announcement">
          {announcement}
        </div>
      )}

      {voiceOnly && !revealed && phase === 'playing' && (
        <p className="py-6 text-center text-sm text-zinc-400" data-testid="play-voice-only-note">
          Voice only: listen, then say your move. No board.
        </p>
      )}
      {(!voiceOnly || revealed) && (
        <div className="w-full max-w-[min(92vw,52vh)]">
          <ChessBoard
            fen={fenNow}
            orientation={game.userColor}
            visibility={revealed ? 'normal' : game.visibility}
            coordinates={false}
            lastMove={lastMovePair}
            showDests={game.visibility === 'normal'}
            movable={phase === 'playing' ? { color: game.userColor, dests } : undefined}
            onMove={(from, to) => {
              if (isPromotionMove(fenNow, from, to)) setPromotion({ from, to });
              else submitUserMove(boardMoveToUci(fenNow, from, to));
            }}
            testId="play-board"
          />
        </div>
      )}

      {phase === 'playing' && (
        <div className="flex w-full max-w-md flex-col gap-2">
          {promotion && userTurn && (
            <PromotionPicker
              color={game.userColor}
              square={promotion.to}
              onPick={(piece) => {
                setPromotion(null);
                if (piece) submitUserMove(boardMoveToUci(fenNow, promotion.from, promotion.to, piece));
              }}
            />
          )}
          {voiceOnly ? (
            <details className="group" data-testid="play-type-instead">
              <summary className="flex min-h-12 cursor-pointer select-none items-center justify-center rounded-xl text-sm text-zinc-400 hover:text-zinc-200">
                Type a move instead
              </summary>
              {moveForm}
            </details>
          ) : (
            moveForm
          )}
          {illegalMsg && (
            <p className="text-center text-sm text-red-400" data-testid="play-illegal-msg">
              {illegalMsg}
            </p>
          )}
          <VoiceBar
            supported={voice.supported}
            listening={voice.listening}
            error={voice.error}
            heard={voice.lastHeard}
            confirm={
              voiceResignPending
                ? 'Resign? Say yes'
                : voiceTurn.phase === 'confirm'
                  ? confirmPrompt(voiceTurn.options)
                  : null
            }
            hint={voiceTurn.phase === 'rejected' ? "Didn't catch a legal move" : null}
            enabled={userTurn}
            onStart={() => {
              setVoiceResignState(false);
              setVoiceTurnState({ phase: 'listening' });
              voice.start();
            }}
            onStop={() => {
              setVoiceTurnState(IDLE);
              voice.stop();
            }}
          />
        </div>
      )}

      {phase === 'gameover' && (
        <div
          className="flex w-full max-w-xl flex-col gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4"
          data-testid="play-gameover"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-2xl font-bold" data-testid="play-result">
                {game.result}
              </div>
              <div className="text-sm capitalize text-zinc-400" data-testid="play-termination">
                {game.termination?.replace('_', ' ')}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {!revealed && game.visibility !== 'normal' && (
                <button
                  type="button"
                  data-testid="play-reveal"
                  onClick={() => setRevealed(true)}
                  className="flex min-h-12 items-center gap-1.5 rounded-xl bg-zinc-800 px-4 text-sm font-semibold text-zinc-200 hover:bg-zinc-700"
                >
                  <Eye className="h-4 w-4" /> Reveal board
                </button>
              )}
              <button
                type="button"
                data-testid="play-new-game"
                onClick={() => setPhase('setup')}
                className="min-h-12 rounded-xl bg-sky-600 px-5 text-sm font-semibold text-white hover:bg-sky-500"
              >
                New game
              </button>
            </div>
          </div>

          {reconstructions.length > 0 && (
            <div className="text-sm text-zinc-300">
              Checkpoints:{' '}
              {reconstructions
                .map(
                  (r) =>
                    `Move ${r.move}: ${
                      r.voice ? `${voiceChecksRight(r.voice)}/${r.voice.length} squares` : r.skipped ? 'skipped' : `${Math.round(r.accuracy * 100)}%`
                    }`,
                )
                .join(' · ')}
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">PGN</span>
              <button
                type="button"
                data-testid="play-copy-pgn"
                onClick={() => {
                  void navigator.clipboard?.writeText(pgn);
                  setCopiedPgn(true);
                }}
                className="flex min-h-12 items-center gap-1 rounded-lg bg-zinc-800 px-3 py-1 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
              >
                {copiedPgn ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedPgn ? 'Copied' : 'Copy PGN'}
              </button>
            </div>
            <pre className="max-h-32 overflow-auto rounded-lg bg-zinc-950 p-2 font-mono text-xs text-zinc-300" data-testid="play-pgn">
              {pgn}
            </pre>
          </div>
        </div>
      )}

      <div className="flex w-full max-w-xl flex-col gap-1.5 rounded-2xl border border-zinc-800 bg-zinc-900 p-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Moves</span>
          <button
            type="button"
            data-testid="play-toggle-movelist"
            onClick={() => setHideMoveList((h) => !h)}
            className="flex min-h-12 items-center gap-1 rounded px-3 py-1 text-xs text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
          >
            {hideMoveList ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            {hideMoveList ? 'Show move list' : 'Hide move list'}
          </button>
        </div>
        {!hideMoveList && (
          <div className="max-h-24 overflow-y-auto font-mono text-xs text-zinc-300" data-testid="play-movelist">
            {moveText(game) || '–'}
          </div>
        )}
      </div>
    </section>
  );
}
