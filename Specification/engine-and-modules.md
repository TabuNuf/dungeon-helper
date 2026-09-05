# Engine and modules — the proposed definition

## Status

This is a **proposal**, not a description of the code. `ARCHITECTURE.md`
describes what is built today and remains accurate. This file describes
what to build toward and why, and it contradicts `ARCHITECTURE.md` on one
central point: today a module owns its state, and here it does not.

If this is accepted, `ARCHITECTURE.md` gets rewritten rather than amended.
Nothing here should be built until that decision is made.

Scoped across a conversation on 2026-09-05.
`todos/archive/done-2026-09-05-architecture-review-for-lower-coupling.md`
holds the raw reasoning, the evidence gathered, and the questions this
document answers.

**Confidence: roughly 7 out of 10.** The document layer is the stronger
half (a generalization of what `modules/regionModule.js` already does and
already proves); the world-state inversion is the weaker one (conventional
and internally consistent, but with no precedent in this codebase). The
score is held there because this was designed from a conversation and has
never been checked against the code — four specific things are unverified:
whether single-writer-per-field actually holds today, whether
`modules/weatherModule.js` decomposes cleanly, what the 24-module client
migration really costs, and whether the engine additions are the guessed
250-400 lines. `todos/open/2026-09-05-validate-engine-redesign.json` is
the spike that settles all four. Do not build from this document before
that comes back.

## The problem this solves

The current architecture has no rule for what belongs to the engine and
what belongs to a module. The engine is 82 lines and holds nothing; every
module holds its own state, its own persistence, its own scheduling, and
its own copy of whatever mechanism it needed. The result is that editing
one module means reasoning about time jumps, restore ordering and
serialization — engine-shaped work being done in a module file, which
feels like coupling but is actually a missing abstraction.

Three concrete symptoms:

- Two modules implement the same scheduler independently
  (`modules/encounterModule.js:84-92`, `modules/weatherModule.js:377-388`),
  each separately repairing its deadline on `clock-timeJumped` and on
  restore.
- Twelve hand-written `serialize`/`deserialize` pairs, each re-validating
  fields with `Number.isFinite`.
- Region data is treated as an authored document with a catalog, CRUD and
  a schema (`modules/regionModule.js`), while character sheets — the same
  kind of data — are a plain array with none of that
  (`modules/characterModule.js`). Same problem, two answers, no rule
  saying which is right.

## The definition

There are four kinds of state. Deciding which one a thing is decides where
it lives, and that is the rule the codebase currently lacks.

**1. Authored documents.** Written by a person, outlive any session, want
a catalog, validation, and to be shareable. Region records, character
sheets. **Engine, in the document store.**

**2. Live world state.** Simulated, changes on a tick, belongs to one
campaign in progress. `gameTime`, `temperatureC`, `snowAccumulation`,
`currentTurnId`, `foodUnits`. **Engine, in the world state.**

**3. View state.** Which GM page is active, tile order, which accordion is
open. **The browser's `localStorage`.** Already correct today
(`public/gm/pages.js`), already correctly off the wire.

**4. Private module scratch.** Bookkeeping nobody else may read and
nothing needs to survive a restart — interpolation ramps, a cached
last-known value. **The module, never serialized.**

The test, in one line:

> Does it survive the campaign? Document. Does it change on a tick? World
> state. Does the GM's browser care and nobody else? View state. Is it
> re-derivable and private? Scratch. Does it *decide* something? That's
> not state, that's a module.

Category 4 is the one that erodes if it isn't named. `_axisTransitions` in
`weatherModule` is legitimate scratch. `secondActionByCharacterId` in
`battleModule` is **not** — it exists only because `ctx.getModule()` is
read-only today, and under this design it becomes ordinary world state.
Anything in scratch that you would be annoyed to lose on restart is
misfiled.

## The engine

One engine, not three. The cognitive-load win the domain split was
reaching for comes from **namespacing the world state**, not from having
three engine objects: open `world.environment.*` and you see everything
environmental. Three engines would buy nothing beyond that and would cost
cross-engine reads, three lifecycles, three save slices and a routing
layer between them.

