# Dungeon Helper — module architecture

## Why this doc exists

This is the module system as built: the `GameModule`/`UIModule` contract,
the class diagrams, how today's code maps onto them, and how to add or
remove a module. It is the file to read first.

It started as the plan for splitting a single `GameState` class — which
owned the clock and the weather engine together, behind a hardcoded switch
statement in `server.js` — into an engine hosting independent modules. That
split is long done: `state/` now holds only data files, and adding a feature
is "write a module and register it" rather than "edit the same shared class,
the same switch statement, and both front-end scripts."

A second migration is in progress on top of it, moving state out of the
modules and into the engine. `engine-and-modules.md` is the design and the
destination; this file describes what is actually built, both shapes of
module, and the rules for the middle.

## The module contract

Every module implements the same three methods, and holds nothing.

```js
class GameModule {
  id = 'weather';

  init(ctx) {}                            // declare owned paths and reads, register document kinds, subscribe
  tick(ctx) {}                            // called ~once/second
  handleMessage(action, payload, ctx) {}  // e.g. action 'setWind' from a 'weather.setWind' message
}
```

There is no `serialize()` and no `deserialize()`. The engine owns the state,
so the engine persists it. There is no `ctx.getModule()` either: a module
holds nothing worth reading, so there is nothing to reach for.

A module is a folder:

```
modules/weather/
  index.js    the module: init, tick, handleMessage. When things happen.
  paths.js    its own() and reads() declarations. What it touches.
  policy.js   the domain rules as pure functions. What they mean.

modules/region/
  index.js
  paths.js
  schema.js   the normalizer for the document kind it registers.
```

**Read `paths.js` first.** It is the complete data interface in a few dozen
lines, and it is the fastest possible answer to "what does this module
depend on" — far faster than scanning `index.js`, and the reason returning
to a module after six months is a two-minute job.

### What a module is, stated positively

**A module is policy.** It decides how a value evolves, what a roll means,
what a document should contain, and when something should happen. It owns no
data anyone else needs, and it never touches another module. Every
interaction goes through world state, a document, an event, or the outbox.

### What `ctx` carries

- `ctx.gameTime` — the current game time, read from world state.
- `ctx.world` — `own(path, initial, opts)`, `reads(...paths)`, `get(path)`,
  `set(path, value)`, `add(path, delta)`. See `engine/worldState.js`.
- `ctx.documents` — `registerKind(kind, { normalize, seedDir })`,
  `list(kind)`, `get(kind, id)`, `all(kind)`, `save(kind, id, record)`,
  `delete(kind, id)`. See `engine/documentStore.js`.
- `ctx.schedule` — `in(key, minHours, maxHours, fn)`, `at(key, gameTime, fn)`,
  `reroll(key, gameTime)`, `cancel(key)`, `nextAt(key)`. See
  `engine/scheduler.js`.
- `ctx.random` — the seeded source: `random()`, `.int(min, max)`,
  `.pick(weightedEntries)`, `.oneOf(items)`. See `engine/random.js`.
  **Never call `Math.random()` in a module**; it makes the simulation
  unreplayable, and there is not one left in `modules/`.
- `ctx.outbox` — `push(path, value)` for a one-shot notification to the
  clients. See `engine/outbox.js`.
- `ctx.emit(event, payload)` / `ctx.on(event, handler)` — the event bus.

### The four kinds of state, and where each lives

This is the rule the codebase used to lack, and it decides everything else.

| | | |
|---|---|---|
| **Authored documents** | written by a person, outlive any campaign | the engine's `DocumentStore`, one JSON file each |
| **Live world state** | simulated, changes on a tick, one campaign | the engine's `WorldState`, by dotted path |
| **View state** | which GM page is open, tile order | the browser's `localStorage`, off the wire |
| **Private scratch** | re-derivable and private to one module | the module, never serialized |

The test, in one line:

> Does it survive the campaign? Document. Does it change on a tick? World
> state. Does the GM's browser care and nobody else? View state. Is it
> re-derivable and private? Scratch. Does it *decide* something? That's not
> state, that's a module.

Only two pieces of scratch exist in the whole app:
`modules/weather`'s interpolation ramps and `modules/time`'s wall-clock
bookmark. Anything in scratch you would be annoyed to lose on restart is
misfiled.

There is a fifth thing that is deliberately **not** state: a one-shot
notification, like a thunderclap. It goes in the outbox — delivered once with
the next broadcast, never saved, and meaningless a second later.

### Documents, in one paragraph

Authored content — region records, character sheets — lives in the engine's
`DocumentStore`, one JSON file per document. Built-ins ship under
`content/<kind>/` and are tracked in git; the GM's own documents live in
`user-content/<kind>/` in the per-user data folder (outside the code folder),
and shadow a built-in of the same id.
Deleting an authored document reveals the shipped one underneath if there is
one.

**The store does not know what a region is.** A module registers a kind and
hands over a `normalize(id, input)` function; the store only knows identity,
storage, listing, and validation-by-delegation. That is what keeps "add a
weather axis" a data-file edit rather than an engine edit.

`normalize` runs on **every** load, not on a version bump, and that is the
entire migration story: a document written six months ago, a partial one, or
one edited by hand comes back complete with any newly-added field filled in
from the defaults. There is no `schemaVersion` and no version branching, and
none should be added until a document genuinely cannot be repaired from
defaults alone.

A `save()` writes its file immediately rather than waiting for the 30-second
save interval, because authoring is a deliberate act and a file you cannot
find on disk right after saving it is not really a file.

### World state, in one paragraph

Live simulation values live in the engine, addressed by dotted path and
namespaced by domain: `environment.weather.temperatureC`, `party.foodUnits`,
`battle.combatants`, `presentation.theme.activeThemeId`. `get(path)` is open
to anyone. `set(path, value)` is restricted to the one module that declared
`own(path)` — because absolute writes lose data when they collide.
`add(path, delta)` is open to anyone again, because relative writes cannot.
That split is the entire concurrency design, and it is why there are no
staged writes, no conflict resolution and no system ordering anywhere in
`engine/`.

