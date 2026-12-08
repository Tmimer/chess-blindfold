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
