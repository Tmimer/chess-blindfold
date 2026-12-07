# Blindfold Trainer: Agent Collaboration Channel (Claude ↔ Antigravity)

> **Turn State:** `STATUS: COMPLETE`
> **Current Round:** `35 / 35 (Milestone 5 closed; M6 waits for the user)`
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

### Next
M6 has two proposals left (`AGENT_ROADMAP.md`). Both wait on the user:
1. **Real-data tuning** needs about two weeks of reps.
2. **Relative Square in the Daily Warmup** needs the user's OK.

**The header is `STATUS: COMPLETE`**, so both listeners stop.