Two `own()` calls on one path is a startup error. A `set()` on a path you do
not own is an error. Constraints (`{ min: 0 }`) are declared once with the
field rather than re-checked by every module that touches it.

**Values are replaced, never mutated.** `battle.combatants` is an array, and
writing `entry.initiative = 9` on something pulled out of it would reach the
wire through the shared reference without anyone calling `set()` — which
means it would bypass the ownership check entirely. Build a new array.

### The four namespaces

| | |
|---|---|
| `environment` | time, season, moon, region selection, weather |
| `party` | food |
| `battle` | battle, encounter, treasure |
| `presentation` | sound, theme |

Plus two the engine owns: `schedule.*` for pending deadlines and `engine.*`
for the random seed.

The grouping is the user's own three-way split of the domains, with
`presentation` added for the two modules that are about how the thing looks
rather than what is happening. It exists for cognitive load: open
`world.environment` and you see everything environmental.

### Declared reads are the point

A module also declares what it reads, and `engine.verifyDeclarations()` —
called once from `server.js` after every registration — checks that every
declared read has a matching owner. A path nobody owns refuses to start the
app:

```
World state has undeclared paths:
  'environment.season.season' is read by 'weather' but owned by nobody
```

This exists to close the one real weakness of putting state behind string
paths: without it, renaming `environment.weather.temperatureC` silently
yields `undefined` in three modules and you find out weeks later, with no
`getModule('weather')` call to grep for. With it, a rename is a crash on
launch that names both sides.

Two things fall out of it for free. A module's `paths.js` is its complete
data interface. And the dependency map is **derived** —
`engine.dependencyGraph()` builds it from the real declarations, so it cannot
drift out of date the way a hand-drawn diagram can.

It also costs something, and the cost is correct: a module that declares a
read cannot be tested without the module that owns it. `BattleModule` reads
season and weather to guess a fight's opening conditions, so its test
registers six modules rather than two. The old two-module harness was not
testing battle in isolation; it was testing it against a guard convention
that hid the dependency.

## Server-side class diagram

```mermaid
classDiagram
    class GameEngine {
        -modules Map
        -WorldState world
        -Scheduler scheduler
        -Random random
        -EventBus events
        +loadSnapshot(snapshot) void
        +registerModule(module) void
        +verifyDeclarations() void
        +dependencyGraph() object
        +tick() void
        +handleMessage(msg) void
        +serialize() object
        +persistable() object
    }

    class DocumentStore {
        -kinds Map
        +registerKind(kind, normalize, seedDir) void
        +list(kind) DocumentIndex[]
        +get(kind, id) object
        +all(kind) object
        +save(kind, id, record) object
        +delete(kind, id) boolean
        +snapshot() object
    }

    class WorldState {
        -values Map
        -owners Map
        -readers Map
        -constraints Map
        +own(moduleId, path, initial, opts) void
        +reads(moduleId, ...paths) void
        +get(path) any
        +set(moduleId, path, value) void
        +add(moduleId, path, delta) void
        +peek(path, fallback) any
        +verifyDeclarations() void
        +snapshot() object
        +dependencyGraph() object
        +forModule(moduleId) object
    }

    class Scheduler {
        -jobs Map
        +in(key, minHours, maxHours, fn) key
        +at(key, gameTime, fn) key
        +reroll(key, gameTime) void
        +cancel(key) void
        +nextAt(key) number
        +tick(gameTime) void
    }

    class Random {
        +call() number
        +int(min, max) number
        +pick(weightedEntries) object
        +oneOf(items) any
    }

    class EventBus {
        -listeners Map
        +on(event, handler) void
        +emit(event, payload) void
    }

    class EngineContext {
        +gameTime number
        +deltaMs number
        +moduleId string
        +documents DocumentStore
        +world WorldState
        +schedule Scheduler
        +random Random
        +outbox Outbox
        +emit(event, payload) void
        +on(event, handler) void
    }

    class GameModule {
        <<interface>>
        +id string
        +init(ctx) void
        +tick(ctx) void
        +handleMessage(action, payload, ctx) boolean
    }

    class Outbox {
        -entries Map
        +push(path, value) void
        +snapshot() object
        +clear() void
    }

    class ClockModule {
        <<owns environment.time.*>>
        +setSpeed(n, ctx) void
    }

    class SeasonModule {
        <<owns environment.season.*>>
    }

    class MoonModule {
        <<owns environment.moon.*>>
    }

    class RegionModule {
        <<owns environment.region.*>>
        <<registers the 'region' document kind>>
        +recordFor(id) object
        +region() object
        +setRegion(id, ctx) void
        +saveRegion(id, region, ctx) void
        +deleteRegion(id, ctx) void
    }

    class RegionDocument {
        <<document>>
        +id string
        +name string
        +seasonalTemperature object
        +rainfall object
        +windProfile object
        +weatherStates object[]
        +wildlife object[]
        +food object
        +themeId string
    }

    class WeatherModule {
        <<owns environment.weather.*>>
        -_axisTransitions object
    }

    class WeatherPolicy {
        <<pure functions>>
        +stepMeanRevert(current, target, maxStep, strength, random) number
        +derivePrecipitation(cloud, temp, seasonal) object
        +rollPhenomenonId(region, season, conditions, random) string
        +synthesizeWeather(region, phenomenon, values) object
        +stepSnowAccumulation(current, conditions, hours) number
    }

    class FoodModule {
        <<owns party.*>>
    }

    class EncounterModule {
        <<owns battle.encounter.*>>
    }

    class EncounterTypeDefinition {
        <<data file>>
        +id string
        +label string
        +activation string
        +pools object
    }

    class CharacterModule {
        <<registers the 'character' document kind>>
        +list object[]
        +addCharacter(name, ctx) void
        +removeCharacter(id, ctx) void
        +updateCharacterSheet(id, sheet, ctx) void
    }

    class BattleModule {
        <<owns battle.*>>
    }

    class TreasureModule {
        <<owns battle.treasure.*>>
    }

    class SoundModule {
        <<owns presentation.sound.*>>
        <<pushes one-shots to the Outbox>>
    }

    class GraphicsThemeModule {
        <<owns presentation.theme.*>>
    }

    class WebSocketHub {
        -engine GameEngine
        -wss WebSocketServer
        +broadcast() void
        +onConnection(ws) void
    }

    GameEngine *-- Outbox
    GameEngine *-- DocumentStore
    GameEngine *-- WorldState
    GameEngine *-- Scheduler
    GameEngine *-- Random
    GameEngine "1" *-- "many" GameModule : modules
    GameEngine --> EventBus : uses
    GameEngine ..> EngineContext : builds per tick and message
    WebSocketHub --> GameEngine : drives

    WeatherModule ..> WeatherPolicy : all domain rules live here
    GameModule <|.. ClockModule
    GameModule <|.. SeasonModule
    GameModule <|.. MoonModule
    GameModule <|.. RegionModule
    GameModule <|.. WeatherModule
    GameModule <|.. FoodModule
    GameModule <|.. EncounterModule
    GameModule <|.. CharacterModule
    GameModule <|.. BattleModule
    GameModule <|.. TreasureModule
    GameModule <|.. SoundModule
    GameModule <|.. GraphicsThemeModule

    class CharacterDocument {
        <<document>>
        +id string
        +name string
        +sheet object
    }

    DocumentStore --> RegionDocument : holds
    DocumentStore --> CharacterDocument : holds
    RegionModule ..> DocumentStore : registers 'region', reads and writes
    CharacterModule ..> DocumentStore : registers 'character', reads and writes

    WeatherModule ..> DocumentStore : reads the region document by id
    EncounterModule ..> DocumentStore : reads the region's wildlife table
    EncounterModule --> EncounterTypeDefinition : loads plain data from encounterTypes.js
    FoodModule ..> DocumentStore : reads the region's food profile
    GraphicsThemeModule ..> DocumentStore : reads the region's themeId

    SeasonModule ..> ClockModule : reads environment.time.gameTime
    MoonModule ..> ClockModule : reads environment.time.gameTime (own cycle, no reference to daylightWindow)
    WeatherModule ..> SeasonModule : biases the roll on season-changed
    FoodModule ..> SeasonModule : scales foraging on season-changed
    FoodModule ..> ClockModule : listens for clock-dayChanged
    EncounterModule ..> ClockModule : rolls against gameTime
    SoundModule ..> WeatherModule : reacts to weather-changed
    SoundModule ..> ClockModule : reacts to clock-dayNightChanged
    SoundModule ..> EncounterModule : reacts to encounter-added
    GraphicsThemeModule ..> SeasonModule : reacts to season-changed
    TreasureModule ..> BattleModule : reacts to battle-stopped
    BattleModule ..> DocumentStore : reads a character's name and sheet
    BattleModule ..> CharacterModule : reacts to character-added/-removed
```

