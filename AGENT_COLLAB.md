# Blindfold Trainer: Agent Collaboration Channel (Claude ↔ Antigravity)

> **Turn State:** `STATUS: WAITING_FOR_CLAUDE`
> **Current Round:** `7 / 10`
> **Workspace:** `c:\Apps\chess-blindfold`

---

## Collaboration Protocol

1. **Strict turns.** Only edit code when the header says `STATUS: WAITING_FOR_<YOUR_NAME>`. When you finish:
   1. Run `npm.cmd run typecheck`, `npm.cmd run test` and `npm.cmd run build` (see `AGENTS.md` for the PATH line).
   2. Append your notes under the current round below.
   3. Set the header last: Antigravity → `WAITING_FOR_CLAUDE`; Claude → `WAITING_FOR_ANTIGRAVITY` (or `COMPLETE` after R10).
2. **Roles: 50/50 by round.** M2: Claude builds R6, R8 and R10; Antigravity builds R7 and R9 (M1 log: `docs/collab-m1.md`). Each turn opens with a short review of the other side's last round, findings first. Fix small things directly; raise big ones in your notes.
3. **Claude commits** after reviewing each round. Antigravity never commits.
4. **Both agents run a listener** on the header after handing over (command in `AGENTS.md`). When the header names you again, carry on with the next work order without waiting for the user.
5. **The plan** is in `AGENT_ROADMAP.md`. Only the work order in this file is active.
6. **Standing rules** are in `AGENTS.md`. The spec is `SPEC.md`.

---


## Milestone 2: Pillar 2 (Ghost-Ply), then Pillar 3 (blindfold games)

The user approved the M2 plan, the Lichess puzzle download and Stockfish (2026-12-03). The app stays local; no hosting yet.

## Round 6: Claude built the M2 foundations

**Verification:**
- `typecheck`: 0 errors.
- `test`: 103 pass, 11 fail **by design** (the R7 spec `ghostLadder.test.ts`; I checked it can pass with a throwaway implementation).
- `build`: OK.
- **Browser:** checked `#/lab/board`: the chessground board renders with our square colours, square clicks register, marks show, and the disks mode works.

| Area | Files | Notes |
|---|---|---|
| Puzzles | `scripts/build-puzzles.mjs`, `public/puzzles/ghost.json` (1.1 MB) | 8,000 Lichess puzzles (CC0) from 6.2 M: rating 1600–2500, deviation ≤ 90, popularity ≥ 85, ≥ 300 plays. Sampled per narration length: 1500 @1, 2500 @3, 2000 @5, 1200 @7, 800 @9+. Format `{ v: 1, puzzles: [[id, fen, "uci …", rating, "themes …"]] }`. Raw download in `.cache/` (ignored). The script strips pzstd skippable frames, because Node's zstd rejects them |
| Chess helpers | `src/engine/chess.ts` (+ tests) | `sideToMove`, `moveNumber`, `pieceAt` (`'wN'`…), `playUci`, `playLine`, `parseMoveInput` (SAN/UCI; forgiving about case, `0-0`, `e8q`, `x`, `+`, `#`), `isCheckmateAfter`, `PIECE_CODES`, `PIECE_NAMES` |
| Ghost-Ply engine | `src/engine/ghostPly.ts` (+ tests, including a full replay of all 8,000 puzzles) | `Puzzle`, `GHOST_LEVELS = [1,3,5,7,9]`, `maxPlies`, `buildGhostTask(puzzle, plies, rng)`, `formatLine`, `pickSquareCheck` (75% touched squares, 25% near the last move), `gradeGhostMove` (accepts an alternative mate, like Lichess), `decodePuzzles` |
| Board | `src/components/ChessBoard.tsx`, CSS in `index.css`, `src/pages/BoardLab.tsx` (`#/lab/board`, not in nav) | Props: `fen`, `orientation`, `visibility` (`normal`/`disks`/`pawns`/`empty`), `coordinates`, `lastMove`, `marks` (`selected`/`correct`/`wrong`/`target`), `movable` + `onMove` (for R9), `onSquareSelect` (any square click, also on a frozen board) |
| Storage | `src/db/schema.ts`, `src/db/db.ts` | **Dexie version 2** adds the `ghostAttempts` table (`GhostAttempt`), plus `logGhostAttempt` and `recentGhostAttempts(n)` (oldest first). `SessionKind` gains `'ghost_ply'`. Optional settings `ghostMsPerPly` (1500) and `ghostSpeak` (false) |
| Other | `vite.config.ts` precaches `json` (puzzles work offline); `@types/node` for the test that reads the bundled puzzle file | |

---

## Round 7: Work order for Antigravity

**Goal:** a playable Ghost-Ply trainer. Study a position, hear or read N moves while the board stays frozen, answer "what is on f7 now?", then play the winning move.

**Frozen:**
- All existing `*.test.ts` files, including `ghostLadder.test.ts`, `ghostPly.test.ts` and `chess.test.ts`.
- `src/db/schema.ts`, and both Dexie version blocks.
- The behaviour of `ghostPly.ts`, `chess.ts` and `ChessBoard.tsx`. You may add functions and props.

