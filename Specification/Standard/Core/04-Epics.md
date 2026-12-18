# How epics and tasks are written

What the planner writes before a build starts: the epic's text on the board, its tasks, and the Test plan. How the work then moves, from the first task to the close, is in `01-Tasks.md`.

## The planner

- Documents, epics and tasks are written by Opus 5.5 at high effort, and the planner alone sets each task's agent, model and effort. A planning session plans and describes; it never builds: no code, no assets, no commits of a task. That covers the design doc, `Architecture.md`, `Playtest.md`, a rule for `ProjectStandards.md` or the standard, an epic's text and every task description. A session on another model that needs a new task or a changed plan hands it to an Opus sub-agent at high effort or asks `<Designer>` for a planning session. A diagram or a generated doc updated inside a build task stays with that task's agent.
  Why: the plan is the one place where a wrong call costs every task after it, and the builders are only as good as the description they get. Opus replaced Fable as the planner on `<Designer>`'s decision, 2026-12-05; per token it costs half of Fable, and it still writes a tier above Sonnet, which builds most tasks.

## Epics

- Every epic lives in Doit's `board.db`, never in a file. `doit epic add <project> <name>` makes it with the next number, its header and its empty sections; its text is then read and written through the CLI (`01-Tasks.md`, The board). Numbers only go up.
  Why: as files, an epic's checklist tick and its task file drifted apart and every board change was a commit in the project; in the database an epic and its tasks change in one transaction.
- One epic is `Active` at a time, built on main. A second runs beside it only on `<Designer>`'s yes, in a worktree (`01-Tasks.md`, Branches and Parallel work), and never a third; the conformance epic counts as one, and an epic that waits only on its Check in play task does not (Check in play, below). An epic's tasks are worked top to bottom.
  Why: the docs merge as text, but a scene or asset that both epics change merges badly, and a designer can follow two queues of questions at most.
- A second epic's plan has a **Touches** list: the files it will change that merge badly as text, which the stack layer names (in Unity: scenes, prefabs, UXML and USS, config assets and asmdefs). An item that is also on the first epic's Touches list, or already changed by its task commits (`git log --format= --name-only --grep='^T-<first>\.'`), blocks the second epic until the first closes. Design docs, the class diagram and source code files are not on the list.
  Why: text merges mechanically and a scene conflict costs more than a few days' wait; the check is one git command at planning time.
- Generated docs (the structure map, class lists) are never merged by hand: after a merge that touched them, rebuild and commit them (`01-Tasks.md`, The flow, step 9).
  Why: two rebuilt copies of a generated file always conflict, and a hand merge of one is always wrong.
- An epic is written as a specification, in its header and its Findings (both below).

## The epic header

- Every epic opens, under its title, with two lines: `In short:`, the goal in one sentence, and `Why it exists:`, what was seen or asked for, when, and what replaces it.
  Why: a reader decides in the first lines whether to read on, and weeks later the designer no longer knows what prompted an epic. In Box Trainer EPIC-135 that context was spread over the Status line, a free paragraph and the first finding.
- After a blank line come the facts, one `Key: value` line each: Design, Order, Source, Related (Template, below).
  Why: the board shows `Key: value` lines as a grid of facts. As prose in the header they had to be read to be found.
- The status is not in the epic's text. The board keeps it apart as one word, `Parked`, `Planned`, `Active` or `Done`, set by `doit epic add --status`, `doit epic status <project> <EPIC-nnn> Planned|Active` and `doit epic close`; parking an epic or bringing one back is a move on the board's page. Dates and planning notes go under Notes.
  Why: `doit epic write` refuses a Status line, and a status holds no notes: in Box Trainer EPIC-135 the 17 words of planning notes after the status word were lost once it was set `Active`.
- Design is always written. Order, Source and Related are written only when they have something to say.
  Why: an empty fact is a row the reader scans for nothing.
- Order names the epic it follows as `after EPIC-<nnn>`.
  Why: the board lists a project's epics in build order and needs one form it can read.
- The key of the related line may say what ties the epics together (`Same playtest:`), or be plain `Related:`.
  Why: "related" alone does not say whether the other epics must be read.
- `In short:` takes the place of a `Goal:` line. A campaign epic keeps its `Goal:` brief line, which belongs to the marketing rules.
  Why: two lines saying the goal would drift apart.
- The header holds no free paragraph. Text that is not In short, Why it exists or a fact goes under Notes, and a planning note is a dated line there. The board keeps the close date.
  Why: a paragraph between the facts and the first section is a wall of text the reader must pass before the first finding.