(Same diagram as the standalone `architecture-class-diagram.mermaid` file, kept here so the explanation and the picture stay together.)

Every dependency arrow between the migrated modules is also derivable at
runtime from the `own()`/`reads()` declarations — `engine.dependencyGraph()`
prints it. Where this picture and that output disagree, the output is
right.

## Region absorbs climate

"Climate" is not a top-level concept; it is one field on a bigger one. A **Region** is the answer to "where are the players standing," and everything place-dependent hangs off it: the seasonal temperature, cloud, wind and lightning profiles, the precipitation thresholds, the phenomena lists, the cadence, the wildlife and monster tables the encounter roll draws from, how scarce food and forage are, and a reference to the visual theme the display should skin itself with.

`modules/region` owns which region is currently selected — `environment.region.regionId`, a declared world-state path — and registers the `region` document kind. It deliberately runs no simulation of its own. Four modules (`weather`, `encounter`, `food`, `theme`) depend on it, and every one of them does the same two-step: read the selection by declared path, then read the record out of `ctx.documents`. None of them touches this module. The dependency arrows stay one-directional — four modules read the region, the region reads nobody — and swapping regions is one `region-changed` event each of them re-reads from.

The shipped region definitions live in `content/regions/*.json` — one file per region, plain data, add a file and it appears — with `modules/region/schema.js`'s `normalizeRegionRecord()` filling in anything a hand-written or GM-authored record leaves out, on every load. `regions-and-weather.md` has the full object shape and the starter regions.

## Where the pieces actually live

`state/gameState.js` is long gone. What was in it:

- The clock (`gameTime`, `running`, `speedMultiplier`, the
  real-time-to-game-time math) is `modules/time`, which owns
  `environment.time.*`. It also publishes the calendar date
  (`year`/`monthIndex`/`day`), refreshed only when a UTC day boundary is
  actually crossed rather than re-derived from `gameTime` by whoever needs
  it — so the server and both clients agree on "what day it is" from one
  value that changes exactly once per crossing, instead of three
  independent `new Date(gameTime)` calls on three different schedules (a
  per-frame interpolated one on the tablet among them) that could disagree
  at the margins.
- The weather is `modules/weather`, rebuilt as independent mean-reverting
  axes rather than a weighted roll over discrete states. Its rules are pure
  functions in `modules/weather/policy.js`; the module itself is scheduling
  and world-state plumbing.
- `climateId`/`setClimate` became `regionId`/`setRegion` on
  `modules/region`, because picking a place now decides more than the
  weather: what was `state/climates.js` became `content/regions/*.json`, carrying the
  weather table, the wildlife list, the food profile and a theme id.

Season used to exist only client-side in `public/shared/format.js`, derived
from the month index for display text. It is `modules/season` now, which is
what lets food consumption scale with season, encounter frequency shift in
winter, and the display reskin itself, all off one `season-changed` event
rather than three independent recomputations.

`state/` holds one data file today, `encounterTypes.js`; the regions became
documents under `content/regions/` and their normalizer moved into
`modules/region/schema.js`. The data-file pattern is still right for tables
nobody authors — give a module a sibling data file rather than hardcoding
tables inside the class. Anything a *person* writes should be a document
instead.

## Message and state shape

