# Message to paste into Antigravity (each of its turns)

```
You are building the Blindfold Chess Trainer in c:\Apps\chess-blindfold together with Claude, taking turns.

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
