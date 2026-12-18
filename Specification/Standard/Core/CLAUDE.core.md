# <Project name>

<One line: what it is, and its stack.>

## Read before any work

A turn costs more than a file: every tool call re-sends the whole conversation. Send independent calls in one message, read a source file under about 30 KB whole and once, read large documents by section, and keep one task or batch per session; builds go to the `batch-builder` agent. A hook refuses a whole read over 40 KB. Details in `<Docs>/Standard/Core/02-Working.md`, Session cost.

- `<Docs>/Design/<Design>.md`: what we build now. Source of truth.
- `<Docs>/Architecture.md`: module rules, folder structure, class diagram, the boundaries.
- The work queue: epics and tasks in Doit's `board.db`, shown on the board and read only through the CLI (`doit epics <doit-id>`, `doit epic show <doit-id> <EPIC-nnn> [--section <name>]`). Process in `<Docs>/Standard/Core/01-Tasks.md`.
- `<Docs>/Standard/Core/04-Epics.md`: how an epic and its tasks are written. Read before planning an epic or adding a task.
- Epics and tasks only through the board's CLI: `node <doit>/bin/doit.js help` (project id `<doit-id>`). An epic is written with `doit epic add`, `doit epic write` (text from standard input, one `--section` or the whole) and `doit epic append`; there are no epic or task files. Never open `board.db` or read archived tasks unless <Designer> asks (`Core/01-Tasks.md`, The board).
- Parked epics (`doit epics` lists them as Parked): not scheduled. Never plan or build from one until <Designer> asks.
- `<Docs>/Standard/Core/03-Design.md`: how code is shaped: objects, modules, low coupling, which patterns to use and when. Read before adding a class.
- `<Docs>/Standard/Core/02-Working.md`: commits, versions, test categories, Claude setup.
- `<Docs>/ProjectStandards.md`: this project's own rules, where they add to the standard or replace a rule of it. It wins over `<Docs>/Standard/`. `<Docs>/Standard/Deviations.md` lists the standard's rules this project sets aside.

## Workflow

A hook lists the open work at session start (the active epic, worktrees, unmerged epic branches, uncommitted files on main). Starting anything beside work that is not this session's own needs <Designer>'s yes first, once per session (`<Docs>/Standard/Core/01-Tasks.md`, Parallel work). A session on an epic first names its chat `EPIC-<nnn>: <fewer than 7 plain words>`, never the number alone (Running an epic).

1. Design input: update the design doc and its Changelog.
2. Plan: an epic that opens with `In short:` and `Why it exists:`, its numbered items under `## Findings`, and small tasks, written by Opus 5.5 at high effort. Each task has a short title, a "done when", and its spec in the description: for a Claude task the six labelled sections (Goal, Decided, Files, Design, Leave alone, Check) and its agent, model and effort in the task's fields (`doit add ... --description --done-when --agent --model --effort`); for a task of <Designer>'s the three-line story and numbered steps. What must be seen running is one last task for <Designer>, "Check in play", which the last build task blocks. A Test plan in batches of 3 to 5 (`<Docs>/Standard/Core/04-Epics.md`). When it goes `Active` (`doit epic status <doit-id> <EPIC-nnn> Active`), first `python3 <central>/Tools/sync_standard.py update <Docs>/Standard` on main (`<central>` from `<Docs>/Standard/Subscription.txt`) and commit any pull as `Standard: pull <short commit>`; then build it on main in the main checkout, with no branch or worktree. One epic is active at a time. A second runs beside it only on <Designer>'s yes, in a worktree made by the stack's tool below, with a Touches list that overlaps the first's in nothing (`<Docs>/Standard/Core/01-Tasks.md`, Branches; `Core/04-Epics.md`, Epics).
3. Before coding a task: update the class diagram, check it against `Core/03-Design.md` and the boundaries in `Architecture.md`.
4. One task at a time: builds with zero errors, committed as `T-<epic>.<n>: <summary>` on main (on the epic's branch when it runs in a worktree). Never `git push` unless <Designer> asks for that push; fetch and `git pull --ff-only` are fine. End a turn that left unpushed commits with the branches and the push commands.
5. Tests by category (`<Docs>/Standard/Core/02-Working.md`, Tests): Development at each batch's end, under 2 minutes, without starting the game or app; Audit at an epic's close; every category in the release. No test or play run over 15 minutes. More only in an away run the designer starts.
6. Close a task: `doit set <doit-id>/T-<nnn>.<n> state=done`, note deviations. Close the epic (`<Docs>/Standard/Core/01-Tasks.md`, Closing an epic): the Audit tests, the architecture audit, fix-now findings fixed, then `doit epic close` once <Designer> has done the Check in play task. An epic in a worktree merges main in first and ends with a `--no-ff` merge to main from the main checkout. <Designer> pushes main.
7. Project rules: before an epic is `Done`, write any rule it taught into `<Docs>/ProjectStandards.md` with a line in its Changelog, and fill the epic's "For the standard" section with it, or "nothing". Never edit `<Docs>/Standard/`.

## The standard is read-only here

`<Docs>/Standard/` is a copy of the ClaudeStandards repo. Never edit its files, except `Deviations.md`, which is this project's own. A rule this project learns goes in `<Docs>/ProjectStandards.md`, with its reason on the next line: at epic close, when a mistake costs time a second time, when a review ends, and after a framework or package upgrade. A standard rule this project will not follow goes in `Deviations.md`, with its reason. A rule another project would need too is named to <Designer>. The standard itself changes only in ClaudeStandards, where <Designer> decides what goes in. Rules in `<Docs>/Standard/README.md`, Keeping it current.

## Design rules

- Object-oriented, in modules with one job each. A feature is a module; removing it removes the module and one line in the composition root.
- One composition root creates every module and passes in its dependencies. No singletons (`static Instance`), no service locator.
- Dependencies go one way, in the order written in `Architecture.md`. The rules know nothing of the engine, framework, interface or storage.
- Modules at the same level never reference each other; they talk through events that carry facts.
- A class past about 300 lines or with two reasons to change is split first.
- Comments state intent, one or two lines.