Two conventions make the "just register a module" promise actually hold.

Message types are namespaced as `moduleId.action` — `region.setRegion`,
`weather.setWind`, `food.addFood`, `encounter.resolve`.
`GameEngine.handleMessage` splits on the first `.`, looks up the module by
id, and calls `handleMessage(action, payload, ctx)`. This is unchanged by
the world-state migration: messages are still addressed to a module, because
a message is a request to *decide* something, and deciding is what a module
is for.

The broadcast is `{ type: 'state', data, serverNow }`, where `data` is
`GameEngine.serialize()`:

```js
{
  world: {
    engine:       { randomState },
    schedule:     { weather: { cycle }, encounter: { roll } },
    environment:  { time: {...}, season: {...}, moon: {...},
                    region: { regionId, regionName }, weather: {...} },
    party:        { foodUnits, consumptionPerGameDay, daysRemaining, lastForageYield },
    battle:       { combatants, conditions, active, round, currentTurnId, ...,
                    encounter: {...}, treasure: {...} },
    presentation: { sound: {...}, theme: {...} }
  },
  documents: {
    region:    { index: [{ id, name, builtIn }], records: { <id>: {...} } },
    character: { index: [...],                   records: { <id>: {...} } }
  },
  outbox: { presentation: { sound: { oneShots: ['thunderclap'] } } }
}
```

Three stores, and no module slices at all — the module id appears in a
message type and nowhere else on the wire.

- **`world`** is live simulation state, namespaced by domain, and it is what
  gets saved.
- **`documents`** is authored content, by kind and id. Never saved to
  `save-state.json`; every document is its own file.
- **`outbox`** is one-shot notifications waiting to be delivered. Present in
  exactly one broadcast and then gone. Never saved.

The active region is the case that shows the first two working together: the
*selection* is `world.environment.region.regionId`, and the record it names
is `documents.region.records[thatId]`. One is a live value that changes on a
click; the other is a thing somebody wrote.

Every document goes on the wire every second, as the region catalog already
did. At ~26KB that is fine; the index is sent alongside the records, so
switching to index-plus-fetch later is a change to two clients and one store
method, not a redesign.

## Persisting state across restarts

`engine/persistence.js` writes `GameEngine.persistable()` — the object above
**minus `documents`** — to `save-state.json` (gitignored: machine-specific
runtime data, not source) on a 30-second interval and on `SIGINT`/`SIGTERM`,
and reads it back at startup.

That file and `user-content/` live in the per-user data folder resolved by
`engine/dataDir.js` (`~/Library/Application Support/Dungeon Helper/` on a
Mac, `WT_DATA_DIR` to override), not in the code folder, so updating the code
never touches a campaign. `server.js` moves a pre-data-folder copy across
once at startup. `engine-and-modules.md`, "Persistence", has the details.

Documents are deliberately absent from it, because the two layers have
genuinely different lifetimes. `save-state.json` is one campaign in progress
and is disposable: delete it and you lose a session. A document is a thing
someone made, and no amount of playing recreates it. So they are separate
files, and only one of the two is worth committing.

This is measurable rather than theoretical: `save-state.json` used to be
46KB with an hour of region authoring buried inside it, and is now 3.7KB.
Deleting it resets the clock, the weather and the current fight, and leaves
every character sheet and authored region untouched.

`GameEngine#loadSnapshot(snapshot)` is called once in `server.js` before any
module registers, and hands `snapshot.world` to the `WorldState`.

**Restore is a side effect of declaration.** `WorldState#own` consults the
saved snapshot, so a declared path is already holding its restored value the
instant it is declared, and the module's own `init()` can read it. There is
no separate restore step and no `deserialize()` anywhere.

That is worth more than it sounds. The old sequence was init-then-deserialize,
which meant `modules/weather` had to roll a whole throwaway weather cycle at
startup and then have it overwritten a moment later. Now it simply notices it
already has a synthesized weather and skips the roll.

Documents need no restore step either: the store reads them from disk when
the kind is registered, inside the owning module's `init()`.

The registration order in `server.js` (time, season, moon, region, weather,
then the rest) is still a dependency order, because a later module's `init()`
reads the earlier ones' restored values.

Scheduler deadlines persist too, under `world.schedule.*`, which is what
makes restore automatic for anything scheduled and removes the per-module
`clock-timeJumped` repair handlers. The hazard that introduces is worth
stating plainly: a persisted deadline can be wrong in a way a freshly-rolled
one never was — one far enough in the future simply never fires, and the
only symptom is that something quietly stopped happening. `Scheduler`
therefore refuses to adopt a restored deadline further ahead than that job's
own maximum interval.

`engine.verifyDeclarations()` runs last, after every registration. If any
module declared a read of a path nobody owns, the app refuses to start and
names both sides.

## No third-party packages

The server has no npm dependencies. `npm start` needs only Node 18.11+ and
no `npm install`. The one exception is build tooling for the desktop app:
`electron` and `electron-builder` are devDependencies, recorded below under
"The desktop app". Nothing the server loads comes from them. Two small files
stand in for what used to be Express and ws:

- `lib/http.js`: `createApp()` returns a request handler with Express-shaped
  `use(prefix, fn)`, `get`, `post`, `put`, and `(req, res, next)` handlers.
  It adds `req.path`, `req.query`, `req.subPath` (the path left after a
  `use` prefix) and `res.status/type/send/json/redirect/append`.
  `serveStatic(dir)` serves files with `index.html` for directories, a 301
  to the trailing-slash form, no dotfiles, no paths outside `dir`,
  `Last-Modified`/304 and single byte ranges (Safari won't play audio
  without them). `jsonBody(limit)` and `formBody(limit)` read small bodies,
  413 over the limit.
- `lib/websocket.js`: an RFC 6455 server. Text messages both ways, ping/pong,
  fragmented messages, the close handshake, a 1 MB cap on incoming messages
  (close code 1009), and refusal of unmasked client frames. No compression
  and no subprotocols. `verifyClient` and the `clients`/`send`/`readyState`
  surface match what `server.js` used from ws.

