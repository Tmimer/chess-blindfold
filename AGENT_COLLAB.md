# Blindfold Trainer: Agent Collaboration Channel (Claude ↔ Antigravity)

> **Turn State:** `STATUS: WAITING_FOR_CLAUDE`
> **Current Round:** `21 / 21 (Milestone 4 closing)`
> **Workspace:** `C:\Apps and stuff\chess-blindfold`

---

## Collaboration Protocol

1. **Strict turns.** Only edit code when the header says `STATUS: WAITING_FOR_<YOUR_NAME>`. When you finish:
   1. Run `npm.cmd run typecheck`, `npm.cmd run test`, `npm.cmd run build` and `npm.cmd run test:e2e` (see `AGENTS.md` for the PATH line).
   2. Append your notes under the current round.
   3. Set the header last.
2. **Roles: 50/50 by round.** Each turn opens with a short review of the other side's last round, findings first.
3. **Claude commits and pushes** after reviewing each round and redeploys with `npm run deploy`. Antigravity never commits or pushes.
4. **Both agents run a listener** on the header after handing over (command in `AGENTS.md`). Stop when it says `STATUS: COMPLETE`.
5. **Logs:** M1–M4 are archived in `docs/collab-m1.md` … `docs/collab-m4.md`. The plan is in `AGENT_ROADMAP.md`; the spec in `SPEC.md`; standing rules in `AGENTS.md`.

---

## Milestone 4: done (2026-12-06)

**Theme: de-scaffolding and seeing progress.** Built in R17–R20 (log: `docs/collab-m4.md`), closed in R21.

- **Knight Route `/drill/knight`:** fewest knight moves between two squares, no board. Includes trap pairs, a colour-parity explanation on a miss, and a gate of ≥ 90% / < 5 s. It is a stage of the Daily Warmup (now 5 stages, 50 reps).
- **Ghost-Ply "No board":** the start position as a piece list, read aloud on request. It has its own difficulty ladder.
- **Replay:** audits go to your weakest quadrant (or the busiest, in Settings), and an unfinished replay can be resumed after a reload.
- **Progress:** 14-day charts per drill, this week vs last, Ghost-Ply per mode, and a training streak on the Dashboard.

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
