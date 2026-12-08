# Engine and modules — the proposed definition

## Status

This file was a proposal. Most of it is now **built**:
`engine/worldState.js`, `engine/scheduler.js`, `engine/random.js` and
`engine/documentStore.js` all exist, and `modules/time`, `modules/season`,
`modules/moon`, `modules/region`, `modules/weather` and `modules/characters`
hold no state of their own. The `party` and `battle` namespaces are the
remaining proposal. See `## Validation` at the end for what was measured and
what changed as a result.

`ARCHITECTURE.md` describes the contract as built, including the
coexistence rules for the seven modules that still hold their own state.
Where the two files disagree, this one describes the destination and that
one describes the road.

Scoped across a conversation on 2026-09-05.
`todos/archive/done-2026-09-05-architecture-review-for-lower-coupling.md`
holds the raw reasoning, the evidence gathered, and the questions this
document answers.

**Confidence: 9 out of 10**, up from 7. Three analysis stages and two real
migrations have now been checked against the code rather than reasoned
about. What raised it: single-writer-per-field held with zero
counterexamples, `weatherModule` decomposed, the client migration cost 64
lines rather than the feared week, the derived dependency graph and
crash-on-rename both work as advertised, and the document layer delivered
its promised payoff exactly — `save-state.json` went from 46KB to 3.7KB, and
deleting it entirely now loses a session while every authored region and
character sheet survives as its own file.

What keeps it off 10 is one thing, and it is not a doubt about the design:
the "delete one module, add one module, and have both be trivial" test has
still not been run, and nothing else substitutes for it. The line-count
result also stands as recorded below — this design is not justified by the
lines it removes, and should not be argued for on that basis.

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

### DocumentStore (built)

`engine/documentStore.js`. Holds authored content. Critically, **it does not
know what a region is.** A module registers a kind at init and supplies the
normalizer; the engine only knows about identity, storage, listing and
validation-by-delegation. That is what keeps "add a weather axis" a
data-file edit rather than an engine edit.

```js
ctx.documents.registerKind('region', {
  normalize: normalizeRegionRecord,   // modules/region/schema.js
  seedDir: 'regions'                  // built-ins shipped with the app
});
```

API: `list(kind)` returns an index of `{ id, name, builtIn }` in natural id
order; `get(kind, id)` returns a normalized record; `all(kind)` returns
every record keyed by id; `save(kind, id, record)` normalizes and writes;
`delete(kind, id)` removes a user document and falls back to the built-in of
the same id if one exists; `has` / `hasUser` distinguish "resolves" from
"the user has a file here".

`normalize` runs on **every** load, not on a version bump. That is the whole
migration story: a document written six months ago, a partial document, or
one a person hand-edited all come back current with defaults filled in.
`modules/region/schema.js` already did exactly this and was already trusted
to guard the running weather engine, so this generalized a proven thing
rather than importing a pattern.

There is no `schemaVersion` field. The proposal suggested adding one "so
`normalize` can branch when it one day genuinely needs to"; building the
store showed that normalize-from-defaults already handles every case that
has come up, and an unused version field is an invitation to build the
branching nobody needs yet. Add it the day a document genuinely cannot be
repaired from defaults alone.

Each document is one JSON file. Built-ins ship under `content/<kind>/` and
are tracked in git; user documents live in `user-content/<kind>/`, are
gitignored, and shadow a built-in of the same id. One file per document is
what makes them diffable, committable and shareable, which is the point.

Ids become filenames, so they are validated rather than sanitised: anything
with a slash, a space, or a leading dot is refused. A silently-renamed
document is worse than a refused one.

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

`in()` stores `minHours`/`maxHours` on the job at registration, and every
later roll of that key uses the stored pair. A module whose interval is not
a constant — `modules/weather`, whose cadence is per region *and* per
season — has to call `in()` again with the new bounds when its inputs
change. `reroll()` is not that: it throws the current deadline away and
rolls a fresh one against the bounds already stored, which is what
`modules/encounter` wants (a fixed interval, invalidated by a region
change) and not what a changed interval needs. Re-registering is safe
mid-cycle: `in()` runs the same `_adoptable` check it uses on a restored
deadline, so a pending deadline the new bounds could still have produced is
kept and one further out than the new maximum is rerolled.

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