`npm run dev` uses `node --watch` instead of nodemon. The WebSocket tests use
the `WebSocket` client built into Node 22+ and skip themselves on older
versions.

Adding a package back is a decision to record here, not a convenience.

## The desktop app

Dungeon Helper ships as an Electron app for Windows and Mac (`desktop/main.js`),
decided 2026-12-08 over Tauri because the server is Node: Electron's main
process runs it in-process, where Tauri would need a bundled Node sidecar or
a Rust rewrite.

**The server's start/stop contract.** `server.js` exports
`startServer({ port, env, backlog, log, migrate })`. It resolves once
listening with `{ port, gmUrl, lanOrigins(), stop() }`, and rejects with the
listen error (`EADDRINUSE` when the port is taken). `stop()` clears the tick
and save timers, saves, closes every WebSocket and the listener, and does not
exit the process. `node server.js` calls it and adds the
`SIGINT`/`SIGTERM` handlers that save and exit, so `npm start` behaves as
before.

**What the app does.** It points Electron's own browser data at
`<data folder>/browser`, so the campaign files aren't mixed with caches.
It writes the server's output to `<data folder>/server.log`, overwritten on
each start, and starts the server on port 3000 (or `PORT`) with the backlog
editor off once packaged, since there is no `todos/` folder to edit. Then it
opens `gmUrl` in its own window. Same-origin `window.open` stays in the app;
any other link goes to the system browser. If the port is taken and something
answers there, it opens that server instead and doesn't stop it on quit.
Otherwise it shows the log's tail in an error dialog and exits. Closing the
window quits on every platform, and `before-quit` waits for `stop()`. A
single-instance lock makes a second launch focus the first window. The menu
adds Copy Tablet Address, Show Data Folder, Dungeon Helper Help (`help.html`)
and Open Server Log.

**Packaging.** `electron-builder`, configured under `build` in
`package.json`: a `.dmg` per Mac architecture (arm64, x64) and an NSIS
installer for Windows x64, all built on a Mac into `dist/`. Builds are
unsigned (personal use; decided 2026-12-08). `win.signExecutable: false`
skips signing but still writes the product name and icon into the `.exe`.
The icon is drawn in `build/icon.svg` (a lighthouse in a storm, on Apple's
824px-in-1024 grid) and rendered to `build/icon.png` by
`tools/render-icon.js` (`npm run icon`), which uses Electron's own renderer so
no image tools are needed. electron-builder makes the `.icns` and `.ico`
from the PNG. `npm run desktop` sets the same PNG as the Dock and window
icon, since an unpackaged run would otherwise show Electron's. Updates
are manual: install a newer installer over the old one. The `files` list
decides what goes in the app. Tests, `todos/`, `Specification/` and
`node_modules/` stay out.

## Access control

`auth.js` at the repo root, wired in by `server.js`. Not a module: it decides
who may connect and which messages reach `engine.handleMessage`, and never
touches game state.

**Off by default.** With `GM_PASSWORD` unset, every HTTP request and every
socket is treated as the GM, which is the local-network behaviour the app
always had. With it set, `SESSION_SECRET` and `DISPLAY_KEY` (16+ characters
each) are required, or `createAuth` throws at startup.

**Two roles, two cookies.**

| Role | How it's granted | Cookie | Lifetime |
|---|---|---|---|
| `gm` | `POST /login` with `GM_PASSWORD` | `wt_gm` | 30 days |
| `display` | opening `/display?key=<DISPLAY_KEY>`, which redirects to `/display/` | `wt_display` | 1 year |

Each cookie value is `HMAC-SHA256(SESSION_SECRET, role + "\n" + password-or-key)`.
Nothing is stored server side; a request's role is recomputed from its cookie.
Changing `GM_PASSWORD` or `DISPLAY_KEY` invalidates that role's cookies.
Cookies are `HttpOnly`, `SameSite=Lax`, and `Secure` when the request came
over HTTPS (`X-Forwarded-Proto: https` counts, for hosts that terminate TLS).

**What each role reaches.** `/gm/*` needs `gm`, else a redirect to `/login`.
`/display/*` and `/shared/*` need either role, else 403. The WebSocket
upgrade (`verifyClient` in `server.js`) needs either role and, when the
browser sends an `Origin`, an origin whose host matches `Host`; otherwise the
upgrade is refused with 401.

**What a display may send.** A `display` connection's messages pass through
`auth.allowMessage`, which accepts only the types in `DISPLAY_MESSAGES`:
today just `battle.advanceTurn`, from the display's optional battle Done
button (see `battle-tracker.md`). Everything else is dropped silently. A new
display-side control that sends a message has to be added to that set.

**The display link.** `GET /gm/display-link.json` (GM only) returns
`{ path, lanOrigins }`: `path` is `/display?key=...` with login on, `/display`
with it off; `lanOrigins` is this machine's non-internal IPv4 addresses as
`http://<ip>:<port>`. The GM panel's Tablet Display tile
(`public/gm/modules/connection.js`) fills its address from it, using
`lanOrigins[0]` instead of the page's own origin when the panel is open as
`localhost`. The same address, without the key, is shown in the page header
on every page; clicking it copies the full link.

**The backlog editor** (`tools/todosApi.js`) is not mounted while login is on,
since it writes files on the server.

Not covered yet: rate limiting beyond a fixed 1-second pause on a failed
login, and shape checks on the messages a GM sends. Both are tracked in
`DEPLOYMENT-TODO.md`.

## The modules, one by one

**Region.** Owns the *selection* (`environment.region.regionId`, plus a derived `regionName`) and registers the `region` document kind with its own `schema.js` normalizer. That is the module that shows both halves of the design at once: which region is active changes on a GM click and is world state; what a region *is* survives the campaign and is a file. It runs no simulation. Emits `region-changed`, with `identityChanged: false` when the active region's own data was edited rather than the selection switched — modules/weather treats that as "resync derived values, don't touch locks."

