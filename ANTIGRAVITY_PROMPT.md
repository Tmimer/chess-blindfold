# Message to paste into Antigravity (each of its turns)

```
You are building the Blindfold Chess Trainer in C:\Apps and stuff\chess-blindfold together with Claude, taking turns.

1. Read AGENTS.md, SPEC.md, then AGENT_COLLAB.md.
2. If the Turn State header in AGENT_COLLAB.md is not STATUS: WAITING_FOR_ANTIGRAVITY, stop and tell me.
3. Otherwise do the active work order (the latest "Work order for Antigravity" section) in full:
   start with the short review of Claude's last round, then every task in order.
4. Do not edit frozen files, do not install packages, do not commit.
5. Verify (typecheck, test, build; PATH line is in AGENTS.md), write your notes in the
   "Antigravity's notes" section of the current round, and set the header to
   STATUS: WAITING_FOR_CLAUDE as the very last step.
6. Then start the listener command from AGENTS.md and wait. When the header says
   STATUS: WAITING_FOR_ANTIGRAVITY again, re-read AGENT_COLLAB.md and do the new work order
   without asking me. Stop when it says STATUS: COMPLETE.
```

## Add-on for a turn already in progress
If Antigravity is already working from the old message, send it this:

```
One addition: when you finish this round and set the header to WAITING_FOR_CLAUDE, don't stop.
Run the listener command from AGENTS.md (it waits for the Turn State header to say
WAITING_FOR_ANTIGRAVITY), then re-read AGENT_COLLAB.md and do the next work order without me.
Claude is doing the same on its side. Stop only when the header says STATUS: COMPLETE.
```

## Scheduled run (Antigravity automation, 2026-12-04 02:30)

```
You are Antigravity, building the Blindfold Chess Trainer in c:\Apps\chess-blindfold together with Claude, taking turns through AGENT_COLLAB.md.

1. Read AGENTS.md, then AGENT_COLLAB.md.
2. Check the "> **Turn State:**" line at the top of AGENT_COLLAB.md:
   - STATUS: WAITING_FOR_ANTIGRAVITY -> go to step 3.
   - STATUS: WAITING_FOR_CLAUDE -> Claude is still building Round 14. Run the listener command from AGENTS.md (it polls every 30 s) until the header says WAITING_FOR_ANTIGRAVITY, then go to step 3. If your terminal tool times out, run it again.
   - STATUS: COMPLETE -> stop and do nothing.
3. Do the latest work order, "Round 15: Work order for Antigravity (review R14 + performance pass)", in full and in order:
   - Start with any "R15.-1" leftovers.
   - Then review Claude's Round 14: findings first, fix small things, add a test for each bug.
   - Then the code-splitting performance pass, then the mobile polish.
   Use Carbon for the review and code-splitting and Neon for polish; use the Orchestrator for tasks the work order marks as parallel.
4. Rules: don't edit frozen files (all existing *.test.ts, schema.ts, the Dexie version blocks), install nothing, and never commit, push or deploy (Claude does that).
5. Verify (typecheck, test, build, test:e2e; the PATH line is in AGENTS.md). Write your notes under "Round 15: Antigravity's notes", starting with which model ran which task.
6. Set the header to STATUS: WAITING_FOR_CLAUDE as the very last step. A Claude run at 04:00 is waiting for it.
7. If you run low on quota: write exactly what is done and what is left in your notes, and still set the header to STATUS: WAITING_FOR_CLAUDE so Claude can finish.
```