Three directories, in practice:

- `content/<kind>/*.json` — the shipped built-ins. Tracked in git.
- `user-content/<kind>/*.json` — what the GM authored. Gitignored, because
  it is per-machine campaign data, but it is a directory you can copy
  wholesale to move a campaign to another machine or hand a character to
  another GM.
- `save-state.json` — world state only, and nothing else. Disposable.

The last two live in a per-user **data folder**, not the code folder
(`engine/dataDir.js`): `~/Library/Application Support/Dungeon Helper/` on a
Mac, `%APPDATA%\Dungeon Helper\` on Windows, `$XDG_DATA_HOME/dungeon-helper/`
(default `~/.local/share/`) elsewhere. `WT_DATA_DIR` overrides it, for a
hosted server's persistent volume. Only `content/` stays with the code, since
it ships with it. The point is that updating the code (a `git pull`, or
installing a new version of the desktop app) can never touch a campaign. On
startup `startServer()` in `server.js` calls `migrateLegacyData(__dirname)`, which
moves a pre-data-folder `save-state.json` and `user-content/` out of the code
folder once. It then calls it again for each of `OLD_DATA_DIRS`, the data
folders under the app's old names, newest first (Storm Haven, then Weather And
Time; `storm-haven` and `weather-and-time` on Linux), so renaming the app to
Dungeon Helper didn't strand a campaign. An item the data
folder already has is left behind and logged rather than overwritten. Tests
never touch the data folder: they pass temp paths to
`loadSnapshot`/`saveSnapshot` and `documentDirs` to `GameEngine`, and
`test/server.test.js` sets `WT_DATA_DIR` to a temp folder and starts the
server with `migrate: false`.

**Measured:** `save-state.json` went from 46KB to **3.7KB**, and deleting it
now loses the session — the clock, the weather, the current fight — while
every authored region and character sheet survives untouched. That is the
distinction this whole layer exists to draw, and it is now literally true
rather than aspirational.

A document is written the instant it is authored, not on the 30-second save
interval. A file you cannot find on disk immediately after saving it is not
really a file.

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

1. ~~Where does the user content directory live, and is it gitignored?~~
   **Answered by building it.** Built-ins are tracked under `content/`; the
   GM's own documents live in `user-content/`, gitignored, and shadow a
   built-in of the same id. Copying that one directory moves a campaign's
   authored content to another machine.
2. Do the two clients need documents at all, or only the active ones plus
   an index? Still deferred (see Wire format). The whole catalog is ~26KB on
   the wire once per second, which is fine at this scale; the index is
   already sent separately, so switching to index-plus-fetch is a change to
   `all(kind)` and the two clients that read it, not to the store.
3. ~~Does `normalize` belong to the module that registers the kind, or
   alongside the document as data?~~ **Answered by building it.** It is code,
   in the module's `schema.js`. Two of them exist now
   (`modules/region/schema.js`, `modules/characters/schema.js`) and they are
   different enough in shape — one guards a live simulation, the other fills
   in a stat block — that a declarative schema language would have to cover
   both, and would be more ceremony than the two functions it replaced.
4. Should `add(path, delta)` emit an event automatically so modules can
   react to "gold changed" without polling? Probably yes, but it is not
   needed until something wants it. Unchanged.
5. **New: does a character's current HP belong on the document?** It is on
   the sheet today, and that is deliberate — splitting it out would mean the
   GM's HP edits and their AC edits went to two different stores through the
   same form. But it does mean a committed character file carries whatever
   HP they happened to be on. Revisit if character files start churning in
   git for no interesting reason.
## Validation

Carried out on 2026-09-05 by `todos/archive/done-2026-09-05-validate-engine-redesign.md`,
which is where the stage-by-stage detail lives. This section is the verdict
and the numbers.

### Stage 1 — single-writer-per-field: **passes**

63 fields across the twelve server modules. Zero have two absolute writers.
All eighteen `ctx.getModule()` call sites are reads; nothing assigns through
one. All eleven relative writes (`+=`/`-=`) sit inside the owning module.
`foodModule.foodUnits` is the proposal's own gold example in miniature —
three writers, every one clamped to `Math.max(0, …)`, which is exactly
`add()` plus `{ min: 0 }`.

The "no staged writes, no conflict resolution, no system ordering" argument
therefore stands, and `WorldState#own` now makes a future violation a
startup error rather than a judgment call.

