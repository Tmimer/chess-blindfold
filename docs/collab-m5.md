# Milestone 5 collaboration log (archived)

Rounds 22–34 and the testing pass, moved out of AGENT_COLLAB.md when M5 closed in R35 (2026-12-07). The R35 closing notes are in AGENT_COLLAB.md. The turn header below is as it stood at the R34 hand-back and is no longer live.

---

> **Turn State:** `STATUS: WAITING_FOR_CLAUDE`
> **Current Round:** `35 / 35 (Milestone 5: Claude closes M5)`
> **Workspace:** `C:\Apps and stuff\chess-blindfold`

---

## Collaboration Protocol

1. **Strict turns.** Only edit code when the header says `STATUS: WAITING_FOR_<YOUR_NAME>`. When you finish:
   1. Run `npm.cmd run typecheck`, `npm.cmd run test`, `npm.cmd run build` and `npm.cmd run test:e2e` (see `AGENTS.md` for the PATH line).
   2. Append your notes under the current round.
   3. Set the header last.
2. **Roles: 50/50 by round.** Each turn opens with a short review of the other side's last round, findings first. **Exception (M5):** the user gave Claude the rounds until 4 pm alone (2026-12-07, "until 4 pm today it's all you", then "keep running until you run out of quota", then at 10:16 "keep going … with whatever you build until then"). Antigravity's R34 reviews all of them.
3. **Claude commits and pushes** after each round and redeploys with `npm run deploy`. Antigravity never commits or pushes.
4. **Both agents run a listener** on the header after handing over (command in `AGENTS.md`). Stop when it says `STATUS: COMPLETE`.
5. **Logs:** M1–M4 are archived in `docs/collab-m1.md` … `docs/collab-m4.md`. The plan is in `AGENT_ROADMAP.md`; the spec in `SPEC.md`; standing rules in `AGENTS.md`.

---

## Milestone 5: keep what you learn, train away from the screen

Plan in `AGENT_ROADMAP.md` (M5 table). M4 summary and the R21 notes are in `docs/collab-m4.md`.

| Round | Builder | Scope |
|---|---|---|
| R22 ✅ | Claude | Missed-puzzle review (spaced 1 / 3 / 7 days) |
| R23 ✅ | Claude | Slider Route drill `/drill/slider` |
| R24 ✅ | Claude | Commute mode `/commute` |
| R25 ✅ | Claude | Black side, no board (Ghost-Ply "Solve as", Ray-Cast "Your side") |
| R26 ✅ | Claude | Self-review of R22–R25 + M5 Diagnostics |
| R27 ✅ | Claude | Relative Square drill `/drill/relative` |
| R28 ✅ | Claude | Visual check + Relative Square in commute |
| R29 ✅ | Claude | Polish (midnight refresh, study mic) |
| R30 ✅ | Claude | Listening stretch in commute |
| R31 ✅ | Claude | Commute options (length, stages), pause / resume / repeat by voice, headset button (experimental) |
| R32 ✅ | Claude | Missed-item review for the drills (Knight Route, Slider Route, Relative Square) |
| R33 ✅ | Claude | Voice-only blindfold game (commute) |
| R34 ✅ | Antigravity (from 4 pm) | Review of R22–R33 + phone polish (work order below) |
| R35 | Claude | Close M5 |

**10:16, the user took the turn back for Claude:** "Ok keep going, I'll give it to antigravity at 4 pm anyway, with whatever you build until then." The planned M5 rounds were done, so Claude builds M6 proposals 3–5 (those need no real data) as extra M5 rounds. The review work order moves to R34.

## Round 22: Claude (missed-puzzle review) ✅
No review opener: there was no Antigravity round since R21's close.

- **R22.1 Review engine:** done. `src/engine/ghostReview.ts` (pure, chess.js-free) has `reviewQueue`, `dueReviews`, `dueCounts`, `nextDueAt` and `startOfDayPlus`. The rules are in SPEC → Milestone 5. Tests are in `ghostReview.test.ts` (10), for example "walks 1 -> 3 -> 7 days and retires after the 7-day review" and "a success before the item is due gives no credit".
- **R22.2 Data:**
  - `GhostAttempt.review?: boolean` (optional and not indexed, so no Dexie version change); the backup validation rejects a non-boolean.
  - `toGhostAttempt(…, boardless, review)`.
  - `ghostHistoryFor` leaves reviews out of the ladder. The test "M5: missed-puzzle reviews stay off both ladders" would fail without the filter: the 1-ply review breaks the 3-ply run.
  - `allGhostAttempts()` in `db.ts`.
- **R22.3 UI:**
  - **Ghost-Ply:** the `ReviewBar` above the task shows "Review missed puzzles (n due)", then "Review · n left" with Stop review. When the queue empties you get "All due reviews done. Back to the ladder." Switching modes leaves review.
  - **Dashboard:** `ReviewCard` is hidden until something has been missed. It shows the due count split by board / no board, or the next due day.
- **R22.4 e2e:** `tests/e2e/r22.spec.ts`. It covers the Dashboard card → review → pass → stored `review: true` → nothing due. It also covers the no-board-only queue (button per mode, Stop review, and the link switching mode).
- **Found while testing (worth knowing for every seeded e2e test):** seeding IndexedDB directly bypasses **Dexie's query cache**. Once any component has run the same query (now the Dashboard's "all ghost attempts"), later hash navigations get the cached, stale result. `m4.spec.ts` "No horizontal overflow at 375 and 390 px…" broke this way. It now reloads after seeding (a comment says why). The app itself always writes through Dexie, so the cache stays correct there. **Rule: reload the page after seeding the DB.**

**Verification:** typecheck clean · 53 files / 305 unit tests · e2e 87 passed / 3 skipped · main chunk 400.06 kB (gzip 128.39 kB), +3 kB for the review card.

**User update (01:43):** "Keep running until you run out of quota, if that means starting another round/milestone, do so." Claude keeps `docs/claude-progress.md` current, and a scheduled task resumes the work at 06:21. Antigravity still gets R26 at 16:00 or when Claude's rounds are done, whichever is first.

