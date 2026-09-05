# Weather & Time — module architecture

## Why this doc exists

Right now `GameState` (`state/gameState.js`) is one class that owns both the clock and the weather engine, and `server.js` has a hardcoded switch statement mapping each incoming message type to a method call on that one object. That works fine for two concerns. It stops working once there are six: food/rations, monster or encounter tracking, sound, seasons, a graphics/theme system, plus the existing clock and weather. Every new feature currently means editing the same shared class, the same switch statement, and the two front-end scripts (`public/gm/gm.js`, `public/display/display.js`), which are themselves single files full of hardcoded DOM lookups.

The fix is to turn `GameState` into a small engine that hosts independent modules, each owning one concern, each shaped the same way. Adding food tracking becomes "write a `FoodModule` and register it," not "go find every file that needs to know about it."

## The module contract

Every module, existing or new, implements the same five members:

```js
class GameModule {
  id = 'food'; // used as the key in serialized state and in message routing

  init(ctx) {}                           // called once when the engine starts
  tick(ctx) {}                           // called ~once/second with the current gameTime
  handleMessage(action, payload, ctx) {} // e.g. action 'addFood' from a 'food.addFood' message
  serialize() { return {}; }             // plain data sent to every connected client
  deserialize(data) {}                   // optional: restore state from a previous serialize() snapshot
}
```

`ctx` (an `EngineContext`) is how modules talk to each other without depending on each other's files directly: `ctx.gameTime`, `ctx.emit(event, data)`, `ctx.on(event, handler)`, and `ctx.getModule(id)` for reading (never mutating) another module's public state. That's the mechanism that lets `SoundModule` react to weather changing, or `GraphicsThemeModule` react to a season change, without either one importing the other.

`deserialize(data)` is optional and only needs implementing by modules with state worth surviving a restart. `data` is exactly whatever that module's own `serialize()` produced last time — same shape, no separate persistence format. A module that's purely derived from another module's state (`SeasonModule`, entirely a function of `ClockModule`'s `gameTime`) doesn't need one at all: it recomputes correctly on `init()` as long as whatever it depends on already restored first, which registration order guarantees (see "Persisting state across restarts" below).

## Server-side class diagram

