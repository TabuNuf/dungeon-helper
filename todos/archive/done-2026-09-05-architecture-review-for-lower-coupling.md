# Architecture review: find the real coupling and recommend a structure

Produce a written architecture review of the whole app, delivered as
`Specification/architecture-review.md`. This is a **report to decide
from, not a refactor.** Change no application code. The only files this
task writes are the report itself and its index line in
`Specification/README.md`.

## Why this exists

Scoped in an interview on 2026-09-05. In the user's own words:

- The goal is "a better overview and insight into how everything is
  working, so that the structure and the architecture of the whole thing
  remains solid ... and simple", plus catching "obvious optimization
  things that I should do within the architecture that I'm just missing."
- The symptom: "when I am editing things after having been away for a
  while, the changes is affecting parts of the code that I don't think it
  should be affecting (like the engine, when I am just editing a module).
  And from that, I get a bit confused. There seems to be a rather high
  coupling, and I would like that to be lower."
- Asked for a specific instance, they couldn't name one: "I feel like it
  is happening every time." So this is a shape problem, not a bug report.
- On bloat: "There is parts of the app that I would like to remove, but
  it is rather hard." Also "I spread myself too thin, and I am working on
  too many different ideas at once. This makes the application bloated and
  not useful."
- The success criterion is **maintainability over a six-month absence**,
  not performance. Nothing in the interview was about speed.

## The one idea the user proposed

They floated splitting the single engine into domain engines: an
environment engine (time, weather, season, moon, region), a party engine
(characters, food), and a battle engine (battle, treasure, encounters).
Possibly as three real engines, possibly as "one engine with 3 sub
engines ... like a proxy where everything gets routed to the right
engine."

Their stated reason is not capability, it's scope: "the mental load of
understanding what is going on in that engine is easier, it have lower
cognitive load for me to have a limited scope."

They explicitly did **not** ask for this to be implemented, and were
open about not knowing if it's right: "I don't know if this is a good
idea, so think about best practices, and what are good design patterns
to use here for the project that we are trying to build."

So: evaluate it honestly, including recommending against it if the
evidence says so, and say what it would and wouldn't buy.

## Check the premise first

`engine/gameEngine.js` is 82 lines. It holds a `Map` of modules, an
`EventBus`, a `_snapshot`, and five methods: `loadSnapshot`,
`registerModule`, `tick`, `handleMessage`, `serialize`. It contains zero
game logic and knows one module id by name (`time`, for `ctx.gameTime`).
`engine/engineContext.js` is 30 lines, `engine/eventBus.js` is 25.

The engine is therefore *not* the blob, and splitting it into three would
produce three registries of ~30 lines each rather than solving anything.
But the user's experience of coupling is real and shouldn't be dismissed.

**The core job of this review is to find where the coupling the user
feels actually lives, with evidence, before evaluating their proposal.**
Candidates worth testing, in rough order of suspicion:

- `public/gm/style.css` (658 lines) and `public/display/style.css` (631
  lines) — every module's rules in one file each. Editing a tile means
  opening a file shared with eleven other tiles.
- `public/display/display.js:66-94` — the shell reads `state.time`,
  `state.season` and `state.moon` by name, so those three modules are
  wired into the shell.
- `modules/weatherModule.js` is 717 lines, `state/encounterTypes.js` is
  695, `state/regions.js` is 502. If "the engine" in the user's mind is
  actually "weather", that changes the recommendation completely.
- `public/gm/index.html` and `public/display/index.html` — script order
  is load-bearing for registration order *and* DOM stacking, which is
  invisible coupling between modules that never reference each other.
- Registration order in `server.js` is a dependency order with nothing
  declaring or enforcing it.
- Event names are plain strings; `EventBus.emit` returns silently when
  nothing listens, so a broken wire looks identical to an intentional
  no-op.

Report what you find, not what was expected. If the blob is somewhere not
on this list, say so.

## What the report must contain

One section per finding. Each section:

1. **What it is**, with file and line evidence. No claims from module
   shape alone; open the files.
2. **What it costs**, stated as the concrete thing that is hard today,
   ideally tied to "come back after six months and change one thing."
3. **A recommendation**, naming the design pattern behind it and why that
   pattern fits *this* project. The user asked for this specifically:
   "each of these things should come with a recommendation based on best
   practices, but also how you see that this could be solved the best ...
   based on this modular and low coupling principles, and it would be
   nice if you can use some common design pattern ideas to shape how we
   should build this."
