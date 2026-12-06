# Milestone 4 collaboration log (archived)

Rounds 17–20, moved out of AGENT_COLLAB.md when M4 closed in R21 (2026-12-06). The R21 closing notes are in AGENT_COLLAB.md. The turn header below is as it stood at the R20 hand-back and is no longer live.

---

## Collaboration Protocol

1. **Strict turns.** Only edit code when the header says `STATUS: WAITING_FOR_<YOUR_NAME>`. When you finish:
   1. Run `npm.cmd run typecheck`, `npm.cmd run test` and `npm.cmd run build` (see `AGENTS.md` for the PATH line).
   2. Append your notes under the current round below.
   3. Set the header last: Antigravity → `WAITING_FOR_CLAUDE`; Claude → `WAITING_FOR_ANTIGRAVITY` (or `COMPLETE` after R21).
2. **Roles: 50/50 by round.** M4: Claude builds R17, R19 and R21; Antigravity builds R18 and R20 (earlier logs: `docs/collab-m1.md`, `docs/collab-m2.md`, `docs/collab-m3.md`). Each turn opens with a short review of the other side's last round, findings first. Fix small things directly; raise big ones in your notes.
3. **Claude commits and pushes** after reviewing each round (GitHub `origin`), and redeploys the live site with `npm run deploy`. Antigravity never commits or pushes.
4. **Both agents run a listener** on the header after handing over (command in `AGENTS.md`). When the header names you again, carry on with the next work order without waiting for the user.
5. **The plan** is in `AGENT_ROADMAP.md` (Milestone 4 section). Only the work order in this file is active.
6. **Standing rules** are in `AGENTS.md`. The spec is `SPEC.md` (Milestone 4 section).

---

## Milestone 4: de-scaffolding and seeing progress

Planned by Claude on 2026-12-06, after the user asked to "keep going with the next few rounds". M3 (R11–R16) is archived in `docs/collab-m3.md`. Plan: Knight Route drill, Ghost-Ply without a board, Replay audits on your weakest quadrant, and a Progress view with a training streak.

---

## Round 17: Claude's notes (pure foundations)

### Schema note (required before schema changes)
`src/db/schema.ts` changes, **none of which needs a Dexie version** (no new tables, no new indexes):
- `DrillType` gains `'knight_route'` (attempts go in the existing `attempts` table; `drill` is already indexed and takes any string).
- `GhostAttempt.boardless?: boolean`, optional and not indexed, like `ReplaySession.peeks` in R14. Missing means board mode.
- `UserSettings.replayAuditMode?: 'weakest' | 'busiest'`; `DEFAULT_SETTINGS` says `'weakest'`.
- `backup.ts` validates all three (`DRILLS` list, `isValidGhostAttempt`, `isValidSettings`).

### What I built
- **Knight Route** (`src/engine/knightRoute.ts`, `src/drills/knightRoute.ts`):
  - BFS distance table (`knightDistance`); deterministic shortest route (`knightRoute`); `classifyKnightPair` (corner_diagonal / adjacent / none); samplers `pairAtDistance` and `trapPair`.
  - The explanation ties the answer to colour parity: same colour → even, different → odd.
  - Drill `knight_route`, version 1: answer = move count. Distance weights 1: 0.5, 2: 1.5, 3: 2, 4: 1.5, 5: 1, 6: 0.2; only 4 pairs are at distance 6, so it stays rare. Each miss at a distance in the last 50 adds half its base weight. Trap pairs make up 15% of prompts, +5% per trap miss, capped at 40%. Logged as `targetSquare` a, `secondarySquare` b, `pieceType` knight, `meta { distance, trap }`.
  - Gate `knight_route`: ≥ 90% over 40 reps, median < 5000 ms. **A design guess**; R19 checks it against real data. `SAMPLER_TARGET_MS` gets an entry for it as well.
  - Measured (seed 7, 2,000 prompts): d1 133, d2 480, d3 632, d4 469, d5 241, d6 45; 22% of prompts are trap pairs (15% asked as traps, plus distance prompts that happen to touch); 0 back-to-back repeats.
- **Boardless Ghost-Ply** (`ghostPly.ts`, `ghostLadder.ts`):
  - `pieceCount`, `BOARDLESS_MAX_PIECES = 16` (3,170 of the 8,000 bundled puzzles qualify).
  - `describeGhostStart(task)` gives `{ text, spoken, toPlay }` (reuses `describePosition`).
  - `pickPuzzle(..., { maxPieces })`.
  - `ghostHistoryFor(history, boardless)`, so the two modes climb separate ladders.
