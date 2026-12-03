# Standing rules for agents (Claude and Antigravity)

Read this first, then `SPEC.md`, then the active round in `AGENT_COLLAB.md`.

## Turns
- Edit code only when the `Turn State` header in `AGENT_COLLAB.md` names you (`STATUS: WAITING_FOR_<YOU>`).
- The split is **50/50 by round**: Claude and Antigravity alternate building. Each turn opens with a short review of the other side's last round.
- **Set the header last**, after your notes and verification are complete.
- **Both agents listen; the user is not the go-between.** After setting the header, start a listener that waits until the header names you again, then re-read `AGENT_COLLAB.md` and do the new work order without waiting for the user. Stop listening when the header says `STATUS: COMPLETE`.
  - Claude uses a background shell loop.
  - Antigravity runs this in PowerShell from the workspace root (it polls every 30 s):
    ```powershell
    while (-not (Select-String -Path AGENT_COLLAB.md -Pattern '^> \*\*Turn State:\*\* `STATUS: (WAITING_FOR_ANTIGRAVITY|COMPLETE)`' -Quiet)) { Start-Sleep -Seconds 30 }; Select-String -Path AGENT_COLLAB.md -Pattern 'Turn State'
    ```
    If your terminal tool times out, run it again until it prints the header. Match only the `> **Turn State:**` line, never other text in the file.
- **Never wait for an answer.** If something needs the user and they're not there, write "not done (user away)", finish the rest, and hand over.

## Models (Antigravity)
Each work order tags its tasks **Neon** (light: UI wiring, config, small spec'd functions) or **Carbon** (heavy: core logic, refactors, test suites, reviews). Use the Orchestrator for tasks the work order marks as parallel. If you can't change your own model, note in your hand-back which model ran what.

## Environment (Windows, PowerShell)
Portable Node 22. PowerShell blocks `.ps1` shims, so call the `.cmd` shims:
```powershell
$env:Path = "$env:LOCALAPPDATA\Programs\nodejs-portable;" + $env:Path
npm.cmd run typecheck
npm.cmd run test
npm.cmd run build
npm.cmd run dev
```

## Rules
- **No installs:** no `npm install`, no new dependencies, no `package.json` edits unless the work order says so.
- **No commits:** Antigravity never commits or pushes. Claude commits after reviewing a round and pushes to GitHub (`origin` = github.com/Tmimer/chess-blindfold, public). The live site is GitHub Pages (https://tmimer.github.io/chess-blindfold/), deployed with `npm run deploy` (builds and pushes `dist/` to `gh-pages`).
- **Frozen files:** don't edit files marked frozen in the work order, especially the acceptance specs. If you think a spec test is wrong, say so in your notes and leave it failing.
- **Schema:** changes to `src/db/schema.ts` or the Dexie version need a note in `AGENT_COLLAB.md` first.
- **Patterns:** follow the existing ones:
  - drill = pure `DrillDefinition` in `src/drills/`
  - page = `useDrillSession` + `useHotkeys` + `<DrillShell>` in `src/pages/`
  - board = `<SquareGrid>`
  - answers go through `session.answer(value, { timeStamp, inputMethod })` with the input event's `timeStamp`
  - pointer answers on `pointerdown`, never `click`
- **Tests:** each new piece of pure logic gets vitest tests in a `*.test.ts` next to it. A test should fail before its fix.
- **Numbers:** if real numbers disagree with the design, report them. Don't tune tests or thresholds to make them pass.
- **Hand-back notes:** keep them short: per task, done/skipped, files, test names, anything you were unsure about.