```mermaid
classDiagram
    class GameEngine {
        -modules Map
        -EventBus events
        -ClockModule clock
        +loadSnapshot(snapshot) void
        +registerModule(module) void
        +tick() void
        +handleMessage(msg) void
        +serialize() object
    }

    class EventBus {
        -listeners Map
        +on(event, handler) void
        +emit(event, payload) void
    }

    class EngineContext {
        +gameTime number
        +deltaMs number
        +emit(event, payload) void
        +on(event, handler) void
        +getModule(id) GameModule
    }

    class GameModule {
        <<interface>>
        +id string
        +init(ctx) void
        +tick(ctx) void
        +handleMessage(action, payload, ctx) boolean
        +serialize() object
    }

    class ClockModule {
        -gameTime number
        -running boolean
        -speedMultiplier number
        -year number
        -monthIndex number
        -day number
        +jumpMs(ms) void
        +setGameTime(ms) void
        +setSpeed(n) void
        +setRunning(bool) void
    }

    class SeasonModule {
        -currentSeason string
        +deriveFromGameTime(gameTime) string
    }

    class MoonModule {
        -phase number
        -phaseName string
        -window object
    }

    class RegionModule {
        -regionId string
        -regionOverrides object
        +region() object
        +setRegion(id) void
        +saveRegion(id, region) void
        +deleteRegion(id) void
    }

    class RegionDefinition {
        <<data file>>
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
        -currentWeather object
        -temperatureC number
        -windLevel number
        -cloudCover number
        -snowAccumulation number
        -manualWeatherLock boolean
        -changesAtGameTime number
        +setWeather(id, lock) void
        +releaseWeatherLock() void
        +forecastPending() boolean
    }

    class FoodModule {
        -foodUnits number
        -consumptionPerGameDay number
        -forageDifficulty number
        +addFood(amount) void
        +setConsumptionRate(n) void
    }

    class EncounterModule {
        -threatLevel string
        -activeEncounters object[]
        -nextRollAtGameTime number
        +addEncounter(data) void
        +resolveEncounter(id) void
        +activateEncounter(id) void
        +setThreatLevel(level) void
    }

    class EncounterTypeDefinition {
        <<data file>>
        +id string
        +label string
        +activation string
        +pools object
    }

    class CharacterModule {
        -list object[]
        +addCharacter(name) void
        +removeCharacter(id) void
        +updateCharacterSheet(id, sheet) void
    }

    class BattleModule {
        -combatants object[]
        -secondActionByCharacterId object
        -active boolean
        -round number
        -currentTurnId string
        -showPlayerControls boolean
        +setCharacterPresent(id, present) void
        +startBattle() void
        +stopBattle() void
        +advanceTurn() void
        +rerollInitiative(id) void
    }

    class TreasureModule {
        -text string
        -items string[]
        -visible boolean
        -shareOnBattleEnd boolean
        +setItems(text) void
        +showTreasure() void
        +clearTreasure() void
        +setShareOnBattleEnd(bool) void
    }

    class SoundModule {
        -ambientTrackId string
        -oneShotQueue string[]
        +setAmbient(trackId) void
        +queueOneShot(soundId) void
    }

    class GraphicsThemeModule {
        -activeThemeId string
        -followRegion boolean
        +setTheme(id) void
    }

    class WebSocketHub {
        -engine GameEngine
        -wss WebSocketServer
        +broadcast() void
        +onConnection(ws) void
    }

    GameEngine "1" *-- "many" GameModule : modules
    GameEngine --> EventBus : uses
    GameEngine ..> EngineContext : builds per tick and message
    WebSocketHub --> GameEngine : drives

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

    RegionModule --> RegionDefinition : loads plain data from regions.js

    WeatherModule ..> RegionModule : reads weather profile and wind profile
    EncounterModule ..> RegionModule : reads wildlife table
    EncounterModule --> EncounterTypeDefinition : loads plain data from encounterTypes.js
    FoodModule ..> RegionModule : reads food scarcity
    GraphicsThemeModule ..> RegionModule : reads themeId

    SeasonModule ..> ClockModule : reads gameTime via ctx
    MoonModule ..> ClockModule : reads gameTime via ctx (own cycle, no reference to daylightWindow)
    WeatherModule ..> SeasonModule : biases the roll on season-changed
    FoodModule ..> SeasonModule : scales foraging on season-changed
    FoodModule ..> ClockModule : listens for clock-dayChanged
    EncounterModule ..> ClockModule : rolls against gameTime
    SoundModule ..> WeatherModule : reacts to weather-changed
    SoundModule ..> ClockModule : reacts to clock-dayNightChanged
    SoundModule ..> EncounterModule : reacts to encounter-added
    GraphicsThemeModule ..> SeasonModule : reacts to season-changed
    TreasureModule ..> BattleModule : reacts to battle-stopped
    BattleModule ..> CharacterModule : reads name + sheet via ctx, reacts to character-added/-removed
```

(Same diagram as the standalone `architecture-class-diagram.mermaid` file, kept here so the explanation and the picture stay together.)

## Region absorbs climate

The biggest change from the first pass is that "climate" stops being a top-level concept and becomes one field on a bigger one. A **Region** is the answer to "where are the players standing," and everything place-dependent hangs off it: the seasonal temperature ranges, the rainfall likelihood and the weighted weather table (which is what `climates.js` already is today), the wildlife and monster tables the encounter roll draws from, how scarce food and forage are, and a reference to the visual theme the display should skin itself with.

`RegionModule` owns only which region is currently selected and the accessors for reading it. It deliberately holds no simulation of its own — it is a lookup surface that `WeatherModule`, `EncounterModule`, `FoodModule` and `GraphicsThemeModule` read through `ctx.getModule('region')`. That keeps the dependency arrows one-directional: four modules read the region, the region reads nobody. Swapping regions is one `region:changed` event and each module re-reads what it cares about.

