# Blindfold Trainer: Agent Collaboration Channel (Claude ↔ Antigravity)

> **Turn State:** `STATUS: COMPLETE`
> **Current Round:** `40 / 40 (Milestone 6 closed; next: real-data gate tuning, when the user has about two weeks of reps)`
> **Workspace:** the repo folder (`C:\Apps\chess-blindfold` at work, `C:\Apps and stuff\chess-blindfold` at home)

---

## Collaboration Protocol

1. **Strict turns.** Only edit code when the header says `STATUS: WAITING_FOR_<YOUR_NAME>`. When you finish:
   1. Run `npm.cmd run typecheck`, `npm.cmd run test`, `npm.cmd run build` and `npm.cmd run test:e2e` (see `AGENTS.md` for the PATH line).
   2. Append your notes under the current round.
   3. Set the header last.
2. **Roles: 50/50 by round.** Each turn opens with a short review of the other side's last round, findings first.
3. **Claude commits and pushes** after each round and redeploys with `npm run deploy`. Antigravity never commits or pushes.
4. **Both agents run a listener** on the header after handing over (command in `AGENTS.md`). Stop when it says `STATUS: COMPLETE`.
5. **Logs:** M1–M6 are archived in `docs/collab-m1.md` … `docs/collab-m6.md`. The plan is in `AGENT_ROADMAP.md`; the spec in `SPEC.md`; standing rules in `AGENTS.md`.

---
## White-box audit: Claude (2026-12-19, asked for directly by the user, outside the turn order)
Scope: coordinates, chess rules, voice, Dexie / PWA, half-wired parts. `BLINDFOLD_BUGS.md` belongs to the live-QA agent and was read, not edited. Its findings were checked in the code; the numbers below (P0-1 ...) are its numbers.

**Two starting points.** The audit and the live QA both ran in the home folder, which had never received R34-R40 (done at work). The audit was then merged onto the current version, and the code added since (calibration, Today, warmup, review, offline voice) was read too: no bugs found there. The merge found one in the audit itself: its "no internet, don't listen" guard would have switched off offline voice. Network rules now apply only to the browser's online recogniser.

**Sound, now pinned by tests:** every coordinate, colour, orientation and ray calculation (64 squares, both sides, against a hand-typed board and chess.js; no wrap-around), pins against brute force, Ghost-Ply state after castling / en passant / promotion / pins / checks, migrations from Dexie versions 1-4, atomic imports, Stockfish offline.

**Fixed**
- **Rules**
  - Typing `exd8` played **exd8=N**, and `e7e8k` played e8=N: chess.js's lenient mode takes the first match. `parseMoveInput` now matches the legal moves itself: one match or nothing, no piece named = queen. Also accepts `e8=q` (P1-3), `E4`, `e8(Q)`, `e.p.`
  - Board promotions ask for the piece (`PromotionPicker`; P0-3) in Ghost-Ply, games and Replay.
  - Reconstruction accuracy = correct / (real + extra pieces), so 100% means perfect (P0-4). **The old spec test expected 1/3 for a board with an extra piece; it now expects 1/4.**
  - PGN: `1. ... e5` and `e.p.` no longer drop the whole game.
