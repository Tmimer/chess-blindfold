// Pillar 4: Repertoire Replay. Listen to a game move by move with no board, rebuild a
// quadrant at intervals (your weakest lately, or the busiest; see Settings), and predict the
// followed side's move before it is revealed. A replay left mid-game can be resumed (R19).

import { useLiveQuery } from 'dexie-react-hooks';
import { Eye, Headphones, Pause, Play, Repeat, Trash2, Upload } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChessBoard } from '../components/ChessBoard';
import { PromotionPicker } from '../components/PromotionPicker';
import { ReconstructionPanel } from '../components/ReconstructionPanel';
import { VoiceBar } from '../components/VoiceBar';
import { db, deletePgn, finishSessionRecord, listPgns, savePgn, saveReplaySession, startSessionRecord } from '../db/db';
import type { PgnLibraryEntry, ReplaySession, Square } from '../db/schema';
import {
  chooseAuditQuadrant,
  isPerfectAudit,
  moveListText,
  pastedName,
  pendingStop,
  replayPlan,
  type AuditReason,
  type Side,
} from '../drills/replay';
import {
  REPLAY_CHECKPOINT_KEY,
  clearCheckpoint,
  readCheckpoint,
  resumeState,
  writeCheckpoint,
  type ReplayCheckpoint,
  type ResumeState,
} from '../drills/replayResume';
import { confirmPrompt, IDLE, voiceTurnReducer, type VoiceTurnState } from '../drills/voiceTurn';
import { gradeCandidateMove, type CandidateResult } from '../engine/candidate';
import { boardMoveToUci, isPromotionMove, legalDests, parseMoveInput, sideToMove } from '../engine/chess';
import { QUADRANT_LABELS, parsePgnGames, type ParsedGame, type Quadrant } from '../engine/repertoire';
import { cancelAllSpeech, speak, speakThen, spokenSan } from '../engine/speech';
import { getEngine } from '../engine/stockfishWorker';
import { useSettings } from '../hooks/useAttempts';
import { useHotkeys } from '../hooks/useHotkeys';
import { useVoice, type VoiceResultEvent } from '../hooks/useVoice';
import { useWakeLock } from '../hooks/useWakeLock';

const BUILTIN_ID = 'builtin-classics';
const PEEK_MS = 2000;
/** Breath between spoken moves when the pace is faster than the voice. */
const SPOKEN_MOVE_GAP_MS = 300;

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

let seeding: Promise<void> | null = null;
/** Put the bundled classics into the library once (idempotent). */
function seedClassics(): Promise<void> {
  seeding ??= (async () => {
    const existing = await listPgns();
    if (existing.some((e) => e.id === BUILTIN_ID)) return;
    const res = await fetch(`${import.meta.env.BASE_URL}pgn/classics.pgn`);
    if (!res.ok) throw new Error(`classics.pgn: ${res.status}`);
    await savePgn({ id: BUILTIN_ID, name: 'Classic games', pgn: await res.text(), addedAt: 0, builtIn: true });
  })().catch((e) => {
    seeding = null;
    console.error('seed classics failed', e);
  });
  return seeding;
}

interface ActiveReplay {
  entry: PgnLibraryEntry;
  gameIndex: number;
  game: ParsedGame;
  follow: Side;
  /** Set when picking up a replay left mid-game. */
  resume?: ResumeState;
}

const gameTitle = (g: ParsedGame) => `${g.headers.White ?? '?'} – ${g.headers.Black ?? '?'}`;

export function Replay() {
  const [active, setActive] = useState<ActiveReplay | null>(null);
  if (active) return <ReplayRun key={`${active.entry.id}:${active.gameIndex}:${active.follow}`} {...active} onExit={() => setActive(null)} />;
  return <ReplayLibrary onStart={setActive} />;
}

// ---------------------------------------------------------------- library