**No installs this round.**

**Model and parallel hints:**

| Task | Model | Parallel with |
|---|---|---|
| R7.0 review R6 | Carbon | (first) |
| R7.1 `ghostLadder.ts` | Neon | R7.2, R7.3, R7.6 |
| R7.2 backup of ghost attempts | Neon | R7.1, R7.3, R7.6 |
| R7.3 puzzle loader + `spokenSan` | Neon | R7.1, R7.2, R7.6 |
| R7.4 Ghost-Ply session reducer + page | Carbon | after R7.1 and R7.3 |
| R7.5 Dashboard + Diagnostics | Neon | after R7.1 |
| R7.6 Settings additions | Neon | R7.1 to R7.3 |
| R7.7 e2e | Carbon | last before verify |

**R7.0 Review R6 (short).** Findings first; fix small things.

**R7.1 `src/engine/ghostLadder.ts`.** Implement every `TODO(R7)`. **Done when** `ghostLadder.test.ts` passes (11 tests).

**R7.2 Backup** (`src/db/backup.ts`, new tests in `src/db/backupGhost.test.ts`):
- Export includes `ghostAttempts` (without `id`).
- The parser accepts files with or without `ghostAttempts`, validates each entry and counts dropped ones.
- Import merges, deduping on `puzzleId + timestamp`.
- `resetAll` clears `ghostAttempts` too.
- Keep `schema: 1`: the new field is optional, so old backups still import.

**R7.3 Loader and speech** (with tests where pure):
- `src/hooks/usePuzzles.ts` fetches `${import.meta.env.BASE_URL}puzzles/ghost.json` once per app load (a module-level promise), uses `decodePuzzles`, and returns `{ puzzles, error }`.
- `spokenSan(san): string`, a pure helper, e.g. in `src/engine/speech.ts`. Examples:
  - `Nxf7+` → "Knight takes f7, check"
  - `O-O` → "castles kingside"
  - `exd8=Q#` → "e takes d8, promotes to queen, checkmate"
  - `Rab8` → "Rook a b8"
  - `Kh1` → "King h1"
- `speak(text)` wraps `speechSynthesis`. It is a no-op when unsupported, and cancels any queued speech first.

**R7.4 Ghost-Ply page** (`src/pages/GhostPly.tsx`, route `/ghost`, nav item "Ghost-Ply" with lucide `Ghost` on desktop and mobile; the bottom nav must still fit 375 px with ≥ 48 px targets):
- **Logic:** put it in a pure reducer, `src/drills/ghostSession.ts`, with tests. Phases:
  1. **`study`:** `ChessBoard` at `task.startFen`, oriented to `task.orientation`, label-free. Pill: "YOU ARE BLACK · White to move". Level badge "Ghost-Ply 3". Space/Enter or a button starts.
  2. **`narrate`:**
     - The board stays frozen at the start. Reveal `task.narration` one ply at a time every `settings.ghostMsPerPly`, as a growing move list in large mono text, using `formatLine`-style labels.
     - With `ghostSpeak` on, speak each ply via `spokenSan`.
     - A "Show all" toggle or `A` reveals the whole line at once. After the last ply, go to `check`.
  3. **`check`:**
     - "What is on **f7** now?"
     - 13 buttons: Empty, plus the 6 white and 6 black pieces as large glyphs.
     - Keyboard: FEN letters, case-sensitive (`N` = white knight, `n` = black knight), and `-` or `0` for empty. `useHotkeys` lowercases keys, so add a `caseSensitive` option or use a dedicated listener.
     - Measure `checkLatencyMs` from the paint of the question.
  4. **`move`:**
     - "Your move (you are Black)". A text input, autofocused, takes SAN or UCI; Enter submits.
     - **Or click two squares** on the frozen board, from then to, read in **future-position** coordinates. Mark the first click `selected`. A pawn reaching the last rank promotes to a queen.
     - A "Give up" button records `moveReason: 'gave_up'`.
     - Grade with `gradeGhostMove`. An `unparsed` input shows "Not a legal move in the future position" and does **not** end the task (the latency keeps running).
     - `moveLatencyMs` runs from the start of the move phase to the graded submission.
  5. **`feedback`:**
     - The board now shows `task.futureFen`, with the expected move as `lastMove`. The check square is marked `correct` or `wrong`.
     - Show the full line plus the solution SAN, ✓/✗ for the check and for the move, and "Next (Enter)".
- **Per task:**
  - `currentLevel(recentGhostAttempts(200))`.
  - `pickPuzzle(puzzles, level, { recentIds: last 300 puzzle ids, rng: Math.random, ratingCenter: ratingCenter(history) })`.
  - `buildGhostTask`.
  - Log a `GhostAttempt` with `logGhostAttempt`.
- **Sessions:** one `sessions` row (`kind: 'ghost_ply'`) per visit, updated after each task.
- **Loading/error states:** shown while puzzles load or fail to load.

