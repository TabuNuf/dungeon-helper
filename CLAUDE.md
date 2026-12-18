# Dungeon Helper

A local web app for running an atmospheric weather-and-time display during tabletop RPG sessions. See `help.html` for what it does and how to run it, and `Specification/README.md` for the design this project is being built toward, an event-driven module system (`GameModule` on the server, `UIModule` on the client) so features like food, encounters, sound, and the visual/seasonal display can be added or torn out one at a time without touching the rest of the app.

Stack: web app with an optional Electron desktop shell, in plain Node.js (no npm runtime dependencies) and vanilla browser JavaScript.

## Read before any work

A turn costs more than a file: every tool call re-sends the whole conversation. Send independent calls in one message, read a source file under about 30 KB whole and once, read large documents by section, and keep one task or batch per session; builds go to the `batch-builder` agent. A hook refuses a whole read over 40 KB. Details in `Specification/Standard/Core/02-Working.md`, Session cost.

- `Specification/README.md`: what we build now, and the index of the spec files. Source of truth.
- `Specification/ARCHITECTURE.md`: module rules, folder structure, class diagram, the boundaries.
- The work queue: epics and tasks in Doit's `board.db`, shown on the board and read only through the CLI (`doit epics dungeon-helper`, `doit epic show dungeon-helper <EPIC-nnn> [--section <name>]`). Process in `Specification/Standard/Core/01-Tasks.md`.
- `Specification/Standard/Core/04-Epics.md`: how an epic and its tasks are written. Read before planning an epic or adding a task.
- Epics and tasks only through the board's CLI: `node ~/Repos/doit/bin/doit.js help` (project id `dungeon-helper`). An epic is written with `doit epic add`, `doit epic write` (text from standard input, one `--section` or the whole) and `doit epic append`; there are no epic or task files. Never open `board.db` or read archived tasks unless Tabu asks (`Core/01-Tasks.md`, The board).
- Parked epics (`doit epics` lists them as Parked): not scheduled. Never plan or build from one until Tabu asks.
- `Specification/Standard/Core/03-Design.md`: how code is shaped: objects, modules, low coupling, which patterns to use and when. Read before adding a class.
- `Specification/Standard/Core/02-Working.md`: commits, versions, test categories, Claude setup.
- `Specification/ProjectStandards.md`: this project's own rules, where they add to the standard or replace a rule of it. It wins over `Specification/Standard/`. `Specification/Standard/Deviations.md` lists the standard's rules this project sets aside.

## Workflow

A hook lists the open work at session start (the active epic, worktrees, unmerged epic branches, uncommitted files on main). Starting anything beside work that is not this session's own needs Tabu's yes first, once per session (`Specification/Standard/Core/01-Tasks.md`, Parallel work). A session on an epic first names its chat `EPIC-<nnn>: <fewer than 7 plain words>`, never the number alone (Running an epic).