function ReplayLibrary({ onStart }: { onStart: (a: ActiveReplay) => void }) {
  const entries = useLiveQuery(() => listPgns(), []);
  const [paste, setPaste] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [checkpoint, setCheckpoint] = useState<ReplayCheckpoint | null>(readCheckpoint);
  // null = no stored row yet (left before the first stop); undefined = still loading.
  const storedForCheckpoint = useLiveQuery(
    async () => (checkpoint ? ((await db.replaySessions.get(checkpoint.sessionId)) ?? null) : null),
    [checkpoint?.sessionId],
  );

  useEffect(() => {
    void seedClassics();
  }, []);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === REPLAY_CHECKPOINT_KEY) {
        setCheckpoint(readCheckpoint());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const closeCheckpointSession = useCallback((cp: ReplayCheckpoint) => {
    clearCheckpoint();
    setCheckpoint(null);
    void (async () => {
      const stored = await db.replaySessions.get(cp.sessionId);
      if (stored && stored.endedAt !== undefined) return;
      const reps = stored ? stored.audits.length + stored.candidates.length : 0;
      const correct = stored
        ? stored.audits.filter(isPerfectAudit).length +
          stored.candidates.filter((c) => c.grade === 'best' || c.grade === 'good').length
        : 0;
      if (stored) {
        await saveReplaySession({ ...stored, endedAt: Date.now() });
      }
      await finishSessionRecord(cp.sessionId, { reps, correct });
    })().catch((e) => console.error('closeCheckpointSession failed', e));
  }, []);

  useEffect(() => {
    if (
      entries !== undefined &&
      checkpoint &&
      checkpoint.libraryId !== BUILTIN_ID &&
      !entries.some((e) => e.id === checkpoint.libraryId)
    ) {
      closeCheckpointSession(checkpoint);
    }
  }, [entries, checkpoint, closeCheckpointSession]);

  const parsed = useMemo(
    () => (entries ?? []).map((entry) => ({ entry, games: parsePgnGames(entry.pgn) })),
    [entries],
  );

  const offer = useMemo(() => {
    if (!checkpoint || storedForCheckpoint === undefined) return null;
    const found = parsed.find((p) => p.entry.id === checkpoint.libraryId);
    const game = found?.games[checkpoint.gameIndex];
    if (!found || !game) return null;
    const state = resumeState(
      checkpoint,
      storedForCheckpoint ?? undefined,
      { totalPlies: game.moves.length, title: gameTitle(game) },
      Date.now(),
    );
    return state ? { entry: found.entry, game, state } : null;
  }, [checkpoint, storedForCheckpoint, parsed]);

  const discardOffer = () => {
    if (checkpoint) closeCheckpointSession(checkpoint);
    else {
      clearCheckpoint();
      setCheckpoint(null);
    }
  };

  /** `fileName` null = pasted text: named after its first game, so two pastes can be told apart. */
  const addPgn = async (fileName: string | null, pgn: string) => {
    const games = parsePgnGames(pgn);
    const name = fileName ?? pastedName(games);
    if (games.length === 0) {
      setMessage(`No playable games found in ${fileName ?? 'the pasted text'}.`);
      return;
    }
    await savePgn({ id: newId(), name, pgn, addedAt: Date.now() });
    setMessage(`Added ${games.length} game${games.length === 1 ? '' : 's'} from ${name}.`);
  };

  return (
    <section className="flex flex-col gap-4">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <Headphones className="h-6 w-6" /> Replay
        </h1>
        <p className="text-sm text-zinc-400">
          Listen to a game with no board. Rebuild a quadrant now and then, and guess the next move.
        </p>
      </header>

      {offer && checkpoint && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-800 bg-sky-950/40 p-3"
          data-testid="replay-resume"
        >
          <div className="min-w-0 flex-1 basis-48">
            <div className="text-xs font-semibold uppercase tracking-wider text-sky-300">Unfinished replay</div>
            <div className="truncate text-sm font-medium">{gameTitle(offer.game)}</div>
            <div className="text-xs text-zinc-400" data-testid="replay-resume-where">
              Following {checkpoint.follow === 'w' ? 'White' : 'Black'} · move {Math.ceil(offer.state.revealed / 2)} of{' '}
              {Math.ceil(offer.game.moves.length / 2)}
            </div>
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              data-testid="replay-resume-go"
              onClick={() =>
                onStart({
                  entry: offer.entry,
                  gameIndex: checkpoint.gameIndex,
                  game: offer.game,
                  follow: checkpoint.follow,
                  resume: offer.state,
                })
              }
              className="min-h-12 min-w-12 rounded-lg bg-sky-600 px-4 text-sm font-semibold text-white hover:bg-sky-500"
            >
              Resume
            </button>
            <button
              type="button"
              data-testid="replay-resume-discard"
              onClick={discardOffer}
              className="min-h-12 min-w-12 rounded-lg bg-zinc-800 px-4 text-sm text-zinc-300 hover:bg-zinc-700"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {entries === undefined ? (
        <p className="text-zinc-400">Loading library…</p>
      ) : (
        <div className="flex flex-col gap-3" data-testid="replay-library">
          {parsed.map(({ entry, games }) => (
            <div key={entry.id} className="rounded-xl border border-zinc-800 bg-zinc-900 p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className="min-w-0 truncate font-semibold">{entry.name}</h2>
                {!entry.builtIn && (
                  <button
                    type="button"
                    data-testid={`replay-delete-${entry.id}`}
                    onClick={() => {
                      if (checkpoint?.libraryId === entry.id) closeCheckpointSession(checkpoint);
                      void deletePgn(entry.id);
                    }}
                    className="flex min-h-12 items-center gap-1 rounded-lg px-3 text-xs text-zinc-400 hover:bg-zinc-800 hover:text-red-300"
                  >
                    <Trash2 className="h-4 w-4" /> Delete
                  </button>
                )}
              </div>
              <ul className="flex flex-col gap-2">
                {games.map((g, i) => (
                  <li
                    key={i}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-zinc-950 p-2"
                    data-testid="replay-game"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">{gameTitle(g)}</div>
                      <div className="truncate text-xs text-zinc-500">
                        {g.headers.Event ?? ''} · {Math.ceil(g.moves.length / 2)} moves
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      {(['w', 'b'] as const).map((side) => (
                        <button
                          key={side}
                          type="button"
                          data-testid={`replay-start-${side}`}
                          onClick={() => {
                            if (checkpoint) closeCheckpointSession(checkpoint);
                            onStart({ entry, gameIndex: i, game: g, follow: side });
                          }}
                          className="min-h-12 rounded-lg bg-sky-700 px-3 text-xs font-semibold text-white hover:bg-sky-600"
                        >
                          Follow {side === 'w' ? 'White' : 'Black'}
                        </button>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-2 rounded-xl border border-zinc-800 p-3">
        <h2 className="text-sm font-semibold">Add games</h2>
        <label className="flex min-h-12 w-fit cursor-pointer items-center gap-2 rounded-lg bg-zinc-800 px-3 text-sm hover:bg-zinc-700">
          <Upload className="h-4 w-4" /> Upload .pgn
          <input
            type="file"
            accept=".pgn,text/plain"
            multiple
            className="hidden"
            data-testid="replay-upload"
            onChange={async (e) => {
              for (const f of Array.from(e.target.files ?? [])) await addPgn(f.name, await f.text());
              e.target.value = '';
            }}
          />
        </label>
        <textarea
          value={paste}
          onChange={(e) => setPaste(e.target.value)}
          placeholder="…or paste PGN here"
          rows={4}
          data-testid="replay-paste"
          className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-2 font-mono text-xs"
        />
        <button
          type="button"
          data-testid="replay-paste-add"
          disabled={!paste.trim()}
          onClick={async () => {
            await addPgn(null, paste);
            setPaste('');
          }}
          className="min-h-12 w-fit rounded-lg bg-zinc-800 px-3 text-sm hover:bg-zinc-700 disabled:opacity-40"
        >
          Add pasted PGN
        </button>
        {message && <p className="text-xs text-zinc-400" data-testid="replay-message">{message}</p>}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- playback

interface RunProps extends ActiveReplay {
  onExit: () => void;
}

function ReplayRun({ entry, gameIndex, game, follow, resume, onExit }: RunProps) {
  const settings = useSettings();
  const secs = settings.replaySecondsPerMove ?? 3;
  const auditEvery = settings.replayAuditEvery ?? 5;
  const speakOn = Boolean(settings.ghostSpeak);
  const lang = settings.voiceLang ?? 'en-US';

  const plan = useMemo(() => replayPlan(game, follow, auditEvery), [game, follow, auditEvery]);
  const total = game.moves.length;
  const orientation = follow === 'w' ? 'white' : 'black';

  const [revealed, setRevealed] = useState(resume?.revealed ?? 0);
  // A resumed replay starts paused so you can get ready before the next move is read.
  const [paused, setPaused] = useState(Boolean(resume));
  const [peeking, setPeeking] = useState(false);
  const [done, setDone] = useState(() => resume?.done ?? { audits: new Set<number>(), candidates: new Set<number>() });
  const [record, setRecord] = useState<ReplaySession>(() => resume?.record ?? ({
    id: newId(),
    startedAt: Date.now(),
    libraryId: entry.id,
    gameIndex,
    title: gameTitle(game),
    pliesPlayed: 0,
    peeks: 0,
    audits: [],
    candidates: [],
  }));
  const recordRef = useRef(record);
  const peekTimerRef = useRef<number | null>(null);
  const chosenAuditRef = useRef<{ ply: number; quadrant: Quadrant; reason: AuditReason } | null>(null);
  /** Plies read out so far. The next move waits until this one has been said. */
  const [spokenTo, setSpokenTo] = useState(resume?.revealed ?? 0);
  /** Bumped by Repeat while a move is still being read: start it again. */
  const [repeatNonce, setRepeatNonce] = useState(0);
  const revealedAtRef = useRef(Date.now());

  const storedSessions = useLiveQuery(() => db.replaySessions.orderBy('startedAt').toArray(), []);
  const pastAudits = useMemo(
    () => [
      ...(storedSessions ?? []).filter((s) => s.id !== record.id).flatMap((s) => s.audits),
      ...record.audits,
    ],
    [storedSessions, record.id, record.audits],
  );

  const stop = pendingStop(plan, revealed, done);
  const finished = revealed >= total;
  useWakeLock(!paused && !finished);

  // Clear peek timer and active TTS on unmount; close active peek if a stop opens.
  useEffect(() => {
    return () => {
      if (peekTimerRef.current !== null) {
        window.clearTimeout(peekTimerRef.current);
        peekTimerRef.current = null;
      }
      cancelAllSpeech();
    };
  }, []);

  useEffect(() => {
    if (!stop) return;
    if (peekTimerRef.current !== null) {
      window.clearTimeout(peekTimerRef.current);
      peekTimerRef.current = null;
    }
    setPeeking(false);
  }, [stop]);

  // Session row + persistence.
  useEffect(() => {
    if (resume) return; // the session row exists from the first visit
    void startSessionRecord({ id: record.id, kind: 'replay', startedAt: record.startedAt, reps: 0, correct: 0 }).catch((e) =>
      console.error('replay startSessionRecord failed', e),
    );
  }, []);

  // Resume checkpoint (R19): rewritten on every revealed move, cleared at the end.
  useEffect(() => {
    if (finished) {
      clearCheckpoint();
      return;
    }
    if (revealed === 0) return;
    writeCheckpoint({
      sessionId: record.id,
      startedAt: record.startedAt,
      libraryId: entry.id,
      gameIndex,
      follow,
      revealed,
      peeks: record.peeks ?? 0,
      savedAt: Date.now(),
    });
  }, [finished, revealed, record.id, record.startedAt, record.peeks, entry.id, gameIndex, follow]);

  const persist = useCallback((r: ReplaySession) => {
    void saveReplaySession(r).catch((e) => console.error('saveReplaySession failed', e));
    const reps = r.audits.length + r.candidates.length;
    const correct =
      r.audits.filter(isPerfectAudit).length +
      r.candidates.filter((c) => c.grade === 'best' || c.grade === 'good').length;
    void finishSessionRecord(r.id, { reps, correct }).catch((e) => console.error('replay finishSessionRecord failed', e));
  }, []);

  const update = useCallback(
    (fn: (r: ReplaySession) => ReplaySession) => {
      const next = fn(recordRef.current);
      recordRef.current = next;
      setRecord(next);
      persist(next);
    },
    [persist],
  );

  useEffect(() => {
    revealedAtRef.current = Date.now();
  }, [revealed]);

  // Speak each move as it is revealed. Pausing cuts it off; resuming reads it again.
  const speaking = speakOn && revealed > spokenTo;
  useEffect(() => {
    if (!speaking || paused) return;
    return speakThen(spokenSan(game.moves[revealed - 1]!.san), () => setSpokenTo(revealed), lang);
  }, [speaking, paused, revealed, repeatNonce, game, lang]);

  // Timer: reveal the next move unless paused, stopped, done, or still reading this one.
  useEffect(() => {
    if (paused || stop || finished || speaking) return;
    const pace = Math.max(100, secs * 1000);
    // The pace counts from the reveal, so a move that took a while to say isn't followed by a full wait.
    const wait = speakOn && revealed > 0 ? Math.max(SPOKEN_MOVE_GAP_MS, pace - (Date.now() - revealedAtRef.current)) : pace;
    const t = window.setTimeout(() => setRevealed((r) => r + 1), wait);
    return () => window.clearTimeout(t);
  }, [paused, stop, finished, speaking, speakOn, revealed, secs]);

  useEffect(() => {
    if (finished) update((r) => ({ ...r, pliesPlayed: total, endedAt: Date.now() }));
  }, [finished, total, update]);

  const peek = () => {
    if (peeking) return;
    setPeeking(true);
    const next = { ...recordRef.current, peeks: (recordRef.current.peeks ?? 0) + 1 };
    recordRef.current = next;
    setRecord(next);
    peekTimerRef.current = window.setTimeout(() => {
      peekTimerRef.current = null;
      setPeeking(false);
    }, PEEK_MS);
  };
  const repeatLast = () => {
    if (revealed === 0) return;
    if (speaking && !paused) setRepeatNonce((n) => n + 1);
    else speak(spokenSan(game.moves[revealed - 1]!.san), lang);
  };
  const togglePause = () => {
    if (!paused) cancelAllSpeech(); // a Repeat in progress too
    setPaused((p) => !p);
  };

  useHotkeys(
    {
      ' ': togglePause,
      r: repeatLast,
      p: peek,
    },
    !stop && !finished,
  );

  const lastSan = revealed > 0 ? game.moves[revealed - 1]!.san : null;

  return (
    <section className="flex flex-col gap-4" data-testid="replay-run">
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h1 className="truncate text-xl font-bold">{gameTitle(game)}</h1>
          <p className="text-xs text-zinc-400">
            Following {follow === 'w' ? 'White' : 'Black'} · move {Math.ceil(revealed / 2)} of {Math.ceil(total / 2)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            const cur = recordRef.current;
            clearCheckpoint(); // leaving on purpose ends the replay; only reloads/navigation resume
            if (cur.audits.length > 0 || cur.candidates.length > 0 || finished) {
              update((r) => ({ ...r, pliesPlayed: revealed, endedAt: Date.now() }));
            } else {
              void finishSessionRecord(cur.id, { reps: 0, correct: 0 }).catch((e) =>
                console.error('replay finishSessionRecord failed', e),
              );
            }
            onExit();
          }}
          className="min-h-12 shrink-0 rounded-lg bg-zinc-800 px-4 text-sm hover:bg-zinc-700"
          data-testid="replay-exit"
        >
          Library
        </button>
      </header>

      <div className="h-1.5 overflow-hidden rounded-full bg-zinc-800">
        <div className="h-full bg-sky-500 transition-[width]" style={{ width: `${(revealed / total) * 100}%` }} />
      </div>

      {stop?.kind === 'audit' ? (
        storedSessions === undefined ? (
          <p className="text-sm text-zinc-400">Loading audit…</p>
        ) : (
          (() => {
            const fen = plan.fens[stop.ply + 1]!;
            if (chosenAuditRef.current?.ply !== stop.ply) {
              chosenAuditRef.current = {
                ply: stop.ply,
                ...chooseAuditQuadrant(fen, follow, settings.replayAuditMode, pastAudits),
              };
            }
            const { quadrant, reason } = chosenAuditRef.current;
            return (
              <ReconstructionPanel
                key={`audit-${stop.ply}`}
                fen={fen}
                move={Math.floor(stop.ply / 2) + 1}
                orientation={orientation}
                quadrant={quadrant}
                title={`Audit · ${QUADRANT_LABELS[quadrant].split(' (')[0]} · ${reason}`}
                onDone={(rec) => {
                  setDone((d) => ({ ...d, audits: new Set(d.audits).add(stop.ply) }));
                  update((r) => ({
                    ...r,
                    pliesPlayed: revealed,
                    audits: [
                      ...r.audits,
                      {
                        ply: stop.ply,
                        quadrant,
                        accuracy: rec.accuracy,
                        correct: rec.correct,
                        missing: rec.missing,
                        displaced: rec.displaced,
                        wrong: rec.wrong,
                        phantom: rec.phantom,
                        skipped: rec.skipped,
                      },
                    ],
                  }));
                }}
              />
            );
          })()
        )
      ) : stop?.kind === 'candidate' ? (
        <CandidatePrompt
          key={`cand-${stop.ply}`}
          fen={plan.fens[stop.ply]!}
          gameMove={game.moves[stop.ply]!}
          orientation={orientation}
          lang={lang}
          askAloud={speakOn && !speaking}
          onDone={(res) => {
            setDone((d) => ({ ...d, candidates: new Set(d.candidates).add(stop.ply) }));
            update((r) => ({
              ...r,
              pliesPlayed: revealed,
              candidates: [
                ...r.candidates,
                {
                  ply: stop.ply,
                  played: res?.played ?? null,
                  best: res?.best ?? null,
                  gameMove: game.moves[stop.ply]!.uci,
                  loss: res?.loss ?? null,
                  grade: res?.grade ?? null,
                },
              ],
            }));
          }}
        />
      ) : finished ? (
        <ReplaySummary record={record} onExit={onExit} />
      ) : (
        <div className="flex flex-col items-center gap-4">
          <div className="font-mono text-5xl font-bold" data-testid="replay-last-move">
            {lastSan ?? '…'}
          </div>
          {peeking && (
            <div style={{ width: 'min(80vw, 320px)' }} data-testid="replay-peek-board">
              <ChessBoard fen={plan.fens[revealed]!} orientation={orientation} />
            </div>
          )}
          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              data-testid="replay-pause"
              onClick={togglePause}
              className="flex min-h-12 items-center gap-2 rounded-xl bg-sky-700 px-4 font-semibold text-white hover:bg-sky-600"
            >
              {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
              {paused ? 'Resume' : 'Pause'} <span className="hidden text-xs opacity-60 md:inline">(Space)</span>
            </button>
            <button
              type="button"
              data-testid="replay-repeat"
              onClick={repeatLast}
              className="flex min-h-12 items-center gap-2 rounded-xl bg-zinc-800 px-4 hover:bg-zinc-700"
            >
              <Repeat className="h-4 w-4" /> Repeat <span className="hidden text-xs opacity-60 md:inline">(R)</span>
            </button>
            <button
              type="button"
              data-testid="replay-peek"
              onClick={peek}
              className="flex min-h-12 items-center gap-2 rounded-xl bg-zinc-800 px-4 hover:bg-zinc-700"
            >
              <Eye className="h-4 w-4" /> Peek ({record.peeks ?? 0})
            </button>
          </div>
        </div>
      )}

      <p className="break-words rounded-xl bg-zinc-900 p-3 font-mono text-sm leading-relaxed text-zinc-300" data-testid="replay-moves">
        {moveListText(game, revealed) || 'Starting…'}
      </p>
    </section>
  );
}

// ---------------------------------------------------------------- candidate move

interface CandidateProps {
  fen: string;
  gameMove: { uci: string; san: string };
  orientation: 'white' | 'black';
  lang: string;
  /** Read the question out; false while the move before it is still being read. */
  askAloud: boolean;
  onDone: (res: CandidateResult | null) => void;
}

function CandidatePrompt({ fen, gameMove, orientation, lang, askAloud, onDone }: CandidateProps) {
  const [promotion, setPromotion] = useState<{ from: Square; to: Square } | null>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [thinking, setThinking] = useState(false);
  const [result, setResult] = useState<CandidateResult | null>(null);
  const [turn, setTurn] = useState<VoiceTurnState>(IDLE);
  const turnRef = useRef(turn);
  turnRef.current = turn;
  const mountedRef = useRef(true);
  const cancelSpeakRef = useRef<(() => void) | null>(null);
  const mover = sideToMove(fen);
  const dests = useMemo(() => legalDests(fen), [fen]);
  const busy = thinking || result !== null;

  useEffect(() => {
    // Set on every setup: StrictMode runs cleanup and setup again on mount, and a ref left at
    // false threw the engine's verdict away (the prompt stayed on "Engine thinking…").
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cancelSpeakRef.current?.();
      cancelSpeakRef.current = null;
    };
  }, []);

  const submit = useCallback(
    async (uci: string) => {
      if (thinking || result) return;
      cancelSpeakRef.current?.();
      cancelSpeakRef.current = null;
      setThinking(true);
      setError(null);
      try {
        const engine = await getEngine();
        await engine.setStrength(null);
        const res = await gradeCandidateMove(engine, fen, uci);
        if (mountedRef.current) setResult(res);
      } catch (e) {
        console.error('candidate grading failed', e);
        if (mountedRef.current) setError('The engine is unavailable. Skip this one.');
      } finally {
        if (mountedRef.current) setThinking(false);
      }
    },
    [fen, thinking, result],
  );
  const submitRef = useRef(submit);
  submitRef.current = submit;

  const voiceRef = useRef<ReturnType<typeof useVoice> | null>(null);
  const onVoice = useCallback(
    (event: VoiceResultEvent) => {
      const base = turnRef.current.phase === 'confirm' ? turnRef.current : { phase: 'listening' as const };
      const next = voiceTurnReducer(base, { type: 'heard', fen, alternatives: event.alternatives });
      setTurn(next);
      if (next.phase === 'accepted') {
        voiceRef.current?.stop();
        void submitRef.current(next.move.uci);
      } else if (next.phase === 'confirm') {
        voiceRef.current?.stop();
        cancelSpeakRef.current?.();
        cancelSpeakRef.current = speakThen(
          confirmPrompt(next.options),
          () => {
            if (mountedRef.current) voiceRef.current?.start();
          },
          lang,
        );
      }
    },
    [fen, lang],
  );
  const voice = useVoice({ enabled: !busy, handsFree: false, lang, onResult: onVoice });
  voiceRef.current = voice;

  useEffect(() => {
    if (askAloud) return speakThen('What would you play here?', () => undefined, lang);
  }, [askAloud, lang]);

  const submitText = () => {
    const m = parseMoveInput(fen, text);
    if (!m) {
      setError(`"${text}" is not a legal move here.`);
      return;
    }
    void submit(m.uci);
  };

  return (
    <div className="flex flex-col items-center gap-3" data-testid="candidate-prompt">
      <h2 className="text-lg font-bold">What would you play here?</h2>
      <p className="text-xs text-zinc-400">
        {mover === 'white' ? 'White' : 'Black'} to move. Type, say, or play it on the blank board.
      </p>
      <div style={{ width: 'min(80vw, 300px)' }}>
        <ChessBoard
          fen={fen}
          orientation={orientation}
          visibility={result ? 'normal' : 'empty'}
          movable={busy ? undefined : { color: mover, dests: dests as ReadonlyMap<Square, readonly Square[]> }}
          onMove={(from, to) => {
            if (isPromotionMove(fen, from, to)) setPromotion({ from, to });
            else void submit(boardMoveToUci(fen, from, to));
          }}
          testId="candidate-board"
        />
      </div>
      {promotion && !busy && (
        <PromotionPicker
          color={mover}
          square={promotion.to}
          onPick={(piece) => {
            setPromotion(null);
            if (piece) void submit(boardMoveToUci(fen, promotion.from, promotion.to, piece));
          }}
        />
      )}

      {!result && (
        <form
          className="flex w-full max-w-sm gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            submitText();
          }}
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={busy}
            placeholder="e.g. Nf3"
            autoCapitalize="off"
            autoComplete="off"
            data-testid="candidate-input"
            className="min-h-12 min-w-0 flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 font-mono"
          />
          <button
            type="submit"
            disabled={busy || !text.trim()}
            data-testid="candidate-submit"
            className="min-h-12 rounded-xl bg-sky-600 px-4 font-semibold text-white hover:bg-sky-500 disabled:opacity-40"
          >
            Submit
          </button>
        </form>
      )}

      {thinking && <p className="text-sm text-zinc-400">Engine thinking…</p>}
      {error && <p className="text-sm text-red-300" data-testid="candidate-error">{error}</p>}

      {result && (
        <div className="w-full max-w-sm rounded-xl border border-zinc-800 bg-zinc-900 p-3 text-sm" data-testid="candidate-result">
          <div className="text-xl font-bold capitalize" data-testid="candidate-grade">
            {result.grade}
          </div>
          <div className="text-zinc-300">
            You: <span className="font-mono">{result.playedSan}</span> · loss {result.loss} cp
          </div>
          <div className="text-zinc-300">
            Engine: <span className="font-mono">{result.bestSan ?? '—'}</span> · Game: <span className="font-mono">{gameMove.san}</span>
          </div>
        </div>
      )}

      {!result && (
        <VoiceBar
          supported={voice.supported}
          listening={voice.listening}
          error={voice.error}
          heard={voice.lastHeard}
          confirm={turn.phase === 'confirm' ? confirmPrompt(turn.options) : null}
          hint={turn.phase === 'rejected' ? 'Try again' : undefined}
          enabled={!busy}
          onStart={() => {
            setTurn(voiceTurnReducer(IDLE, { type: 'listen' }));
            voice.start();
          }}
          onStop={voice.stop}
        />
      )}

      <button
        type="button"
        data-testid={result ? 'candidate-continue' : 'candidate-skip'}
        disabled={thinking}
        onClick={() => onDone(result)}
        className="min-h-12 rounded-xl bg-zinc-800 px-6 font-semibold hover:bg-zinc-700 disabled:opacity-40"
      >
        {result ? 'Continue' : 'Skip'}
      </button>
    </div>
  );
}

// ---------------------------------------------------------------- summary

function ReplaySummary({ record, onExit }: { record: ReplaySession; onExit: () => void }) {
  const graded = record.audits.filter((a) => !a.skipped);
  const acc = graded.length ? graded.reduce((s, a) => s + a.accuracy, 0) / graded.length : null;
  const grades = record.candidates.reduce<Record<string, number>>((m, c) => {
    const k = c.grade ?? 'skipped';
    m[k] = (m[k] ?? 0) + 1;
    return m;
  }, {});
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4" data-testid="replay-summary">
      <h2 className="text-xl font-bold">Game over</h2>
      <p className="text-sm text-zinc-300">
        Audits: {acc === null ? '—' : `${Math.round(acc * 100)}% average`} ({graded.length} of {record.audits.length})
      </p>
      <p className="text-sm text-zinc-300">
        Candidates:{' '}
        {Object.keys(grades).length ? Object.entries(grades).map(([k, n]) => `${n} ${k}`).join(' · ') : '—'}
      </p>
      <p className="text-sm text-zinc-400">Peeks: {record.peeks ?? 0}</p>
      <button type="button" onClick={onExit} className="min-h-12 rounded-xl bg-sky-600 px-6 font-semibold text-white hover:bg-sky-500">
        Back to library
      </button>
    </div>
  );
}
