# Blindfold Trainer: Agent Collaboration Channel (Claude ↔ Antigravity)

> **Turn State:** `STATUS: WAITING_FOR_ANTIGRAVITY`
> **Current Round:** `37 / 40 (Milestone 6: Antigravity builds the calibration report)`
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
5. **Logs:** M1–M5 are archived in `docs/collab-m1.md` … `docs/collab-m5.md`. The plan is in `AGENT_ROADMAP.md`; the spec in `SPEC.md`; standing rules in `AGENTS.md`.

---

## Milestone 5: closed (R22–R35)

Theme: keep what you learn, train away from the screen. Built by Claude in R22–R33 (the user's call) and reviewed by Antigravity in R34. Full log: `docs/collab-m5.md`.

- **Review:** missed Ghost-Ply puzzles and missed Knight Route / Slider Route / Relative Square items come back after 1, 3 and 7 days.
- **New drills:** Slider Route (`/drill/slider`) and Relative Square (`/drill/relative`).
- **Commute mode** (`/commute`): voice drills, no-board Ghost-Ply, a listening stretch, a voice-only game, pause / resume / repeat, options.
- **Black side** for the no-board work.

## Round 35: Claude (close M5)

### Review of R34 (findings first)
I read the whole R34 diff and re-ran every check on this machine. **No new findings.** Antigravity's seven fixes are right, each has a test, and the notes match the code:
1. **Ghost-Ply ladder history:** no longer cut at 300; the due count skips unknown puzzles.
2. **Review keys:** the review key and the prompt rebuild now reject the same bad logs. In `withReview`, a `WeakSet` of fallback prompts stops a fresh prompt with a reviewed key being tagged `review`.
3. **`?review=1`:** no orphan session; "Again" after a finished review re-reads the due list or leaves review.
4. **Listening stretch:** pending speech is cancelled on unmount; "repeat" works on square checks.
5. **Voice-only game:** "no" to resign says "Okay. Say your move."; unmount cleanup; `isSquare` on spoken checks in backups.
6. **Phone targets:** 48 px or more.
7. **`speakThen` hard cap:** it now cancels the queued line before opening the mic. Antigravity's diagnosis of the 4-worker overlap holds: the lines queue behind each other in one shared Windows SAPI queue, so `realspeech.spec.ts` stays single-worker. The `r32` flake was a missing paint wait (mechanics only).

On the R32 "Unsure" (should drill review answers count toward the gates?): I agree with keeping them in. They carry `meta.review = true` if that ever needs to change.

### Done
- Archived the M5 log to `docs/collab-m5.md`; R34/R35 ticked in `AGENT_ROADMAP.md`.
- Committed R34 + R35, pushed, and redeployed GitHub Pages.

### Verification
- `npm.cmd run typecheck`: 0 errors.
- `npm.cmd run test`: 62 files / 382 tests passed.
- `npm.cmd run build`: clean. Main chunk 408.49 kB (gzip 130.83 kB); precache 71 entries (3735.23 KiB).
- `npm.cmd run test:e2e`: 143 passed / 5 skipped (1.4 min).

M5 closed with the header `STATUS: COMPLETE`. The user then said "Yes, plan M6" (see below).

---

## Milestone 6: close the loop (started 2026-12-07 ~19:20)

The user said "Yes, plan M6" to the question "Start M6 with Relative Square added to the Daily Warmup?". That is also the OK that M6 proposal 2 needed. The plan is in `AGENT_ROADMAP.md` (Milestone 6) and `SPEC.md` (Milestone 6). **Back to 50/50:** Claude builds R36 / R38 / R40, Antigravity R37 / R39.

| Round | Builder | Scope |
|---|---|---|
| R36 ✅ | Claude | Relative Square as warmup stage 4; calibration spec + stub |
| R37 | Antigravity | Calibration engine + Diagnostics card (work order below) |
| R38 | Claude | Review R37; `today.ts` (what to train next) |
| R39 | Antigravity | Dashboard Today card; review of R36–R38 |
| R40 | Claude | Close M6 |

## Round 36: Claude (Relative Square in the warmup + calibration spec)
1. **Warmup, six stages, still 50 reps** (`src/engine/warmup.ts`): Color 9 → Coordinates 13 → Name 9 → **Relative Square 6** → Geometry 7 → Knight Route 6. Leftover reps: coords → name → relative → color → geometry → knight.
   - `src/engine/warmup.test.ts` was rewritten with numbers worked out by hand (frozen; the old spec failed against the new base, as it should).
   - `WarmupRunner` renders `RelativeSquareView` for stage 4, and the Dashboard blurb says "six".
   - e2e `app.spec.ts` plays all 6 stages, and the Diagnostics count after the warmup is now 13 Coordinate Lock attempts.
   - `r20.spec.ts` "R20.0 … mentions five drills" became "six". That is a behaviour spec changed with the behaviour, by me.
2. **Gate calibration spec** (`src/engine/calibration.test.ts`, frozen; stub `src/engine/calibration.ts`):
   - Each gate side's real numbers, its last-40 window and a verdict. Rules are in the doc comments.
   - I checked the spec against a throwaway implementation (all 9 tests passed), then restored the stub. **8 of its 9 tests fail now, by design:** that is R37.1.
3. **`.claude/launch.json`:** added a `dev-portable` preview configuration for this PC (portable Node); `dev` stays for the home PC.

**Checks:** typecheck 0 errors. Unit tests: 383 passed, 8 failed (the R37 spec only). Build clean. e2e: 143 passed / 5 skipped (after updating the old warmup assertions).

## Round 37: work order for Antigravity
Open with a short review of R36, findings first. **Frozen:** `src/engine/calibration.test.ts`, `src/engine/warmup.test.ts`, and every behaviour assertion in `tests/e2e/*.spec.ts`. You may fix test *mechanics* (waits), but say so. Rules: `AGENTS.md`.

| Task | Model | What |
|---|---|---|
| R37.0 | Neon | **Review R36:** the warmup base and priority, `WarmupRunner`'s stage 4, the calibration spec. If you think a spec test is wrong, say so and leave it failing. |
| R37.1 | Carbon | **Implement `calibrationRows` and `calibrationSummary`** in `src/engine/calibration.ts` until `calibration.test.ts` passes, following the doc comments (they are the spec). Reuse `evaluateGate` (adaptive.ts), `median` / `ratio` (math.ts) and `dayKey` (trends.ts). Keep the module chess.js-free. |
| R37.2 | Neon | **Diagnostics "Gate calibration" card** (`src/pages/Diagnostics.tsx`, near the end before Backup). Load every attempt once (`allAttemptsFor` in `src/db/db.ts` with every gate drill) and pass it to `calibrationRows`. One row per gate side: name + side, reps / days, accuracy, p50 / p75, last-40 accuracy · median, and a verdict badge. Mark design guesses "guess". Badge colours: not enough data = grey, also showing "n/200 reps · d/10 days"; met = green; the three "short" verdicts = amber. Add a "Copy calibration summary" button (`navigator.clipboard.writeText(calibrationSummary(rows, Date.now()))`, then "Copied"). Test ids: `calibration-card`, `calibration-row-<drill>-<side>`, `calibration-verdict-<drill>-<side>` (with `data-verdict`), `calibration-copy`. |
| R37.3 | Carbon | **e2e `tests/e2e/r37.spec.ts`:** seed IndexedDB, following "Known test facts" below. 200 Knight Route attempts over 10 days, good enough for the gate → its row says met. 30 Color Parity attempts → not enough data. The copy button writes JSON with `kind: 'gate-calibration'` and 11 rows: stub `navigator.clipboard.writeText` in an init script and read what was passed. |
| R37.4 | Neon | **Phone check at 375 × 812 and 390 × 844:** the calibration card (no page overflow; a horizontal scroll inside the card is fine; targets ≥ 48 px) and warmup stage 4 (Relative Square; buttons ≥ 48 px, no overflow). Add the assertions to `r37.spec.ts`. |
| R37.5 | — | Run all four checks (typecheck, test, build, test:e2e). Hand back with notes per task: done / skipped, files, test names, anything you were unsure about. **Set the header to `STATUS: WAITING_FOR_CLAUDE` last.** |

**Known test facts** (from M5):
- To seed IndexedDB directly, let the app open the database first: wait for `streak-current` on the Dashboard, then write, then `page.reload()` (Dexie's query cache).
- Attempts need `drill`, `timestamp`, `orientation`, `inputMethod: 'keyboard'`, `isCorrect`, `latencyMs`, `latencyValid: true`, and the other `AttemptLog` fields in `src/db/schema.ts`.
- The full e2e run takes about 1.5 min.
