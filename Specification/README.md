# Dungeon Helper — Specification

This folder is the living specification for the project: what's built, what's designed but not built yet, and what's still an open question. It's meant to be read before making changes and updated alongside them, not written once and left to drift — see the root `CLAUDE.md` for the rule that keeps that true.

## What the display is for

Worth repeating here because every file in this folder assumes it. The tablet sits in the background of the table and is meant to be *felt*, not read. Success is a player glancing up, noticing the light has gone orange, and saying "we should get moving," not a player studying a readout. So the default answer to "should this be bigger, more prominent, more informative" is no. Ambient wins over legible. The time and date are there for when someone deliberately looks, not to demand attention.

That's also why the forecast is staged the way it is (see `forecast.md`), and why the day/night transition being a hard snap is a real bug and not a cosmetic one (see `display-shell.md`): a snap is the one thing guaranteed to pull every eye at the table to the screen at once.

## How this folder is organized

`ARCHITECTURE.md` is the module system as built: the `GameModule`/`UIModule` contract in both of the shapes currently in the code, world state and the engine's other primitives, the class diagrams, and how to add or remove a module. Read this first.

`ARCHITECTURE.md` also has the access-control section (the optional GM login, the display's secret link, and which messages a display connection may send) and the no-third-party-packages section (what `lib/http.js` and `lib/websocket.js` replace), and the desktop-app section (the Electron shell, `startServer()`'s start/stop contract, and packaging for Windows and Mac).

`architecture-class-diagram.mermaid` is the server-side class diagram as a standalone file, same content as embedded in `ARCHITECTURE.md`, kept separate so it can be opened directly in a mermaid viewer.

`engine-and-modules.md` is the design behind moving state out of the modules and into the engine: the four kinds of state and where each lives, what replaced `serialize`/`deserialize` and `ctx.getModule()`, and the phased migration that got there. It is **fully built** as of 6 September 2026 — read `ARCHITECTURE.md` for what the result looks like, and this for why. Its `## Validation` section is the measured record of every stage, including the places the design cost more than it predicted. `engine-and-modules-class-diagram.mermaid` is its class diagram as a standalone file.

`module-boundaries.md` is the enforcement half of `ARCHITECTURE.md`: the exact test a module has to pass to count as removable, the three tiers modules actually fall into (core, hub, leaf) and which one a new module belongs in, how declared reads replaced the old guard convention, and the boundary leaks currently known to exist. Read it before adding or deleting a module.

`regions-and-weather.md` covers the Region data shape, the five starter region templates, and how temperature, cloud cover, wind, and lightning combine as independent mean-reverting axes into a weather state.

`landscape.md` covers everything the scene draws between the sky and the bottom of the screen: the three depth planes, the per-region landscape packs and how one is selected, the mountains' geometry, how wind moves the vegetation, and how snow arrives differently on each plane. It replaced `seasonal-tree.md` when the four scenery modules were absorbed into one.

`display-shell.md` covers the cloud field, the scene's layering stack, the day/night crossfade and the fullscreen/responsive layout work, including the two root causes already found (a transition on a property CSS can't interpolate, and a `100vh` sizing bug).

`forecast.md` covers the two-stage forecast plan.

`characters.md` covers the party roster and each PC's manually-entered
D&D 5e stat sheet — ability scores, proficiency-based skills and saves,
initiative bonus, AC, and HP.

`battle-tracker.md` covers the GM's initiative tracker: present characters
vs. per-battle combatants, initiative rolling and turn order (including
second actions), and the one deliberate player-display exception to this
file's own "felt, not read" stance.

`treasure-screen.md` covers the GM-triggered treasure reveal: the paste-box
item list, the manual Show button vs. the optional auto-reveal on battle
end, and the other deliberate player-display exception to this file's
"felt, not read" stance.

`encounters.md` covers the encounter type table: the thirty types and their
`'combat'`/`'card'` activation flows, how a roll generates either a wildlife
label or a keyword line, and the replace-on-next-roll lifecycle that
replaced the old real-time auto-resolve timeout.

`gm-pages.md` covers the GM panel's left sidebar and saved pages: what a page
controls (tile visibility and order, never a module's lifecycle), why layout
lives in the GM laptop's `localStorage` rather than on the wire, and how edit
mode works.

`open-questions.md` collects every open question from every file in one place, so there's a single spot to check before assuming something's settled, and a single spot to update when one gets answered.

`build-plan.md` is the sequence: every step from the code as it stands today to the finished architecture, what each one touches, how you know it worked, and which steps are gated on an open question. The other files describe *what* is being built; this one describes *in what order* and *how you'll know*.

`smoke-checklist.md` is the two-minute manual pass to run after every step in the build plan. There's no automated test suite, and most of what matters is visual, so this is the safety net.

## Where to start

`build-plan.md`, step 0. The short version of its ordering: the module refactor first with nothing visibly changing, then the two display fixes (the cut-off bottom and the day/night snap), then regions and the weather axes, then the seasonal tree and the forecast label, then food, encounters, sound, and themes.

Steps 0 through 6 need no decisions from `open-questions.md` at all, so there's a good stretch of work available before anything has to be settled.