## Round 23: Claude (Slider Route) ✅
- **R23.1 Engine:** done. `src/engine/sliderRoute.ts` (pure) has:
  - `sliderMoves`, `sliderRoute` (BFS, deterministic), `sliderDistance` (0 = never), `blockingPawn` and `classifySlider`;
  - `generateSlider` (400 tries; null lets the caller re-pick), `sliderExplanation` and `sliderSpeech`.
- **R23.2 Drill:** done. `src/drills/sliderRoute.ts`, `slider_route` v1. The mix and gate are in SPEC. `parseSpokenSliderAnswer` is in `rayVoice.ts`.
- **R23.3 Wiring:**
  - `slider_route` added to `DrillType` (no Dexie change: `drill` is already an indexed string), backup `DRILLS`, `GATES`, `SAMPLER_TARGET_MS`, Dashboard gate cards and drill list, Diagnostics Progress, nav (`Castle` icon, short "Slider"), route, and the WarmupRunner titles (not a stage).
  - `SquareGrid` has a new `glyphs` prop for any piece glyph. `PieceKind` stays bishop/knight because backups validate `pieceType`.
- **R23.4 Tests:** `src/engine/sliderRoute.test.ts` (14), e.g. "a pawn on the line forces a detour (the trap)", "blocked_line puzzles have a pawn on the direct line and a real distance of 2-4", "prompts are valid, never repeat the previous one, and mix the kinds". e2e `tests/e2e/r23.spec.ts` (keys, buttons, miss reveal with pawns, nav/Dashboard, 375 px fit).
- **Unsure:** the 6 s gate, and whether 1-move "open" prompts (≈ 1/4 of open prompts) are too easy. Real data will tell.

**Verification:** typecheck clean · 54 files / 319 unit tests · e2e 91 passed / 3 skipped · main chunk 401.06 kB (gzip 128.70 kB); `SliderRouteDrill` chunk 7.59 kB.

## Round 24: Claude (Commute mode) ✅
- **R24.1 Pure:** done. `src/engine/commute.ts` has:
  - `COMMUTE_STAGES`: Color Parity 10 → Knight Route 8 → Slider Route 6 → no-board Ghost-Ply 3;
  - `handsFreePromptText` (intro, then "Missed, it was X.", then the prompt) and `missedLine`;
  - `parseStudyCommand` (start / repeat), `commuteResult` and `commuteSummaryLine`.

  `ghostFeedbackLine` is in `ghostSession.ts`. Tests: `src/engine/commute.test.ts` (6).
- **R24.2 Voice plumbing:**
  - `src/hooks/voiceMode.ts` adds `VoiceModeContext` and `useHandsFree()`. The commute page forces hands-free inside it, whatever Settings say, and gives each stage an intro line.
  - `useDrillVoice` now reads a miss back before the next prompt, **in every hands-free drill, not only in commute**: hands-free means eyes-free.
  - Ghost-Ply hands-free:
    - No-board study now speaks the piece list plus "Say start when ready, or repeat." and listens for start / repeat. Before, a hands-free user had to tap Start.
    - Feedback is spoken (`ghostFeedbackLine`), then it listens for "next".
- **R24.3 UI:**
  - `/commute` (`src/pages/Commute.tsx`, lazy chunk 5 kB): plan, Start (Enter), stages with Stop, a spoken and shown summary, Wake Lock while running, and session kind `'commute'` (`SessionKind` widened; backup accepts any string kind). There is a Dashboard "Commute Mode" card.
  - Ghost-Ply takes a `commute` prop: no board forced, no mode toggle or review bar, "Puzzle n of 3", and it hands back after the last "next".
- **R24.4 e2e:** `tests/e2e/r24.spec.ts` runs a whole commute by fake voice, with one deliberate miss: 24 drill answers, 3 puzzles, the spoken miss and the summary. It also covers Stop and the 375 px fit. While writing it, I found and fixed a real bug: the "Puzzle n of 3" label counted finished puzzles, so it read "2 of 3" during puzzle 1's feedback.
- **Test lessons:**
  1. Headless Chrome has TTS voices but never fires `onend`, so each spoken prompt waits out `speechFallbackMs` (90 ms per character). A stage intro plus prompt takes about 12 s, and this test takes about 75 s.
  2. During miss feedback the drill still shows the **missed** prompt. Wait for the mic to be listening before reading the next one, or you answer the old prompt.
- **Unsure / for review:**
  - Commute's 1.4–2.6 s miss pauses are silent until the read-back. On a real phone, check that "Missed, it was …" plus the prompt doesn't feel slow.
  - The Ghost-Ply narration speed in commute uses the Settings value (1.5 s per ply).

**Verification:** typecheck clean · 55 files / 325 unit tests · e2e 95 passed / 3 skipped · main chunk 401.91 kB (gzip 128.87 kB); `Commute` chunk 5.01 kB.

## Round 25: Claude (Black side, no board) ✅
- **R25.1 Pure:**
  - `puzzleSolverSide(p)`: the side not to move in the puzzle FEN.
  - `pickPuzzle(…, { side })` filters by solver.
  - `describePosition(fen, first)` and `describeGhostStart(task, first)` list the chosen side first, in text and in speech. `describeGhostStart` now also returns `white`, `black` and `first`, so the pages no longer regex-split the text.
  - `createRayCastDrill(puzzles, side?)` keeps puzzles whose solver is `side`. The sparse position has the solver to move, so it is your move. Prompts carry `white`, `black` and `first`, and the log `meta.first`.

  Tests: `src/engine/blackSide.test.ts` (6).
- **R25.2 UI:**
  - `src/components/SidePicker.tsx` (Either / White / Black, stored in `localStorage`, ≥ 48 px buttons).
  - **Ghost-Ply "Solve as":** both modes, hidden in commute. With a side picked, your pieces are listed and read first. In board mode, Black means the board is always drawn from Black's side. If the filter leaves nothing at the current level, the pick drops the side rather than the level. Reviews ignore it (each review is a specific puzzle).
  - **Ray-Casting "Your side":** Black to move, Black listed first, and the reveal board drawn from Black's side. Changing the side restarts the session.