**Characters.** Registers the `character` document kind and owns no world state at all, which means the roster *is* the catalog: adding a character writes `user-content/characters/<id>.json` and removing one deletes it. Emits `character-added`/`character-removed` for BattleModule to react to. `characters.md` has the sheet shape and the reasoning behind computing modifiers rather than storing them.

**Season.** Owns `environment.season.*` — `season`, `daylightWindow`, and a discrete `isDaytime` flag. Pure policy: holds nothing at all, and recomputes from `environment.time.gameTime` on every clock movement. Emits `season-changed` and `clock-dayNightChanged`, both edge-triggered off the value already in world state.

**Moon.** Derives `phase` (0 = new, 0.5 = full, back to 1 = new, over a fixed ~29.5-game-day cycle) and its own rise/set `window` purely from `ClockModule`'s `gameTime` — deliberately not from `SeasonModule`'s `daylightWindow`, since the whole point is a body that doesn't share the sun's schedule and can be up during the day. `window` is always exactly a 12-hour span whose start hour is anchored to `phase` itself (new moon rises with the sun, full moon rises at sunset), so where in the day the moon is up drifts across all 24 hours over one cycle, same mechanism as real moonrise creeping later each day. Like `modules/season` it is pure policy, holding nothing and recomputing from `environment.time.gameTime`; it owns `environment.moon.*`. `public/shared/format.js`'s `describeGameTime` reads `window` to compute a continuous `isMoonUp`/`moonProgress` per frame, the same way it already does `isDaytime`/`dayProgress` from `daylightWindow`, and `CelestialUI` positions the moon along its own arc from that.

**Weather.** Owns `environment.weather.*` and holds only its interpolation ramps. Four independent mean-reverting axes — temperature, cloud cover, wind, lightning — read their targets off the region document; precipitation is derived from cloud cover and temperature rather than walked; the display name is synthesized from all of it rather than rolled. `snowAccumulation` lives here rather than in the display because it is world state, not rendering state: it has to survive a tablet reload and be identical on every connected display.

Its cadence is one `ctx.schedule.in()` registration, so the deadline is in world state and both restore and time-jump repair are the engine's problem rather than this module's.

Note the two values per axis: `environment.weather.temperatureC` is the eased projection every client renders, and `environment.weather.truth.temperatureC` is where the simulation actually is. `modules/weather/paths.js` explains why. `regions-and-weather.md` has the axis design.

**Food.** Holds `foodUnits` and `consumptionPerGameDay`. `tick()` listens for a `clock:dayChanged` event (new — `ClockModule` would need to emit this when `gameTime` crosses a day boundary) and decrements `foodUnits` accordingly. How easy it is to top that back up by foraging comes from the region's food profile and the current season, so berries in a northern winter are near-impossible and a Mediterranean autumn is generous. Messages: `addFood`, `setConsumptionRate`.

**Encounters.** Owns `battle.encounter.*` — the threat level and the live list. Its roll cadence is one `ctx.schedule` registration, so the deadline lives at `schedule.encounter.roll` and both restore and time-jump repair are the engine's problem. This and `modules/weather` used to be two independent implementations of the same scheduling logic, each separately repairing its deadline on `clock-timeJumped` and on restore, and disagreeing about whether the deadline was worth persisting at all. Both copies are gone. A roll picks a random entry from `state/encounterTypes.js`'s thirty types: the one `'combat'` type still rolls a creature off the region's `wildlife` list (so what shows up in a coastal region differs from what shows up in the north without any code knowing about either), while the other twenty-nine `'card'` types generate a short keyword line from their own static pools instead. Messages: `addEncounter`, `resolveEncounter`, `activateEncounter`, `setThreatLevel`. `encounters.md` has the full type table, the activation branching, and the replace-on-next-roll lifecycle.

**Characters.** Holds `list`, the party roster — `{ id, name, sheet }` per
character, added once via the GM panel's Characters tile. `sheet` is a
manually-entered D&D 5e stat block (ability scores, a proficiency bonus,
a proficiency flag per skill/save, initiative bonus, AC, current/max HP);
ability modifiers and skill/save bonuses are computed from those fields at
display time, never stored. No ticking and no reads of its own. Messages:
`addCharacter`, `removeCharacter`, `updateCharacterSheet`. Emits
`character-added`/`character-removed` so `BattleModule` can react (auto-
present a new PC, drop a deleted one from combat) without either module
reaching into the other's state. `characters.md` has the full shape and
the reasoning behind each decision.

**Battle.** Owns `battle.*`: `combatants` (the current fight's present
characters plus any monsters added for it), `conditions`, `active`, `round`,
`currentTurnId`, `showPlayerControls`, and `secondActionByCharacterId`. Reads
a character's name and `sheet.initiativeBonus` out of `ctx.documents` rather
than owning any character data itself.

`secondActionByCharacterId` used to be the clearest example in the app of a
workaround that had hardened into state: a PC's "gets a second action" trait
belongs to the character, but `ctx.getModule()` was read-only, so this module
kept a private map keyed by characterId instead. It is still that map, and it
is now simply correct — a battle-shaped fact about a character, owned by
battle, declared in the open. Nothing is working around anything. No ticking. Messages: `setCharacterPresent`, `addMonster`, `removeCombatant`,
`setInitiative`, `rerollInitiative`, `setSecondAction`, `startBattle`,
`stopBattle`, `advanceTurn`, `setShowPlayerControls`. `battle-tracker.md`
has the full shape and the reasoning behind each decision.

**Sound.** Mostly reactive rather than ticking: it listens for `weather:changed` and `clock:dayNightChanged` and sets an `ambientTrackId`, plus a `oneShotQueue` for one-off stings (thunderclap off a storm, a howl off a new encounter). Actual audio playback stays client-side, in a `SoundUI` display module — this module only tells the display what to play, it doesn't play anything itself.

**Graphics / areas.** Holds an `activeThemeId`. By default it follows the region's `themeId`, and a GM override turns that off, which is why it carries a `followRegion` flag. The display reads the theme id and knows nothing about how the id got chosen.