### Stage 2 — `weatherModule` decomposes: **passes, and found a fifth category**

All twenty instance fields sorted: thirteen world state, three derived, one
scratch, two that vanish, one that became a scheduler deadline. The three
specific fields the spike was told to interrogate all resolved as the
proposal predicted — `_axisTransitions` is genuinely scratch (the old
`deserialize()` already threw it away on every restore, proving losing it is
harmless), `_lastKnownGameTime` and `_lastPrecipSeasonal` vanished entirely
(both existed only because `serialize()` had no `ctx`), and
`snowAccumulation` is world state.

**What the four categories were missing: a projection.** Weather's four
transitioning axes have two values, not one — the ground truth that steps
once per cadence, and the eased value every client renders. Before this,
that distinction hid inside `serialize()`, which quietly emitted the eased
values while the module kept the raw ones. A projection is not a document,
not scratch (nobody may ignore it), and not policy; if the engine had simply
snapshotted world state, the easing feature would have died silently.

The fix is small and does not change the design's spine: the module writes
both, under `environment.weather.*` (projected) and
`environment.weather.truth.*` (ground truth), and republishes the projection
whenever the clock moves. See `modules/weather/paths.js`, which explains the
split at the point of use.

Two smaller notes. `lightningActive` and `currentWeather` are derived values
that double as **edge memory** — the previous value is what decides whether
`weather-lightningStruck` / `weather-changed` fires — so the one-line test
("re-derivable and private? scratch") gives the wrong answer for them; they
are world state. And `windLevel` turned out to be a stored field whose four
writers were all `windBand(this.windPct)`; it is now derived.

### Stage 3 — client migration cost: **passes, cheaper than feared**

92 occurrences across 79 lines in 21 of 28 client files, not the "low
hundreds" the proposal braced for. The actual rewrite touched **64 lines**.
Two files carried a third of it. `public/shared/format.js` needed no change
at all, because `describeGameTime` already takes destructured objects rather
than reaching into a state slice.

It split into two renames rather than one: roughly 78 world-state reads to
`state.world.<namespace>.<field>`, and roughly 14 region/character
*document* reads that stay on their module slice until the document store
lands.

**One amendment this forced.** Flat namespaces do not work.
`environment.window` is a bad name for the moon's rise/set span, and
`public/gm/modules/clock.js` passes its whole slice as an object into
`describeGameTime`. Paths are therefore sub-grouped —
`environment.weather.temperatureC`, `environment.moon.window` — which costs
nothing, keeps the rename one-for-one, and preserves the "pass the slice"
idiom. The proposal's "namespaces are just the first path segment" is still
true; there are simply more segments after it.

### Stage 4 — the migration: **built, and it works**

Everything below is measured, not estimated. Non-blank, non-comment lines.

| | |
|---|---|
| `worldState.js` + `scheduler.js` + `random.js` | **+262** |
| `gameEngine.js` + `engineContext.js` | **+25** |
| the five migrated modules (net) | **+62** |
| the four unmigrated modules touched | **−28** |
| **net** | **+321** |

The three new primitives came in at 262 lines, inside the proposal's
guessed 250-400. But the **net is worse than predicted, not better**, and
the pass criterion "net line count a wash or better" is **not met.**

Where it went: 113 lines of `serialize`/`deserialize` were deleted from the
five modules (23 of which come back in `modules/region`, which still carries
a document-only pair until Phase 1). Against that, ownership declarations
cost 39 lines and the five `paths.js` files cost 61. The trade is close to
even before the primitives are counted, and the primitives are pure
addition.

