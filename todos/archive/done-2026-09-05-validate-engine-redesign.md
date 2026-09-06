# Engine redesign: validate, then implement

**Stages 0-4, both gates, and Stage 5.1 are DONE** (5-6 September 2026).
What remains is Stage 5.2 (the `party` and `battle` namespaces) and Stage
5.3 (cleanup), and they happen only if the user says so.

The verdict, the measured numbers and every design amendment the work forced
are recorded in `Specification/engine-and-modules.md`'s `## Validation`
section. Read that first; it replaces Stages 0-4 and 5.1 of this file, which
are kept below only as the record of what was asked for.

**Where the code is now.** `engine/worldState.js`, `engine/scheduler.js`,
`engine/random.js` and `engine/documentStore.js` exist and are tested.
`modules/time`, `modules/season`, `modules/moon`, `modules/weather`,
`modules/region` and `modules/characters` are folders that hold no state and
have no `serialize`/`deserialize`. Regions and characters are authored
documents: `content/<kind>/*.json` ships, `user-content/<kind>/*.json` is the
GM's and is gitignored. `save-state.json` is world state only and went from
46KB to 3.7KB. Both duplicated schedulers are gone, as is every
`Math.random()` in `modules/`. `ARCHITECTURE.md`, `module-boundaries.md`,
`regions-and-weather.md`, `display-shell.md`, `forecast.md`,
`open-questions.md`, `README.md` and `help.html` are all updated.
`npm test` is 212 green; the smoke checklist passes in the running app.

**Three things Stage 5.2 must decide before it starts**, all raised by the
work and none answered by the original design:

1. `soundModule.serialize()` drains `oneShotQueue` as a side effect, so each
   sting broadcasts exactly once. Deleting `serialize()` breaks thunderclaps.
   That module needs an explicit outbox the engine drains after
   broadcasting.
2. `encounter`, `sound`, `theme` and `treasure` have no namespace. The design
   names only `environment`, `party` and `battle`.
3. `WorldState#peek` is the shim letting unmigrated modules keep degrading
   gracefully. It must die with `ctx.getModule()`, not before.

**Do not re-run Stages 1-4 or 5.1.** They are below for the record only.

**Working on `main` is fine.** The user manages their own branching and
commits and has said so explicitly — do not create a branch, and do not
prompt them to. Do not commit on their behalf either unless asked.

---

*Original task text follows.*

**Already scoped — do not re-interview.** This task was interviewed and
designed across a long conversation on 2026-09-05, and the design it
implements plus every alternative already rejected are recorded in the
files listed in Stage 0. Big as it is, the ambiguity is gone. Summarize it
for the user, then go straight to Stage 0 on their go-ahead.

Implementation guide for `Specification/engine-and-modules.md`. Written to
be picked up cold in a fresh session: everything needed is either in this
file or in the files it names.

## What this is

`Specification/engine-and-modules.md` proposes moving state out of the
modules and into the engine — a document store for authored content, a
namespaced world state for live values, modules reduced to policy. It sits
at **7/10 confidence**, and the reason it isn't higher is that it was
designed in conversation and has never been checked against the code.

This task closes that gap and then implements it. Four analysis and
prototype stages with a gate after each, then the real migration.

**Working on `main` is fine.** The user manages their own branching and
commits and has said so explicitly — do not create a branch, and do not
prompt them to. Do not commit on their behalf either unless asked. The
one place this matters is Gate 2, which previously said "do not merge the
branch": the equivalent is simply to stop, report the measured numbers,
and wait rather than carrying straight on into Stage 5.

## Stage 0 — orientation, in this order

1. `Specification/engine-and-modules.md` — the proposal. Read it fully;
   the rest of this task assumes it.
2. `Specification/module-boundaries.md` — the boundary test, the
   core/hub/leaf tiers, the guard convention. Still accurate.
3. `Specification/ARCHITECTURE.md` — what exists today. It contradicts the
   proposal deliberately; do not "fix" it yet.
4. `todos/archive/done-2026-09-05-architecture-review-for-lower-coupling.md`
   — the reasoning behind every decision in the proposal, including three
   questions already settled: why two modules writing gold is fine, why
   there is no migration framework, and why one engine rather than three.
   Read this before proposing an alternative; it is probably in there.
5. `engine/gameEngine.js`, `engine/engineContext.js`, `engine/eventBus.js`,
   `engine/persistence.js`, `server.js` — 200 lines total, read all of it.

Then run `npm test` and confirm green before touching anything.

## Stage 1 — does single-writer-per-field hold? (analysis)

The proposal's entire "no staged writes, no conflict resolution, no system
ordering" argument rests on this one fact. It is the highest-value thing
to check and the cheapest.

