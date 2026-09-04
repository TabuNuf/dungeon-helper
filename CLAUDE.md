# Weather & Time

A local web app for running an atmospheric weather-and-time display during tabletop RPG sessions. See `help.html` for what it does and how to run it, and `Specification/README.md` for the design this project is being built toward, an event-driven module system (`GameModule` on the server, `UIModule` on the client) so features like food, encounters, sound, and the visual/seasonal display can be added or torn out one at a time without touching the rest of the app.

## `help.html` is the documentation

There is deliberately no `README.md` in this project: it was deleted so the same instructions don't have to be written twice and drift apart. `help.html` at the repo root is the single user-facing manual — a standalone file with three tabs (Getting started, The app, The backlog), no JavaScript and no external assets, opened by double-clicking it.

Anything a person needs in order to run or use this app belongs there and nowhere else. When a change alters what someone would *do* — a new or renamed tile, a control that behaves differently, a changed URL or start command, a new setup step, a fresh failure mode worth a troubleshooting row — update `help.html` in the same change, the same way `Specification/` is kept in sync. Match the surrounding voice: plain sentences, no marketing, and describe only what the code actually does.

Internal design detail still belongs in `Specification/`, not here. The split is audience, not subject: `help.html` is for someone using the app, `Specification/` is for someone building it. If you're about to write installation or usage instructions into a new markdown file, put them in `help.html` instead.

## Keep the spec and the code in sync

Before making a change that alters a module's behavior, its data shape, or a contract between modules (what it reads from another module, what events it emits or listens for, what it sends over the wire), update the corresponding file in `Specification/` as part of that same change, not as a follow-up. `Specification/README.md` indexes which file covers what.

This does not apply to purely mechanical changes that don't change documented behavior: typo fixes, CSS value tweaks, dependency bumps, a one-line bug fix that makes the code match what the spec already says. Don't hold those up for a spec edit.

If the code and the spec disagree on something that isn't a documented open question, that's a bug in one of them. Flag the mismatch rather than silently trusting either side, and fix the one that's wrong before building on top of it.

`Specification/open-questions.md` tracks everything still undecided. If a change resolves one of those questions, move the answer into the relevant spec file and update or remove the entry there.

## Working through todos/

`todos/` is the running backlog of bugs and fixes for this project, separate from `DEPLOYMENT-TODO.md` (which is specifically the path to hosting this online). Each open task is its own small JSON file; finished tasks are archived as markdown.

- `todos/open/<id>.json` is one open task: `{ id, title, created, status, body }`, where `id` is a `YYYY-MM-DD-slug` string matching the filename, `created` its date, `status` `"open"`, and `body` the markdown description (symptoms, relevant files, root cause if known). Read only the task you need — never read the whole directory to find one.
- `todos/order.json` holds priority: `{ version, updated, order: [id, ...] }`, highest priority first. It's the only file you need to read to find the next task, and the only place order is recorded — the files themselves carry no priority. Every id in `order` must have a file in `open/` and vice versa; if they ever disagree, say so rather than guessing which is right.
- The user edits and reorders these from the backlog page at `/gm/todos.html` (served by the running app; `public/gm/todos.html` + `tools/todosApi.js`), so keep both shapes stable, write valid JSON with 2-space indent and a trailing newline, and preserve fields you don't understand rather than dropping them. If you change either file's shape, that page has to change with it.
- Whenever the user describes a new problem or something that needs fixing, write a new `todos/open/<id>.json` and append its id to the end of `order.json` (lowest priority). Don't start fixing it right away unless asked to.
- Whenever the user says something like "let's move on to the next issue" (or similar), read `todos/order.json`, take the first id, and open just that one file. Before implementing anything, give a short summary of what the task is asking for, then check whether it should still be solved as written, skipped, discarded, interviewed (for anything big or ambiguous — see the interview skill), or done later — and wait for that direction before starting work. Also rename the current chat session's title to that task's description in 5 words or fewer (use the `set_session_title` tool with `session_id: "self"`).
- When an item is finished, write it out as `todos/archive/done-<id>.md` — first line `# Title`, then the body, then a `**Fix:**` paragraph describing what changed — then `rm` its `open/` file and remove its id from `order.json`. Never delete an archived file; it's the record of what's been fixed.
- To see the whole backlog at once without opening eight files, sweep the titles: `jq -r '[.id,.title]|@tsv' todos/open/*.json`.

### Never scan todos/archive/

`todos/archive/` holds finished tasks only, and it exists to stay out of context. Don't list it, grep it, glob it, or read files from it as part of ordinary work — not to find the next task, not to check whether something was already fixed, not for background. Read a file in there only when the user names it or explicitly asks you to look something up in the archive. Any tool call whose pattern would sweep `todos/` must exclude `archive/`.

### Shell commands vs. the file-editing tools

Use the shell for file operations that have no editing tool, and for changes that don't require reading the file first:

- Moving, renaming, copying, deleting: `mv`, `cp`, `rm`, `mkdir -p`. Never emulate a move by reading a file and writing a copy of it. Prefer `git mv` for tracked files, so the rename shows up as a rename in the diff.
- Appending to the end of a plain-text file with `>>`, which needs no read at all. This does *not* apply to JSON: adding an entry to `todos/order.json` changes the structure of an array, so use a file edit (it's small enough to read), or `jq`/`python3` writing to a scratch file that you then `mv` into place. A brand-new `todos/open/<id>.json` is just a new file — write it directly, no read of anything else needed.
- Running the same mechanical substitution across many files at once. Any such sweep must still exclude `todos/archive/`.
- Reading part of a large file: `sed -n '100,140p' path/to/file`.

Use the normal file-editing tools for everything else, and in particular for any targeted change inside an existing file. They cost fewer tokens (only the changed snippet is sent, not the whole file), they fail loudly instead of silently, and they render as a diff the user can review.

Avoid these failure modes whichever route you take:

- **A substitution that silently matches nothing, or matches more than intended.** `sed` exits 0 either way. If you use it, verify afterwards — `grep` for the new text, or `diff` against the original — and never report a change as made without confirming it landed.
- **Retyping a whole file to change a few lines.** It costs more than an edit, and it silently discards anything that changed in the file since it was last read. Re-read a file before rewriting it wholesale.
- **`>` against a file you care about.** It truncates before the command runs, so a command that fails halfway leaves an empty file. Write to a path under the scratchpad directory first, `diff` it against the original, then `mv` it into place.
- **Unquoted heredocs** (`<<EOF`): the shell expands `$vars` and backticks inside the body, which mangles any content that looks like shell. Use `<<'EOF'` so the body lands literally.
- **Unquoted paths.** This repo lives under a directory whose name contains spaces, so quote paths in every command.