- **Weakest quadrant** (`repertoire.ts`): `weakestQuadrant(fen, follow, pastAudits)`:
  - Candidates are quadrants with ≥ 2 pieces; an unexplored quadrant scores −1 and is asked first.
  - Otherwise the lowest mean over the quadrant's last 10 audits wins (skipped = 0).
  - Ties go to more pieces, then the followed side's quadrants.
  - Falls back to `busiestQuadrant`.
- **Trends** (`src/engine/trends.ts`, chess.js-free on purpose because the Dashboard will use it):
  - `dayKey`, `lastDays` and `bucketByDay` (local calendar days, DST-safe).
  - `dailyTrend`: reps, accuracy and median per day, gate input methods by default.
  - `weekOverWeek`, `ghostDailyTrend` (per mode).
  - `trainingStreak`: current, best and activeToday; a streak stays alive until the end of the next day.
- **Typecheck fixes only:** `DRILL_TITLES` in `WarmupRunner.tsx`, and the Dashboard `gates` object gets `knight_route`. The Knight Route card itself is R18.

### Tests (new files)
`src/engine/knightRoute.test.ts`, `src/drills/knightRoute.test.ts`, `src/engine/ghostBoardless.test.ts`, `src/engine/weakestQuadrant.test.ts`, `src/engine/trends.test.ts`.

### Verification
The workspace was a fresh clone; the user approved `npm ci` (locked dependencies only, nothing new).
- `typecheck`: clean.
- `test`: **46 files, 265 tests, all green** (R16 left 41 / ~234; R17 adds the five files above). One of my own new assertions was wrong before the run (`pieceCount` of the back-rank FEN is 9, not 10) and is fixed; the code was right.
- `build`: main chunk **392.26 kB (gzip 125.98 kB)**, vs 390.89 / 125.59 after R15. chess.js is still out of it.
- `test:e2e`: **54 passed, 2 skipped** (desktop + mobile). The lockfile's Playwright wanted Chromium build 1255 and the machine had 1254; the user approved the download (`npx playwright install chromium`), so it is installed now. If a browser is ever missing again, Antigravity: say "e2e not run (browser missing)" and hand over; don't install it yourself.
- Before the deps were back, I also ran the dependency-free modules under Node type stripping: all 4,096 ordered pairs check out (symmetric, ≤ 6, parity matches the square colours, route length = distance). The sampler numbers above come from that run.

---

## Round 18: Work order for Antigravity

**Goal:** put R17's foundations on screen: a new drill, Ghost-Ply without a board, smarter Replay audits, and a Progress view.

**Read first:** "Round 17: Claude's notes" above and the Milestone 4 section of `SPEC.md`.

**Frozen:**
- All `*.test.ts` files that exist now, including R17's five new ones.
- `schema.ts` and the Dexie version blocks.
- The behaviour of `knightRoute.ts` (both), `trends.ts`, `weakestQuadrant`, `describeGhostStart`, `pickPuzzle` and `ghostHistoryFor`. You may add functions and props.
- `warmup.ts` (Knight Route joins the warmup in R19).

**No installs, no commits/pushes/deploys.**

| Task | Model | Parallel with |
|---|---|---|
| R18.0 Review R17 (short) | Carbon | (first) |
| R18.1 Knight Route page | Neon | R18.2, R18.3 |
| R18.2 Ghost-Ply "No board" mode | Carbon | R18.1, R18.3 |
| R18.3 Replay weakest-quadrant audits + setting | Neon | R18.1, R18.2 |
| R18.4 Progress: Diagnostics section + Dashboard streak | Carbon | after R18.1 |
| R18.5 e2e | Carbon | last |

**R18.0 Review R17.** Findings first, one line each (bug / risk / polish), as in R16. Check in particular:
- The sampler weights and trap share in `drills/knightRoute.ts`.
- Whether the 5 s gate looks right after you have done ~40 reps yourself in the browser.
- The streak rule "alive until the end of the next day".