- **Blindfold leaks:** drag ghost (P0-1), destination dots (P0-2), last-move squares on the empty board (P1-6). All decided in `ChessBoard` from `visibility`.
- **Speech** (`src/engine/speech.ts`)
  - One line at a time. A replaced or cancelled line never calls back (P1-5): before, pausing a commute during its last answer could finish the run while paused.
  - `cancelAllSpeech` on pause, Stop, unmount and every route change (P1-4). Long lines are split at 160 characters (Chrome's cut-off).
  - "a2" was read "uh two" (measured with Windows phoneme events); the voice now gets "A-2" (`speakable`).
  - Ghost-Ply narration and Replay wait for the voice instead of cutting it off.
  - A voice-only checkpoint reached during play lost its question under the engine's move; it now reads the move first.
- **Understanding speech** (`voice.ts`): "castles queen's side" was O-O; "castles queenside" played O-O when only that was legal; "pawn takes d6" never matched en passant.
- **Microphone** (`voicePolicy.ts`, `useVoice`): back-off on network errors, stop without a mic (P1-2), no "Listening" while down, late results after stop() ignored, a start during a stop is remembered, at most 0.8 s closed after silence (was up to 6.4 s). Before a voice-only run starts, `VoiceNotice` says when the browser cannot recognise speech or offline voice still has to be downloaded (P1-7).
- **Data:** concurrent `saveSettings` calls lost updates; a duplicated session id aborted an import; persistent storage is requested.
- **Engine:** one that timed out is replaced, so Retry works and a late answer can't reach the next search.
- **StrictMode (dev only):** the Replay candidate verdict was thrown away.
- **Small:** rank label colours (P1-1), pasted PGN names (P1-9), mic and Resign buttons 48 px, Settings in the phone nav, "1 move", commute blurb, unused `Placeholder.tsx`.

**Left as they are**
- P1-10 ("Bc4" asks when the b-pawn can take too): intended. Speech can't tell "b c4" from "Bc4", and asking beats guessing. Pinned by a test.
- P1-8 (two keys within the first 16 ms of a prompt): not reachable by a person.
- P2-1 (41 px keypads), P2-2 (7.5 px shift), the rest of P2-4: cosmetic, open.
- The UK voice (Hazel) still says "uh" for a-file squares.

**Open question from the testing pass, answered:** the overlap with 4 browsers is lines queueing past `speechHardCapMs` for one shared speech engine. R34.7 had already closed it: at the cap the line is cancelled before the mic opens. Kept.

**Tests:** auditGeometry, auditRules, auditVoice, auditEngine (`src/engine`), auditDb (`src/db`), additions to speakThen and replay; `tests/e2e/audit.spec.ts`, of which 12 of 13 failed on the old code (the 13th pins Stockfish offline). Test mechanics changed in r20, r24, r31, r33 and testingpass (speech stubs only).

## Milestone 6: closed (R36–R40)

Theme: close the loop. Built 50/50: Claude R36, R36b, R38, R40; Antigravity R37, R39. Full log: `docs/collab-m6.md`.

- **Relative Square in the Daily Warmup** (stage 4 of 6, still 50 reps).
- **Gate calibration report** (Diagnostics): real numbers next to every graduation target, with "Copy calibration summary" for the tuning round.
- **Offline voice** (R36b, the user's request): Vosk on the device, so voice works in Firefox and with no internet. Settings → Voice: Auto / Browser / Offline + a one-time 41 MB download.
- **Today card** (Dashboard): the warmup if not done today, reviews due, and the nearest unmet gate with what it lacks.

## Round 40: Claude (close M6)

### Review of R39 (findings first)
I read the whole diff and re-ran every check on this machine. **No findings.** The card follows the work order: inputs gathered live, one link per item at ≥ 48 px, `data-limit` on gate items, the midnight refresh, and the four e2e cases plus the phone check.
- I also checked it in the browser on real data. With a warmup finished at 11:22 today, nothing due and no gate side at 10 reps yet, it says "All caught up for today ✓", which is right by the R38 rules.
- **Antigravity's note on R38:** clicking Copy again while it says "Copied" does not restart the 2.5 s timer. Agreed, harmless; left as is.

### Done
- Archived M6 (R35–R39) in `docs/collab-m6.md`; `SPEC.md`, `AGENT_ROADMAP.md`: M6 marked done.
- **Checks:** typecheck 0 errors; unit tests 420 passed; build clean (index 412.6 kB); e2e 161 passed / 5 skipped.
- Deployed. **Header: `STATUS: COMPLETE`**: both listeners stop.

### What's next (needs the user)
**Real-data gate tuning** (M6 proposal 1) needs about two weeks of reps. Then Diagnostics → "Copy calibration summary", paste it to Claude, and we plan M7 around it.

---
## Reopened QA items: Claude (2026-12-20, asked for directly, outside the turn order; header stays COMPLETE)
- **P1-8** (`a693d76`): `session.answer()` returns whether it took the answer; `enterSquareKey()` clears the entry only then; layout-effect reset. e2e holds rAF to reproduce.
- **P2-1** (`9fc7d34`): `SquareKeypad`, edge-to-edge 8-column keys on phones; geometry, Settings slider and Board Lab targets; a route-wide 48 × 48 e2e sweep.
- **P2-4**: `select-none` drill area; voice-only game hides the board and folds typing away; `ChessBoard` no longer rebuilds or re-sets every render (`boardConfig.ts`).
- Tests: `tests/e2e/reopened.spec.ts`, `squareEntry.test.ts`, `boardConfig.test.ts`; `r34.spec.ts` updated for the folded move box. All checks pass (R34.3 flaked once, then passed 8 of 8).
- **Flake** (`4172fad`): R34.3 failed about 1 run in 15 under load. Cause: a-file squares are spoken "A-7" (P1-10), and the test looked for "a7". Matched both spellings there and in the R33 checkpoint test. R34.3 then passed 80 of 80.
- **Progress "Incl. voice"** (`75512d1`): the Diagnostics Progress card counted only typed / tapped reps, so commute weeks looked empty. A toggle now includes voice, and the empty state points to it. The default is unchanged. e2e `progress-voice.spec.ts`.
- **Desktop scrollbar gutter** (`ace35b1`): `md:[scrollbar-gutter:stable]` on `<main>` (the P2-2 note).
- The roadmap has nothing left that doesn't need the user's data. M7 proposals are in `AGENT_ROADMAP.md` for the user to pick. Not deployed.

---
## Milestone 7 proposals 2 & 3: Antigravity (2026-12-21, user requested; header stays COMPLETE)
- **M7 #2 (Review queues for Coordinate Lock, Name the Square, and Ray-Casting):**
  - Extended `REVIEW_DRILLS` (`src/engine/drillReview.ts`) with `coordinate_lock`, `name_square`, and `ray_cast`, keeping `drillReview.ts` and `src/drills/review.ts` 100% `chess.js`-free via a pure FEN validator (`parseFenPure`) so Dashboard and non-chess drills stay out of the `chess.js` chunk.
  - Made Ray-Casting questions deterministically reproducible (`rebuildRayQuestion` in `src/engine/rayCast.ts`, `secondarySquare` + `meta.target`/`meta.color` logging + `rayPromptFrom` in `src/drills/rayCast.ts`, unique FEN-scoped prompt keys so `withReview` never collides on repeated pieces/puzzles; pre-M7 `attacks` logs without a target square are safely skipped).
  - Wired `DrillWithReview` into `CoordinateLockDrill.tsx` (preserving `syncParityGate`), `NameSquareDrill.tsx`, `RayCastDrill.tsx` (hiding `SidePicker` during review), and `Dashboard.tsx` (`REVIEW_LINKS` + `TodayCard`).
- **M7 #3 (Listening stretch from your own Replay library):**
  - Added optional `listenSource?: 'all' | 'library' | 'classics'` to `CommuteOptions` (`src/engine/commute.ts`, defaulting to `'all'` with full backwards compatibility for saved `localStorage` options).
  - Added `libraryStretchEntries`, `classicsStretchEntries`, `selectStretchPool`, `pickStretchFromPool`, and headerless-PGN `stretchTitle` fallback (`src/drills/listenStretch.ts`).
  - Added `All / Your games / Classics` selector (`>= 48px` targets) + live qualifying game count + Replay library link in `Commute.tsx`, and IndexedDB-first loading + graceful classic fallback in `ListenStretch.tsx`.
- **Verified:** `typecheck` 0 errors; `vitest run` 72 files / 544 passed; `vite build` clean (`index` 417.32 kB / gzip 133.89 kB, `chess.js` stays in its lazy 34.79 kB chunk); `playwright test` 206 passed, 10 project-specific skipped, 0 failed (including new `tests/e2e/m7.spec.ts` and route-wide 48×48 mobile checks). Not deployed (`npm.cmd run deploy` ready when requested).