- An epic merged into another or dissolved gets a `Moved to: EPIC-<nnn>` line among its facts and is closed with `doit epic close`, which sets it `Done`.
  Why: a sentence saying where its scope went would not fit a status of one word.

## Findings

- Every epic keeps its numbered items in one `## Findings` section above `## Tasks`: a playtest finding, a review finding, or a spec item of a feature epic (tagged `[design]`). No epic names its own section for them (`## Specification`).
  Why: without a place for the specification, each project named its own section, and the board can fold only a section it knows.
- Each finding opens with one line: its kind tag (`[design]` or `[bug]`), a short bold title under about 60 characters, and `Decided` or `Proposed`.
  Why: the board folds each finding to that line, so the designer scans sixteen lines and opens the two that matter. The title has to fit one row beside its number, tag and chip.
- Its detail follows in labelled lines, those that apply, in this order: Seen, Cause, Decided. Never one paragraph. A finding not decided yet ends with a `Proposed:` line in place of `Decided:`.

  ```markdown
  ## Findings

  1. `[design]` **<short title>** `Decided`
     - Seen: <what happened, and where>
     - Cause: <why, once it is known>
     - Decided: <what the game or app does when done>
  ```

  Why: what was seen, why it happened and what was decided are three questions. In one paragraph the decision sat at the end of up to 112 words. A nested list reads the same in every markdown viewer, and the board finds a label at the start of a line.
- Each item says what the game or app does when done. No quotes from sessions, no "X said".

## Tasks

- A task fits in one sitting and ends in one commit.
- Every task has a "done when" that can be checked: a test that passes, or something visible in the running game or app, which becomes a check in the epic's Check in play task for `<Designer>` (Check in play, below; `02-Working.md`, Tests). "Works" is not a check.
- A task's title is one short line, under about 90 characters, saying what changes. The spec (what was seen, the cause, the files, the source and its time in a recording) goes in its description: `doit add <project> <EPIC-nnn> "<title>" --description "<spec>" --done-when "<check>"`, or `doit set <project>/<T-id> description=...` later. The "done when" stays in its own field.
  Why: across twelve projects, the ones whose rules named no description packed the whole spec into the title (39 of 47 titles over 90 characters in one game, no descriptions at all), which made the board's rows and the commit subjects unreadable.
- A task that turns out bigger than planned is split on the board before work continues: its title, done when and description narrowed with `doit set`, the rest added with `doit add`.

## A task for the designer

- A task for `<Designer>` (owner human) has a description in separate markdown lines, never one paragraph: the user story on three lines, "What to do" as numbered steps, "Today" when it helps, then `Source:`.

  ```markdown
  As <who>,
  I want <what>,
  so that <why>.

  ### What to do
  1. <where to go>
  2. <what to decide or do>
  3. <what happens after>

  ### Today
  <how it works now>

  Source: <the finding, doc section or recording and its time>
  ```

  Why: a title and a check say when a task is done but not why it matters or where to start; a project whose board held only titles and checks left the designer unable to tell what a task asked of them. As one paragraph of 102 words, the two choices the designer had to make sat in the middle.
- A designer task is short enough to read in half a minute, and doable without opening another file. A fact it rests on (an id, a requirement) goes in the step that needs it. A deadline goes in the task's deadline field, never in the text.
  Why: the designer reads a task to learn where to start, and a fact kept apart from its step has to be matched to it by hand. The board sorts and warns on the deadline field only.
- The description is passed to `doit add --description` as one quoted argument with real line breaks. A task for Claude gets no story: it follows A task for Claude, below.
  Why: an agent needs the spec, and a story line only adds reading.

## A task for Claude

- A task for Claude (owner ai) names its agent, model and effort in the board's three fields, never in its description: `doit add <project> <EPIC-nnn> "<title>" --agent batch-builder --model "Sonnet 5.5" --effort medium`, or `doit set <project>/<T-id> agent=batch-builder model="Sonnet 5.5" effort=medium` later (an empty value clears one). `doit show` and `doit list --json` return them. The board refuses an effort that is not in the table below; agent and model are free text, written as in the model table.
  Why: as a `For:` line in the description the three could not be listed, filtered or checked, and every coordinator had to pick them out of prose.
- Both kinds of task use the same page on the board: the same fields in the same order. Only the description differs. On a task owned by `<Designer>` the page shows agent, model and effort greyed and keeps what is stored; the CLI's plain `show` leaves the three out, and `--json` carries them.
  Why: a task changes owner, and a page that changed shape with it would move every control.