4. **What it would cost to do**, honestly, and whether it's worth it.

Plus two things the review must produce regardless:

- **A verdict on all twelve server modules and both sets of UI modules:
  keep, decouple, or delete.** The user wants to remove things and finds
  it hard; a review that only proposes decoupling has dodged half the
  ask. Name the modules that aren't earning their keep.
- **A verdict on the three-engines proposal**, with the alternatives
  considered (namespaced event channels, a declared-dependency registry,
  module groups as a folder/registration convention only, or nothing at
  all) and a clear recommendation.

Keep the report readable in one sitting. It is for deciding from, so
ranked and opinionated beats exhaustive.

## Scope

**In:** `engine/`, `modules/`, `state/`, `server.js`, `public/gm/**`,
`public/display/**`, `public/shared/**`, and `test/**` — the tests read as
*evidence of where coupling already bit*, not as something to rewrite.

**Out:** the backlog editor (`todos/`, `tools/todosApi.js`,
`public/gm/todos.*`) — see "What is not a module" in
`Specification/module-boundaries.md`. Also out: `DEPLOYMENT-TODO.md` and
the hosting path.

**Never read `todos/archive/`** (root `CLAUDE.md`).

## Read first

`Specification/module-boundaries.md` — the boundary test, the core/hub/leaf
tiers, the guard convention, and four already-identified leaks. This review
extends that work; do not rediscover those four and present them as new.
Their fixes are already filed as
`2026-09-05-display-shell-hardcodes-module-ids`,
`2026-09-05-guard-region-module-reads`,
`2026-09-05-guard-client-state-slice-reads` and
`2026-09-05-per-module-css-files`.

Then `Specification/ARCHITECTURE.md` for the intended contract, and
`Specification/README.md` for what every other file covers.

## Done when

`Specification/architecture-review.md` exists, is indexed in
`Specification/README.md`, and no application file has changed. Any
recommendation the user accepts afterwards becomes its own todo; this task
does not create them.

## Second hypothesis: the engine is too thin, not too fat

Raised by the user on 2026-09-05, after the first draft of this task:
"Could it be a possibility that the fact that the gameEngine.js only have
82 lines of code is part of the problem, that too much logic is in the
modules instead of in the engine?"

A first pass says: yes, with an important correction. The engine offers
exactly four primitives (`ctx.gameTime`, `ctx.emit`, `ctx.on`,
`ctx.getModule`). Anything a module needs beyond those four, it builds
itself, so cross-cutting mechanism gets reinvented per module. Evidence
already found, to be confirmed and extended by this review:

- **Scheduling against gameTime is written twice.**
  `modules/encounterModule.js:84-92` and `modules/weatherModule.js:377-388`
  are the same shape: pick random hours in a range, add
  `hours * 3600 * 1000` to gameTime, store the deadline, compare in
  `tick()`, reschedule. Each then *separately* registers a
  `clock-timeJumped` listener to repair its deadline
  (`encounterModule.js:58`, `weatherModule.js:177`) and *separately*
  re-derives it in `deserialize()` (`weatherModule.js:650-656`,
  `encounterModule.js:200`). Note that `Specification/ARCHITECTURE.md`
  currently claims encounters reuse "the same 'schedule a future roll
  against gameTime' pattern WeatherModule already uses ... reused rather
  than reinvented." That is false and the spec should be corrected.
- **`clock-timeJumped` is handled four times** — `moonModule.js:29`,
  `seasonModule.js:30`, `encounterModule.js:58`, `weatherModule.js:177` —
  all doing "recompute myself." Looks like a missing lifecycle hook.
- **Randomness has no shared source.** `weightedPick()` is private to
  `modules/encounterModule.js:37`. Five modules call bare `Math.random()`
  (`weatherModule.js:89,92,98,382,504`, `encounterModule.js:34,85,103`,
  `foodModule.js:77`, `battleModule.js:315`). Consequence worth stating in
  the report: the simulation cannot be made deterministic for tests.
- **serialize/deserialize is twelve hand-written pairs**, each
  re-validating fields with `Number.isFinite(data.x)`. Roughly 150 lines
  of identical shape.
- **Client-side panel chrome is eleven copies.** Every
  `public/gm/modules/*.js` `mount()` starts with the same four lines:
  `createElement('section')`, `className = 'panel'`, `id = '<x>-panel'`,
  `innerHTML` opening with `<h2>Title</h2>`. It is duplicated badly enough
  that `public/gm/gm.js:12-14` walks the DOM afterwards to retro-tag each
  panel with `dataset.moduleId`, because modules don't set it themselves.
  There are 98 `createElement` calls across the 24 client modules and no
  shared DOM helper.