For every field appearing in any module's `serialize()` across all twelve
files in `modules/`, find every line that assigns it — `tick()` bodies
**and** `handleMessage` cases, since a field written by one module's tick
and another module's message handler is still two writers. Produce a
table: field, owning module, all writers, and whether each write is
absolute (`this.x = v`) or relative (`this.x += v`).

- **Pass:** every absolute field has exactly one writer. Relative fields
  may have many — that is the `add()` case and is by design.
- **Fail:** any field with two or more absolute writers. Name each one.
  One or two are probably genuine design smells worth fixing on the spot.
  Three or more means the proposal needs staged writes after all, which
  changes it materially — stop and report.

## Stage 2 — does `weatherModule.js` decompose? (analysis)

717 lines, the hardest module in the app. If it doesn't sort cleanly,
nothing will.

Sort **every** instance field into exactly one of the proposal's four
categories: authored document, live world state, private scratch, or
policy (not state at all). Pay specific attention to the fields that exist
for serialization rather than for simulation:

- `_axisTransitions` (`weatherModule.js:348`, `:412`) — interpolation
  ramps, claimed as scratch. Confirm they are genuinely re-derivable after
  a restart. If losing them visibly glitches the display, they are world
  state and the scratch category is smaller than the proposal assumes.
- `_lastKnownGameTime` (`:650`) and the cached derived values around
  `:468` — these exist because `serialize()` has no `ctx`. Under the
  proposal `serialize()` is gone, so establish whether they vanish
  entirely or become real world state.
- `snowAccumulation` — already documented as world state rather than
  render state. Confirm the proposal agrees.

- **Pass:** every field sorts, and the split reads as "policy plus owned
  paths" rather than as an arbitrary cut.
- **Fail:** any field belonging to two categories, or a policy that needs
  to hold non-re-derivable state between ticks.

## Stage 3 — what does the client migration cost? (analysis)

The proposal says "update the display shell and the modules that read
those slices" in one sentence. Price that sentence.

List every `state.<moduleId>.<field>` read across all 24 modules in
`public/gm/modules/` and `public/display/modules/`, plus
`public/gm/gm.js`, `public/display/display.js:66-94`, and
`public/gm/modules/clock.js:116`. `module-boundaries.md`'s "Known leaks"
section has a partial list — extend it to a complete one.

- **Pass:** a mechanical rename to `state.world.<namespace>.<field>`, no
  restructuring, count in the low hundreds.
- **Fail:** modules reading across namespaces in ways the split breaks, or
  anything needing a document rather than world state with no way to ask.

Report the real number either way. "This is a week of renaming" is a
legitimate finding and should change the phasing rather than be absorbed
quietly.

## Gate 1 — report before building

Stop here. Give the user the three results, the real numbers, and a
recommendation: proceed to Stage 4, proceed with a modified design, or
stop at the document layer only. Do not start Stage 4 without a go.

## Stage 4 — build the engine primitives and migrate `environment`

Four new files under `engine/`:

**`engine/worldState.js`**
- `own(path, initial, opts)` — declares ownership. Two `own()` calls on
  one path is a startup error. `opts` carries constraints (`{ min: 0 }`),
  which live with the field rather than in every module that touches it.
- `reads(...paths)` — declares a read dependency.
- `verifyDeclarations()` — run once after all modules register: every
  declared read must have a matching owner, or it throws. **This is what
  turns a rename into a launch crash instead of a silent `undefined`.**
- `get(path)` — anyone. `set(path, value)` — owner only, throws
  otherwise. `add(path, delta)` — anyone.
- `dependencyGraph()` — derive the module dependency map from owners and
  readers. This replaces the hand-drawn diagram in `Specification/`.

**`engine/scheduler.js`** — `in(minHours, maxHours, fn)`, `at(gameTime,
fn)`, `cancel(handle)`. Deadlines held in world state, so restore and
`clock-timeJumped` repair happen once here instead of separately in four
modules.

**`engine/random.js`** — seeded, seed held in world state. `random()`,
`random.int(min, max)`, `random.pick(weightedEntries)`. Lift
`weightedPick()` out of `encounterModule.js:37`. The goal is not
deduplication, it is making the simulation replayable so it can be tested
end to end.

**`engine/engineContext.js`** — extend to expose `world`, `documents`,
`schedule`, `random`.

Then migrate the `environment` namespace only: `clockModule`,
`seasonModule`, `moonModule`, `weatherModule`, and region *selection*
(not the region documents — those are Stage 5). Move each to the folder
layout in the proposal's "File layout" section
(`modules/weather/{index,paths,schema}.js`). Declare their owned paths and
reads. Delete their `serialize`/`deserialize`. Delete both copies of the
duplicated scheduler.

**Leave every other module untouched.** The engine must serialize world
state *and* still ask unmigrated modules for their slice. That
coexistence is what makes the real migration incremental rather than a
flag day, so prove it works here.