1. Design input: update the spec files in `Specification/` (see "Keep the spec and the code in sync" below).
2. Plan: an epic that opens with `In short:` and `Why it exists:`, its numbered items under `## Findings`, and small tasks, written by Opus 5.5 at high effort. Each task has a short title, a "done when", and its spec in the description: for a Claude task the six labelled sections (Goal, Decided, Files, Design, Leave alone, Check) and its agent, model and effort in the task's fields (`doit add ... --description --done-when --agent --model --effort`); for a task of Tabu's the three-line story and numbered steps. What must be seen running is one last task for Tabu, "Check in play", which the last build task blocks. A Test plan in batches of 3 to 5 (`Specification/Standard/Core/04-Epics.md`). When it goes `Active` (`doit epic status dungeon-helper <EPIC-nnn> Active`), first `python3 <central>/Tools/sync_standard.py update Specification/Standard` on main (`<central>` from `Specification/Standard/Subscription.txt`) and commit any pull as `Standard: pull <short commit>`; then build it on main in the main checkout, with no branch or worktree. One epic is active at a time. A second runs beside it only on Tabu's yes, in a worktree made as the App section below says, with a Touches list that overlaps the first's in nothing (`Specification/Standard/Core/01-Tasks.md`, Branches; `Core/04-Epics.md`, Epics).
3. Before coding a task: update the class diagram, check it against `Core/03-Design.md` and the boundaries in `ARCHITECTURE.md`.
4. One task at a time: tests pass, committed as `T-<epic>.<n>: <summary>` on main (on the epic's branch when it runs in a worktree). Never `git push` unless Tabu asks for that push; fetch and `git pull --ff-only` are fine. End a turn that left unpushed commits with the branches and the push commands.
5. Tests by category (`Specification/Standard/Core/02-Working.md`, Tests): Development at each batch's end, under 2 minutes, without starting the game or app; Audit at an epic's close; every category in the release. No test or play run over 15 minutes. More only in an away run the designer starts.
6. Close a task: `doit set dungeon-helper/T-<nnn>.<n> state=done`, note deviations. Close the epic (`Specification/Standard/Core/01-Tasks.md`, Closing an epic): the Audit tests, the architecture audit, fix-now findings fixed, then `doit epic close` once Tabu has done the Check in play task. An epic in a worktree merges main in first and ends with a `--no-ff` merge to main from the main checkout. Tabu pushes main.
7. Project rules: before an epic is `Done`, write any rule it taught into `Specification/ProjectStandards.md` with a line in its Changelog, and fill the epic's "For the standard" section with it, or "nothing". Never edit `Specification/Standard/`.

## The standard is read-only here

`Specification/Standard/` is a copy of the ClaudeStandards repo. Never edit its files, except `Deviations.md`, which is this project's own. A rule this project learns goes in `Specification/ProjectStandards.md`, with its reason on the next line: at epic close, when a mistake costs time a second time, when a review ends, and after a framework or package upgrade. A standard rule this project will not follow goes in `Deviations.md`, with its reason. A rule another project would need too is named to Tabu. The standard itself changes only in ClaudeStandards, where Tabu decides what goes in. Rules in `Specification/Standard/README.md`, Keeping it current.

## Design rules

- Object-oriented, in modules with one job each. A feature is a module; removing it removes the module and one line in the composition root.
- One composition root creates every module and passes in its dependencies. No singletons (`static Instance`), no service locator.
- Dependencies go one way, in the order written in `ARCHITECTURE.md`. The rules know nothing of the engine, framework, interface or storage.
- Modules at the same level never reference each other; they talk through events that carry facts.
- A class past about 300 lines or with two reasons to change is split first.
- Comments state intent, one or two lines.

## `help.html` is the documentation

There is deliberately no `README.md` in this project: it was deleted so the same instructions don't have to be written twice and drift apart. `help.html` at the repo root is the single user-facing manual — a standalone file with three tabs (Getting started, The app, The backlog), no JavaScript and no external assets, opened by double-clicking it.

Anything a person needs in order to run or use this app belongs there and nowhere else. When a change alters what someone would *do* — a new or renamed tile, a control that behaves differently, a changed URL or start command, a new setup step, a fresh failure mode worth a troubleshooting row — update `help.html` in the same change, the same way `Specification/` is kept in sync. Match the surrounding voice: plain sentences, no marketing, and describe only what the code actually does.

Internal design detail still belongs in `Specification/`, not here. The split is audience, not subject: `help.html` is for someone using the app, `Specification/` is for someone building it. If you're about to write installation or usage instructions into a new markdown file, put them in `help.html` instead.

## Keep the spec and the code in sync

Before making a change that alters a module's behavior, its data shape, or a contract between modules (what it reads from another module, what events it emits or listens for, what it sends over the wire), update the corresponding file in `Specification/` as part of that same change, not as a follow-up. `Specification/README.md` indexes which file covers what.

This does not apply to purely mechanical changes that don't change documented behavior: typo fixes, CSS value tweaks, dependency bumps, a one-line bug fix that makes the code match what the spec already says. Don't hold those up for a spec edit.

If the code and the spec disagree on something that isn't a documented open question, that's a bug in one of them. Flag the mismatch rather than silently trusting either side, and fix the one that's wrong before building on top of it.

`Specification/open-questions.md` tracks everything still undecided. If a change resolves one of those questions, move the answer into the relevant spec file and update or remove the entry there.

## The backlog is on the Doit board

Since 2026-12-18 the backlog lives on the Doit board (project id `dungeon-helper`), not in `todos/`. `DEPLOYMENT-TODO.md` stays separate: it is the path to hosting this online. `todos/open/` and `todos/order.json` are frozen copies of what was moved: never add to them or read them for work. T-002.20 retires them and the `/gm/todos.html` page.

- Bugs go to the rolling bug epic `EPIC-001` with `doit add dungeon-helper EPIC-001 "<title>" --type bug --description "<symptoms, files, root cause if known>"`. Anything else the user describes goes into the epic it belongs to, or to the end of `EPIC-002` when none fits. Don't start fixing it right away unless asked to.
- `EPIC-002` (Parked) holds the old todos in their old priority order. It is split into real epics before anything is built from it.
- When the user says something like "let's move on to the next issue", take the first open task of the Active epic (`doit list --project dungeon-helper --state open`) and read only it (`doit show dungeon-helper/T-<id>`). Before implementing anything, give a short summary of what the task asks for, then check whether it should still be solved as written, skipped, discarded, interviewed (for anything big or ambiguous, see the interview skill), or done later, and wait for that direction before starting work. Also rename the current chat session's title to that task's description in 5 words or fewer (`set_session_title` with `session_id: "self"`).

### Never scan todos/archive/

`todos/archive/` holds tasks finished before the move to Doit, and it exists to stay out of context. Don't list it, grep it, glob it, or read files from it as part of ordinary work — not to find the next task, not to check whether something was already fixed, not for background. Read a file in there only when the user names it or explicitly asks you to look something up in the archive. Any tool call whose pattern would sweep `todos/` must exclude `archive/`.

### Shell commands vs. the file-editing tools

Use the shell for file operations that have no editing tool, and for changes that don't require reading the file first:

- Moving, renaming, copying, deleting: `mv`, `cp`, `rm`, `mkdir -p`. Never emulate a move by reading a file and writing a copy of it. Prefer `git mv` for tracked files, so the rename shows up as a rename in the diff.
- Appending to the end of a plain-text file with `>>`, which needs no read at all. This does *not* apply to JSON: adding an entry to an array in a JSON file changes its structure, so use a file edit, or `jq`/`python3` writing to a scratch file that you then `mv` into place. A brand-new file is just a new file: write it directly, no read of anything else needed.
- Running the same mechanical substitution across many files at once. Any such sweep must still exclude `todos/archive/`.
- Reading part of a large file: `sed -n '100,140p' path/to/file`.

Use the normal file-editing tools for everything else, and in particular for any targeted change inside an existing file. They cost fewer tokens (only the changed snippet is sent, not the whole file), they fail loudly instead of silently, and they render as a diff the user can review.

Avoid these failure modes whichever route you take:

- **A substitution that silently matches nothing, or matches more than intended.** `sed` exits 0 either way. If you use it, verify afterwards — `grep` for the new text, or `diff` against the original — and never report a change as made without confirming it landed.
- **Retyping a whole file to change a few lines.** It costs more than an edit, and it silently discards anything that changed in the file since it was last read. Re-read a file before rewriting it wholesale.
- **`>` against a file you care about.** It truncates before the command runs, so a command that fails halfway leaves an empty file. Write to a path under the scratchpad directory first, `diff` it against the original, then `mv` it into place.
- **Unquoted heredocs** (`<<EOF`): the shell expands `$vars` and backticks inside the body, which mangles any content that looks like shell. Use `<<'EOF'` so the body lands literally.
- **Unquoted paths.** This repo lives under a directory whose name contains spaces, so quote paths in every command.

## App

- Build: none; plain Node with no bundler (`npm run dist:mac` / `dist:win` package the Electron app). Test by category: Development `npm test`, Audit `npm test` plus `Specification/smoke-checklist.md` by hand, Performance: none yet.
- Run locally: `npm start`, at `http://localhost:3000` (GM page `/gm/`, players' display `/display/`). `PORT` and `WT_DATA_DIR` override the port and the data folder.
- Modules live in `modules/<module>/` on the server, with their client halves in `public/gm/modules/` and `public/display/modules/`; each has one public entry file and other modules import only that. The composition root is `server.js` (`engine.registerModule(...)`). No exported mutable state: clients, stores and caches are created in the root and passed in. Details in `Specification/Standard/App/README.md`, How the design rules apply.
- Epics are built on main. A worktree only for a second epic beside it, after Tabu's yes, and never two: `git worktree add ../weather-time-app-wt/<nnn>-<short-name> -b epic/<nnn>-<short-name>` until the project has its own tool (`Specification/Standard/Core/01-Tasks.md`, Branches and Parallel work).
- `Specification/Standard/App/README.md` lists what this stack has not decided yet; a decision made here goes in `Specification/ProjectStandards.md`.