The deciding evidence is that the domains do not cut cleanly.
`battleModule` reads characters. `weatherModule`, `foodModule`,
`encounterModule` and `graphicsThemeModule` all read region. Encounters
spawn battles. Under three engines every one of those becomes an
inter-engine call, which moves the coupling up a level and adds ceremony
to it.

Revisit this only if a domain acquires a genuinely different lifecycle —
battle ticking at a different rate than the world, say. Nothing does
today, and "party data outlives the campaign" is the document/world-state
split rather than a domain split.

The engine gains four parts — a document store, a world state, a
scheduler and a seeded random source — and keeps three: the event bus,
the message router, and persistence.

### DocumentStore (new)

Holds authored content. Critically, **it does not know what a region is.**
A module registers a kind at init and supplies the normalizer; the engine
only knows about identity, storage, listing and validation-by-delegation.
That is what keeps "add a weather axis" a data-file edit rather than an
engine edit.

```js
ctx.documents.registerKind('region', {
  normalize: normalizeRegionRecord,   // state/regionDefaults.js, already exists
  seedDir: 'content/regions'          // built-ins shipped with the app
});
```

API: `list(kind)` returns an index of `{ id, name, builtIn }`;
`get(kind, id)` returns a normalized record; `save(kind, id, record)`
normalizes and writes; `delete(kind, id)` removes a user document and
falls back to the built-in of the same id if one exists.

`normalize` runs on **every** load, not on a version bump. That is the
whole migration story: a document written six months ago, a partial
document, or one a person hand-edited all come back current with defaults
filled in. `state/regionDefaults.js`'s `normalizeRegionRecord()` already
does exactly this and is already trusted to guard the running weather
engine, so this generalizes a proven thing rather than importing a
pattern. Add a `schemaVersion` field so `normalize` can branch when it one
day genuinely needs to, but do not build the branching until it does.

Each document is one JSON file. Built-ins ship under `content/`, user
documents live in a separate user content directory and shadow a built-in
of the same id, which is exactly the override model `regionModule` has
today. One file per document is what makes them diffable, committable and
shareable, which is the point.

### WorldState (new)

A namespaced key-value store of live simulation values, with declared
ownership.

```js
// in a module's init:
ctx.world.own('environment.temperatureC', 12);
ctx.world.own('party.gold', 0, { min: 0 });
```

Three operations:

- `get(path)` — anyone.
- `set(path, value)` — **only the module that declared `own(path)`.**
- `add(path, delta)` — **anyone.**

That split is the whole concurrency design, and it is why no scheduler,
staged writes or conflict resolution are needed.

Absolute writes lose data when they collide: two modules setting
`temperatureC` in one tick means one value silently vanishes. Relative
writes cannot: `+50` then `-30` is the same as `-30` then `+50`. So
absolutes get one owner and deltas get many. Gold is the case that proves
it — a treasure module adds and a downtime module spends, both perfectly
legitimate, both expressed as `add`.

Two modules calling `own()` on the same path is a startup error, not a
convention. `set()` on a path you do not own is an error too. **That makes
the design smell mechanically detectable instead of a judgment call**,
which is the only reason a rule like this survives six months of absence.

### Reads are declared too

A module also declares what it reads, in `init()`:

```js
ctx.world.own('environment.temperatureC', 12);
ctx.world.reads('environment.regionId', 'environment.season');
```

Once every module has registered, the engine checks that every declared
read has a matching `own()` somewhere. A path nobody owns is a startup
error.

This exists to close the one real weakness in putting state behind string
paths: without it, renaming `environment.temperatureC` silently yields
`undefined` in three modules and you find out weeks later, with no
`getModule('weather')` call to grep for. With it, a rename is a crash on
launch. That is the difference between a convention and a rule.

Two things fall out of it for free, and both are worth more than the one
line of ceremony they cost:

- **A module's `init()` becomes its complete data interface.** Read the
  first ten lines and you know everything that module touches, without
  reading the other seven hundred.
- **The dependency graph becomes derivable.** The engine knows every
  owner and every reader, so it can print the module dependency map
  rather than the map being a diagram in `Specification/` that drifts out
  of date. That is the overview this whole redesign started from, and it
  should be generated, not drawn.

### Random (new, tiny)

```js
ctx.random()            // 0..1
ctx.random.int(1, 20)
ctx.random.pick(weightedEntries)
```

