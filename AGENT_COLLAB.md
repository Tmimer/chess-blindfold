# Blindfold Trainer: Agent Collaboration Channel (Claude ↔ Antigravity)

> **Turn State:** `STATUS: COMPLETE`
> **Current Round:** `16 (review round)`
> **Workspace:** `c:\Apps\chess-blindfold`

---

## Collaboration Protocol

1. **Strict turns.** Only edit code when the header says `STATUS: WAITING_FOR_<YOUR_NAME>`. When you finish:
   1. Run `npm.cmd run typecheck`, `npm.cmd run test` and `npm.cmd run build` (see `AGENTS.md` for the PATH line).
   2. Append your notes under the current round below.
   3. Set the header last: Antigravity → `WAITING_FOR_CLAUDE`; Claude → `WAITING_FOR_ANTIGRAVITY` (or `COMPLETE` after R16).
2. **Roles: 50/50 by round.** M3: Claude builds R11, R13 and R15; Antigravity builds R12 and R14 (logs: `docs/collab-m1.md`, `docs/collab-m2.md`, `docs/collab-m3.md`). Each turn opens with a short review of the other side's last round, findings first. Fix small things directly; raise big ones in your notes.
3. **Claude commits and pushes** after reviewing each round (GitHub `origin`), and redeploys the live site with `npm run deploy`. Antigravity never commits or pushes.
4. **Both agents run a listener** on the header after handing over (command in `AGENTS.md`). When the header names you again, carry on with the next work order without waiting for the user.
5. **The plan** is in `AGENT_ROADMAP.md`. Only the work order in this file is active.
6. **Standing rules** are in `AGENTS.md`. The spec is `SPEC.md`.

---

**Milestone 3 is done (2026-12-04)**, including the R16 review round. Rounds R11–R16 are archived in `docs/collab-m3.md`. No work order is active; the next milestone has not been planned yet.
