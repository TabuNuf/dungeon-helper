# Weather & Time

A local web app for running an atmospheric weather-and-time display during tabletop RPG sessions. See `README.md` for what it does and how to run it, and `Specification/README.md` for the design this project is being built toward, an event-driven module system (`GameModule` on the server, `UIModule` on the client) so features like food, encounters, sound, and the visual/seasonal display can be added or torn out one at a time without touching the rest of the app.

## Keep the spec and the code in sync

Before making a change that alters a module's behavior, its data shape, or a contract between modules (what it reads from another module, what events it emits or listens for, what it sends over the wire), update the corresponding file in `Specification/` as part of that same change, not as a follow-up. `Specification/README.md` indexes which file covers what.

This does not apply to purely mechanical changes that don't change documented behavior: typo fixes, CSS value tweaks, dependency bumps, a one-line bug fix that makes the code match what the spec already says. Don't hold those up for a spec edit.

If the code and the spec disagree on something that isn't a documented open question, that's a bug in one of them. Flag the mismatch rather than silently trusting either side, and fix the one that's wrong before building on top of it.

`Specification/open-questions.md` tracks everything still undecided. If a change resolves one of those questions, move the answer into the relevant spec file and update or remove the entry there.

## Working through todos/

`todos/` is the running backlog of bugs and fixes for this project, one file per task, separate from `DEPLOYMENT-TODO.md` (which is specifically the path to hosting this online).

- `todos/INDEX.md` is the root file: an ordered list of filenames for tasks that are still open. It's the only file you need to read to find the next task — never scan the whole directory for this.
- Each task is its own file, named `YYYY-MM-DD-slug.md`. The first line is always a one-line `# Title`; that's enough to identify the task without opening it, if you're ever scanning several. The rest of the body is the description (symptoms, relevant files, root cause if known).
- Whenever the user describes a new problem or something that needs fixing, create a new `todos/YYYY-MM-DD-slug.md` file and append its filename to the bottom of `todos/INDEX.md` (lowest priority). Don't start fixing it right away unless asked to.
- Whenever the user says something like "let's move on to the next issue" (or similar), read `todos/INDEX.md`, take the top filename, and open that file. Before implementing anything, give a short summary of what the task is asking for, then check whether it should still be solved as written, skipped, discarded, interviewed (for anything big or ambiguous — see the interview skill), or done later — and wait for that direction before starting work. Also rename the current chat session's title to that task's description in 5 words or fewer (use the `set_session_title` tool with `session_id: "self"`).
- When an item is finished, rename its file with a `done-` prefix (e.g. `2026-08-15-foo.md` -> `done-2026-08-15-foo.md`), add a `**Fix:**` paragraph describing what changed, and remove its line from `todos/INDEX.md`. Never delete a done file — it's the record of what's been fixed.
