# Blindfold Trainer: Agent Collaboration Channel (Claude ↔ Antigravity)

> **Turn State:** `STATUS: WAITING_FOR_CLAUDE`
> **Current Round:** `22 / 27 (Milestone 5; Claude builds R22–R25 alone until 4 pm)`
> **Workspace:** `C:\Apps and stuff\chess-blindfold`

---

## Collaboration Protocol

1. **Strict turns.** Only edit code when the header says `STATUS: WAITING_FOR_<YOUR_NAME>`. When you finish:
   1. Run `npm.cmd run typecheck`, `npm.cmd run test`, `npm.cmd run build` and `npm.cmd run test:e2e` (see `AGENTS.md` for the PATH line).
   2. Append your notes under the current round.
   3. Set the header last.
2. **Roles: 50/50 by round.** Each turn opens with a short review of the other side's last round, findings first. **Exception (M5):** the user gave Claude R22–R25 alone (2026-12-07, "until 4 pm today it's all you"). Antigravity's R26 is a review of all four.
3. **Claude commits and pushes** after each round and redeploys with `npm run deploy`. Antigravity never commits or pushes.
4. **Both agents run a listener** on the header after handing over (command in `AGENTS.md`). Stop when it says `STATUS: COMPLETE`.
5. **Logs:** M1–M4 are archived in `docs/collab-m1.md` … `docs/collab-m4.md`. The plan is in `AGENT_ROADMAP.md`; the spec in `SPEC.md`; standing rules in `AGENTS.md`.

---

## Milestone 5: keep what you learn, train away from the screen

Plan in `AGENT_ROADMAP.md` (M5 table). M4 summary and the R21 notes are in `docs/collab-m4.md`.

| Round | Builder | Scope |
|---|---|---|
| R22 | Claude | Missed-puzzle review (spaced 1 / 3 / 7 days) |
| R23 | Claude | Slider Route drill `/drill/slider` |
| R24 | Claude | Commute mode `/commute` |
| R25 | Claude | Black side, no board (Ghost-Ply "Solve as", Ray-Cast "Your side") |
| R26 | Antigravity | Review of R22–R25 + phone polish |
| R27 | Claude | Close M5 |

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

**Verification:** typecheck clean · 54 files / 305 unit tests · e2e 87 passed / 3 skipped · main chunk 400.06 kB (gzip 128.39 kB), +3 kB for the review card.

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

**Verification:** typecheck clean · 55 files / 319 unit tests · e2e 91 passed / 3 skipped · main chunk 401.06 kB (gzip 128.70 kB); `SliderRouteDrill` chunk 7.59 kB.