The region definitions themselves live in `state/regions.js`, replacing `state/climates.js` and keeping the identical promise: plain data, add an entry, no code changes. The `weatherStates` array inside a region keeps exactly the shape `climates.js` uses now (`id`, `label`, `icon`, `weight`), so the weather roll and the display's icon lookup keep working unchanged during the move. `regions-and-weather.md` has the full object shape and four starter regions.

## What the existing code becomes

The clock half of today's `gameState.js` (`gameTime`, `running`, `speedMultiplier`, `jumpMs`, `setGameTime`, `setSpeed`, `setRunning`, the `tick()` real-time-to-game-time math) becomes `ClockModule`, basically unchanged. `ClockModule` also caches the calendar date (`year`, `monthIndex`, `day`) as its own state, refreshed only when a UTC day boundary is actually crossed rather than derived from `gameTime` by whoever needs it — both `serialize()` and the `clock-dayChanged` payload carry it, so the server and both clients agree on "what day it is" from one source that changes exactly once per crossing instead of three independent `new Date(gameTime)` calls on three different schedules (a per-frame interpolated one on the tablet display among them) that could disagree at the margins. The weather half (`currentWeather`, `manualWeatherLock`, `setWeather`, `releaseWeatherLock`, the weighted-pick and scheduling logic) becomes `WeatherModule`. The one piece that does not simply move is `climateId` and `setClimate`: those become `regionId` and `setRegion` on the new `RegionModule`, because picking a place now decides more than the weather. `state/climates.js` grows into `state/regions.js` and keeps doing exactly what it does today — a plain data file the module reads from, with no code changes needed to add a place. That data-file pattern is worth reusing for the new modules too, rather than hardcoding tables inside the module classes.

Season, which today only exists client-side inside `public/shared/format.js` (derived from the month index, used purely for display text), moves into a real `SeasonModule` on the server. That's the one change worth calling out specifically, since you mentioned seasons as their own thing: once it's a server-side module, food consumption can scale with season, encounter frequency can shift in winter, and the display can reskin itself, all by listening for the same `season:changed` event instead of each recomputing season independently.

`server.js`'s switch statement collapses to one line, `engine.handleMessage(msg)`, and the individual `case` bodies move into each module's own `handleMessage`.

## Message and state shape

Two conventions make the "just register a module" promise actually hold:

Message types get namespaced as `moduleId.action` — `region.setRegion`, `weather.setWeather`, `food.addFood`, `encounter.resolve` — instead of the current flat `setClimate`, `setWeather`. `GameEngine.handleMessage` splits on the first `.`, looks up the module by id, and calls `handleMessage(action, payload, ctx)`.

`serialize()` output gets nested by module id instead of flat: `{ time: {...}, region: {...}, weather: {...}, food: {...}, encounters: {...}, sound: {...}, theme: {...} }`. This is a real breaking change to the wire format — `gm.js` and `display.js` currently read `state.currentWeather` directly and would need to read `state.weather.currentWeather` instead. Worth doing once during the refactor, not worth hiding.

## Persisting state across restarts

`GameEngine.serialize()` already produces one JSON-shaped snapshot keyed by module id — the same object broadcast to clients over the WebSocket. `engine/persistence.js` writes that exact snapshot to a local JSON file (`save-state.json`, gitignored — machine-specific runtime data, not source) on a 30-second interval and on `SIGINT`/`SIGTERM` (a graceful `Ctrl+C` stop), and reads it back at startup.

Loading back in is `GameEngine#loadSnapshot(snapshot)`, called once in `server.js` before any module is registered, followed by the normal sequence of `engine.registerModule(...)` calls. Inside `registerModule`, restore happens immediately after that module's own `init(ctx)` — not after every module has registered — because a later module's `init()` needs to see the *restored* value of an earlier one, not its fresh constructor default. `SeasonModule` reading `ctx.gameTime` during its own `init()` is the concrete case this matters for: `ClockModule` must already be holding its restored `gameTime`, not `DEFAULT_START_GAME_TIME`, by the time that happens. This is why the existing registration order in `server.js` (time, season, moon, region, weather, food, encounter, sound, theme) already has to be a dependency order, not an arbitrary one — restore leans on the same ordering the modules' `ctx.getModule()` reads already required.