**This does not get better with scale in the way the proposal implied.**
The remaining seven modules hold roughly 123 lines of serialize boilerplate
and would pay a similar declaration cost, so `party` and `battle` will be
close to a wash too. The honest position: *this design does not pay for
itself in line count, and should not be argued for on that basis.* What it
actually buys, all of it now demonstrated rather than asserted:

- **The dependency graph is derived, not drawn.** `engine.dependencyGraph()`
  prints every arrow from a real `own()`/`reads()` declaration. It cannot
  drift out of date the way a diagram in this folder can.
- **A rename is a launch crash.** `verifyDeclarations()` names both the path
  and the module reading it. This is the single largest win for the
  six-month-absence goal, and it is the thing a convention could never do.
- **Both duplicated schedulers are gone**, along with the disagreement
  nobody decided on purpose — `encounter` persisted its deadline and
  `weather` did not.
- **The simulation is replayable.** Every roll draws from one seeded stream
  whose position is saved, so "this campaign, run for thirty game days,
  produces this weather" is now an assertable statement.
- **Policy is pure and separately testable.** `modules/weather/policy.js`
  holds the simulation rules as functions of their arguments; its tests need
  no engine, no `ctx` and no module instance.

### Three things the analysis stages did not predict

**The test suite was the largest hidden cost.** 184 lines of test code
reached into module instance fields directly, 139 of them in
`weatherModule.test.js`, and none of the proposal's four unverified items
covered tests. Rewriting them was not a rename: it meant extracting the
weather rules into `policy.js` as pure functions. That turned out to be an
improvement rather than a tax — the tests no longer know the module's
internal shape — but it was unbudgeted work, and the same bill is waiting
for `party` and `battle`.

**Persisting scheduler deadlines introduced a failure mode the old design
could not have.** The hand-rolled schedulers rescheduled from scratch on
every startup, so a bad deadline was impossible. A persisted one is not: a
deadline far enough in the future never fires, and the symptom is "the
weather stopped changing" with no error anywhere. `Scheduler#_adoptable`
now rejects any restored deadline further out than the job's own maximum
interval. This was caught in the running app, not by a test — worth
remembering when the same trade is made again.

**A registration-time clock is not the same as a tick-time clock.** A
scheduler that learns `gameTime` only from `tick()` rolls its first deadline
against zero, because `in()` runs during a module's `init()`. On a campaign
whose clock sits centuries before the Unix epoch, that puts every deadline
about six hundred years away. The scheduler now takes a `now` function.

### `clock-timeJumped` fires on every tick

Not a finding about this design, but it shapes it. `modules/time` emits
`clock-timeJumped` from `tick()` as well as from a jump, so it is the
per-tick heartbeat wearing a misleading name — which is why six modules
have an empty `tick()` and do all their work in that handler. The scheduler
removes the *deadline* duplication, but "recompute myself whenever the clock
moves" is a different job and still belongs to that event. Anything migrated
to the scheduler must not lose the heartbeat.

### Still open after this pass

- **`soundModule.serialize()` has a side effect**: it drains `oneShotQueue`
  so each sting is broadcast exactly once. Deleting `serialize()` breaks
  thunderclaps. That module needs an explicit outbox the engine drains
  after broadcasting, and the design has to name it before Phase 3.
- **Namespaces are undecided for four modules**: `encounter`, `sound`,
  `theme` and `treasure` have no home in `environment`/`party`/`battle`.
- **`peek()` is a temporary shim.** Unmigrated modules still degrade
  gracefully when a module they read is unregistered, and that convention is
  incompatible with `get()`'s "an unowned path is a crash" rule.
  `WorldState#peek` bridges the two and must be deleted along with
  `ctx.getModule()`.
- **The real test has not been run.** "Delete one module, and add one
  module, and have both be trivial" is still the only evidence that matters,
  and no amount of migration substitutes for it.

### Phase 1 — the document layer: **built, and it paid off as advertised**

Done 2026-09-06. `engine/documentStore.js`, regions and characters both on
it, `save-state.json` split.