**The correction.** This is not "too much logic in the modules." It is
"too few shared mechanisms in the engine." `modules/weatherModule.js` is
717 lines of mean-reverting axis math, precipitation derivation, snow
accumulation and lightning — that is one domain simulating itself, and
moving it up would produce exactly the blob the user is trying to avoid.
The line the review should draw: **cross-cutting mechanism moves up,
domain logic stays down.**

**Why this matters for the original symptom.** If adding a feature to a
module means reasoning about time jumps, restore ordering and scheduling
arithmetic, that *feels* like editing the engine because it is
engine-shaped work being done in a module file. That is a missing
abstraction, not coupling, and the two have different fixes. The review
should say which of the user's reported friction is which.

**What the report owes this hypothesis:** a full sweep for duplicated
mechanism across all twelve server modules and all 24 client modules
(the list above is a first pass, not a complete one), and a proposed set
of engine primitives with the honest cost of each. Weigh it against the
three-engines proposal: a thicker `EngineContext` and a split engine are
alternative answers to the same complaint, and the report should say which
one actually addresses it.

## Third hypothesis: there is no definition of engine vs. module

Raised by the user later on 2026-09-05, and it supersedes the framing of
the two hypotheses above rather than sitting beside them. In their words:

"there is no real definition of what a module is and what the engine
should hold ... the weather itself, should not be a module, that should be
part of the engine, then the module influences the things that are in the
engine ... all the information about the characters should be in json
documents, that the engine holds. If we have the 'roll perception' for a
character, then the module provides the roll, the success or fail."

And on what they want out of it: "I am not interested in the architecture
to be exotic or special, I want it to be extremely practical and solid."

### The proposed model

Engine holds state. Modules hold behavior and own nothing.

- The engine holds **authored documents** (region records, character
  sheets) with CRUD, a catalog, and schema validation, plus **live world
  state** (current temperature, gameTime, whose turn it is).
- Modules **author** documents (a region-editor module creates region
  documents through the engine) and **drive** world state (the weather
  module holds the evolution policy; the values themselves live in the
  engine).
- Delete the weather module and the temperature freezes rather than
  ceasing to exist.

### Three kinds of state, currently conflated

This is the definition the user is reaching for, and the review should
either adopt it or replace it with a better one:

1. **Authored documents.** Human-written, outlive any session, want a
   catalog, CRUD, schema validation, and to be shareable. Region records,
   character sheets.
2. **Live world state.** Simulated, changes on a tick, belongs to one
   campaign in progress. `gameTime`, `temperatureC`, `snowAccumulation`,
   `currentTurnId`.
3. **View state.** Which GM page is active, tile order. Already correct
   in `localStorage`, already correctly off the wire.

Plus a fourth that must be named explicitly or it will erode the rule:
**private module scratch**, never serialized, never read by anyone else.
`modules/battleModule.js`'s `secondActionByCharacterId` and
`modules/weatherModule.js`'s `_axisTransitions` are the existing examples.

Derived test for "engine or module?": *does it survive the campaign →
document, engine; does it change on a tick → world state, engine; does it
decide something → module.*

### The pattern already exists, in exactly one module

`modules/regionModule.js` is already a document store and nobody
generalized it:

- `_regionRecord(id)` resolves a GM override on top of static seed data.
- `saveRegion()` / `deleteRegion()` are create/update/delete.
- `serialize()` emits `catalog` (every document) plus `availableRegions`
  (an index with `builtIn` flags) plus the raw `regionOverrides`.
- `state/regionDefaults.js`'s `normalizeRegionRecord()` is schema
  validation — and it is *data-shaped*, which is what lets a new region
  field be added without touching engine code.
- `public/gm/region-editor.js` + `public/shared/regionForm.js` are the
  authoring UI.

`modules/characterModule.js` does none of this. It holds `list` of
`{ id, name, sheet }` directly: no catalog, no active-selection split, no
`normalizeRegionRecord` equivalent. Same *kind* of data, completely
different treatment. **The review should check every module for which of
the two treatments it uses** — that inconsistency is a strong candidate
for the "no rules" feeling the user described.

Also worth pricing: `save-state.json` is 46KB and mixes layers 1 and 2 in
one file. Splitting them makes region and character documents committable
to git and shareable between campaigns, which they currently are not.