A module opts in by implementing `deserialize(data)` (see the contract above); one with nothing worth persisting, or nothing that isn't already implied by another module's restored state, just omits it.

## The modules, one by one

**Region.** Holds `regionId` and reads `state/regions.js`. Emits `region:changed`. Everything else place-dependent asks it rather than storing its own copy, which is what stops "add a region" from meaning "edit four files."

**Season.** Derives current season from `ClockModule`'s `gameTime` (the logic already exists in `format.js`, it just moves server-side). State is just `currentSeason`; on change it emits `season:changed` for anything else to react to.

**Moon.** Derives `phase` (0 = new, 0.5 = full, back to 1 = new, over a fixed ~29.5-game-day cycle) and its own rise/set `window` purely from `ClockModule`'s `gameTime` — deliberately not from `SeasonModule`'s `daylightWindow`, since the whole point is a body that doesn't share the sun's schedule and can be up during the day. `window` is always exactly a 12-hour span whose start hour is anchored to `phase` itself (new moon rises with the sun, full moon rises at sunset), so where in the day the moon is up drifts across all 24 hours over one cycle, same mechanism as real moonrise creeping later each day. Like `SeasonModule`, it's purely derived from another module's restored state and needs no `deserialize` of its own. `public/shared/format.js`'s `describeGameTime` reads `window` to compute a continuous `isMoonUp`/`moonProgress` per frame, the same way it already does `isDaytime`/`dayProgress` from `daylightWindow`, and `CelestialUI` positions the moon along its own arc from that.

**Weather.** Keeps the weighted roll and the scheduled next change, but reads its table off the region instead of off a climate id, and gains the extra axes — temperature, wind, cloud cover — plus `snowAccumulation`, a slowly-rising and slowly-melting number the display uses to decide how deep the snow pile at the bottom of the screen looks. Accumulation lives here rather than in the display because it is world state, not rendering state: it has to survive a tablet reload and be identical on every connected display. `regions-and-weather.md` lays out the options for how the axes should combine, since that isn't decided yet.

**Food.** Holds `foodUnits` and `consumptionPerGameDay`. `tick()` listens for a `clock:dayChanged` event (new — `ClockModule` would need to emit this when `gameTime` crosses a day boundary) and decrements `foodUnits` accordingly. How easy it is to top that back up by foraging comes from the region's food profile and the current season, so berries in a northern winter are near-impossible and a Mediterranean autumn is generous. Messages: `addFood`, `setConsumptionRate`.

**Encounters.** Holds `threatLevel`, a list of `activeEncounters`, and `nextRollAtGameTime` — the same "schedule a future roll against gameTime" pattern `WeatherModule` already uses for weather changes. Note that it is the same *pattern*, not the same code: `encounterModule.js:84-92` and `weatherModule.js:377-388` are independent implementations of identical logic, and each separately repairs its own deadline on `clock-timeJumped` and on restore. That duplication is known and deliberate for now — see the "engine is too thin" hypothesis in `todos/open/2026-09-05-architecture-review-for-lower-coupling.json`, which weighs lifting it into an engine primitive. A roll picks a random entry from `state/encounterTypes.js`'s thirty types: the one `'combat'` type still rolls a creature off the region's `wildlife` list (so what shows up in a coastal region differs from what shows up in the north without any code knowing about either), while the other twenty-nine `'card'` types generate a short keyword line from their own static pools instead. Messages: `addEncounter`, `resolveEncounter`, `activateEncounter`, `setThreatLevel`. `encounters.md` has the full type table, the activation branching, and the replace-on-next-roll lifecycle.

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

**Battle.** Holds `combatants` (the current fight's present characters
plus any monsters added for it), `secondActionByCharacterId` (see below),
plus `active`, `round`, `currentTurnId`, and `showPlayerControls`. Reads a
character's name and `sheet.initiativeBonus` via `ctx.getModule('characters')`
rather than owning any character data itself — `ctx.getModule()` is
read-only, so the one PC trait this module still needs to persist itself,
`hasSecondAction`, lives in its own `secondActionByCharacterId` map keyed
by characterId rather than being written back onto a character record. No
ticking. Messages: `setCharacterPresent`, `addMonster`, `removeCombatant`,
`setInitiative`, `rerollInitiative`, `setSecondAction`, `startBattle`,
`stopBattle`, `advanceTurn`, `setShowPlayerControls`. `battle-tracker.md`
has the full shape and the reasoning behind each decision.