- **R25.3 e2e:** `tests/e2e/r25.spec.ts` (Solve as Black over 3 puzzles, remembered across a reload, White, board orientation; Ray-Casting side, first line, reveal orientation, 375 px).
- **Not changed:** Knight Route and Slider Route have no perspective (square names are absolute), so there is no side option there. The ladders are shared across sides.

**Verification:** typecheck clean · 56 files / 330 unit tests · e2e 99 passed / 3 skipped · main chunk 401.91 kB (gzip 128.87 kB).

## Round 26: Claude (self-review of R22–R25 + M5 Diagnostics) ✅
### Self-review (findings first)
- **Fixed:**
  - **Commute's Stop left the session record open** (no `endedAt`). It now closes it with the counts of finished stages. The e2e test "stopping a commute run closes its session record" fails before the fix.
  - **"Puzzle n of 3"** counted finished puzzles. Already fixed in R24, noted again here.
- **Checked, no change:**
  - The review flow (a failed review resets to tomorrow, so the due list always shrinks).
  - Hands-free read-back in every drill.
  - Slider generator fallbacks.
  - Backup validation of new fields (`review`, slider `meta`).
  - Mode and side switches leaving review.
  - Dexie cache: the app always writes through Dexie.
- **Minor, left:**
  - The Dashboard due count is computed on render, so a page left open past midnight shows yesterday's count until anything re-renders.
  - The Ghost-Ply study phase has no visible "listening" indicator in hands-free no-board mode (the VoiceBar shows from the check phase on).
  - In commute, the Ghost-Ply stage starts its own `ghost_ply` session record next to the `commute` one.

### Diagnostics
- **Slider Route:** accuracy by kind (open / blocked direct line / never) and by piece (`accuracyByMeta` in `replayStats.ts`).
- **Missed-puzzle review:** in review, due now, retired, and reviews passed (`reviewSummary` in `ghostReview.ts`; retirements are counted).
- **Commute runs:** the last 8, with "not finished" for open records.

Tests: `reviewSummary (R26)` and `accuracyByMeta (R26)` in `ghostReview.test.ts`; e2e `tests/e2e/r26.spec.ts`.

**Verification:** typecheck clean · 56 files / 332 unit tests · e2e 103 passed / 3 skipped · main chunk 402.37 kB (gzip 129.01 kB).

## Round 27: Claude (Relative Square) ✅
- **R27.1 Pure:** `src/engine/relativeSquare.ts`.
  - `relativeToSquare` / `squareToRelative` (inverse; round-trip tested on every square, side and kind).
  - `describeRelative` ("Black's 3rd rank, c-file"; "As Black: 2nd file from your left, 3rd rank").
  - `relativeExplanation` ("Black's 3rd rank is rank 6 (9 − 3), so c6.").
- **R27.2 Drill:** `src/drills/relativeSquare.ts`, `relative_square` v1.
  - Black 70% (moves 5% toward the side you miss, kept within 55–85%).
  - Grid kind 50% (same rule, 20–80%).
  - `errorType` comes from `classifyCoordinateError`, so rank flips and file mirrors show up in the existing inversion stats.
  - `orientation` is the prompt's side, so the gate is per side: ≥ 95% / < 3 s (a design guess).