This is the phase the design was most confident about, and it is the one
that behaved exactly as predicted — unlike the world-state inversion, which
cost more than expected. The reason is the one the proposal gave: regions
were already a document store with a catalog, an override layer and a
normalizer, so this generalized something that already worked rather than
introducing a pattern.

**Measured:**

| | |
|---|---|
| `save-state.json` | 46KB → **3.7KB** |
| `engine/documentStore.js` | +117 sloc |
| `modules/region` (index + paths + schema, vs. module + regionDefaults) | 225 → 221, **−4** |
| `modules/characters` (index + schema, vs. the old module) | 106 → 109, **+3** |

So: the modules are a wash, and the engine grew by 117 lines. **The line
count is not the argument here either** — same conclusion as the world-state
result below, reached from the opposite direction. What the 145 lines bought
is the save-file split, and characters getting a catalog and a normalizer
they never had while staying the same size.

The one place it is unambiguously cheaper is what *isn't* there:
`modules/characters` has no `serialize`/`deserialize` at all, and neither
does `modules/region`. Persistence stopped being something a module author
writes.

**What characters gained.** They had no catalog, no override layer and no
normalizer — a plain array with no validation, while regions next door had
all three. That inconsistency was one of the clearest symptoms that the
engine had no rule about what it owned. A character is now one JSON file
carrying its own id, and `modules/characters/schema.js` rebuilds a complete
sheet from whatever partial input it is handed, on every load.

**What was dropped from the proposal.** No `schemaVersion` field.
Normalize-from-defaults already handles every case that has come up, and an
unused version field is an invitation to build branching nobody needs. Add
it the day a document genuinely cannot be repaired from defaults alone.

**What was added that the proposal did not mention.**

- `hasUser(kind, id)` alongside `has()`. `has()` asks "can this id be
  resolved"; `hasUser()` asks "is there a file of the user's here". The
  difference matters the moment anything decides whether writing would
  clobber something a person made — and getting it wrong is silent. The
  one-shot save migration had this exact bug on its first draft: it skipped
  an *edited* built-in because `has()` resolved to the shipped version
  underneath, discarding precisely the edit it existed to rescue.
- Id validation. Ids are filenames now, so `../escape` and `has space` are
  refused rather than sanitised. A silently-renamed document is worse than a
  refused one.
- Natural-order sorting on the index, so `char-2` precedes `char-10`. The
  index drives render order in the GM panel, so a surprising order there is
  visible.
- Corrupt-file tolerance. One unparseable JSON file is skipped with a
  warning rather than taking the whole catalog down. Hand-editable files
  mean hand-edit mistakes.
A one-shot `engine/migrateLegacySave.js` was written to lift authored
regions and character sheets out of a pre-split `save-state.json`, then
**deleted**: the only save files in existence held test data, so there was
nothing to rescue and the migration was pure carrying cost. Recorded here
because the bug it had on its first draft is the interesting part — see
`hasUser` above. If real authored content ever needs moving between
storage shapes again, that file is in the git history.

**A process note worth keeping.** Early test runs in this session wrote real
documents into the repo's `user-content/`, because the tests predated the
temp-directory helper. Those files then shadowed the built-in regions and
produced a failure that looked like a bug in the encounter roll. Any store
that writes to disk needs its writable layer redirected in tests from the
first line of code, not after the first surprise — `test/helpers/documents.js`
does that now, and every test engine takes a throwaway directory.

### Phase 2/3 — `party`, `battle`, and everything else: **built. The migration is complete.**

Done 2026-09-06, in one pass rather than the two the plan allowed, because
after the first six modules the shape was mechanical.

All twelve modules hold nothing. There is not one `serialize()` or
`deserialize()` left in `modules/`. `ctx.getModule()` is gone, `WorldState#peek`
is gone, and the engine no longer has any branch that asks a module for its
slice. `GameEngine.getModule(id)` survives as a registry lookup for the host
and for tests — a module cannot reach it, because `ctx` no longer carries it.

**The namespaces, and why.** The proposal named three and left four modules
homeless. The answer taken here is the user's own three-way split from the
architecture review — environment, party, battle — plus one more:

| | |
|---|---|
| `environment` | time, season, moon, region *selection*, weather |
| `party` | food (characters are documents) |
| `battle` | battle, encounter, treasure |
| `presentation` | sound, theme |

`encounter` and `treasure` sit under `battle` because that is where the user
put them when they first sketched the domains, and grouping exists to match
where a person will go looking. Encounter reads environmental things, but
what it *is* is the front end of a fight; treasure is loot, but what it *does*
is reveal itself when a fight ends. `presentation` is the one addition:
sound and theme are neither world nor party nor fight, they are how the whole
thing is dressed.

### The Outbox: a fifth kind of state, and it is not state

`soundModule.serialize()` drained its one-shot queue as a side effect of
being asked for its state. That was flagged before Stage 5.2 as the one thing
that would break when `serialize()` went, and the fix turned out to be worth
more than the bug.

A queued thunderclap is not a document, not world state (restoring one would
replay a storm from last Tuesday), not view state, and not private scratch —
everyone needs to see it. **It is a message.** `engine/outbox.js` names it as
one: `ctx.outbox.push(path, value)` appends, the broadcast carries it, and
`server.js` calls `engine.outbox.clear()` immediately afterwards. Delivery is
at-most-once by design; a tablet that connects a second after a thunderclap
should not hear it.

Two things improved by hoisting it out of the module:

- **It is explicit.** "Who drains this, and when" was previously a question
  you answered by finding three `serialize()` call sites and noticing that
  Node timers cannot preempt a synchronous block. That was the only thing
  keeping the 30-second autosave from swallowing a sting.
- **It is reusable.** The next module that needs a one-shot does not have to
  reinvent the trick, or discover it by reading SoundModule.

Verified in the running app: forcing lightning puts `thunderclap` in exactly
one broadcast frame out of five, and none after.

### Measured, with the data move separated out

| | |
|---|---|
| `engine/` (five new files plus changes) | **+431 sloc** |
| all twelve modules, code only | **−14 sloc** |
| **total code** | **+417 sloc** |
| `state/regions.js` (410 sloc of data) | → five JSON documents under `content/regions/` |
| `save-state.json` | 46KB → **3.3KB** |
| `serialize`/`deserialize` left in `modules/` | **0** |

The modules came out a wash overall, which is the same result Stage 4 found
for `environment` and Phase 1 found for documents, now confirmed across all
twelve. Six modules shrank (encounter −29, treasure −13, time −12, sound −9,
theme −6, region −4), two grew meaningfully (weather +50, for the projection
split), and the rest moved by single digits. **The engine is 431 lines bigger
and the modules are the same size.** That is the honest summary of what this
redesign costs, and it has now been measured three times rather than
estimated once.

### What actually changed, then

Not the line count. What changed is what a module *is*: three methods, a
`paths.js` that states its entire data interface, and no persistence code at
all. And what the engine can now do that it could not before —

- print the dependency graph from real declarations rather than a drawing
- refuse to start when a rename leaves a read unowned
- replay a campaign from a seed
- hand you a character sheet as a file you can commit
- deliver a one-shot notification exactly once, visibly

### Two things the last pass taught

**Declared reads delete "testable in isolation," and that is correct.**
`test/battleModule.test.js` used to register two modules; it now registers
six, because `BattleModule` declares reads on season and weather to guess a
fight's opening conditions. The old harness was not testing battle in
isolation — it was testing it against a *lie*, one the guard convention told
on its behalf. Making the dependency declared made the test honest, and the
test got longer. That is the trade, every time.

**World state has to be replaced, never mutated.** `battle.combatants` is an
array, and `c.initiative = n` on an entry pulled out of it still reaches the
wire, through the shared object reference, without anybody calling `set()`.
It "works", which is what makes it dangerous: the ownership rule is enforced
on `set()`, and a mutation route that bypasses `set()` bypasses the rule.
Every array and object write in `modules/battle` and `modules/encounter` now
builds a new value. Three tests caught this by holding a destructured
reference across a message and finding it stale — which is the right failure,
and worth leaving in the tests as documentation.