**Sound.** Mostly reactive rather than ticking: it listens for `weather:changed` and `clock:dayNightChanged` and sets an `ambientTrackId`, plus a `oneShotQueue` for one-off stings (thunderclap off a storm, a howl off a new encounter). Actual audio playback stays client-side, in a `SoundUI` display module — this module only tells the display what to play, it doesn't play anything itself.

**Graphics / areas.** Holds an `activeThemeId` (a named asset pack — "default," "gothic," "high-fantasy," whatever you want to skin). By default it follows the region's `themeId`, and a GM override turns that off, which is why it carries a `followRegion` flag. The display's rendering code reads the theme id to decide which sprite set to draw with, and knows nothing about how the id got chosen.

## The front end needs the same pattern

`gm.js` and `display.js` have the identical problem one layer up: hardcoded `getElementById` calls and hardcoded render logic per feature. The fix mirrors the server side — each module gets a small client-side counterpart implementing `renderGM(container, state, send)` and `renderDisplay(container, state)`, and `gm.js`/`display.js` shrink down to a loop over a registered list of these instead of growing by hand every time.

The client contract adds two members the server one doesn't need: `mount(container)`, which builds whatever DOM the module owns and hands back its own root node, and `destroy()`, which removes it and cancels its timers. Those two are what make the display genuinely disposable. Every visual piece has exactly one parent node it created and one method that takes it away again, so replacing the whole look of the display is deleting a folder of UI modules and writing new ones, with nothing on the server or in the other modules to touch.

It also carries `name` alongside `id`: a human-readable label, because the GM panel now lists its modules to a person and `id` is a slug. That's the one thing `GMPages` needs from a module beyond its DOM. `GMPages` (`public/gm/pages.js`) is a shell concern, not a module — it owns the left sidebar, the saved pages, and which tiles are visible and in what order, and it deliberately does *not* touch module lifecycle: every module mounts once and keeps receiving `renderGM` for the whole session whether or not it's on the active page, because world state doesn't stop when the GM looks away. See `gm-pages.md`, including the one documented exception to "a module owns exactly one root node".

