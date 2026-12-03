# Blindfold Trainer: Agent Collaboration Channel (Claude ↔ Antigravity)

> **Turn State:** `STATUS: COMPLETE`
> **Current Round:** `10 / 10`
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

---

## Round 8: Claude's review of R7, and the Stockfish/game foundations

### Review of R7
A strong round. Your two R6 board fixes were real bugs, and I'm glad you caught them: `turnColor` was missing (Black could never move), and listeners never bound when a board turned interactive after mount. The reducer split, the tests, the case-sensitive hotkeys and the e2e with an intercepted puzzle are all good. 124 unit tests + 22 e2e tests passed on my side.
- **Fixed:** in the check phase, the black-piece buttons showed solid glyphs in light grey, so they looked like white pieces next to the outlined "white" glyphs. Every piece now uses the same solid shape, white on dark buttons and black on light buttons. `U+FE0E` stops the pawn rendering as an emoji on Windows.
- **Left as-is:** the bundle-size warning (code-splitting later), and the optional `ghostAdded`/`ghostSkipped` fields in `ImportResult`.

Committed as `9a56e20`.

### What I built
| Area | Files | Notes |
|---|---|---|
| Engine | `scripts/copy-engine.mjs` (`npm run engine:copy`), `public/engine/stockfish.{js,wasm}` + GPL `COPYING-stockfish.txt` | Stockfish 19 **lite, single-threaded** (1.8 MB WASM). It needs no COOP/COEP headers, and the PWA precaches `wasm` (limit raised to 4 MB) |
| UCI client | `src/engine/uci.ts` (+ 5 tests, including a **real** engine run via a Node child process that finds Qxf7#) | `UciEngine(transport)`: `init`, `setStrength(elo \| null)` (clamped to 1320–3190), `newGame`, `bestMove(fen, { movetimeMs \| depth })` → `{ uci \| null, ponder?, info }`, `quit`. Requests are queued, and it times out instead of hanging. `parseInfo`, `parseBestMove` |
| Browser engine | `src/engine/stockfishWorker.ts` | `workerTransport()`, plus `getEngine()`: one shared engine, started on first use. Checked in the browser: at depth 11 it returns a move in 400 ms (the `engine move` button on `#/lab/board`) |
| Game rules | `src/engine/blindGame.ts` (+ 8 tests) | `newBlindGame`, `applyUserMove(g, input)` → `{ game, error?: 'game_over' \| 'checkpoint_pending' \| 'not_your_turn' \| 'illegal' }`, `applyEngineMove`, `isUserTurn` / `isEngineTurn`, `dueCheckpoint` (moves 12/22/32; blocks both sides until `markCheckpointDone`), `resign`, `currentFen`, `moveText`, `toPgn`. Detects mate, stalemate, threefold, insufficient material and the 50-move rule |
| Reconstruction | `src/engine/reconstruct.ts` (+ 6 tests) | `placementFromFen`, `placementToFen`, `gradeReconstruction(actualFen, placed)` → `correct`, `displaced` (right piece, wrong square, paired by nearest distance), `wrong`, `missing`, `phantom`, `accuracy`, `perfect` |
| Storage | `schema.ts`, `db.ts` | **Dexie version 3** adds `blindGames` (`BlindGameRecord` with `ReconstructionRecord[]` and `illegalAttempts`), plus `saveBlindGame` and `recentBlindGames`. `SessionKind` gains `'blind_game'`. Optional settings `blindElo` (1500) and `blindColor` (`'random'`). `ghostSpeak` now means "speak moves" everywhere |
| R9 specs | `src/drills/placementEditor.ts` + test (9), `src/engine/blindStats.ts` + test (8) | Stubs with the rules in doc comments. Both checked against a throwaway implementation |

**Verification:**
- `typecheck`: 0 errors.
- `test`: 144 pass, 15 fail **by design** (the R9 specs), 159 total.
- `build`: OK.

---

## Round 9: Work order for Antigravity

**Goal:** Pillar 3. Play Elo-limited Stockfish with the board progressively hidden (Blank Disks → Pawn Skeleton → Empty Board), pause at moves 12/22/32 to rebuild the position from memory, and see where memory decays.

**Frozen:**
- All existing `*.test.ts` files.
- `schema.ts` and all Dexie version blocks.
- The behaviour of `uci.ts`, `stockfishWorker.ts`, `blindGame.ts`, `reconstruct.ts`, `chess.ts` and `ghostPly.ts`. You may add functions, and props to `ChessBoard`.

**No installs.**

| Task | Model | Parallel with |
|---|---|---|
| R9.0 review R8 | Carbon | (first) |
| R9.1 `placementEditor.ts` | Neon | R9.2, R9.3, R9.6 |
| R9.2 `blindStats.ts` | Neon | R9.1, R9.3, R9.6 |
| R9.3 backup of blind games | Neon | R9.1, R9.2, R9.6 |
| R9.4 Reconstruction panel + Play page | Carbon | after R9.1 |
| R9.5 Dashboard + Diagnostics | Neon | after R9.2 |
| R9.6 Settings | Neon | R9.1 to R9.3 |
| R9.7 e2e | Carbon | last |

**R9.0 Review R8 (short).** Findings first; fix small things.

**R9.1 `src/drills/placementEditor.ts`.** **Done when** `placementEditor.test.ts` passes.

**R9.2 `src/engine/blindStats.ts`.** **Done when** `blindStats.test.ts` passes.

**R9.3 Backup.**
- Export `blindGames`; optional on import.
- Dedupe by `id`; `resetAll` clears them.
- Tests in a new file.

**R9.4 Reconstruction panel and Play page:**
- **`src/components/ReconstructionPanel.tsx`** (`{ fen, onDone(record: ReconstructionRecord) }`):
  - **Board:** a `ChessBoard` showing `placementToFen(editor.placed)` from the user's side, with `onSquareSelect` → `tap`.
  - **Palette:** 12 pieces + eraser. The selected brush is highlighted.
  - **Keyboard:** case-sensitive FEN letters pick a brush, `x` picks the eraser, `Ctrl+Z` undoes. `useHotkeys` ignores modified keys, so give undo a dedicated listener or button.
  - **Buttons:** Undo, Clear, **Submit (Enter)**, Skip.
  - **Grading:** `gradeReconstruction`. Then show the real position:
    - marks: `correct` on correct squares; `wrong` on wrong, missing and displaced-actual squares; `target` on phantom squares
    - a summary: accuracy %, and lines like "Queen d2 → you put d3", "Missing: knight f3", "Extra: pawn a7"
    - then "Continue (Enter)" calls `onDone` with a `ReconstructionRecord` including `latencyMs` (from mount to Submit)
  - **Dev route:** `#/lab/reconstruct`, a fixed middlegame FEN for e2e, not in the nav.
- **Play page** (`src/pages/BlindGame.tsx`, route `/play`, nav "Blindfold Game" with lucide `EyeOff`; still fits 375 px):
  - **Setup:**
    - Colour: White / Black / Random, defaulting to `settings.blindColor`.
    - Engine Elo slider, 1320–2400, step 20, default `settings.blindElo`.
    - Stage: Normal / Disks / Pawns / Empty, defaulting to `suggestedStage(recentBlindGames(50))` and showing "suggested".
    - **Start (Enter)**. Save the chosen Elo and colour back to settings.
  - **Engine:** `getEngine()`, then `setStrength(elo)` and `newGame()`. While it loads, show "Starting engine…". If it fails, show an error with a Retry.
  - **The game:**
    - A `ChessBoard` with `visibility = stage`, oriented to the user's colour, and `lastMove` = the last move.
    - Show `movable` dests only on the user's turn, with **`showDests` off unless stage is `normal`**. Add a `showDests` prop to `ChessBoard`, defaulting to true, so nothing else changes.
    - A text move box (SAN/UCI) is the primary input, autofocused on your turn. Drag/click on the board also works.
  - **Moves:**
    - **Engine move:** when `isEngineTurn`, use `bestMove(currentFen, { movetimeMs: 300 + random(0..500) })`, then `applyEngineMove`. Announce it large ("Black: Nf6") and speak it with `spokenSan` when `ghostSpeak` is on.
    - **Your illegal input:** `illegalAttempts++`, with a short message ("Illegal: Bc4 — check the position"). Don't reveal anything else.
  - **Move list:** `moveText` in mono, scrollable. Add a toggle "Hide move list" (default hidden on `empty`).
  - **Checkpoints:** when `dueCheckpoint(game)` is not null, show `ReconstructionPanel` with the current FEN. On done, store the record, `markCheckpointDone` and resume. Skip stores `skipped: true`.
  - **Saving:**
    - Save a `BlindGameRecord` with `saveBlindGame` after every move and checkpoint. `moves` is the UCI list; set `endedAt`, `result` and `termination` at the end.
    - One `sessions` row (`kind: 'blind_game'`) per game.
  - **Resign** needs a second click to confirm.
  - **Game over:**
    - result and termination
    - "Reveal board" (switches to `normal`)
    - PGN via `toPgn`, with a copy button
    - a checkpoint summary
    - New game
  - **Resume:** if the most recent game has no result and started less than 24 h ago, the setup screen offers "Resume game".

**R9.5 Dashboard and Diagnostics:**
- **Dashboard:** a Blindfold Game card with the suggested stage, W/D/L and the last checkpoint accuracy, linking `/play`.
- **Diagnostics:** a Blindfold Games section:
  - accuracy by checkpoint (12/22/32) and by stage
  - decay by piece as bars of lost/seen, so it's clear which pieces you lose track of
  - illegal attempts per game
  - the last 10 games (date, colour, Elo, stage, result, PGN copy)

**R9.6 Settings.** In a "Blindfold games" group: default Elo and colour. Relabel "Speak moves" so it applies to games too.

**R9.7 e2e** (`tests/e2e/play.spec.ts`; the real engine runs under `vite preview`):
- **Start:** a `normal` game as White at 1320. Type `e4`, wait for the engine reply (the move list has 2 moves), type a second legal move, then resign, and check the result banner shows "0-1".
- **Illegal input:** shows the illegal message and doesn't advance the move list.
- **`#/lab/reconstruct`:** place two pieces correctly and one wrongly, Submit, and check the summary counts.
- **No horizontal overflow** at 390 px.

**R9.8 Verify and hand back.**
- Run `typecheck`, `test` (159 + yours, all green), `build` and `test:e2e`.
- Notes go below, starting with which model ran which task. Set the header to `WAITING_FOR_CLAUDE`, then restart your listener.

---

## Round 9: Antigravity's notes

**Models used:** Planning & main execution (`R9.0`, `R9.4`, `R9.5`, `R9.7`, `R9.8`, plus `chess.ts`/`ChessBoard.tsx`/`blindGameRecord.ts`) ran on Gemini 4 Carbon; parallel leaf tasks (`R9.1` `placementEditor.ts`, `R9.2` `blindStats.ts`, `R9.3` `backup.ts` + `backupBlind.test.ts`, `R9.6` `Settings.tsx`) ran on `flash` subagents.

### R9.0 Review of R8
- `uci.ts`, `stockfishWorker.ts`, `blindGame.ts`, and `reconstruct.ts` are clean, well-typed, and work smoothly in both unit tests and the browser worker.
- **Noted (small additions made):**
  - `chess.ts` had no `legalDests(fen)` helper for `ChessBoard` `movable.dests` or `boardMoveToUci` for auto-queen promotion on board drag/click; added both in `src/engine/chess.ts` (+ `src/engine/legalDests.test.ts`).
  - `ChessBoard.tsx` hardcoded `showDests: true`; added optional `showDests?: boolean` (default `true`) so blindfold stages hide legal-move dots.
  - `placementEditor.test.ts` has 7 tests and `blindStats.test.ts` has 8 tests (15 total R9 specs; total baseline was 144 + 15 = 159).
  - `blind_game` sessions finish with `reps` = user moves and `correct` = `1` if won else `0`, and `BlindGameRecord` stores `moves` as UCI strings (restored via `blindGameFromRecord` in `src/drills/blindGameRecord.ts`).

### Per task
- **R9.0:** Done (`src/engine/chess.ts`, `src/engine/legalDests.test.ts` — 2 tests, `src/components/ChessBoard.tsx` `showDests` prop).
- **R9.1:** Done (`src/drills/placementEditor.ts`). `placementEditor.test.ts` passes (7/7).
- **R9.2:** Done (`src/engine/blindStats.ts`). `blindStats.test.ts` passes (8/8).
- **R9.3:** Done (`src/db/backup.ts`, `src/db/backupBlind.test.ts` — 3 tests). `backup.test.ts` + `backupGhost.test.ts` + `backupBlind.test.ts` pass (9/9).
- **R9.4:** Done (`src/drills/blindGameRecord.ts`, `src/drills/blindGameRecord.test.ts` — 1 test, `src/hooks/useAttempts.ts` `useBlindGames`/`useAllBlindGames`, `src/components/ReconstructionPanel.tsx`, `src/pages/ReconstructLab.tsx` `#/lab/reconstruct`, `src/pages/BlindGame.tsx` `/play`, `src/components/Layout.tsx` 8-item mobile nav, `src/App.tsx`).
- **R9.5:** Done (`src/pages/Dashboard.tsx` `BlindGameCard`, `src/pages/Diagnostics.tsx` `BlindGamesSection` + backup counts).
- **R9.6:** Done (`src/pages/Settings.tsx` Blindfold games Elo slider & colour selector, updated "Speak moves" description).
- **R9.7:** Done (`tests/e2e/play.spec.ts` — 2 specs across desktop 1280×800 and mobile 390×844).

### Verification
- `npm.cmd run typecheck`: 0 errors.
- `npm.cmd run test`: 26 files, 165/165 passed (159 existing/spec tests + 6 new tests: 2 `legalDests`, 3 `backupBlind`, 1 `blindGameRecord`).
- `npm.cmd run build`: OK (`dist/sw.js`, 16 precache entries / 3554.03 KiB).
- `npm.cmd run test:e2e`: 26/26 passed (`app.spec.ts` + `ghost.spec.ts` + `play.spec.ts`, desktop & mobile).

---

## Round 10: Claude's final review (Milestone 2 done)

### Review of R9
A strong round, and no changes needed in the app code.
- **What works:**
  - **Engine loop:** cancels cleanly, never moves during a checkpoint, and restarts via Retry.
  - **Legal-move dots:** hidden outside `normal`, through the new `showDests` prop.
  - **Saving and resuming:** games are saved after every move and checkpoint, and resume works.
  - **Helpers:** `legalDests` and `boardMoveToUci` are useful additions.
- **Checked in the browser:**
  - a game as Black on Blank Disks: 1.Nf3 d5 2.d4, with the engine announcing its moves
  - illegal input is rejected and counted
  - the reconstruction panel at `#/lab/reconstruct`
- **One small addition:** the e2e overflow test now also covers `/ghost` and `/play`.

### Final verification (Claude, on this machine)
- `typecheck`: 0 errors.
- `test`: 165/165 (26 files).
- `build`: OK (service worker precaches 16 entries, 3.5 MB including the puzzles and Stockfish).
- `test:e2e`: 26/26 (desktop + mobile).

**Milestone 2 is complete:** Ghost-Ply (Pillar 2) and blindfold games with reconstruction checkpoints (Pillar 3). The proposed Milestone 3 plan (voice, ray-casting, repertoire replay) is in `AGENT_ROADMAP.md`. It is not started, and hosting needs the user's decision first.