**Measure, don't estimate.** Lines added to `engine/`, lines deleted from
`modules/`, net. The proposal guesses 250-400 lines added; report the
actual figure.

- **Pass:** `Specification/smoke-checklist.md` passes, `npm test` green,
  net line count a wash or better.
- **Fail:** engine additions substantially exceed what they remove, or
  coexistence turns out nastier than a clean break.

## Gate 2 — record the verdict

Add a `## Validation` section to `Specification/engine-and-modules.md`
with each stage's result, the measured numbers, and a revised confidence
score with reasoning. Update the confidence line in its Status section.

If a stage failed, state what the design becomes instead. The fallback is
already named in that document: keep the document store, the scheduler and
the seeded random, drop the world-state inversion, leave modules holding
their own state. That is still a real improvement, and the phasing was
built so stopping early is cheap rather than wasted.

**Stop at this gate.** Hand the user the measured numbers and let them
decide whether Stage 5 happens at all.

## Stage 5 — the rest, only after the user approves

In this order, each shippable on its own:

1. **Document layer** (the proposal's Phase 1). `engine/documentStore.js`,
   `registerKind`, regions moved onto it (they are most of the way there
   already — see `modules/regionModule.js`), then characters, which gains
   a catalog and a normalizer it currently lacks. Split
   `save-state.json` into `content/**/*.json` plus a world-state-only
   save. This is the phase with the immediately useful payoff: character
   sheets become files you can commit and share.
2. **`party`, then `battle`** namespaces, same shape as Stage 4.
   `battle` last, because `secondActionByCharacterId` stops being a
   workaround and becomes ordinary world state.
3. **Cleanup.** Remove the engine's ability to ask a module for a slice,
   remove `ctx.getModule()`, rewrite `ARCHITECTURE.md` to describe the new
   contract, and retire `Specification/engine-and-modules.md` into it.

Each ends with the smoke checklist and the tests green.

## Also worth knowing

- `todos/open/2026-09-05-guard-cross-module-state-reads.json` becomes moot
  the moment Stage 5.2 lands. If you get that far, archive it as
  superseded rather than doing it.
- `todos/open/2026-09-05-display-shell-hardcodes-module-ids.json` does
  **not** become moot — the shell would read
  `state.world.environment.gameTime` instead, which is the same coupling.
  Its option 2 is the real fix and could fold into Stage 4 cheaply.
- `todos/open/2026-09-05-per-module-css-files.json` is unaffected, but
  Stage 4's folder move is the natural moment to do the client half of it.
- Never read `todos/archive/` beyond the one file named in Stage 0 (root
  `CLAUDE.md`).

**Fix:** All stages complete, 5-6 September 2026. Three analysis stages,
two gates, and the full migration.

`Specification/engine-and-modules.md`'s `## Validation` section is the
measured record and the place to read; `ARCHITECTURE.md` describes the
result. In short:

- **Stage 1** — single-writer-per-field held with zero counterexamples.
- **Stage 2** — `weatherModule` decomposed, and turned up a fifth category
  the four-kinds-of-state model was missing: a *projection*, the eased
  display value that is neither ground truth nor scratch.
- **Stage 3** — the client migration cost 64 lines, not the feared week.
- **Stage 4** — `environment` migrated; the engine grew more than the
  modules shrank, which was recorded as a failure against the task's own
  "net line count a wash or better" criterion.
- **Stage 5.1** — the document layer. `save-state.json` 46KB -> 3.3KB, and
  deleting it now loses a session while every character sheet and authored
  region survives as its own file.
- **Stage 5.2/5.3** — `party`, `battle`, `presentation`, then cleanup. Zero
  `serialize()` in `modules/`, no `ctx.getModule()`, no `WorldState#peek`,
  no `Math.random()`. 213 tests green.

Measured across the whole thing: `engine/` +431 sloc, all twelve modules
-14 sloc, so **+417 lines of code total**. The design does not pay for
itself in line count and should never be argued for on that basis. What it
bought instead: a dependency graph derived from real declarations, a rename
that crashes at launch instead of yielding `undefined`, a replayable seeded
simulation, character sheets as committable files, and one-shot
notifications delivered exactly once through an explicit outbox.

Two decisions worth carrying forward. The namespaces are the user's own
three-way split (`environment`/`party`/`battle`) plus `presentation` for
sound and theme. And `Specification/engine-and-modules.md` was **not**
retired into `ARCHITECTURE.md` as Stage 5.3 proposed: its Validation section
is the only record of what each stage actually cost, including where the
design underperformed, and folding that into a "how it works" document would
lose it. README.md now describes the split as design-and-why vs. what-the-shape-is.

Still open, deliberately: the design's own final test — "delete one module,
and add one module, and have both be trivial." The proposal says not to
schedule it, so no todo was created; it should happen naturally the next
time a module is added or removed, and if it does not feel trivial then,
that is the signal to come back.