### Analysis given to the user, to be tested not assumed

Prior art: this is roughly entity-component-system (data in the engine,
logic in systems that own nothing) over a blackboard (shared world state
rather than module-to-module reads), with a repository for the documents.
Conventional for games, not exotic.

Three weaknesses were raised:

1. **Write ordering.** Today each field has exactly one writer by
   construction, so there are no conflicts. Shared world state introduces
   "who wins when two modules write temperature in the same tick," and ECS
   answers it with explicit system ordering and deferred writes — real
   machinery. Today module order matters once at startup; this would make
   it matter every tick.
2. **Coupling relocates rather than disappears.** Three modules reading
   `region.temperature.target` still break together on a rename, but now
   with no `getModule('region')` call to grep for. Blackboards are known
   for being decoupled on the diagram and coupled through the data.
3. **Locality is traded away.** `modules/weatherModule.js` is 717 lines
   but "how does weather work" is answered in one file. Under this model
   it is answered across the region schema, the engine's world state, and
   the module's policy. The domain-engine split is what has to pay for
   that, which is why the three-engines idea is load-bearing here rather
   than decorative.

### The constraint that makes it practical

Weakness 1 is avoidable by decree, and the user's "practical and solid,
not exotic" requirement makes that the right call:

> **State lives in the engine, but every field has exactly one module
> that writes it. Everyone else reads.**

That single rule deletes staged writes, conflict resolution and system
ordering while keeping every benefit the user wanted (data survives module
deletion, one home per fact, no module-to-module reads, shareable
documents). If two modules ever want to write the same field, treat it as
a design smell to resolve then, not machinery to build now.

**The review must sanity-check this against the real code** — confirm that
single-writer-per-field actually holds today across all twelve modules,
and flag any field that already has two writers, since each one is a
counterexample that would force the machinery back in.

### What the review owes this hypothesis

- A verdict on the three-kinds-of-state definition: adopt, refine, or
  replace. If it holds, it belongs in `Specification/ARCHITECTURE.md` as
  the missing engine/module definition.
- A per-module audit of which state each module holds, sorted into the
  four categories.
- Confirmation or refutation of single-writer-per-field.
- **The three-engine cut lines, checked against real usage.**
  `modules/battleModule.js` reads characters; `modules/weatherModule.js`,
  `foodModule.js`, `encounterModule.js` and `graphicsThemeModule.js` all
  read region. If environment/party/battle would need a routing layer to
  talk to each other, the coupling has just moved up a level and the split
  is not worth it. If it is only scoping and folder organization, it is
  nearly free. Say which.
- A sequencing recommendation. The user's own stated failure mode is
  "I spread myself too thin, and I am working on too many different ideas
  at once," so a plan that puts twelve modules, two front ends, the wire
  format and the save format in flight simultaneously is a bad plan
  regardless of whether the target is right. The document layer is the
  natural first move because regions already prove it works and the
  payoff (shareable character sheets) is immediate and self-contained.
- An honest scale check. At twelve modules, one GM and one table, some of
  this could be ceremony that costs more than the duplication it removes.
  The document layer escapes that critique because it already exists and
  already pays for itself. The world-state inversion does not yet, and
  should have to earn it.

**Fix:** The review was carried out as a conversation on 2026-09-05 rather
than as a written investigation pass, and its output is
`Specification/engine-and-modules.md` plus
`Specification/engine-and-modules-class-diagram.mermaid`. All three
hypotheses recorded in this task were worked through with the user: the
boundary leaks (already split into their own todos), the engine being too
thin rather than too fat (confirmed — two duplicated schedulers, four
duplicated time-jump handlers, twelve hand-written serialize pairs), and
the missing engine/module definition (accepted, and now the spine of the
proposal). Three questions this task left open were answered in that
conversation: two modules writing gold is not a design smell because
relative writes cannot conflict, which produced the `set` is owned /
`add` is open rule; schema coupling is handled by generalizing
`normalizeRegionRecord()` to every document kind rather than by building a
migration framework; and the three-engines idea was rejected in favour of
one engine with a namespaced world state, because the domains do not cut
cleanly (battle reads characters, four modules read region). The resulting
design is rated ~7/10 confidence, held there because it was written from a
conversation and has never been checked against the code. Raising it is
now its own task, `2026-09-05-validate-engine-redesign`, which is the four
checks that would settle it.