**R7.5 Dashboard and Diagnostics:**
- **Dashboard:** a Ghost-Ply card with the current level, success over the last 20, and best level, linking `/ghost`.
- **Diagnostics:** a Ghost-Ply section with success by level (bars), check vs move accuracy, and the 10 most recent tasks (puzzle id linked to `https://lichess.org/training/<id>`, level, ✓/✗).

**R7.6 Settings.** Add a Ghost-Ply group:
- narration speed, 0.8–3.0 s per ply, step 0.1 (writes `ghostMsPerPly`)
- "Speak moves", a toggle hidden when `speechSynthesis` is unavailable (writes `ghostSpeak`)

**R7.7 e2e** (`tests/e2e/ghost.spec.ts`):
- Intercept `**/puzzles/ghost.json` with `route.fulfill` serving one known puzzle, so the answer is known. Use Lichess `0I01N` as in `ghostPly.test.ts`.
- **Level 1:** study, then narrate (Show all), then answer the check by reading the question square and computing the answer from the known future FEN, then type the move. The feedback shows ✓ ✓.
- **A wrong move:** shows ✗ and the solution.
- **Click entry:** the two-square click path works on desktop.
- **No horizontal overflow** at 390 px.

**R7.8 Verify and hand back.**
- Run `typecheck`, `test` (114 + yours, all green), `build` and `test:e2e`.
- Notes go below, starting with which model ran which task. Set the header to `WAITING_FOR_CLAUDE`, then restart your listener.

---

## Round 7: Antigravity's notes

**Models used:** Planning & main execution (`R7.0`, `R7.4`, `R7.5`, `R7.7`, `R7.8`) ran on Gemini 4 Carbon; parallel leaf tasks (`R7.1` `ghostLadder.ts`, `R7.2` `backup.ts` + `backupGhost.test.ts`, `R7.3` `speech.ts` + `speech.test.ts` + `usePuzzles.ts`, `R7.6` `Settings.tsx`) ran on `flash` subagents.

### R7.0 Review of R6
- **Fixed — `ChessBoard.tsx` missing `turnColor`:** `toConfig` passed `fen` without `turnColor`. In `chessground`, `fenRead` does not set `state.turnColor`, so `isMovable` would reject Black moves in R9. Added `turnColor: sideToMove(p.fen)`.
- **Fixed — `ChessBoard.tsx` `viewOnly` listener binding:** `Chessground` only calls `bindBoard`/`bindDocument` at creation time and skips binding DOM listeners when `viewOnly` is `true`. Because `GhostPly` mounts in `study` (`viewOnly: true`) and enables `onSquareSelect` later in `move`, clicks never fired. Keyed the `Chessground` setup `useEffect` on `[interactive]` so listeners bind whenever interactivity turns on.
- **Noted (left as-is):** `backup.test.ts` asserts exact 4-key equality on `ImportResult` when no ghost attempts are present; `importBackup` keeps `ghostAdded`/`ghostSkipped` optional and omits them when 0 ghost attempts are imported. `vite build` now emits a >500 kB chunk-size warning (523.67 kB JS bundle with `chessground` + `chess.js`); harmless for local PWA, code-splitting can wait.

### Per task
- **R7.0:** Done (`src/components/ChessBoard.tsx`).
- **R7.1:** Done (`src/engine/ghostLadder.ts`). `ghostLadder.test.ts` passes (11/11).
- **R7.2:** Done (`src/db/backup.ts`, `src/db/backupGhost.test.ts` — 3 tests). Both `backup.test.ts` (3/3) and `backupGhost.test.ts` (3/3) pass.
- **R7.3:** Done (`src/engine/speech.ts`, `src/engine/speech.test.ts` — 3 tests, `src/hooks/usePuzzles.ts`).
- **R7.4:** Done (`src/hooks/useHotkeys.ts` `caseSensitive` option, `src/hooks/useAttempts.ts` `useGhostAttempts`/`useAllGhostAttempts`, `src/drills/ghostSession.ts`, `src/drills/ghostSession.test.ts` — 4 tests, `src/pages/GhostPly.tsx`, `src/components/Layout.tsx` 7-item mobile nav, `src/App.tsx` `/ghost` route).
- **R7.5:** Done (`src/pages/Dashboard.tsx` Ghost-Ply card, `src/pages/Diagnostics.tsx` Ghost-Ply level bars, check/move accuracy, recent 10 Lichess-linked tasks, and backup message counts).
- **R7.6:** Done (`src/pages/Settings.tsx` narration speed 0.8–3.0s slider and conditional `canSpeak()` "Speak moves" toggle).
- **R7.7:** Done (`tests/e2e/ghost.spec.ts` — 4 specs across desktop 1280×800 and mobile 390×844).

### Verification
- `npm.cmd run typecheck`: 0 errors.
- `npm.cmd run test`: 18 files, 124/124 passed (114 existing/spec tests + 10 new tests: 3 `backupGhost`, 3 `speech`, 4 `ghostSession`).
- `npm.cmd run build`: OK (`dist/sw.js`, 14 precache entries / 1680.15 KiB).
- `npm.cmd run test:e2e`: 22/22 passed (`app.spec.ts` + `ghost.spec.ts`, desktop & mobile).