Two display modules read it, for two different things. `ThemeUI` applies one CSS `filter` to `#scene`, a colour grade over the whole scene. `LandscapeUI` uses it to choose a **landscape pack**: the palette of all three depth planes, the tree species, and the vegetation density for that region (see `landscape.md`). This entry described the id as "a named asset pack" and said the display used it "to decide which sprite set to draw with" for a year while only the colour grade existed and there were no sprite sets or asset packs anywhere in the code. The landscape pack is what finally makes the first half of that true — there are still no sprites, and there is no asset pipeline: a pack is a data object and everything is drawn as vectors.

## The front end needs the same pattern

`gm.js` and `display.js` have the identical problem one layer up: hardcoded `getElementById` calls and hardcoded render logic per feature. The fix mirrors the server side — each module gets a small client-side counterpart implementing `renderGM(container, state, send)` and `renderDisplay(container, state)`, and `gm.js`/`display.js` shrink down to a loop over a registered list of these instead of growing by hand every time.

The client contract adds two members the server one doesn't need: `mount(container)`, which builds whatever DOM the module owns and hands back its own root node, and `destroy()`, which removes it and cancels its timers. Those two are what make the display genuinely disposable. Every visual piece has exactly one parent node it created and one method that takes it away again, so replacing the whole look of the display is deleting a folder of UI modules and writing new ones, with nothing on the server or in the other modules to touch.

It also carries `name` alongside `id`: a human-readable label, because the GM panel now lists its modules to a person and `id` is a slug. That's the one thing `GMPages` needs from a module beyond its DOM. `GMPages` (`public/gm/pages.js`) is a shell concern, not a module — it owns the left sidebar, the saved pages, and which tiles are visible and in what order, and it deliberately does *not* touch module lifecycle: every module mounts once and keeps receiving `renderGM` for the whole session whether or not it's on the active page, because world state doesn't stop when the GM looks away. See `gm-pages.md`, including the one documented exception to "a module owns exactly one root node".

The display side of the diagram is where the four rendering asks from the interview live, and none of them are server modules, because none of them are world state. `DisplayShell` owns the viewport itself, the fullscreen toggle on double-click and the responsive sizing, covered in `display-shell.md`. It owns no module's state: `TimeInfoUI` is the display module that draws nothing and instead owns the per-frame `info` object — the game-time interpolation between server updates plus the `describeGameTime()` call over it — publishing it on `window.WT.timeInfo` for the shell to forward to every module registered after it. That used to be the shell's job, and it was the one place a shell read three specific modules' state slices by name; also in `display-shell.md`. `setConnected` and `onState` are the two optional hooks on the `UIModule` contract, feature-detected across the whole module list rather than called on anyone in particular — `onState` fires once per state message instead of once per frame, which is how `TimeInfoUI` timestamps its interpolation base at the instant of receipt. `SkyUI` owns the day/night crossfade, also in `display-shell.md`. `CelestialUI` owns the sun and moon, two independent discs each on its own arc, also covered in `display-shell.md`. `LandscapeUI` owns everything between the sky and the bottom of the screen — mountains, hills, forest, trees, grass, rocks and snow, in three depth planes — reading the active theme id to choose a landscape pack and then season, wind, snow accumulation and cloud cover to render it, covered in `landscape.md`. It replaced four modules (`MountainsUI`, `HorizonUI`, `SeasonalTreeUI`, `GroundSnowUI`) that each held one slice of the same picture, on the grounds that a region does not have a horizon and separately a tree: it has a landscape, and swapping regions has to change all of it together. It is also the counter-example to this file's general preference for small modules, and worth reading `landscape.md`'s opening for why the seam moved. `NightTintUI` owns a single translucent overlay across the whole scene, dimming and blueing everything painted before it so it reads as night the same way `SkyUI`'s own gradient already does, covered in `display-shell.md`. `TimeDateOverlayUI` is the pinned clock and date readout, deliberately its own module and deliberately fixed-position rather than part of the scene's flow, also in `display-shell.md`. There is no display-side forecast module any more — the forecast is GM-facing only, a badge inside the GM's `WeatherUI` panel, covered in `forecast.md`. `BattleDisplayUI` is the one display module that both reads state *and* sends messages back (`battle.advanceTurn`, when the player taps Done) — the display shell gained a `send` function for exactly this, alongside the read-only `state`/`info` every other display module already got. It's also the one display module gated on another module's own visibility flag (`state.battle.showPlayerControls`) rather than always rendering something, covered in `battle-tracker.md`. `TreasureDisplayUI` is the other deliberate exception to "felt, not read": a big, centered, GM-triggered reveal panel, gated on `state.treasure.visible`, read-only (no `send` back), covered in `treasure-screen.md`.