- The model is the lowest row that will finish the task:

  | Model | Its tasks |
  |---|---|
  | Haiku 5.5 | Mechanical, and the exact change is known: a value, a text, a rename, listing the files that use something. |
  | Sonnet 5.5 (the `batch-builder` agent) | Fully specified: the files, the cause or the design, and the check are known. The usual epic task. |
  | Opus 5.5 | Needs judgement while building: a bug whose cause is unknown, a change across a module boundary, a refactor, a close audit, coordinating an epic's build. Also all writing: documents, epics and tasks (The planner). A task a lower model failed comes back to the planner to be rewritten or split before it is built again. |
  | Fable 5.2 | Never set by the planner. Only when `<Designer>` asks for it. |

  Why: Anthropic's guides say a cheaper model does well on a well-specified task and badly on an open one, and per token Fable costs twice Opus, which costs twice Sonnet (2026-11 list prices). A named model lets a coordinator hand the task on unchanged and shows the designer what each task costs before it starts.
- The effort is the lowest level whose description fits the task. It is set per task, never left to the model's default:

  | Effort | The task | Typical |
  |---|---|---|
  | low | One known edit in one or two files, and the check is a command that says pass or fail. Nothing to decide. | Haiku tasks; a Sonnet task that changes text, a number or a name. |
  | medium | The scope is clear and takes several steps: a few files in one module, tests to write, a check to run. The usual level. | Sonnet build tasks; an Opus task inside one module. |
  | high | Something must be found out or weighed: an unknown cause, edge cases, a module boundary, a save format, an audit, an unattended run over several tasks. All writing by the planner. | Opus tasks, planning included. Sonnet only for a long, fully specified task. |
  | xhigh | The same task already failed at high, or it is the hardest kind of long unattended work. Named in the task with the reason. | Rare. |
  | max | Never set by the planner. Only when `<Designer>` asks for it. | |

  Why: effort decides how much the model thinks and how many tool calls it makes, so it is most of a task's cost after the model. Anthropic's guides put most of the gain at or below high (Opus 5.5 at medium beats the model before it at high; Sonnet 5.5 is meant to run at medium for agentic coding) and call the gains above high uneven. The default differs per model (Opus and Haiku medium, Sonnet and Fable high), so an unset effort means a different thing on each. At low and medium the cheaper models skip checks more often, which is why their descriptions end with the check (below).
- Every Claude task description is six labelled sections in this order, each label a `###` heading:

  | Label | Holds |
  |---|---|
  | Goal | The goal in one sentence with its why |
  | Decided | The facts the agent cannot find in the repo: the decisions and their numbers, as a list |
  | Files | The files, classes or methods it touches, one per line, a new file marked "new" |
  | Design | The design doc section, and the source with its time in a recording |
  | Leave alone | What not to change |
  | Check | The command whose output proves the "done when", in a code block |

  Why: an agent needs the spec in a fixed order, and the designer checking a task needs to see which part is missing. In the one-paragraph form of a Box Trainer task nobody saw that "what not to change" had never been written.
- Every label is written. One with nothing to say holds "nothing".
  Why: an empty label is a decision the planner made, and a missing one is a gap nobody saw.
- Nothing the agent can find by reading the code goes in. Keep the description under about 150 words. A `For:` line is never written; one still standing in an old description is legacy.
  Why: in a study of 3,180 agent pull requests, a stated expected behaviour, a suggested fix and a scope of one change each raised the merge rate, and long bodies and step-by-step reproduction notes written for people lowered it. High-quality issues merged 77% of the time, low-quality ones 46% (arXiv 2512.21426).
