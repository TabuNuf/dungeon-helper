# Guard every cross-module read, server and client

Consolidates two earlier todos (`2026-09-05-guard-region-module-reads`
and `2026-09-05-guard-client-state-slice-reads`) — they were the same
convention applied in two places, and they become moot at the same moment,
so they are one task.

**Read this before starting.** If
`Specification/engine-and-modules.md` is accepted and reaches Phase 2,
`ctx.getModule()` disappears and every one of these call sites is deleted
rather than guarded. That design is unapproved and sits at ~7/10
confidence, and the fixes below are small and prevent real crashes today,
so it is still worth doing — but do not expand the scope, and do not
restructure anything while you are in there. Guards only.

Four server modules call `ctx.getModule('region').region()` with no guard
and will throw if `RegionModule` is ever unregistered:

- `modules/weatherModule.js:223` — `_region(ctx)`
- `modules/foodModule.js:72` — `forage(ctx)`
- `modules/encounterModule.js:108`
- `modules/graphicsThemeModule.js:40` — inside `init()`

The inconsistency is the real bug: every `season` read in those same
files *is* guarded (`modules/weatherModule.js:227-228`,
`modules/foodModule.js:73-74`, `modules/soundModule.js:78-79`), and
`modules/battleModule.js:225-232` guards both and documents why —
"modules can be unregistered — both just fall back to no guess." Same
pattern, two conventions, in the same codebase.

**Fix.** Apply the documented convention from
`Specification/module-boundaries.md` ("Guard convention") to all four
sites:

```js
const regionModule = ctx.getModule('region');
const region = regionModule ? regionModule.region() : null;
```

Then decide per call site what "no region" means, rather than
propagating a null:

- `weatherModule._region()` — needs a fallback region object, since the
  weather roll can't run without a weather table. `state/regionDefaults.js`
  is the natural source; check what shape it exports first.
- `foodModule.forage()` — reads `region.food.seasonalAbundance` and
  `region.food.forageDifficulty`; both already have `?? 0.5` / `Math.max(1, ...)`
  style defaults nearby, so a null region should yield the same neutral
  result rather than throwing.
- `encounterModule` — reads the wildlife table; with no region, the
  `'combat'` encounter type has nothing to roll, so it should fall back
  to the `'card'` types or skip the roll.
- `graphicsThemeModule.init()` — reads `region().themeId` to seed
  `activeThemeId`; with no region it should keep its own constructor
  default and leave `followRegion` off.

**Verify.** `test/` has a per-module test file for each of the four.
Add a case to each that registers the module into a bare `GameEngine`
with no `RegionModule` and asserts it doesn't throw — that's the
regression this is preventing, and it's the only way the guard stays.

**Also update** `Specification/module-boundaries.md`'s "Known leaks"
list when this lands.

---

The server tolerates an unregistered module; the two clients don't. A
client UI module that reads a state slice it doesn't own throws on the
first render if that slice is missing, which means removing a server
module silently breaks unrelated tiles and visual pieces.

`public/display/modules/theme.js:19` already does it right and is the
model to copy:

```js
if (!state.theme || !state.theme.activeThemeId) return;
```

Unguarded cross-module reads, all in `renderGM`/`renderDisplay`:

GM panel
- `public/gm/modules/battle.js:125`, `:179` — `state.characters` passed
  to `_renderPresence`, which immediately does `characters.list.map(...)`
- `public/gm/modules/weather.js:277` — `state.region && state.region.catalog[...]`
  guards `state.region` but the surrounding block still assumes a region
  came back; check what happens when it didn't
- `public/gm/modules/clock.js:116` — `state.season.daylightWindow`

Display
- `public/display/modules/celestial.js:102`, `:126` —
  `state.weather.currentWeather.id`, `state.moon.phase`
- `public/display/modules/groundSnow.js:31` — `state.weather.snowAccumulation`
- `public/display/modules/seasonalTree.js:353-355` — `state.season.season`,
  `state.weather.windPct`, `state.weather.snowAccumulation`
- `public/display/modules/timeDateOverlay.js:138-147` — `state.season.season`,
  `state.weather.currentWeather`, `.temperatureC`, `.windPct`,
  `.snowAccumulation`

Reads of a module's *own* slice (`state.battle` in
`public/display/modules/battle.js:56`, `state.sound`, `state.treasure`,
`state.weather` inside `weatherFx.js`) are fine and need no guard — if
the server module is gone, its client counterpart is being deleted in the
same change.

**Fix.** Early-return from `renderGM`/`renderDisplay` when a slice the
module doesn't own is absent, `theme.js`-style. Prefer returning over
substituting defaults: a visual piece that can't know the weather should
render nothing rather than render a guess.

`seasonalTree.js` and `timeDateOverlay.js` read two foreign slices each
and should degrade partially rather than all-or-nothing — the tree can
still draw without wind, the overlay can still show the time without the
weather row. Decide that per module rather than blanket-returning.

**Verify.** No test harness exists for client modules. Manual check: comment
out a module's `engine.registerModule(...)` line in `server.js`, reload
`/gm` and `/display`, and confirm the console is clean and the remaining
tiles still render. Run through `Specification/smoke-checklist.md`
afterwards.

**Also update** `Specification/module-boundaries.md`'s "Known leaks"
list when this lands.

**Fix:** Superseded, not done. The engine redesign
(`2026-09-05-validate-engine-redesign`) reached Phase 2 on 2026-09-06 and
`ctx.getModule()` no longer exists, so there are no server-side cross-module
reads left to guard: every one of the four call sites this task listed was
deleted rather than guarded, exactly as the warning at the top of this file
anticipated. A module now declares `ctx.world.reads(...)` and reads by path,
and a path nobody owns is a startup crash from `engine.verifyDeclarations()`
naming both the path and the module reading it — strictly stronger than the
guard convention this task proposed, because it fires before the app runs
rather than degrading silently at the moment of use.

The client half is **not** resolved and is deliberately left open in
`Specification/module-boundaries.md`'s leak list: `public/gm/modules/battle.js`
and `public/gm/modules/weather.js` still reach into `state.documents.character`
and `state.documents.region` unguarded. A browser module cannot declare
anything, so the degrading rule is still the only tool there. That is worth
its own small todo if it ever bites.