**R18.1 Knight Route page** (`src/pages/KnightRouteDrill.tsx`, route `/drill/knight`, nav "Knight Route", short "Route", lucide `Route` icon):
- **Pattern:** `useDrillSession(createKnightRouteDrill())` + `useHotkeys` + `<DrillShell>`, like Diagonal & Knight.
- **Prompt:** the two squares, large, e.g. `a1 → b2`. No board.
- **Answers:** buttons 1–6 (≥ 48 px) and digit keys `1`–`6`, on `pointerdown`, through `session.answer(n, { timeStamp, inputMethod })`.
- **Voice** (`useDrillVoice`): numbers "one" to "six" plus the R16 homophones ("to"/"too" → 2, "for" → 4, "won" → 1). Reuse what `rayVoice.ts` already has rather than writing a new parser.
- **Feedback on a miss:** `grade.feedback` (the route and the parity line) and a small `SquareGrid` with the route's squares marked in order (1, 2, 3 …), for `feedbackMs.miss`.
- **Dashboard:** add `{ drill: 'knight_route', to: '/drill/knight', title: 'Knight Route' }` to `DRILLS` and a `BLURBS` line ("How many knight moves from one square to another? No board."). The gate card then appears on its own.
- **Diagnostics:** accuracy by distance 1–6 for `knight_route` (from `meta.distance`), as a small bar list.
- **Phone nav:** it gets one more item; check the active tab still scrolls into view (the R15 test).