Seeded per campaign, with the seed held in world state so it persists and
restores. Today five modules call bare `Math.random()`
(`weatherModule.js:89,92,98,382,504`, `encounterModule.js:34,85,103`,
`foodModule.js:77`, `battleModule.js:315`) and `weightedPick()` is private
to `encounterModule.js:37`.

The point is not deduplication, it is that **the simulation is currently
untestable end to end.** You can unit-test a function, but you cannot
assert "this campaign, run for thirty game days, produces this weather."
With a seeded source you can, and that is the difference between believing
the architecture is solid and being able to demonstrate it.

Constraints (`{ min: 0 }`, `{ min: 0, max: 'party.hpMax' }`) live on the
field, declared once with the data, rather than being re-checked by every
module that touches it. That is a real reason to move state to the engine
rather than an incidental benefit: today the floor on food units is
`foodModule`'s business and would have to be duplicated by anything else
that ever subtracts.

Namespaces are just the first path segment: `environment`, `party`,
`battle`. No enforcement needed beyond convention and the ownership check.

### Scheduler (new, small)

```js
ctx.schedule.in(minHours, maxHours, () => this.rollEncounter(ctx));
ctx.schedule.at(gameTime, fn);
```

Deadlines live in world state, owned by the engine. That means restore is
automatic and `clock-timeJumped` repair happens in one place instead of
four (`moonModule.js:29`, `seasonModule.js:30`, `encounterModule.js:58`,
`weatherModule.js:177`). This deletes both copies of the duplicated
scheduler.

### EventBus, message routing, persistence (unchanged)

`emit`/`on` stay as they are — they are the right shape and cost nothing.
Message routing stays `moduleId.action` split on the first dot.
Persistence changes only in what it writes (see below).

## The module contract, after

```js
class GameModule {
  id = 'weather';

  init(ctx) {}                            // declare owned paths, register document kinds, subscribe
  tick(ctx) {}
  handleMessage(action, payload, ctx) {}
}
```

Three methods. **`serialize()` and `deserialize()` are gone**, because the
engine owns the state and therefore owns persisting it. That removes
roughly 150 lines of hand-written, hand-validated boilerplate across
twelve modules, and removes an entire class of bug where a field is added
to a module and forgotten in one of the two.

**`ctx.getModule()` is gone.** Nobody reads a module, because modules hold
nothing worth reading. The four unguarded
`ctx.getModule('region').region()` calls do not get fixed — they stop
existing.

What a module is, stated positively: **a module is policy.** It decides
how a value evolves, what a roll means, what a document should contain,
and when something should happen. It owns no data anyone else needs.

## File layout: a module is a folder

Splitting state out of a module costs locality — "how does weather work"
stops being answerable by opening one file. Co-location is what buys it
back:

```
modules/weather/
  index.js      the module: init, tick, handleMessage. Policy only.
  paths.js      its own() and reads() declarations, in one place
  schema.js     its document normalizer, if it registers a document kind
```

The concerns stay separated, but the unit you open is still one thing.
`modules/weather/paths.js` is also the fastest possible answer to "what
does this module touch," and it is the file to read first when returning
to the code cold.

This replaces the current flat `modules/*.js`. The same applies on the
client, where a UI module's folder holds its script and its CSS together —
see `module-boundaries.md`, "A module owns its CSS," and the todo that
implements it.

## Class diagram

