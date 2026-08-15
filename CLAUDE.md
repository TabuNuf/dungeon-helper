# Weather & Time

A local web app for running an atmospheric weather-and-time display during tabletop RPG sessions. See `README.md` for what it does and how to run it, and `Specification/README.md` for the design this project is being built toward, an event-driven module system (`GameModule` on the server, `UIModule` on the client) so features like food, encounters, sound, and the visual/seasonal display can be added or torn out one at a time without touching the rest of the app.

## Keep the spec and the code in sync

Before making a change that alters a module's behavior, its data shape, or a contract between modules (what it reads from another module, what events it emits or listens for, what it sends over the wire), update the corresponding file in `Specification/` as part of that same change, not as a follow-up. `Specification/README.md` indexes which file covers what.

This does not apply to purely mechanical changes that don't change documented behavior: typo fixes, CSS value tweaks, dependency bumps, a one-line bug fix that makes the code match what the spec already says. Don't hold those up for a spec edit.

If the code and the spec disagree on something that isn't a documented open question, that's a bug in one of them. Flag the mismatch rather than silently trusting either side, and fix the one that's wrong before building on top of it.

`Specification/open-questions.md` tracks everything still undecided. If a change resolves one of those questions, move the answer into the relevant spec file and update or remove the entry there.

## Working through TODO.md

`TODO.md` is the running backlog of bugs and fixes for this project, separate from `DEPLOYMENT-TODO.md` (which is specifically the path to hosting this online).

- Whenever the user describes a new problem or something that needs fixing, add it to the bottom of `TODO.md` as a new numbered item, with enough detail (symptoms, relevant files, root cause if known) that it can be picked up cold later. Don't start fixing it right away unless asked to.
- Whenever the user says something like "let's move on to the next issue" (or similar), open `TODO.md` and pick up the topmost item that isn't done yet.
- When an item is finished, mark it done in `TODO.md` (e.g. strike it or note it as resolved) rather than deleting it, so there's a record of what's been fixed.