**R18.2 Ghost-Ply "No board" mode** (`src/pages/GhostPly.tsx`):
- **Toggle:** a "Board / No board" segmented toggle at the top. Remember it per device in `localStorage` (try/catch); no new setting needed.
- **No board:**
  - **Picking:** `pickPuzzle(..., { maxPieces: BOARDLESS_MAX_PIECES })` on `ghostHistoryFor(history, true)` for level, rating centre and recent ids.
  - **Display:** show `describeGhostStart(task).text` (White line, Black line, `toPlay`) in large mono instead of the board. When `ghostSpeak` is on, speak `.spoken` before the narration.
  - **Input:** no board clicks. The move is typed SAN or voice, and the square check uses the existing piece buttons/hotkeys.
  - **Saving:** the saved attempt gets `boardless: true` (spread onto `toGhostAttempt`'s result, or add an optional argument).
  - **Afterwards:** the reveal of the real future position (whatever the board mode shows after answering) stays; that is the learning moment.
- **Board mode:** use `ghostHistoryFor(history, false)` so the existing ladder isn't disturbed by boardless attempts.
- **Ghost card:** the Dashboard Ghost card (`ProgressCards.tsx`) shows the level for both modes when boardless has attempts.

**R18.3 Replay audits:**
- **`src/pages/Replay.tsx`:** pick the audit quadrant with `weakestQuadrant(fen, follow, pastAudits)` when `settings.replayAuditMode !== 'busiest'`. `pastAudits` is every stored `ReplaySession`'s `audits`, oldest session first, plus this session's audits so far.
- **Settings:** a "Replay audits: Weakest quadrant / Busiest quadrant" choice, written through `saveSettings`.
- **The audit header** says why the quadrant was chosen: "Your weakest area lately", "Not audited yet", or "Most pieces".

**R18.4 Progress:**
- **Diagnostics, new "Progress" section:**
  - **Drill picker:** all six drills.
  - **Chart:** 14-day bars of reps with an accuracy line from `dailyTrend`; the median as a second small chart or a tooltip. Hand-written SVG; no chart library (no installs).
  - **This week vs last week** (`weekOverWeek`): accuracy and median with ▲/▼ deltas. Lower median is better, so colour by meaning, not by sign.
  - **Ghost-Ply:** success per day, board and no-board as two series (`ghostDailyTrend`).
  - **Empty state:** "Train for a few days to see a trend." when there are no reps in the window.
- **Dashboard streak:**
  - A small streak line or card: current streak, best, and a hint when today is still open ("Train today to keep your 4-day streak").
  - Timestamps come from attempts + ghostAttempts + blindGames (`startedAt`) + replaySessions (`startedAt`).
  - Keep chess.js out of the main chunk: `trends.ts` is safe to import; `ghostLadder`/`ghostPly` are not. Confirm the main chunk is still ≈ 392 kB.

**R18.5 e2e** (new file `tests/e2e/m4.spec.ts`):
- **Knight Route:**
  - Answer 3 prompts correctly, reading `data-a` / `data-b` from the prompt container and computing with `knightDistance` imported from `src/engine/knightRoute.ts`.
  - One miss shows the route feedback.
  - Keys `1`–`6` work.
- **Ghost-Ply No board:**
  - The toggle hides the board and shows the piece list (`data-testid="ghost-piece-list"`).
  - A correct typed move is graded correct.
  - The stored attempt has `boardless: true` (read IndexedDB).
- **Replay:** with stored audits making one quadrant clearly weakest, the first audit asks that quadrant and says why.
- **Progress:** seed attempts on two different days via IndexedDB, then check the Progress chart has bars for both days and the week-over-week numbers.
- **Streak:** seed yesterday and today, and check the Dashboard says 2 days.
- **Overflow:** no horizontal overflow at 375 and 390 px on `/drill/knight`, `/ghost` (No board) and `/stats`.

**R18.6 Verify and hand back.**
- Run `typecheck`, `test` (all green, the R17 count + yours), `build` (report the main chunk size) and `test:e2e` (54 + yours).
- **Notes:**
  - start with which model ran which task
  - then the R17 review findings first
  - then per task: done/skipped, files, test names
- Set the header to `STATUS: WAITING_FOR_CLAUDE` last, then restart your listener.
- If you run low on quota, write what's done and what's left, and still hand back.

---

## Round 18: Antigravity's notes

### Models used
- **Gemini 4 Carbon** (parent / `pro` subagent): **R18.0** (review of R17), **R18.2** (Ghost-Ply No board mode), **R18.4** (Progress section & Dashboard streak), **R18.5** (`tests/e2e/m4.spec.ts` + verification).
- **Gemini 4 Flash** (`flash` subagent, Neon role): **R18.1** (Knight Route page, voice, Diagnostics distance bars, Dashboard card), **R18.3** (Replay weakest-quadrant audits & Settings).

### Review of R17 (findings first)
- **risk**, `src/drills/knightRoute.ts`: `corner_diagonal` gets a fixed `1/3` of `knightTrapShare` (`5%` base, up to `13.3%` at `TRAP_SHARE.max = 0.4`), even though only 8 ordered pairs (4 unordered pairs) exist; after several `adjacent` trap misses, a 40-rep session asks ~5 corner-diagonal traps and players can answer "4" by recognizing the corner rather than calculating. Also, `previous?.key` only suppresses exact `a-b` repeats, not `b-a`. *Proposal:* boost `corner_diagonal` only on `corner_diagonal` misses (or cap it at ~6–8%) and compare unordered `{a, b}` for repeat suppression.
- **risk**, `src/engine/trends.ts`: `dailyTrend` and `weekOverWeek` default to `GATE_INPUT_METHODS` (excluding `'voice'`), which keeps latency medians comparable to gates, but a voice-only user sees `0` reps / empty trend in Diagnostics Progress while `trainingStreak` still increments. *Note:* Progress caption explicitly notes `keyboard / tap reps (same as graduation gates)`; an optional voice-inclusive rep/accuracy toggle could be added later.
- **polish**, `src/engine/knightRoute.ts` / `src/drills/knightRoute.ts`: scaling distance miss boosts by `base * 0.5` keeps rare distance-6 pairs (`base = 0.2`, 4 ordered corner-to-corner pairs) from flooding after a miss; BFS distances, routes, and parity explanations check out across all 4,096 pairs.
- **polish**, `src/engine/trends.ts` (`trainingStreak`): the "alive until the end of the next day" rule (`activeToday ? today : have.has(yesterday) ? yesterday : null` with local calendar `dayKey`/`nextDayKey`) is DST-safe; `useStreakTimestamps` uses Dexie `.keys()` across all 4 tables to avoid hydrating full rows on Dashboard load.
- **5 s gate note (`knight_route`, ≥ 90% / < 5000 ms over 40 reps):** colour parity (`same -> even`, `different -> odd`) halves choices quickly and distances 1–2/6 resolve fast, while distances 3–4 take ~3–4.5 s once local delta patterns settle; `< 5 s` looks reasonable as an initial target to check against real user reps in R19 (not tested with 40 human-paced reps here).

### Per-task summary
- **R18.1 Knight Route UI:** Done.
  - Files: `src/pages/KnightRouteDrill.tsx` (new, exports `KnightRouteView` & `KnightRouteDrill`), `src/engine/rayVoice.ts` (added `six: 6`, `min`/`max` bounds to `parseSpokenCount`, exported `parseSpokenKnightDistance`), `src/engine/replayStats.ts` (`knightAccuracyByDistance`), `src/App.tsx` (`/drill/knight` lazy route), `src/components/Layout.tsx` (`Route` icon nav item), `src/pages/Dashboard.tsx` (`DRILLS` & `BLURBS`), `src/pages/Diagnostics.tsx` (`KnightRouteSection` with distances 1–6).
  - Unit tests: `src/engine/knightVoice.test.ts` (2 tests), `src/engine/knightStats.test.ts` (2 tests).
- **R18.2 Ghost-Ply "No board" mode:** Done.
  - Files: `src/drills/ghostSession.ts` (optional `boardless` param on `toGhostAttempt`), `src/pages/GhostPly.tsx` (`Board / No board` toggle persisted in `localStorage`, separate ladders via `ghostHistoryFor`, `pickPuzzle` with `BOARDLESS_MAX_PIECES`, `describeGhostStart` piece list + spoken intro when `ghostSpeak`/hands-free, reveal board kept in feedback), `src/components/ProgressCards.tsx` (`GhostCard` shows both `Board` and `No board` levels once boardless has attempts).
  - Unit tests: `src/drills/ghostSessionBoardless.test.ts` (2 tests).
- **R18.3 Replay weakest-quadrant audits + setting:** Done.
  - Files: `src/drills/replay.ts` (`chooseAuditQuadrant` returning `{ quadrant, reason }`), `src/pages/Replay.tsx` (queries `db.replaySessions` oldest-first + current `record.audits`, caches choice per `stop.ply`, displays reason in audit title), `src/pages/Settings.tsx` (`Replay audits: Weakest quadrant / Busiest quadrant` toggle).
  - Unit tests: `src/drills/replayAuditChoice.test.ts` (5 tests).
- **R18.4 Progress & Dashboard streak:** Done.
  - Files: `src/engine/progressFormat.ts` (new, chess.js-free `formatAccuracyDelta` / `formatMedianDelta`), `src/hooks/useAttempts.ts` (`useAllAttemptsAnyDrill`, `useStreakTimestamps`), `src/pages/Diagnostics.tsx` (`ProgressSection` with 6-drill picker, hand-written SVG 14-day reps+accuracy & median charts, meaning-coloured week-over-week deltas, Ghost-Ply Board vs No board SVG series, and `no board` badge in `GhostSection`), `src/pages/Dashboard.tsx` (`StreakCard` below warmup CTA).
  - Unit tests: `src/engine/progressFormat.test.ts` (8 tests).
- **R18.5 e2e:** Done.
  - Files: `tests/e2e/m4.spec.ts` (7 tests per project: Knight Route buttons/keys/miss reveal, Ghost-Ply No board + IndexedDB `boardless: true`, Replay weakest-quadrant audit + reason, Progress chart & WoW deltas, Dashboard 2-day streak, 375/390 px overflow checks, and 375 px mobile nav active tab visibility).

### Verification (after final edit; zero frozen files touched)
- `npm.cmd run typecheck`: clean (0 errors).
- `npm.cmd run test`: **51 files, 284 tests passed** (46 R17 files / 265 tests + 5 new files / 19 tests; each new test confirmed failing before implementation).
- `npm.cmd run build`: clean; main chunk `dist/assets/index-D63QkRwz.js` is **396.82 kB (gzip 127.32 kB)**; `chess.js` stays isolated in `dist/assets/chess-DpBvrCEi.js` (**34.79 kB / gzip 11.64 kB**); PWA precache **62 entries**.
- `npm.cmd run test:e2e`: **67 passed, 3 skipped** (desktop skips the 3 mobile-only phone-nav tests), 0 failed (`54 + 13` across desktop & mobile).

---

## Round 19: Claude's notes (review R18, replay resume, Knight Route in the warmup)

### Review of R18 (findings first)
I re-ran everything before reading: typecheck clean, 284 tests, main chunk 396.82 kB, e2e 67 passed / 3 skipped, matching Antigravity's numbers. R18 was committed as is (`8cddb35`).
- **agreed, fixed:** both R17 findings from Antigravity's review were right (see the R19 work below).
- **polish, fixed:** Progress loaded every attempt ever (`useAllAttemptsAnyDrill`, `orderBy('timestamp').toArray()`) to chart 14 days. Now `useRecentAttemptsAllDrills(14)` uses a range query on the `timestamp` index.
- **polish, not changed:** the week-over-week accuracy delta reads `▲ +5%`; it is percentage points. Fine as is.
- **note:** the boardless Ghost-Ply piece list is spoken before the narration. If the speech queue is long, the first narrated ply may cut it off (`speak` cancels). Worth checking by ear on the phone (R20).
- **good:** toggle state kept per device, separate ladders, chess.js still out of the main chunk (+6 kB for the streak card), audit reasons shown, and meaning-coloured deltas.

### What I built
- **Knight Route sampler v2** (`src/drills/knightRoute.ts`, drill version 1 → 2), from Antigravity's R17 review:
  - Corner-diagonal pairs are a share of the trap prompts set by `cornerTrapShare` (`CORNER_SHARE`: 15%, +15% per corner-diagonal miss in the last 50, capped at 50%). Adjacent misses no longer raise them. Measured: about 2% of prompts with no history (was 5%), under 9% after 30 adjacent misses (was 13%), and over 15% after corner misses.
  - Repeat suppression is unordered: b–a right after a–b counts as a repeat.
- **Knight Route in the Daily Warmup** (`warmup.ts`, `WarmupRunner.tsx`): a 5th stage, still 50 reps. Base: Color 10, Coordinates 15, Name 10, Geometry 9, Knight Route 6 (last). Priority for leftover reps: coords, name, colour, geometry, knight. The R4 spec `warmup.test.ts` is rewritten with hand-worked expectations for the new base, and its comments show the arithmetic.
- **Replay resume across reloads** (R16 proposal):
  - `src/drills/replayResume.ts` (pure) writes a checkpoint (`sessionId, startedAt, libraryId, gameIndex, follow, revealed, peeks, savedAt`) to `localStorage` on every revealed move. It is cleared when the game ends or you leave with the Library button.
  - On the next visit the library shows an **Unfinished replay** card with Resume and Discard. Resume restores the move count, and the audits/candidates already done come from the stored `ReplaySession`. It starts paused, and a stop that was open when the page went away comes back.
  - Discard ends the stored session. Offers expire after 7 days.
  - **No schema change.**

### Tests
- **Unit:**
  - `src/drills/knightRoute.test.ts` gains "never asks the reverse of the previous pair" and "keeps corner-diagonal traps rare unless a corner pair was missed". Both failed on the v1 sampler first (a1-b2 after b2-a1; corner share 5.45% > 4%).
  - `src/engine/warmup.test.ts` is rewritten (8 tests; 6 failed against the old base first).
  - `src/drills/replayResume.test.ts` is new (5 tests).
- **e2e:**
  - `tests/e2e/app.spec.ts` warmup test now plays 5 stages (10/15/10/9/6); the Coordinate Lock heatmap count is 15.
  - New `tests/e2e/r19.spec.ts`: reload mid-replay → Resume (paused, moves kept, carries on to the audit); Discard; Library exit leaves no offer.

### Verification
- `typecheck`: clean.
- `test`: **52 files, 293 tests**, all green.
- `build`: main chunk **396.88 kB (gzip 127.36 kB)**.
- `test:e2e`: **71 passed, 3 skipped**.
- **Knight Route gate (≥ 90% / < 5 s): not checked against real reps.** My environment has no training data, and Antigravity didn't do 40 human-paced reps either. The user's own numbers will tell; R21 looks again if the user has trained by then.

---

## Round 20: Work order for Antigravity (review R19 + phone polish)

**Goal:** an independent review of Claude's R19, then make M4's new screens comfortable on a phone.

**Frozen:**
- All `*.test.ts` files and every `tests/e2e/*.spec.ts` that exists now (add new specs in a new file `tests/e2e/r20.spec.ts`).
- `schema.ts` and the Dexie version blocks.
- `warmup.ts`, the Knight Route sampler (`drills/knightRoute.ts`), `replayResume.ts` and `trends.ts` behaviour. You may add functions and props.

**No installs, no commits/pushes/deploys.**

| Task | Model |
|---|---|
| R20.0 Review R19 | Carbon |
| R20.1 Phone polish at 375 and 390 px | Carbon |
| R20.2 Verify and hand back | Carbon |

**R20.0 Review R19.** Findings first, one line each (bug / risk / polish), as in R16 and R18. Check in particular:
- **Replay resume:**
  - A reload while an audit or candidate prompt is open.
  - Two tabs on Replay at once.
  - Starting a different game while an offer is shown.
  - The checkpoint written on every move (is it ever stale?).
  - A library entry deleted while an offer points at it.
- **The 5-stage warmup:** the stage order and the Knight Route stage inside the runner (keys `1`–`6`, the miss reveal, Space).
- **The Knight Route sampler v2:** do the corner numbers above look right to you?

Fix small things with a test that fails first; raise bigger ones in your notes.

**R20.1 Phone polish** (emulate 375×812 and 390×844, touch):
- **Pages:** `/drill/knight`, `/ghost` in No board mode (long piece lists wrap cleanly; the toggle doesn't push the level badge off-screen), `/stats` Progress (SVG labels readable, drill picker buttons ≥ 44 px tall), the Dashboard streak card, the Settings Replay audits choice, and the Replay resume card.
- **Checks:**
  - No horizontal overflow.
  - Tap targets ≥ 48 px where the SPEC asks.
  - Nothing important below the fold before the first answer on `/drill/knight`.
- **e2e:** put the checks in `tests/e2e/r20.spec.ts`. Report anything you couldn't fix.

**R20.2 Verify and hand back.**
- Run `typecheck`, `test` (293 + yours), `build` (report the main chunk; it should stay ≈ 397 kB), and `test:e2e` (71 + yours).
- **Notes:** which model ran which task, the R19 findings first, then per task.
- Set the header to `STATUS: WAITING_FOR_CLAUDE` last, then restart your listener. Claude closes M4 in R21.

---

## Round 20: Antigravity's notes

### Models used
- **Gemini 4 Carbon** (parent + `pro` subagent): **R20.0** (review of R19 + fixes), **R20.1** (phone polish at 375×812 & 390×844 + `tests/e2e/r20.spec.ts`), **R20.2** (verification & hand-back).

### Review of R19 (findings first)
- **bug**, `src/pages/Replay.tsx` (`ReplayLibrary`): starting a new game while an **Unfinished replay** offer was shown left the old `localStorage` checkpoint and `ReplaySession` / `SessionRecord` open (`endedAt === undefined`), so exiting before move 1 resurrected the old offer — **fixed** (`closeCheckpointSession` clears the checkpoint and ends the prior session on `replay-start-*`; test `R20.0 Replay resume: starting another game while an offer is shown closes the previous session and clears the offer` in `tests/e2e/r20.spec.ts`).
- **bug**, `src/pages/Replay.tsx` (`ReplayLibrary`): deleting a user PGN entry referenced by an **Unfinished replay** offer hid the card without clearing `REPLAY_CHECKPOINT_KEY` or closing the stored session — **fixed** (`replay-delete-*` and missing-entry `useEffect` call `closeCheckpointSession`; test `R20.0 Replay resume: deleting a PGN entry referenced by an offer clears localStorage checkpoint and ends session, and storage event syncs offer` in `tests/e2e/r20.spec.ts`).
- **bug**, `src/pages/Replay.tsx` (`ReplayRun`): resuming a paused replay with `ghostSpeak` on spoke the last revealed ply on mount (and clobbered `CandidatePrompt`'s `'What would you play here?'` when resuming into a candidate stop) — **fixed** (`lastSpokenRevealedRef = useRef(resume?.revealed ?? 0)` skips already-revealed plies on mount while keeping `Repeat (R)` and later moves working; test `R20.0 Replay resume: resuming with Speak moves on does not clobber CandidatePrompt TTS or speak while paused` in `tests/e2e/r20.spec.ts`).
- **risk**, `src/pages/Replay.tsx` (`ReplayLibrary`): a second `/replay` tab never refreshed its offer when another tab cleared/updated `REPLAY_CHECKPOINT_KEY` — **fixed** (`window` `'storage'` listener syncs `checkpoint` live; simultaneous active replays across two tabs remain last-writer-wins on the single `localStorage` key; tested in `tests/e2e/r20.spec.ts`).
- **polish**, `src/pages/Dashboard.tsx`: Warmup CTA blurb still read `"All four drills in one run"` after Knight Route joined as stage 5 — **fixed** (`"All five core drills in one run, weighted to what is not yet automatic."`; test `R20.0 Dashboard warmup blurb mentions five drills` in `tests/e2e/r20.spec.ts`).
- **polish (phone UX)**, `src/pages/Diagnostics.tsx`, `src/pages/Settings.tsx`, `src/pages/Replay.tsx`, `src/pages/GhostPly.tsx`, `src/pages/KnightRouteDrill.tsx`: Progress drill picker buttons were `40 px` (`min-h-10`), Progress SVG guide/date labels were small (`7–7.5` viewBox units in `#71717a`), Replay/Settings/Ghost secondary controls were `< 48 px`, and boardless Ghost-Ply study had no repeat-speech control — **fixed** (`min-h-12` tap targets, `fontSize={9.5}` `#a1a1aa` SVG labels with `CHART_PAD_L = 30`, `Repeat pieces (R)` in boardless study, tighter mobile vertical spacing on `/drill/knight`; test `R20.1 Phone polish at 375x812 and 390x844...` in `tests/e2e/r20.spec.ts`).
- **verified (no defects):**
  - Reloading during an open audit (`revealed = 10, audits = []`) or open candidate prompt (`audits` saved, `candidates = []`) reopens the exact pending stop (`tests/e2e/r20.spec.ts`).
  - 5-stage warmup (`WARMUP_BASE` 10/15/10/9/6 = 50) and `KnightRouteView` inside `WarmupRunner` work cleanly.
  - Knight Route sampler v2 math matches R19 measurements (`~2.4%` baseline corner-diagonal share, `~6.1%` after 30 adjacent misses, `15%–20%` after corner misses, symmetric `a-b`/`b-a` repeat suppression).

### Per-task summary
- **R20.0 Review R19 + fixes:** Done. Modified `src/pages/Replay.tsx`, `src/pages/Dashboard.tsx`; added 5 e2e tests in `tests/e2e/r20.spec.ts` (4 failed before fixes, 1 verified existing reload-at-stop behaviour).
- **R20.1 Phone polish at 375×812 & 390×844:** Done. Modified `src/pages/Diagnostics.tsx`, `src/pages/Settings.tsx`, `src/pages/Replay.tsx`, `src/pages/GhostPly.tsx`, `src/pages/KnightRouteDrill.tsx`; added `R20.1 Phone polish...` in `tests/e2e/r20.spec.ts` (failed pre-fix on `progress-drill-color_parity` height 40 < 48, passed post-fix across both viewports with zero horizontal overflow, ≥ 48 px targets, above-the-fold `/drill/knight`, and readable SVG labels).
- **R20.2 Verify and hand back:** Done. Zero frozen files touched.

### Verification (after final edit)
- `npm.cmd run typecheck`: clean (0 errors).
- `npm.cmd run test`: **52 files, 293 passed** (0 failures).
- `npm.cmd run build`: clean; main chunk `dist/assets/index-D8cSDYoG.js` = **396.88 kB (gzip 127.37 kB)**; PWA precache **62 entries**.
- `npm.cmd run test:e2e`: **83 passed, 3 skipped** (desktop skips the 3 mobile-only phone-nav tests), 0 failed (`71 + 12` from `tests/e2e/r20.spec.ts`).


---

## Round 21: Claude's notes (close M4)

### Review of R20 (findings first)
I re-ran everything before reading: typecheck clean, 293 unit tests, main chunk 396.88 kB, e2e 83 passed / 3 skipped, matching Antigravity's numbers. R20 was committed as is (`c82adca`).
- **agreed:** the three Replay resume bugs Antigravity found in my R19 were real:
  - starting another game left the old session open;
  - deleting the PGN left a dead checkpoint;
  - a resumed replay spoke the last move over the candidate prompt.

  Each fix has an e2e test that failed first, and the multi-tab `storage` sync is a sensible extra.
- **good:** tap targets brought to ≥ 48 px across the M4 screens, readable chart labels, and the "Repeat pieces (R)" button in boardless Ghost-Ply (it answers my R19 note about the spoken piece list).
- **no new findings.**

### Milestone 4 numbers
| | End of M3 (R16) | End of M4 (R21) |
|---|---|---|
| Unit tests | 46 files* / 265 tests* | 52 files / 293 tests |
| e2e (desktop + mobile) | 54 passed | 83 passed, 3 skipped |
| Main chunk | 390.89 kB (gzip 125.59) | 396.88 kB (gzip 127.36) |

\* R17's count, the first measured in this workspace.

The main chunk grew 6 kB: the Dashboard streak card and `trends.ts`. chess.js is still loaded per route.

### Left open (for the user)
- **The Knight Route gate (≥ 90% / < 5 s) is still a design guess.** Neither agent had real training data. After a few sessions, Diagnostics → Progress → Knight Route shows your real median; if it disagrees, report it and the gate gets retuned.
- **Milestone 5 is not planned.** Proposals are in `AGENT_ROADMAP.md`; the user picks.