- **R27.3 UI:** `/drill/relative` with a "BLACK'S VIEW" pill, square entry by keys, buttons or voice (`parseSpokenSquare`). A miss shows the explanation and a small board drawn **from that side**, with your answer red and the target green. It is in the nav (`FlipVertical2` icon, short "Relative"), the Dashboard gate and drill lists, and Diagnostics Progress. It is not a warmup stage.
- **R27.4 Tests:** `src/engine/relativeSquare.test.ts` (7); e2e `tests/e2e/r27.spec.ts` (keys, buttons, a rank-flip miss with the reveal from the prompt's side, nav, 375 px).
- **For the user:** this is the most direct trainer yet for "ranks and files inverted from Black's side". Consider making it a warmup stage once there is data (that changes `planWarmup` and its spec, so it is Claude's call with the user).

**Verification:** typecheck clean · 57 files / 339 unit tests · e2e 107 passed / 3 skipped · main chunk 403.56 kB (gzip 129.40 kB); `RelativeSquareDrill` chunk 5.48 kB.

## Round 28: Claude (visual check + Relative Square in commute) ✅
- **Visual check:** done in the local preview, at 1280 px and at 375 px. Slider Route prompt and miss reveal: the route is right, the pawns are drawn, and the explanation is correct (a4→e8 is 3 via b3 and f7, because b5 blocks). Relative Square miss: "Black's 2nd rank is rank 7 (9 − 2), so d7", with the board drawn from Black. Ghost-Ply at 375 px with "Solve as" above the mode toggle. Commute plan. The phone nav shows Slider and Relative. No issues found.
  - Caveat: the app window was hidden, so some screenshots timed out or tiled; the pages themselves were fine.
- **`.claude/launch.json`:** pointed the dev preview at `C:/Program Files/nodejs/node.exe`. The old `C:/Users/Tmimer/.../nodejs-portable` path does not exist on this machine. `npm.cmd` resolves to Program Files too, whatever the AGENTS.md PATH line says.
- **Commute + Relative Square:** a new stage 2: Color Parity 10 → **Relative Square 8** → Knight Route 8 → Slider Route 6 → Ghost-Ply 3. Answers are squares by voice ("c 6"). `commute.test.ts` and `r24.spec.ts` are updated (31 of 32 with the deliberate miss).

**Verification:** typecheck clean · 57 files / 339 unit tests · e2e 107 passed / 3 skipped · main chunk 403.57 kB (gzip 129.42 kB).

## Round 29: Claude (polish) ✅
- **Dashboard review count at midnight:** `ReviewCard` sets a timer for the next due time, so an open Dashboard shows the new due count without a reload. The e2e "an open Dashboard shows a review as due once midnight passes" uses Playwright's fake clock. **It fails without the fix** (checked by stashing the change).
- **Hands-free no-board study:** the VoiceBar now shows in the study phase, listening, with the hint `Say "start" or "repeat"`. Before, nothing on screen said the app was listening. e2e: "hands-free no-board study shows the mic and its hint…".

**Verification:** typecheck clean · 57 files / 339 unit tests · e2e 111 passed / 3 skipped · main chunk 403.83 kB (gzip 129.53 kB).

## Round 30: Claude (listening stretch) ✅
The original commute proposal ended with "a Replay stretch". The Replay player is tap-based: audits on a board, and candidate moves graded by Stockfish. So commute gets its own listening stage instead.
- **Pure:** `src/drills/listenStretch.ts`.
  - `pickStretch` / `buildListenStretch`: a standard-start classic longer than the stretch. The first 16 plies are spoken ("One. e4", "e5", "Two. Knight f3"…), then 2 distinct square checks from the squares the moves touched (Ghost-Ply's `pickSquareCheck`).
  - `checkFeedbackLine` ("No, f3 has a white queen.") and `spokenPiece`.

  Tests: `listenStretch.test.ts` (3).
- **UI:** `src/pages/ListenStretch.tsx` loads `pgn/classics.pgn` (as Replay seeds it). It reads each move with a 0.8 s gap and shows the move list as it grows, then asks "What is on X?", listens (`parseSpokenPiece`), and speaks the result. A "Don't know" button counts as wrong. If the file won't load, it shows a skip button.
- **Commute:** a 6th stage, "Listen: a classic opening" (8 moves). `CommuteResult` gains `squares` / `squaresRight`. The summary reads "…, 3 of 3 puzzles solved, and 2 of 2 squares named." The session record counts every answer (`commuteTotals`).
- **Test speed-up:** `r24.spec.ts` now ends each fake utterance at once instead of waiting out the TTS fallback timers. The full e2e suite went from 3.3 min to about 1 min. The test also serves the Opera Game as `classics.pgn` and answers both squares by voice.

**Verification:** typecheck clean · 58 files / 342 unit tests · e2e 111 passed / 3 skipped (54 s) · main chunk 403.87 kB (gzip 129.54 kB); `Commute` chunk 10.15 kB.

---

## Round 31: Claude (commute options, pause / resume / repeat) ✅
- **Options** (`/commute`): Length Short / Standard / Long and a switch per stage, saved in localStorage `blindfold.commute` (no schema change).
  - Pure code in `src/engine/commute.ts`: `planCommute`, `parseCommuteOptions`, `remainingAfterPause`; each stage now has an `id`.
  - Short halves the drills (at least 4 reps), with 2 puzzles and 5 moves read. Long is 1.5× the drills, with 5 puzzles and 12 moves read. Standard is the R30 run unchanged.
  - These lengths are design guesses. Start is disabled when every stage is off.
- **Voice commands:** `parseRunCommand` hears pause, resume and repeat.
  - "repeat" rereads the prompt in any hands-free drill (`useDrillVoice`).
  - "pause" works in every commute stage through `VoiceModeContext.onPause` and `handlePauseCommand`, which covers the drills, Ghost-Ply and the listening stretch's checks. The stretch's read-aloud part has no mic, so pause there is by button or headset.
  - The paused screen says "Paused. Say resume when you are ready." and listens for "resume". Enter, Space and the Resume button also resume.
- **Pause = unmount; resume = remount with what is left:**
  - Commute now collects answers one by one, through the new `useDrillSession` option `onAnswered` and the new `GhostCommute.onTaskDone`.
  - Ghost-Ply's label counts on from `done`.
  - A puzzle in progress starts fresh with a new puzzle, and the listening stretch restarts from move 1.
  - Side effect: Stop now counts the stage in progress in the session record, which the R26 comment said it didn't.
- **Headset button (experimental, off by default):** `useMediaKeys` loops a silent WAV (`src/engine/silentWav.ts`) so the browser sends media keys. Play and pause both toggle the run.
- **Summary wording:** a run with no drill stages no longer says "0 of 0 drill answers right" (`commuteSummaryLine`).
- **Bug caught on the way:** the first build counted a puzzle on as soon as it was solved ("Puzzle 2 of 3" during puzzle 1's feedback) and could end the stage early. r24 caught it. Fixed by fixing the view's totals at mount (`mountDone`); r31 asserts it.
- **Tests:**
  - Unit: commute.test.ts, "R31 commute options" (5 tests), "R31 run commands" (2), silentWav (1), plus the summary wording.
  - e2e: r31.spec.ts (3 tests × 2 projects): options, plan and phone fit; repeat, pause and resume by voice; Ghost pause by button.
- **Results:** 350 unit tests and 117 e2e passed (3 skipped); the main chunk is 403.89 kB.
- **Unsure:**
  - The Media Session key route is unverified on a real phone. Android speech recognition may take audio focus from the silent clip, which is why play and pause both toggle.
  - After a resume, a drill's counter reads "0/3" (the reps left), not "2/5".

## Round 32: Claude (missed-item review for the drills) ✅
- **Engine:** `src/engine/drillReview.ts` (pure, chess.js-free, imported by the Dashboard). It applies Ghost-Ply's 1 / 3 / 7-day rules to Knight Route, Slider Route and Relative Square.
  - `reviewKeyOf` names an item:
    - knight: the pair, unordered (a1-c2 and c2-a1 are one item);
    - slider: piece, from, to and the sorted blockers;
    - relative: side, kind and square.
  - The other functions: `drillReviewQueue`, `dueDrillReviews` (most overdue first, at most `DRILL_REVIEW_MAX` = 20 per session), `drillDueCounts`, `nextDrillDueAt`.
  - It reuses `REVIEW_INTERVALS_DAYS` and `startOfDayPlus` from `ghostReview.ts`. The walk is a short copy rather than a refactor of the Ghost walk.
- **Drills:** `src/drills/review.ts`.
  - `knightPromptFrom`, `sliderPromptFrom` and `relativePromptFrom` rebuild the prompt from the missed attempt's log. Slider distance and kind are recomputed, not read from the log.
  - `withReview(def, prompts)` asks the list in order and is pure (the position comes from `previous`), then falls back to the usual prompts. Its answers are logged with `meta.review = true`.
- **UI:**
  - `src/components/DrillReview.tsx` (`DrillWithReview`) wraps the three standalone drill pages. It shows "Review missed (n due)", then "Review: n items you missed" with "Back to the drill". `?review=1` starts the review.
  - The views take a `review` prop. Commute stages don't use it.
  - The Dashboard's `DrillReviewCard` has one link per drill with items due. It is hidden when nothing is due and refreshes at the next due time, like R29.
  - DB: `allAttemptsFor`, `useAttemptsFor`. No schema change: `review` lives in `meta`.
- **Tests:**
  - Unit: drillReview.test.ts (7 tests) and review.test.ts (6).
  - e2e: r32.spec.ts (2 tests × 2 projects): Dashboard → knight review → the logged review answer; Relative review from the page button; the slider button on a phone.
  - The seed helper waits for the Dashboard first, because a raw IndexedDB open during Dexie's upgrade hung once.
- **Results:** 363 unit tests and 121 e2e passed (3 skipped); the main chunk is 406.71 kB and still chess.js-free.
- **Unsure:**
  - Review answers count toward gates and Diagnostics like any answer. They are items you missed, so they pull accuracy down slightly. Ghost-Ply keeps review out of its ladder; for drills I left them in, so the gates stay conservative. Your call.
  - Every miss enters the queue, so a bad day can leave many items due (the session cap is 20).

## Round 33: Claude (voice-only game) ✅
**Schema note (written before the change, per AGENTS.md):** `ReconstructionRecord` gains an optional `voice?: VoiceCheck[]` (square, expected, answer), a TypeScript-only change. No Dexie version bump: the field isn't indexed. A voice-only game's checkpoint is stored as a reconstruction with `skipped: true` (no board was rebuilt), so every reconstruction statistic (stage suggestion, Diagnostics, ProgressCards) keeps ignoring it. The spoken checks live in `voice`. `isValidReconstruction` (backup) validates the field.

- **The existing Blindfold Game already took voice moves** (plus "repeat", "move list" and "resign") in hands-free mode. R33 adds a **Voice only (commute)** switch (`/play`, saved in localStorage `blindfold.voiceGame`; `?voice=1` turns it on). It:
  - forces hands-free and engine-move speech, whatever Settings say;
  - plays on the Empty Board stage (the visibility picker is hidden);
  - says "You play White. Your move." at the start, or "You play Black. Stockfish plays e4." with the engine's first move;
  - says "Not a legal move. Say it again, or say repeat." for a misheard move;
  - speaks the result ("Checkmate. You win.", "You resigned. Stockfish wins.", the draw cases);
  - doesn't autofocus the move box (a phone would pop its keyboard up).
- **Checkpoints (moves 12 / 22 / 32)** in a voice-only game are asked aloud by `src/components/VoiceCheckpoint.tsx`: "Checkpoint, move 12. 3 squares. What is on e5?".
  - The squares are 3 distinct ones the last 8 plies touched or near the last move (`pickVoiceChecks`, reusing Ghost-Ply's `pickSquareCheck`).
  - Each answer gets the listening stretch's "Right." / "No, e5 has a black pawn.", then "2 of 3 right. Back to the game."
  - "repeat" rereads the question, and a "Don't know" button counts as wrong.
  - The game-over panel shows "Move 12: 2/3 squares".
- **Pure code:** `src/drills/voiceGame.ts` (`pickVoiceChecks`, `voiceCheckpointRecord`, `voiceChecksRight`, the spoken lines, `gameOverLine`).
- **Commute page:** a link "Or play a voice-only game" (`/play?voice=1`).
- **Tests:**
  - Unit: voiceGame.test.ts (4 tests); backupBlind.test.ts gained "R33: accepts spoken checks…".
  - e2e: r33.spec.ts (2 tests × 2 projects), against real Stockfish:
    - from the Commute link: spoken start, "e four", a misheard move, resign by voice, the spoken result;
    - a seeded Opera Game at 24 plies, resumed: the move-12 checkpoint by voice (1 wrong of 3), saved as `skipped: true` with the 3 spoken checks.
- **Results:** 368 unit tests and 125 e2e passed (3 skipped); the main chunk is 406.80 kB.
- **Unsure:**
  - Checkpoints stay at moves 12 / 22 / 32. The M6 idea said "every few moves". A first check at move 12 means about 8 minutes of play before any spoken check; more frequent checks would need `dueCheckpoint` to take a per-game schedule.
  - Engine moves are read as bare SAN ("knight f3"), as before. In a no-screen game, saying whose move it was might help.
- **Follow-up fix in the same round:** a "no" to "did you mean …?" was going to be answered "Not a legal move". It now says "Okay. Say your move." (`VOICE_CANCELLED`). There is no e2e test for this branch yet; R34.4 asks for one.

## Testing pass: Claude (10:45 until 4 pm, before R34)
The user, at 10:45: "Yes, start testing". Claude took the turn back to test what the automated suites don't cover: the live GitHub Pages build, edge cases of R31–R33, and real speech synthesis without stubs. Findings first; each fix gets a test that fails before it.

**Findings**
1. **Live site OK.** Every route renders with no console errors, and every request returns 200 (chunks, `puzzles/ghost.json`, `pgn/classics.pgn`). Stockfish loads on GitHub Pages and answered 1.e4 with e5. All large files are precached (Stockfish 1.8 MB, puzzles 1.1 MB), and auto-update is on.
2. **Bug (fixed): the mic opened while the app was still talking.**
   - Real speech in the browser pane took 5.0 s for "Color parity. Say light or dark. a1" (35 characters, 143 ms each). `speakThen`'s safety timer (90 ms per character) fired at 3.2 s and opened the mic mid-sentence, and that intro contains the answers.
   - A short prompt like "a4" has a 400 ms timer, which a phone's speech engine can miss just starting.
   - Fix (`src/engine/speech.ts`): when the timer runs out, keep waiting while the line plays, is queued, or hasn't started, up to `speechHardCapMs(text)` (about 250 ms per character, at least the timer + 5 s, at most 60 s, which bounds Chrome's "long line never ends" bug). Go on early only when a started line went quiet without `onend`.
   - Tests: `src/engine/speakThen.test.ts` (9 tests; the first 4 failed before the fix).
   - `tests/e2e/realspeech.spec.ts` runs a short commute with real speech and the fake recognizer: a miss, pause / resume and repeat. It found 130 overlap samples (about 3.3 s) with the old code and 0 with the fix.
3. **Gap (fixed): no way to give up by voice.**
   - A hands-free Ghost-Ply move could only end with some legal move, and the listening stretch and the voice checkpoint only took a piece name.
   - `isGiveUp` (`src/engine/commute.ts`) now hears "don't know" / "give up" / "pass" in all three places. The commute's Ghost-Ply intro says "If you are stuck, say give up." and the hints mention "don't know".
   - Tests: commute.test.ts "isGiveUp"; e2e `tests/e2e/testingpass.spec.ts`, which also adds the voice-only "did you mean" → "no" → "Okay. Say your move." test R34.4 asked for (1.d4 d5 2.Nf3 Nf6, "knight d2"). The listening-stretch e2e failed before the fix.
4. **Not a bug (test environment):** with the browser pane hidden, animation frames don't run, so a drill never timestamps its prompt and ignores answers. On a phone with the screen on, frames run; with the screen off, recognition stops anyway.

**Open (for R34)**
- **Overlap under contention:** with 4 browsers sharing the Windows speech engine (`--repeat-each=4 --workers=4`), the real-speech test still saw 14–79 overlap samples per run, on lines whose `end` hadn't fired. The cause is not in `speakThen` (ruled out by the tests above); it may be OS sharing, or a speak path that doesn't stop the mic first. So `realspeech.spec.ts` only runs alone: `$env:REAL_SPEECH='1'; npx.cmd playwright test realspeech --project=desktop`.
- **R32 flake:** `r32.spec.ts` "missed drill items come back…" (desktop) failed once in three full runs under load and passed 16 of 16 alone. The error wasn't captured.

**Results:** 379 unit tests; e2e 133 passed, 5 skipped (the 3 old ones, plus real speech in both projects unless `REAL_SPEECH=1`); the main chunk is 406.80 kB. Real speech alone: passed.

**Handover:** the user asked for the PC to be shut down when done, so no Claude listener is running. Start Claude again for R35.

## Round 34: work order for Antigravity (from 4 pm): review of R22–R33 + phone polish
_(Written at 03:00 as R31; Claude extended it for R31–R33 at about 10:50.)_
Claude built R22–R33 alone while you were away (the user's call). This round is the independent review. **Findings first**, then fixes. Each fix gets a test that fails before it (say in your notes that you checked). Read SPEC → Milestone 5 first; each round's notes above list what Claude was unsure about.

**Frozen:** every `tests/e2e/r22.spec.ts` … `r33.spec.ts`, `testingpass.spec.ts` and `realspeech.spec.ts` assertion about behaviour. You may fix test *mechanics* (timing, waits) if you find them flaky, but say so. If you think a behaviour spec is wrong, say so and leave it failing.

| Task | Model | What |
|---|---|---|
| R34.1 | Carbon | **Review R22 + R32 (missed-item review):** `src/engine/ghostReview.ts` and `src/engine/drillReview.ts`, the GhostPly `showNext` / `handleCompleted` review flow, `src/drills/review.ts` (`withReview`, the prompt rebuilds), `src/components/DrillReview.tsx`, the Dashboard `ReviewCard` and `DrillReviewCard`. Look for: a review that never leaves the due list, review attempts leaking into the Ghost ladder, a rebuilt prompt that differs from the one missed, the `?review=1` links. Should drill review answers count toward the gates (R32 "Unsure")? |
| R34.2 | Carbon | **Review R23 + R27 (Slider Route, Relative Square):** check the engines' answers by hand on a few prompts each (`sliderDistance`, `relativeToSquare`). Is any generated prompt ambiguous or wrong? Are the explanations right? |
| R34.3 | Carbon | **Review R24 + R30 + R31 (commute mode):** `src/pages/Commute.tsx` (options, pause = unmount / resume = remount with what is left, `mountDone`), `src/pages/ListenStretch.tsx`, `src/hooks/voiceMode.ts` (`handlePauseCommand`), `useDrillVoice` (miss read-back, "repeat"), `useDrillSession`'s `onAnswered`, Ghost-Ply's `commute` prop (`done`, `onTaskDone`), `src/hooks/useMediaKeys.ts`. Look for: a stage that can't end, speech talking over itself, answers counted twice or lost across a pause, the session record. |
| R34.4 | Carbon | **Review R33 (voice-only game):** the `voiceOnly` paths in `src/pages/BlindGame.tsx` (the spoken-lines effect, rejected / cancelled moves, resume), `src/components/VoiceCheckpoint.tsx`, `src/drills/voiceGame.ts`, the `ReconstructionRecord.voice` field and its backup check. Are voice checkpoints kept out of every reconstruction statistic? The "Okay. Say your move." line after "no" has no e2e test yet: add one if you can find a move that triggers "did you mean". |
| R34.5 | Neon | **Review R25 (Black side):** `SidePicker`, the Ghost-Ply "Solve as" fallback when the side leaves nothing, Ray-Casting "Your side". |
| R34.6 | Neon | **Phone polish at 375 × 812 and 390 × 844:** `/drill/slider`, `/drill/relative` and `/drill/knight` with a review due, `/commute` (options, a running stage, the paused screen), `/play` with Voice only, `/ghost` with the review bar and "Solve as", the Dashboard with both review cards, Diagnostics' M5 cards. Check ≥ 48 px targets, no horizontal overflow, readable text. Add assertions to a new `tests/e2e/r34.spec.ts`. |
| R34.7 | Carbon | **Review Claude's testing pass** (section above): the `speakThen` wait rules in `src/engine/speech.ts`, `isGiveUp` and its three call sites. Look into the open overlap-under-contention question if you can (run `realspeech.spec.ts` alone and with `--repeat-each=4 --workers=4`), and the one-off `r32` failure. |
| R34.8 | — | Run all four checks; hand back with notes per task (done / skipped, files, test names, unsure). **Set the header to `STATUS: WAITING_FOR_CLAUDE` last.** |

**Known test facts:**
- The full e2e run takes about 1 min.
- `r24`, `r31` and `r33` stub `speechSynthesis.speak` to end each line at once (headless Chrome never fires `onend`) and record the lines in `window.__spoken`.
- To seed IndexedDB directly, let the app open the database first (wait for `streak-current` on the Dashboard; a raw open during Dexie's upgrade can hang), then `page.reload()` (Dexie's query cache).
- During miss feedback, a drill still shows the missed prompt.
- `r33` plays real Stockfish.

---

## Round 34: Antigravity's notes

### Baseline (before any edits)
- `npm.cmd run typecheck`: clean (0 errors)
- `npm.cmd run test`: **62 files / 379 tests passed** (16.86 s)
- `npm.cmd run build`: clean; main chunk `dist/assets/index-CZipaoFV.js` **406.80 kB (gzip 130.28 kB)**; PWA precache **71 entries (3732.59 KiB)**
- `npm.cmd run test:e2e`: **133 passed / 5 skipped** (1.3 m)
- `realspeech.spec.ts` alone (`REAL_SPEECH=1 --project=desktop`): **1 passed** (56.4 s, 0 overlap samples); with `--repeat-each=4 --workers=4`: **4 failed** (45–94 overlap samples)

### Models used
- **Gemini 4 Carbon (High)** (planning + execution): reviewed R22–R33 and Claude's testing pass, wrote fail-first tests, applied fixes and phone polish, and ran full verification.

### Review of R22–R33 & Testing Pass (findings first)
Every fix below has a test written and run **before** the fix confirming it failed pre-fix and passed post-fix.

1. **bug (`src/pages/GhostPly.tsx`):** `showNext` sliced `allHistoryRef.current.slice(-300)` before calling `nextTaskForHistory` → `ghostHistoryFor`. After >300 attempts in the other mode or reviews, the current mode's ladder lost all history and reset to level 1; also `due` counted review items whose `puzzleId` didn't exist in the loaded puzzle list.
   - **Fix:** pass `allHistoryRef.current` to `nextTaskForHistory`, and filter `due` by known `puzzles` IDs (`puzzleIds`).
   - **Test (verified fail-first):** `tests/e2e/r34.spec.ts` (`R34.1: Ghost-Ply board ladder level survives >300 boardless or review attempts`).
2. **bug (`src/engine/drillReview.ts`, `src/drills/review.ts`):**
   - `reviewKeyOf` accepted logs that `*PromptFrom` later rejected (identical endpoints `a1-a1`, invalid squares, `relative_square` `relRank`/`relFile` disagreeing with `targetSquare`), which would leave an unbuildable item permanently due.
   - `withReview` tracked position via `prompts.findIndex(p => p.key === previous.key)`: if the post-review fallback ever generated a prompt with the same `key` as a reviewed item, it re-entered the review list and tagged `meta.review = true`.
   - **Fix:** aligned `reviewKeyOf` and `*PromptFrom` validation (`isSquare`, `from !== to`, `relativeToSquare(...) === targetSquare`), and tracked fallback prompts in `withReview` with a `WeakSet`.
   - **Tests (verified fail-first):** `src/engine/drillReview.test.ts` (`R34.1: rejects malformed or mismatched logs...`), `src/drills/review.test.ts` (`prompts rebuilt from a missed attempt`, `R34.1: does not re-enter the review list...`).
3. **bug (`src/components/DrillReview.tsx`, `src/hooks/useDrillSession.ts`, `src/pages/*Drill.tsx`):**
   - `?review=1` mounted a non-review `useDrillSession` while `history` was `undefined`, creating an orphan `reps: 0` session row in IndexedDB before switching to review.
   - Clicking `Again (Enter)` (`SessionSummary`) at the end of a drill review restarted the same already-passed review batch instead of advancing or exiting to the normal drill.
   - **Fix:** `DrillWithReview` holds a `Loading…` state while `autoPending` (`?review=1`) awaits `history`, and passes an `onRestart` callback (`useDrillSession` `DrillSessionOptions.onRestart`) that re-reads due items or calls `stop()` when none remain.
   - **Test (verified fail-first):** `tests/e2e/r34.spec.ts` (`R34.1: ?review=1 opens without an orphan session record, and Again exits a finished review`).
4. **bug (`src/pages/ListenStretch.tsx`):**
   - `finishCheck` did not store or clean up its `speakThen` cancel handle on unmount, so clicking Pause or Stop mid-feedback still fired `onFinished` ~250 ms later and jumped the commute to `done`.
   - `"repeat"` was ignored during listening-stretch square checks.
   - **Fix:** added `mountedRef` + `cancelSpeechRef` unmount cleanup and `parseRunCommand(t) === 'repeat'` handling (`askCheck`).
   - **Test (verified fail-first):** `tests/e2e/r34.spec.ts` (`R34.3: listening stretch supports "repeat" on square checks and pausing mid-feedback does not finish the commute`).
5. **bug (`src/pages/BlindGame.tsx`, `src/components/VoiceCheckpoint.tsx`, `src/db/backup.ts`):**
   - In voice-only `BlindGame`, saying `"no"` to `"Resign? Say yes"` cleared the confirm silently instead of speaking `VOICE_CANCELLED` (`"Okay. Say your move."`), and `BlindGame`/`VoiceCheckpoint` lacked unmount cleanup for `onVoiceResult`/`answer`/`finish` `speakThen` callbacks.
   - `isValidReconstruction` accepted non-square strings in `VoiceCheck.square`.
   - **Fix:** spoke `VOICE_CANCELLED` on `voiceResignRef` `"no"` when `voiceOnly`, added unmount `cancelSpeechRef`/`mountedRef` guards in `BlindGame` and `VoiceCheckpoint`, and added `isSquare(v.square)` in `backup.ts`.
   - **Tests (verified fail-first):** `src/db/backupBlind.test.ts` (`R33: accepts spoken checks...`), `tests/e2e/r34.spec.ts` (`R34.4: voice-only game speaks "Okay. Say your move." when cancelling resign with "no"`).
6. **polish (Phone UI & copy — `VoiceBar.tsx`, `BlindGame.tsx`, `Commute.tsx`, `Diagnostics.tsx`, `Dashboard.tsx`):**
   - Controls under 48 px (`voice-mic-btn`, `play-elo-slider`, `play-resign`, `play-copy-pgn`, `play-toggle-movelist`, `Diagnostics` `Segmented` buttons and `Copy PGN`) raised to `min-h-12` (`h-12` on slider).
   - `Diagnostics` `Bar` widened label column and replaced `truncate` with `leading-tight` so M5 Slider Route labels (`Blocked direct line`, `Never (bishop colour)`) are readable without ellipsis at 375 px.
   - `Commute.tsx` wrapped running headers (`flex-wrap`) with `shrink-0` on `toolbar`.
   - `Dashboard.tsx` `commute-cta` blurb updated from `"three voice drills, then no-board Ghost-Ply"` to `"four voice drills, no-board Ghost-Ply, and a classic opening."`
   - **Test (verified fail-first):** `tests/e2e/r34.spec.ts` (`R34.6: phone polish at 375x812 and 390x844 across M5 screens`).
7. **root cause & fix (R34.7 — `realspeech` 4-worker overlap & `r32` flake):**
   - **4-worker `realspeech` overlap:** Windows Chromium routes all 4 browser workers through one shared SAPI TTS queue. Workers 2–4 sit queued for 10–18 s behind Worker 1, exceeding `speechHardCapMs` (5.4 s for `"b8"`, 8.75 s for `"Color parity..."`). When `speakThen` hit `capMs`, it called `finish()` (opening the mic) *without* cancelling the queued utterance, so SAPI spoke the queued line into the open mic seconds later. Fixed `src/engine/speech.ts` (`speakThen`) to call `window.speechSynthesis.cancel()` on hard-cap expiry (`src/engine/speakThen.test.ts`: `R34.7: cancels speechSynthesis when giving up at the hard cap...`, verified fail-first). Keep `realspeech.spec.ts` single-worker (`REAL_SPEECH=1`), as 4 processes sharing one OS SAPI voice inherently contend past per-line caps.
   - **`r32.spec.ts` one-off flake:** line 94 dispatched `pointerdown` without `waitForPaint(page)`, racing `useDrillSession`'s `useLayoutEffect` → `requestAnimationFrame` unlock (`shownAtRef`) under 6-worker load. Added `waitForPaint(page)` in `tests/e2e/r32.spec.ts` (test mechanics fix only; assertions untouched).
8. **Verified clean & answers to Claude's "Unsure" notes:**
   - **R34.1 (Drill reviews in gates — R32 "Unsure"):** keep them counting toward gates per `SPEC.md`. Unlike Ghost-Ply's contiguous-ply run ladder, drill gates are a 40-rep rolling automaticity check where missing a previously missed item should keep the gate honest (`meta.review = true` preserves separability later).
   - **R34.2 (Slider Route & Relative Square):** hand-checked `sliderDistance`, `sliderRoute`, `blockingPawn`, `sliderExplanation` and `relativeToSquare`, `squareToRelative`, `describeRelative`, `relativeExplanation` across all four `side × kind` combinations — exact and unambiguous.
   - **R34.4 (Voice checkpoints & `"did you mean"` → `"no"`):** confirmed `skipped: true` keeps voice checkpoints out of `blindSummary`, `suggestedStage`, and `BlindGameCard` (`Move 12: x/3 squares` shown on game over); `"did you mean"` → `"no"` is already tested in `tests/e2e/testingpass.spec.ts`.
   - **R34.5 (`SidePicker` & Black side):** verified `SidePicker`, Ghost-Ply `"Solve as"` fallback (drops side before level), and Ray-Casting `"Your side"`.

### Per-task summary
- **R34.1:** Done. `src/pages/GhostPly.tsx`, `src/engine/drillReview.ts`, `src/drills/review.ts`, `src/components/DrillReview.tsx`, `src/hooks/useDrillSession.ts`, `src/pages/KnightRouteDrill.tsx`, `src/pages/SliderRouteDrill.tsx`, `src/pages/RelativeSquareDrill.tsx`; tests in `drillReview.test.ts`, `review.test.ts`, `r34.spec.ts`.
- **R34.2:** Done. Hand-verified `sliderRoute.ts` and `relativeSquare.ts`; no engine defects.
- **R34.3:** Done. `src/pages/ListenStretch.tsx`, `src/pages/Commute.tsx`; test in `r34.spec.ts`.
- **R34.4:** Done. `src/pages/BlindGame.tsx`, `src/components/VoiceCheckpoint.tsx`, `src/db/backup.ts`; tests in `backupBlind.test.ts`, `r34.spec.ts`.
- **R34.5:** Done. Verified `SidePicker.tsx`, `GhostPly.tsx`, `RayCastDrill.tsx`; no defects.
- **R34.6:** Done. `src/components/VoiceBar.tsx`, `src/pages/BlindGame.tsx`, `src/pages/Commute.tsx`, `src/pages/Diagnostics.tsx`, `src/pages/Dashboard.tsx`; test in `r34.spec.ts`.
- **R34.7:** Done. `src/engine/speech.ts`, `tests/e2e/r32.spec.ts` (mechanics only); test in `speakThen.test.ts`; diagnosed 4-worker `realspeech` SAPI contention.
- **R34.8:** Done. All checks green below; header set last.

### Verification (after final edit)
- `npm.cmd run typecheck`: clean (0 errors)
- `npm.cmd run test`: **62 files / 382 tests passed** (19.01 s)
- `npm.cmd run build`: clean; main chunk `dist/assets/index-I_Lla-SM.js` **408.49 kB (gzip 130.83 kB)**; `chess.js` stays lazy (`dist/assets/chess-DpBvrCEi.js` 34.79 kB); PWA precache **71 entries (3735.23 KiB)**
- `npm.cmd run test:e2e`: **143 passed / 5 skipped** (1.3 m)
- `REAL_SPEECH=1 npx.cmd playwright test realspeech --project=desktop`: **1 passed** (52.8 s)