The display side of the diagram is where the four rendering asks from the interview live, and none of them are server modules, because none of them are world state. `DisplayShell` owns the viewport itself, the fullscreen toggle on double-click and the responsive sizing, covered in `display-shell.md`. `SkyUI` owns the day/night crossfade, also in `display-shell.md`. `CelestialUI` owns the sun and moon, two independent discs each on its own arc; `HorizonUI` is a static, stateless sibling mounted right after it purely so either body has something to visibly set behind at each end, also covered in `display-shell.md`. `SeasonalTreeUI` owns the tree, reading season, weather and wind and rendering leaves, leaf-fall and branch snow, covered in `seasonal-tree.md`. `GroundSnowUI` owns the full-width snow pile along the bottom of the screen, reading only `snowAccumulation`; it used to be part of `SeasonalTreeUI` but moved out to its own module once the pile needed to span the whole screen rather than just the tree's own box, also covered in `seasonal-tree.md`. `NightTintUI` owns a single translucent overlay across the whole scene, dimming and blueing everything painted before it (horizon, tree, ground snow) so it reads as night the same way `SkyUI`'s own gradient already does, covered in `display-shell.md`. `TimeDateOverlayUI` is the pinned clock and date readout, deliberately its own module and deliberately fixed-position rather than part of the scene's flow, also in `display-shell.md`. There is no display-side forecast module any more — the forecast is GM-facing only, a badge inside the GM's `WeatherUI` panel, covered in `forecast.md`. `BattleDisplayUI` is the one display module that both reads state *and* sends messages back (`battle.advanceTurn`, when the player taps Done) — the display shell gained a `send` function for exactly this, alongside the read-only `state`/`info` every other display module already got. It's also the one display module gated on another module's own visibility flag (`state.battle.showPlayerControls`) rather than always rendering something, covered in `battle-tracker.md`. `TreasureDisplayUI` is the other deliberate exception to "felt, not read": a big, centered, GM-triggered reveal panel, gated on `state.treasure.visible`, read-only (no `send` back), covered in `treasure-screen.md`.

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
    class TimeDateOverlayUI {
        -pinnedCorner string
    }
    class SkyUI {
        -layerA HTMLElement
        -layerB HTMLElement
        +crossfadeTo(phase) void
    }
    class CelestialUI
    class HorizonUI
    class WeatherFxUI {
        +rebuildFor(weatherId, wind) void
    }
    class SeasonalTreeUI {
        -canopy HTMLElement
        -litter HTMLElement
        +applySeason(season) void
        +applyWind(level) void
        +applyBranchSnow(depth) void
    }
    class GroundSnowUI {
        -pile HTMLElement
        +applyAccumulation(depth) void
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
    UIModule <|.. TimeDateOverlayUI
    UIModule <|.. SkyUI
    UIModule <|.. CelestialUI
    UIModule <|.. HorizonUI
    UIModule <|.. WeatherFxUI
    UIModule <|.. SeasonalTreeUI
    UIModule <|.. GroundSnowUI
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
    DisplayShell o-- UIModule

    SeasonalTreeUI ..> WeatherFxUI : shares wind and snow values only via state
    GroundSnowUI ..> WeatherFxUI : shares snow accumulation only via state
    TimeDateOverlayUI ..> DisplayShell : pinned corner overlay
```

Note what the display diagram does *not* contain: any arrow pointing back at the server classes. Display modules read the serialized state object and nothing else. That one rule is what makes the "tear the visual layer out and rebuild it badly, then rebuild it again" plan safe.

## Adding a new module, once this is in place

1. Create `modules/foodModule.js` exporting a class that implements the five-method contract above.
2. If it needs tunable data (ration sizes, per-species consumption, whatever), give it a sibling data file the way `regions.js` sits next to the weather and encounter logic — don't hardcode tables inside the class. If the data is place-dependent, it belongs as a field on the region instead of as its own file.
3. Register it once, in `server.js`: `engine.registerModule(new FoodModule())`.
4. Add the matching client pieces, `public/gm/modules/food.js` and `public/display/modules/food.js`, implementing `mount`/`renderGM`/`renderDisplay`/`destroy`, and register them in the same loop `gm.js`/`display.js` already run. Give the GM one both an `id` and a `name`; it will be hidden on every existing page until the GM adds it to one from edit mode, which is intended (see `gm-pages.md`).
5. Nothing else changes. No other file needs to know `FoodModule` exists.
6. Add or update the matching file in `Specification/` as part of the same change — see the root `CLAUDE.md` for when this is required.

Removing one is the same list backwards, and it has to stay that cheap. If deleting a module ever requires editing another module, the boundary has leaked and the fix belongs in the boundary, not in the caller.

That test is necessary but not sufficient — it says nothing about the shells (`server.js`, `gm.js`, `display.js`, `pages.js`) or the shared stylesheets, which are exactly where the boundary leaks in practice. `module-boundaries.md` widens it to cover the whole surface a module owns, sorts the existing modules into the three tiers the dependency arrows above actually produce, and lists the leaks currently known to exist. Read it alongside this section.

## Scope, honestly

This is a real refactor before it's a feature: it touches `gameState.js`, `server.js`, the role `climates.js` plays, and both front-end scripts, and it changes the WebSocket wire format. It's worth doing once, up front, rather than after three or four features have already been bolted onto the current monolith by hand. A reasonable first step is doing the refactor with zero new features — split the existing clock/weather code into `ClockModule` and `WeatherModule` behind this engine, confirm the app behaves identically — then add `RegionModule` as the first genuinely new module, since climate is already half of it and the weather table just moves house.

The rest of the `Specification/` folder picks up from here with the concrete data shapes, the rendering approaches, and the handful of questions that still need your answer before parts of it can be built. Start with `README.md`.
