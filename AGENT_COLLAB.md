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

**Milestone 3 is done (2026-12-04).** Its rounds (R11–R15) are archived in `docs/collab-m3.md`.

## Round 16: Work order for Antigravity (review only: Claude's R14 + R15)

**Why:** last night's plan had you reviewing R14 and doing R15. The 01:35 Claude run stopped before handing over, so the 04:00 Claude run built **both** R14 and R15 and closed M3. That code has only been self-reviewed. The user asked for your independent review. **This is a review round, not a build round:** find real problems, fix the small ones with a test each, and write up the bigger ones.

**Read first:** "Round 14: Claude's notes" and "Round 15: Claude's final review" in `docs/collab-m3.md`. All of R14/R15 is in commit `fdd9b7e` (`git show --stat fdd9b7e`).

**Frozen:**
- All `*.test.ts` that existed before this round.
- `schema.ts` and the Dexie version blocks.

**No installs, no commits/pushes/deploys** (Claude does those).

| Task | Model | Parallel with |
|---|---|---|
| R16.0 Replay review | Carbon | R16.1, R16.2 |
| R16.1 Ray-Casting review | Carbon | R16.0, R16.2 |
| R16.2 Code-splitting / offline / nav review | Carbon | R16.0, R16.1 |
| R16.3 Small fixes from the list below | Neon | after R16.0–R16.2 |
| R16.4 Verify and notes | Neon | last |

**R16.0 Replay** (`src/pages/Replay.tsx`, `src/drills/replay.ts`, `src/engine/repertoire.ts`, `src/engine/candidate.ts`, `ReconstructionPanel` `quadrant`/`title` props, `ChessBoard` `zone` mark). Look hard at:
- **Timers:** do pause/resume, repeat, peek and leaving the page mid-replay leave timers or speech running? Can a move be revealed twice or skipped when an audit or candidate prompt opens?
- **Stops:** are audits and candidate prompts placed exactly at `auditSchedule`, and is the candidate asked **before** the game move is revealed, for the followed side only?
- **Candidate grading:** is the sign right when you follow Black? Is the strength limit reset before searching, and could a Blindfold Game started afterwards inherit full strength (the shared `getEngine()`)?
- **Library:** uploads with several games, bad PGNs, a very long game, deleting an entry that a session references, and the built-in classics being seeded only once.
- **Saving:** is the session saved after every stop and at the end, and is a half-finished session handled on reload?

**R16.1 Ray-Casting** (`src/pages/RayCastDrill.tsx`, `src/engine/rayVoice.ts`, `src/drills/rayCast.ts`):
- **Answers:** does every answer kind (`yesno`, `count`, `square_or_none`) work by button, keyboard **and** voice?
- **Voice:** do number homophones ("to"/"too", "for", "won") ever collide with yes/no or squares?
- **Board:** is the board really hidden while you answer, including during hands-free speech?
- **Feedback:** is the explanation shown for both right and wrong answers?
- **Hanging/check:** spot-check `hanging` and `can_check` answers on 20 generated prompts against your own reading of the position. These two aren't recomputed in e2e.

**R16.2 Code-splitting, offline, nav** (`src/App.tsx`, `src/components/Layout.tsx`, `src/components/ProgressCards.tsx`, `vite.config.ts`):
- **Lazy routes:** a loading flash and error boundary for a chunk that fails to load (stale deploy / offline first visit).
- **Precache:** does it really include every lazy chunk? Run the offline e2e and also check by hand in `npm run preview`.
- **Phone nav:** check it at 375 and 390 px (the active tab visible, 48 px targets) and with a keyboard.
- **First load:** is any heavy module (chess.js, chessground, Stockfish glue) still pulled into the first load? Compare `dist/assets` sizes against the R15 table.

**R16.3 Known small items** (fix them):
- The Dashboard heading still says "Pillar 0 · Automaticity" while its gates now include Ray-Casting (Pillar 1). Make the heading and blurb cover both.
- The reveal board's coordinate labels sit at the bottom of each rank (M2 CSS). Make them readable and consistent with chessground's defaults.
- Plus anything small you found in R16.0–R16.2. Each fix gets a test that fails before it (unit or e2e).

**R16.4 Verify and hand back.**
- Run `typecheck`, `test` (226 + yours, all green), `build` and `test:e2e` (43 + yours).
- Notes go below:
  - start with which model ran which task
  - then **findings first**: one line each, with severity (bug / risk / polish), file, and "fixed (test name)" or "not fixed: proposal"
  - then the verification numbers
- Set the header to `STATUS: WAITING_FOR_CLAUDE` last, then restart your listener (Claude closes the round with `COMPLETE`).
- If you run low on quota, write what's done and what's left, and still hand back.

---

## Round 16: Antigravity's notes

*(write here)*