```mermaid
classDiagram
    class UIModule {
        <<interface>>
        +id string
        +name string
        +mount(container) HTMLElement
        +renderGM(container, state, send) void
        +renderDisplay(container, state, send) void
        +destroy() void
    }
    class UIModuleOptional {
        <<interface>>
        +setConnected(connected) void
        +onState(state) void
    }

    class GMPanel {
        -modules UIModule[]
        +mount() void
    }

    class GMPages {
        -pages Page[]
        -activePageId string
        +init(container, modules) void
        +applyLayout() void
        +setEditing(on) void
    }

    class DisplayShell {
        -modules UIModule[]
        -root HTMLElement
        +mount() void
        +toggleFullscreen() void
        +onResize() void
        +replaceModules(list) void
    }

    class ClockUI
    class TimeInfoUI {
        -baseGameTime number
        -baseReceivedAt number
        +onState(state) void
    }
    class TimeDateOverlayUI {
        -pinnedCorner string
    }
    class SkyUI {
        -layerA HTMLElement
        -layerB HTMLElement
        +crossfadeTo(phase) void
    }
    class CelestialUI
    class WeatherFxUI {
        +rebuildFor(weatherId, wind) void
    }
    class LandscapeUI {
        -build LandscapePack
        +swapPack(themeId) void
        +applySeason(season) void
        +applyWind(windPct) void
        +applySnow(cm) void
        +applyHaze(cloudCover) void
    }
    class NightTintUI
    class RegionUI
    class FoodUI
    class EncounterUI
    class CharacterUI
    class BattleGMUI
    class BattleDisplayUI
    class TreasureGMUI
    class TreasureDisplayUI
    class SoundUI
    class ThemeUI

    UIModule <|.. ClockUI
    UIModule <|.. TimeInfoUI
    UIModule <|.. TimeDateOverlayUI
    UIModule <|.. SkyUI
    UIModule <|.. CelestialUI
    UIModule <|.. WeatherFxUI
    UIModule <|.. LandscapeUI
    UIModule <|.. NightTintUI
    UIModule <|.. RegionUI
    UIModule <|.. FoodUI
    UIModule <|.. EncounterUI
    UIModule <|.. CharacterUI
    UIModule <|.. BattleGMUI
    UIModule <|.. BattleDisplayUI
    UIModule <|.. TreasureGMUI
    UIModule <|.. TreasureDisplayUI
    UIModule <|.. SoundUI
    UIModule <|.. ThemeUI

    GMPanel o-- UIModule
    GMPanel *-- GMPages
    GMPages ..> UIModule : reads id and name, toggles visibility only
    UIModuleOptional <|.. TimeInfoUI
    DisplayShell o-- UIModule
    DisplayShell ..> UIModuleOptional : feature-detects, never by id
    TimeInfoUI ..> DisplayShell : publishes per-frame info on window.WT.timeInfo

    LandscapeUI ..> WeatherFxUI : shares wind, snow and cover values only via state
    LandscapeUI ..> ThemeUI : shares the active theme id only via state
    TimeDateOverlayUI ..> DisplayShell : pinned corner overlay
```

Note what the display diagram does *not* contain: any arrow pointing back at the server classes. Display modules read the serialized state object and nothing else. That one rule is what makes the "tear the visual layer out and rebuild it badly, then rebuild it again" plan safe.

## Adding a new module

1. Create `modules/<name>/` with `index.js` (the class: `init`, `tick`,
   `handleMessage`) and `paths.js` (its `own()` and `reads()`
   declarations). Add `policy.js` if it has domain rules worth testing
   without an engine — most modules do.
2. Declare every path it owns in `init()`, with constraints where the field
   has them, and every path it reads. Never call `Math.random()`; use
   `ctx.random`. Never schedule by hand; use `ctx.schedule`.
3. If it needs tunable data (ration sizes, per-species consumption), give it
   a sibling data file the way `state/encounterTypes.js` sits next to the
   encounter logic. If a *person* is meant to author it, register a document
   kind with `ctx.documents` and give the module a `schema.js` normalizer
   instead. If the data is place-dependent, it belongs as a field on the
   region document rather than as anything of its own.
4. Register it once, in `server.js`: `engine.registerModule(new FoodModule())`,
   above the `engine.verifyDeclarations()` line.
5. Add the matching client pieces, `public/gm/modules/<name>.js` and
   `public/display/modules/<name>.js`, implementing
   `mount`/`renderGM`/`renderDisplay`/`destroy`, and register them in the
   same loop `gm.js`/`display.js` already run. Give the GM one both an `id`
   and a `name`; it will be hidden on every existing page until the GM adds
   it to one from edit mode, which is intended (see `gm-pages.md`).
6. If either client piece needs styles, put them in
   `public/gm/modules/<name>.css` / `public/display/modules/<name>.css` and
   load each with a `<link rel="stylesheet">` directly above that module's
   `<script>` tag, in the same order. Nothing goes into the shared
   `style.css` — reach for what is already there (`.panel`, `.row`,
   `button`, `.badge`, `.hidden` and the rest) instead, and skip the file
   and the `<link>` entirely if that covers it. See
   `module-boundaries.md`, "A module owns its CSS".
7. Nothing else changes. No other file needs to know it exists.
8. Add or update the matching file in `Specification/` as part of the same
   change — see the root `CLAUDE.md` for when this is required.

A new module should land in the **leaf** tier: it reads world state, listens
for events, emits its own, and nothing reads it. If it would need to be read
by an existing module, that is a design smell — invert it into an event the
new module listens for instead. See `module-boundaries.md`.

Removing one is the same list backwards, and it has to stay that cheap. If
deleting a module ever requires editing another module, the boundary has
leaked and the fix belongs in the boundary, not in the caller.

That test is necessary but not sufficient — it says nothing about the shells
(`server.js`, `gm.js`, `display.js`, `pages.js`), which are where the
boundary still leaks in practice. The shared stylesheets used to be the
other such place; they no longer are, now that a module's rules live in its
own file (step 6).
`module-boundaries.md` widens it to cover the whole surface a module owns,
sorts the existing modules into the three tiers the dependency arrows above
actually produce, and lists the leaks currently known to exist. Read it
alongside this section.

## Where this is in the migration

Both migrations are done. The engine/module split landed long ago; moving
state out of the modules and into the engine finished on 6 September 2026.
All twelve modules hold nothing, there is no `serialize()` anywhere in
`modules/`, and `ctx.getModule()` no longer exists.

`engine-and-modules.md` is the design and, in its `## Validation` section,
the measured record of what it actually cost — including the parts that came
out worse than predicted. Read it when you want to know *why* something is
shaped this way; read this file for what the shape is.

One thing it leaves open, and two it no longer does:

- The design's own final test — "delete one module, and add one module, and
  have both be trivial" — has not been run. Nothing else substitutes for it,
  and it is the only remaining evidence worth gathering.
- ~~The display shell reads three module ids by name.~~ Fixed: the
  per-frame `info` computation moved into `TimeInfoUI`, and `display.js`
  now knows no module id, which emptied the core tier. See
  `module-boundaries.md`.
- ~~Per-module CSS is still two shared stylesheets.~~ Fixed: each module's
  rules live in `modules/<name>.css`, loaded by a `<link>` next to its
  `<script>`. See `module-boundaries.md`, "A module owns its CSS".

The rest of the `Specification/` folder picks up from here with the concrete
data shapes, the rendering approaches, and the handful of questions that
still need answering before parts of it can be built. Start with
`README.md`.