- The description's shape follows the tier:
  - **Haiku and Sonnet** get the fix direction and the steps, as a list under Decided, and their Check ends with "Run <check> and report its output. The task is done only when it passes."
    Why: at low and medium effort both models sometimes report a change as done without running a check, or stop to check in before the work is finished (Anthropic's Sonnet 5.5 and Haiku 5.5 prompting guides).
  - **Opus and Fable** get the goal, the limits and what is approved, but no steps. An approval stands under Decided and names the action ("may move `ScoreRules` into the domain module"). A "never" stands under Leave alone and carries its exception inside the same sentence. "You own this code and its design" goes in only when a restructure is wanted.
    Why: these models follow written rules literally. A bare "never" stops them taking a step the designer approved elsewhere. The ownership line makes Fable merge repeated code in about three of four tries instead of under one in ten, but it also makes changes nobody asked for and uses about 1.7 times the output (Anthropic's Fable 5.2 prompting guide).

## Check in play

- **What must be seen in the running game or app is checked by `<Designer>` in one task**: owner human, titled "Check in play", the last task of the epic. The epic's text has no Check in play section.
  Why: a list in the epic's text shows on none of the board's task lists. Box Trainer closed two epics in a row "unchecked in play", and the checks could be found only by opening each closed epic.
- Its description follows the designer task shape (A task for the designer): the story, then each check as a numbered step ending with the ids of the tasks it covers in brackets. Its "done when" reads: every check is confirmed, or its failure is a task in this epic. The half-minute limit does not hold for it.
  Why: its length is its number of checks. Decided by `<Designer>`, 2026-11-29.
- The planner writes the checks when the epic is planned, and sets `blocks` on the epic's last build task: `doit set <project>/<last build T-id> blocks=T-<nnn>.<n>`, naming the Check in play task.
  Why: the board counts a designer task as waiting only when no open task blocks it, so the check shows under the designer's waiting tasks once the build is done.
- A check that comes up during the build is added as a comment on the task (`doit comment`), never by editing its description.
  Why: descriptions are written by the planner alone, and the designer reads a task's comments on the same page.
- The Test plan names the task: `- Check in play: T-<nnn>.<n>`, or `- Check in play: none`.
  Why: without the line, an epic with nothing to check and an epic whose check task was forgotten look the same. The board reads the line to hold the close.
- The close steps (the Audit tests, the audit of the epic, the project's rules) run when the last build task is done. The last step, `doit epic close`, waits until the Check in play task is done, and the board refuses it until then. A failed check becomes a task in the same epic.
  Why: the close archives every task of the epic, so a check the designer had not done yet would leave their waiting list at the close.
- An epic whose only open task is Check in play keeps Status `Active` and does not count towards the limit of one `Active` epic. The open-work list names it as waiting on the designer's check, and the next epic starts without a yes (`01-Tasks.md`, Parallel work).
  Why: the next epic must not wait for the designer to play the last one.

## Test plan

Tasks are grouped into batches of 3 to 5 consecutive tasks that touch the same modules. A docs-only task joins the batch next to it. Each task is still one clean commit; only the test run waits for the batch's end.

Why batches: running the full suite per task cost a 25-task epic 20 minutes of test time; per batch it costs about 6, and a failure still points at 3 to 5 commits.

**Build all, then test once** is an option for a findings round, when `<Designer>` asks for it: every task is built with zero errors and committed with its tests written but not run, then one test pass runs Development at the end, and the play checks go into the Check in play task (a check that came up during the build as a comment on it). Each task's note says what it left for the pass ("tests written, not run", "the screenshot in play is left for the test pass"), and the pass is logged in Notes with each check, its result and its capture, and every bug found with the commit that fixed it.

**A removal finds its tests in the same task.** In a build-all round, a task that removes, retires or renumbers something (a palette entry, a skill, a button, a lesson step) searches the test folders for its name and updates those tests in its own commit.
Why: with tests unrun until the end, an old test that asserts the removed thing fails only at the pass; in one findings round, seven of ten failures at the close were of this kind.
Why: a round of fifteen small, mostly independent findings was built in one sitting and tested in one pass, which found three bugs and two tests made stale by a changed number. The cost is that suspects are the whole round: a per-character animation copy made in one task left every character on the wrong clips for four tasks, found only at the pass. Use it when tasks touch different systems; keep batches when a task builds on the one before.

## Template

The epic's text as `doit epic show` prints it and `doit epic write` takes it on standard input. The status is not in it (The epic header).

```markdown
# EPIC-<nnn>: <Name>

In short: <the goal in one sentence: what the player or user gets>
Why it exists: <what was seen or asked for, when, and what replaces it>

Design: <design doc>, section <name>
Order: after EPIC-<nnn>; EPIC-<nnn> builds on it
Source: <the playtest, review or request, its date, where its files are>
Related: <EPIC-<nnn> <name>>

## Findings

1. `[design]` **<short title>** `Decided`
   - Seen: <what happened, and where>
   - Cause: <why, once it is known>
   - Decided: <what the game or app does when done>

## Tasks

Added with `doit add`, never written into the text (`01-Tasks.md`, The board): a short title, the spec in the description, a Claude task's agent, model and effort in its fields (Tasks, A task for Claude). The last one is "Check in play" for <Designer>, when there is anything to check; the last build task blocks it.

## Test plan

- Batch A: T-<nnn>.1 to .3 (<modules touched>): development
- Batch B: T-<nnn>.4 to .7 (<modules touched>): development
- Performance: <the measurements a task changes, or "none">
- Check in play: T-<nnn>.<n>, or "none"

## Notes

Decisions and deviations, newest first.

## Close audit

Filled when the epic closes: each finding with its file, the rule it breaks, and its kind (fix now, fix before release, deliberate) with where it went. Or "nothing found".

## For the standard

Filled when the epic closes: each rule written into <Docs>/ProjectStandards.md, or "nothing".
```