```mermaid
classDiagram
    class GameEngine {
        -modules Map
        -DocumentStore documents
        -WorldState world
        -Scheduler scheduler
        -EventBus events
        +registerModule(module) void
        +tick() void
        +handleMessage(msg) void
        +snapshot() object
    }

    class DocumentStore {
        -kinds Map
        -documents Map
        +registerKind(kind, normalize, seedDir) void
        +list(kind) DocumentIndex[]
        +get(kind, id) object
        +save(kind, id, record) void
        +delete(kind, id) void
    }

    class WorldState {
        -values Map
        -owners Map
        -readers Map
        -constraints Map
        +own(path, initial, opts) void
        +reads(...paths) void
        +get(path) any
        +set(path, value) void
        +add(path, delta) void
        +verifyDeclarations() void
        +dependencyGraph() object
    }

    class Scheduler {
        +in(minHours, maxHours, fn) handle
        +at(gameTime, fn) handle
        +cancel(handle) void
    }

    class Random {
        -seed number
        +call() number
        +int(min, max) number
        +pick(weightedEntries) object
    }

    class EventBus {
        +on(event, handler) void
        +emit(event, payload) void
    }

    class EngineContext {
        +gameTime number
        +documents DocumentStore
        +world WorldState
        +schedule Scheduler
        +random Random
        +emit(event, payload) void
        +on(event, handler) void
    }

    class GameModule {
        <<interface>>
        +id string
        +init(ctx) void
        +tick(ctx) void
        +handleMessage(action, payload, ctx) void
    }

    class RegionDocument {
        <<document>>
        +id string
        +name string
        +schemaVersion number
        +temperature object
        +weatherStates object[]
        +wildlife object[]
        +food object
        +themeId string
    }

    class CharacterDocument {
        <<document>>
        +id string
        +name string
        +schemaVersion number
        +abilities object
        +proficiencies object
        +armorClass number
        +hpMax number
    }

    GameEngine *-- DocumentStore
    GameEngine *-- WorldState
    GameEngine *-- Scheduler
    GameEngine *-- Random
    GameEngine *-- EventBus
    GameEngine "1" o-- "many" GameModule
    GameEngine ..> EngineContext : builds per tick and message

    EngineContext --> DocumentStore : exposes
    EngineContext --> WorldState : exposes
    EngineContext --> Scheduler : exposes
    EngineContext --> Random : exposes

    DocumentStore --> RegionDocument : holds
    DocumentStore --> CharacterDocument : holds

    GameModule ..> WorldState : owns some paths, reads any
    GameModule ..> DocumentStore : registers a kind, reads and writes documents
    GameModule ..> GameModule : never
```

Note the last line. Under this design there is no arrow between modules at
all — not a read, not a `getModule`, nothing. Every interaction is through
world state, a document, or an event.

## What one tick looks like

```mermaid
sequenceDiagram
    participant Server as server.js
    participant Engine as GameEngine
    participant World as WorldState
    participant Docs as DocumentStore
    participant Weather as WeatherModule

    Server->>Engine: tick()
    Engine->>Weather: tick(ctx)
    Weather->>World: get('environment.regionId')
    World-->>Weather: 'temperate-inland'
    Weather->>Docs: get('region', 'temperate-inland')
    Docs-->>Weather: normalized region record
    Note over Weather: policy: step each axis toward its target
    Weather->>World: set('environment.temperatureC', next)
    Engine->>World: snapshot()
    World-->>Engine: { environment: {...}, party: {...}, battle: {...} }
    Engine-->>Server: { world, documents }
    Server->>Server: broadcast to GM panel and displays
```

The weather module reads the pointer from world state, reads the
definition from the document store, applies its policy, and writes one
value back. It stores nothing.

## Persistence

Two files instead of one, because the two layers have genuinely different
lifetimes.

- `content/**/*.json` — documents. One file per document. Committable to
  git, shareable between campaigns, diffable, hand-editable.
- `save-state.json` — world state only. One campaign's live values.
  Disposable; deleting it resets the session without losing any authored
  content.

Today `save-state.json` is 46KB with both mixed together, which is why a
region you spent an hour authoring is buried inside a runtime save you
cannot meaningfully read or share. This is the most immediately useful
consequence of the whole design and the reason to do the document layer
first.

## Wire format

The broadcast becomes `{ world, documents, serverNow }` — world state
namespaced by domain, plus the documents the clients need. Client modules
read `state.world.environment.temperatureC` instead of
`state.weather.temperatureC`.

Send all documents, as today: `regionModule.serialize()` already puts the
whole catalog on the wire every second and it is fine at this scale. If it
ever stops being fine, send the index plus the active documents and add a
fetch — but do not build that first.

## Migration

The user's own stated failure mode is starting too many things at once, so
this is sequenced to be shippable at every step, with both patterns
coexisting in the middle. The engine can serialize world state **and** ask
not-yet-migrated modules for their slice, which is what makes it
incremental rather than a flag day.

**Phase 1 — document layer only.** Add `DocumentStore`. Move regions onto
it; they are most of the way there already. Then move characters, which
gains them a catalog, a normalizer and shareable files. Split
`save-state.json`. No module loses its world state, no wire format change
beyond where documents live. Ships on its own and delivers the
git-committable character sheets.

**Phase 2 — world state, one namespace.** Add `WorldState` and
`Scheduler`. Migrate `environment` first (clock, season, moon, weather,
region selection): declare ownership, delete those modules'
`serialize`/`deserialize`, delete both copies of the scheduler. Update the
display shell and the display modules that read those slices.

**Phase 3 — `party`, then `battle`.** Same shape. `battle` last: it is the
one with `secondActionByCharacterId`, which stops being a workaround and
becomes ordinary world state.

**Phase 4 — remove the compatibility path.** Delete the engine's ability
to ask a module for a slice, delete `ctx.getModule()`, rewrite
`ARCHITECTURE.md`.

Each phase ends with `Specification/smoke-checklist.md` passing and the
existing tests green.

## How this gets proven

The validation spike raises confidence from 7 to 9 by checking the design
against the code. Getting past 9 is a different kind of thing: three of
the four costs this document accepts have already been designed out above
(declared reads kill the invisible rename, co-location buys back
locality, the seeded RNG makes the simulation testable end to end). The
fourth cannot be designed out. It has to be earned:

> **Delete one module, and add one module, and have both be trivial.**

That is the only evidence that matters, because it is the thing the whole
redesign is for. Neither half is tested by any amount of reading.

For the *add* side, `todos/open/2026-08-18-track-party-size-and-level.json`
is the natural candidate — party size and level are exactly a document
field plus a policy, with nothing else to them. If that lands as one
folder and one registration line, the design works.

For the *delete* side, pick a module the review's keep/decouple/delete
verdict marks for removal and actually remove it. Nothing else in this
plan tests removal, and removal is the half the user originally asked
for.

Do not treat either as a milestone to schedule. They are what should
happen naturally the first time you add and remove something, and if it
does not feel trivial when it happens, that is the signal to come back to
this document.

## What this does not solve

Stated plainly so it is not discovered later as a disappointment.

**Coupling moves, it does not vanish.** Three modules reading
`world.environment.temperatureC` still break together if that path is
renamed, and now there is no `getModule('region')` call to grep for. The
mitigation is that paths are greppable strings and `own()` declarations
make every writer findable; the honest position is that this is
acceptable at one-repo, one-developer scale and would not be at a larger
one.

**Locality is reduced, though not as badly as first assessed.**
`modules/weatherModule.js` is 717 lines but "how does weather work" is
answered in one file. Afterwards it is answered across the region document
schema, the `environment` namespace, and the module's policy. Co-locating
those in `modules/weather/` (see "File layout" above) means the unit you
open is still one thing, and `paths.js` makes the data dependencies
readable in seconds rather than by scanning seven hundred lines. That is a
genuine mitigation, but it is not a full answer: three files is still more
than one, and the namespacing has to carry the rest.

**The engine gets bigger.** `DocumentStore`, `WorldState` and `Scheduler`
are probably 250-400 lines together. That is a fair trade against ~150
lines of serialize boilerplate, two duplicated schedulers and four
duplicated time-jump handlers, but it is a trade and not a free win. If
the review finds the real number is much higher, that is a reason to stop
at Phase 1.

**Nothing here makes the app smaller.** The user's separate concern —
"parts of the app that I would like to remove" — is addressed only
indirectly, by making removal safe. Deciding *what* to remove is the
review task's keep/decouple/delete verdict, not this design.

## Open questions

1. Where does the user content directory live, and is it gitignored? The
   argument for tracking it is that authored regions and characters are
   exactly what you would want in version control. The argument against is
   that it is per-machine campaign data. Possibly: built-ins tracked,
   user content gitignored but trivially copyable.
2. Do the two clients need documents at all, or only the active ones plus
   an index? Deferred deliberately (see Wire format), but it is the first
   thing to revisit if the broadcast gets heavy.
3. Does `normalize` belong to the module that registers the kind, or
   alongside the document as data? Today `normalizeRegionRecord` is code
   in `state/regionDefaults.js`. Keeping it code is simpler and is
   assumed here; a declarative schema would be more uniform and more
   ceremony.
4. Should `add(path, delta)` emit an event automatically so modules can
   react to "gold changed" without polling? Probably yes, but it is not
   needed until something wants it.
