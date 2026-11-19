# Regions and weather

Part of the Weather & Time specification — see `README.md` for the index.

## Regions

**Region is a single global GM setting for the whole table (open question 4, answered).** Switching it is instant and re-rolls weather fresh against the new table, exactly like switching climate used to. There's no travel/transition model — no re-roll delay, no species change animation, no carrying the snow pile across regions. If the party ever needs to travel between regions over multiple sessions, that's a new decision to make later, not one baked in here.

A region answers "where are the players," and everything that varies by place hangs off it. It replaced `state/climates.js`, and keeps the same promise: it's plain data, you add an entry, nothing else changes. A region is an authored **document** — one JSON file — held by the engine's document store; see `ARCHITECTURE.md`. The five shipped ones live in `content/regions/*.json` and are tracked in git; anything the GM writes or edits lands in `user-content/regions/*.json`.

Weather itself is no longer rolled from a per-region table (see "What's built" below) — what a region owns instead is *where each weather axis is pulled toward*, plus the region-flavored label text and phenomena list used to name what that produces.

```js
// content/regions/<id>.json
const regions = {
  northern: {
    id: 'northern',
    name: 'The Northern Reach',   // placeholder for your "Scandinavian" region
    themeId: 'northern-pine',

    // Every category below is fully seasonal — cadence, temperature, cloud,
    // wind, precipitation, lightning, and phenomena all live entirely inside
    // a `seasonal` block, one entry per season, with no separate global base
    // value anywhere. Only `labels` (the flavor text per synthesized weather
    // id) and, separately, wildlife/food/theme are NOT seasonal.

    // How long this season's weather tends to hold before the engine steps
    // it again.
    cadence: {
      seasonal: {
        Winter: { minDurationHours: 4, maxDurationHours: 20 },
        Spring: { minDurationHours: 4, maxDurationHours: 20 },
        Summer: { minDurationHours: 4, maxDurationHours: 20 },
        Autumn: { minDurationHours: 4, maxDurationHours: 20 }
      }
    },

    // Temperature, cloud, and wind are each a fully seasonal mean-reverting
    // walk: every season sets its own {min, max, target, maxStep(C),
    // reversionStrength}. `target` is what the walk is pulled toward that
    // season — set explicitly, NOT derived as (min+max)/2, so a season can
    // have a skewed "typical" value instead of a forced-symmetric one (e.g.
    // Winter here can plunge all the way to -14°C but is normally close to
    // -2°C, not sitting at the -8°C midpoint). min/max bound temperature
    // only, and even there only loosely — the sanity clamp sits ±20°C
    // beyond either edge. For cloud and wind they bound nothing: both walks
    // are clamped to 0-1 whatever min/max say, so those two are range hints
    // for the editor's own display and every shipped region sets them to
    // the full 0-1. What actually shapes cloud and wind is target, maxStep
    // and reversionStrength. maxStep is the biggest possible change in one
    // step, at target; reversionStrength is how hard the walk pulls back
    // once displaced.
    temperature: {
      seasonal: {
        Winter: { min: -14, max: -2, target: -4, maxStepC: 2.5, reversionStrength: 0.15 },
        Spring: { min: -1, max: 11, target: 5, maxStepC: 2.5, reversionStrength: 0.15 },
        Summer: { min: 9, max: 22, target: 15.5, maxStepC: 2.5, reversionStrength: 0.15 },
        Autumn: { min: -2, max: 10, target: 4, maxStepC: 2.5, reversionStrength: 0.15 }
      }
    },

    cloud: {
      // 0-1 fractions of cover, the walk free to reach either end. target is
      // what gives a season its sky — this one is grey most of the year and
      // greyest in autumn.
      seasonal: {
        Winter: { min: 0, max: 1, target: 0.36, maxStep: 0.12, reversionStrength: 0.15 },
        Spring: { min: 0, max: 1, target: 0.5, maxStep: 0.12, reversionStrength: 0.15 },
        Summer: { min: 0, max: 1, target: 0.45, maxStep: 0.12, reversionStrength: 0.15 },
        Autumn: { min: 0, max: 1, target: 0.54, maxStep: 0.12, reversionStrength: 0.15 }
      }
    },

    // Precipitation isn't a walk — it's derived from cloud cover fresh every
    // cycle — so its seasonal block only needs the two thresholds that
    // derivation reads: cloudThreshold (how much cloud this season needs
    // before it rains at all — the orographic knob, lower means "rains more
    // readily") and propensity (how hard it rains above that, can exceed 1).
    // Both are set directly per season, e.g. a monsoon season's propensity
    // spikes without touching any other season's number.
    precipitation: {
      seasonal: {
        Winter: { cloudThreshold: 0.35, propensity: 1.21 },
        Spring: { cloudThreshold: 0.35, propensity: 1.1 },
        Summer: { cloudThreshold: 0.35, propensity: 0.77 },
        Autumn: { cloudThreshold: 0.35, propensity: 1.21 }
      }
    },

    wind: {
      // 0-1 fractions, banded into calm/breezy/strong/gale for display
      // (calm below 0.25, gale from 0.75). Same full 0-1 range as cloud,
      // with the character carried entirely by a low target: still air is
      // the normal condition and anything above a breeze is an excursion
      // the walk has to climb several maxSteps to reach.
      seasonal: {
        Winter: { min: 0, max: 1, target: 0.04, maxStep: 0.07, reversionStrength: 0.15 },
        Spring: { min: 0, max: 1, target: 0.03, maxStep: 0.06, reversionStrength: 0.2 },
        Summer: { min: 0, max: 1, target: 0.02, maxStep: 0.05, reversionStrength: 0.2 },
        Autumn: { min: 0, max: 1, target: 0.03, maxStep: 0.06, reversionStrength: 0.2 }
      }
    },

    // How storm-prone the region is, per season. Lightning isn't a walk
    // either — like precipitation, it's derived from cloud cover fresh each
    // cycle (via a target that stepMeanRevert still eases toward, for
    // continuity) — so its seasonal block is the same {cloudThreshold,
    // propensity} shape as precipitation's.
    lightning: {
      seasonal: {
        Winter: { cloudThreshold: 0.85, propensity: 0.05 },
        Spring: { cloudThreshold: 0.85, propensity: 0.05 },
        Summer: { cloudThreshold: 0.85, propensity: 0.05 },
        Autumn: { cloudThreshold: 0.85, propensity: 0.05 }
      }
    },

    // Phenomena are a per-season *list* — each season independently decides
    // which phenomena can occur then, each with its own chancePerCycle and
    // its own `requires` gate (a wind/precip threshold). A phenomenon absent
    // from a season's list simply can't happen that season; there's no
    // separate on/off flag layered on top.
    phenomena: {
      seasonal: {
        Winter: [{ id: 'fog', label: 'Freezing fog', icon: 'fog', chancePerCycle: 0.08, requires: { maxPrecipIntensity: 0.2 } }],
        Spring: [{ id: 'fog', label: 'Freezing fog', icon: 'fog', chancePerCycle: 0.05, requires: { maxPrecipIntensity: 0.2 } }],
        Summer: [{ id: 'fog', label: 'Freezing fog', icon: 'fog', chancePerCycle: 0.02, requires: { maxPrecipIntensity: 0.2 } }],
        Autumn: [{ id: 'fog', label: 'Freezing fog', icon: 'fog', chancePerCycle: 0.08, requires: { maxPrecipIntensity: 0.2 } }]
      }
    },

    // Region-flavored text for each synthesized weather id (a phenomenon's
    // own label/icon above take priority when it's active).
    labels: {
      clear: 'Clear and cold', 'partly-cloudy': 'Partly cloudy', overcast: 'Grey overcast',
      rain: 'Cold rain', snow: 'Snow', mixed: 'Sleet', storm: 'Thunderstorm', blizzard: 'Blizzard'
    },

    // What the encounter roll draws from here.
    wildlife: [
      { id: 'wolves', label: 'Wolf pack', weight: 5, seasons: ['Autumn', 'Winter'], timeOfDay: 'night' },
      { id: 'elk', label: 'Elk', weight: 8, seasons: ['Spring', 'Summer', 'Autumn'], timeOfDay: 'any' },
      { id: 'bear', label: 'Bear', weight: 3, seasons: ['Spring', 'Summer', 'Autumn'], timeOfDay: 'day' },
      { id: 'frost-troll', label: 'Frost troll', weight: 1, seasons: ['Winter'], timeOfDay: 'night' }
    ],

    // What foraging is like. abundance is a multiplier on what a day's
    // foraging yields; 0 means "don't bother."
    food: {
      forageDifficulty: 3,
      staples: ['fish', 'game', 'root vegetables'],
      seasonalAbundance: { Winter: 0.1, Spring: 0.5, Summer: 1.0, Autumn: 0.8 }
    }
  }
  // ... other regions
};

module.exports = { regions };
```

### What the shipped wind targets mean for storms

Every shipped region's wind sits between 0.02 and 0.05, with a maxStep of 0.05–0.08 and a reversionStrength of 0.15–0.20. Still air is the normal condition, deliberately: the walk has to climb four or five maxSteps against a reversion that strengthens the whole way just to leave the `calm` band, so over 200,000 simulated steps per region-season the wind reaches `breezy` in well under 1% of them and never once reaches `strong`.

That has a consequence worth stating plainly rather than discovering at the table: **`storm`, `blizzard`, and `sandstorm` can no longer arise on their own.** All three are gated on `strong`-or-`gale` wind — `synthesizeWeather` promotes rain to storm and snow to blizzard only when `windBand` reads `strong` or `gale`, and `arid-highland`'s sandstorm requires `windAtLeast: 'gale'`. With targets this low the simulation never supplies that wind, so those three become GM-triggered weather only: setting wind by hand on the GM screen still produces them exactly as before, and the labels stay in every region's `labels` block for that use. Raising a season's `wind.target` toward 0.3–0.4 is what puts them back on the automatic roll.

### The five starter regions

**Every number in these templates is an illustrative starting value, not researched climate data.** They exist so there's something to run against on day one and so the shape is obvious; they're meant to be edited until the table feels right, which is a taste question, not an accuracy one (the deferred region-editor page, `todos/done-2026-08-15-gm-screen-rearrangement.md`, is meant to make that retuning easy without hand-editing this file). The names are the placeholders from the interview and are expected to be renamed into your world's own geography.

`northern` — the "Scandinavian" one, written out in full above. Cold, long winters, snow a routine outcome rather than an exception, low winter forage, wolves and worse in the dark half of the year, near-zero `lightning.propensity` (this region essentially never storms).

`arid-highland` — the "Turkish" one. Hot dry summers, cold nights, sharp seasonal swing (Summer 18–38, Winter -3–10), a low `cloud.target` (0.15) and high `precipitation.cloudThreshold` (needs a lot of cloud to rain at all, and even then lightly), `wind.target` the highest of any region (0.05 in summer), a `sandstorm` phenomenon gated to gale wind, and forage that is decent in spring and close to nothing at the height of summer. Wildlife leans toward jackals, wild goats, raptors.

`coastal` — the "Greek/Italian ocean" one. Mild wet winters and hot dry summers, a narrow annual range (Winter 6–15, Summer 20–33), the lowest `precipitation.cloudThreshold` of any region (rains off the water readily), a `fog` phenomenon, and generous forage nearly year-round. Wildlife leans toward boar, seabirds, whatever you want to put in the water.

`temperate-inland` — the "French" one, and the closest thing to the existing `temperate` climate. Moderate everything (Winter -1–8, Summer 14–28), every axis left at roughly the global-default shape, and the most forgiving forage profile. This is the sensible default region for a group that hasn't gone anywhere in particular yet.

`tropical-basin` — added after the original four (Phase 6 audit, `build-plan.md`). Hot and humid year-round (Winter 18–27, Summer 24–34), the highest `cloud.target` (0.6) and lowest `precipitation.cloudThreshold` of any region — monsoon rain readily, the highest `lightning.propensity` (tropical thunderstorms are common), and a `fog`/"Morning mist" phenomenon. Wildlife leans toward jaguar, parrots, snakes, monkeys.

## Weather with more axes

Three designs were originally on the table for how temperature, wind and cloud cover relate to the named weather state; the section below records all three, followed by what actually shipped.

**Option A — axes as decoration.** The discrete state stays the source of truth exactly as it is now. Temperature, wind and cloud cover get derived from the state plus the region's seasonal range, purely so the display and other modules have numbers to read. Cheapest by a wide margin, breaks nothing, and the tree gets its wind value immediately. But it can't produce the behaviour actually wanted — cold and cloudy can't *decide* snow, because the state was already chosen before the temperature existed.

**Option B — axes as the simulation.** Temperature, cloud cover and wind each become continuously-simulated values that drift over time within the region's seasonal bounds, and the named weather state is derived from them by a rule table: below freezing plus high cloud plus precipitation equals `snow`, above freezing with the same inputs equals `rain`, and so on. This is the fully expressive version and it's the one that makes weather feel like it's evolving rather than flipping. The costs flagged at the time were real: thresholds nobody had decided, drift rates that would need tuning so weather doesn't oscillate, and a GM "make it rain" button that has to work backwards from a state to a set of axis values that resolve to it.

**Option C — roll the state, then reinterpret.** Pick a discrete state, weighted by the region and biased by season. Then roll temperature within the region's seasonal range and wind from the region's wind profile. Then run one short reinterpretation pass where the axes are allowed to override the state: precipitation below freezing becomes snow, snow above a few degrees becomes rain, high wind plus snow becomes blizzard, high wind plus a dry hot region becomes sandstorm. Cloud cover falls out of whichever state survives that. This is what was originally built, and it held up fine for a while — but it never actually let cloud cover, precipitation, or wind vary independently of each other; a "storm" was a fourth thing the weighted roll could land on directly, not rain plus wind.

**What's built now — Option B, made concrete.** A later pass (this one) replaced Option C with what Option B's own cost list had flagged as the hard parts, now answered: each axis (temperature, cloud cover, wind, and a new lightning axis) is a **mean-reverting random walk** rather than a fresh independent roll or a continuous drift with no memory. At its target, a step has 50/50 odds to move either way, by up to a region-tunable max step; the further the axis has drifted from target, the more both the odds *and* the step size bias back toward it. Precipitation isn't a fifth walk — its intensity is derived from cloud cover (a region-tunable threshold/propensity pair, the orographic knob: a rain-prone region turns cloud into rain at a lower cloud cover than a dry one) and its rain/snow split is derived from temperature via a real blend band (`FREEZE_LOW_C`/`FREEZE_HIGH_C`, 0°C/3°C) instead of a hard cutoff — this is the "sleet, not just rain-or-snow" behaviour the old cutoff couldn't produce. "Storm" and "blizzard" are no longer rollable states at all: they're what the display name synthesizes to when precipitation coincides with strong-or-gale wind (storm additionally requires active lightning). Fog and sandstorm remain region-defined **phenomena**, rolled independently each cycle and gated so a phenomenon can never silently override a genuine storm/blizzard happening in the same cycle. The "make it rain" backwards-mapping problem Option B flagged is sidestepped rather than solved: the GM now sets the raw axes directly (a numeric cloud-cover/temperature/wind control each, see below) instead of picking a target name for the engine to reverse-engineer.

A known, deliberate consequence: since precipitation type and storm/blizzard now fall purely out of temperature/wind rather than a per-region "has snow/has blizzard" table gate, a region like `arid-highland` can now (rarely) produce snow or even a blizzard, which the old discrete table explicitly prevented — see `open-questions.md`.

```mermaid
flowchart TB
    A["Region + current season"] --> B["Step temperature toward seasonal target"]
    A --> C["Step cloud cover toward seasonal target"]
    A --> D["Step wind toward region target"]
    C --> E["Derive precipitation intensity from cloud cover"]
    B --> F["Derive rain/snow blend from temperature"]
    C --> G["Step lightning toward a cloud-derived target"]
    A --> H["Roll region phenomena (fog/sandstorm), gated by wind + light precip"]
    E --> I["Synthesize display id/label/icon"]
    F --> I
    D --> I
    G --> I
    H --> I
    I --> J["Serialize axes + synthesized name to every connected client"]
```

### Decisions recorded (step 8, open questions 1–3 — superseded by the axis-walk model above; re-recorded here for the current shape)

**Model: mean-reverting axes, as described above.** Built in `modules/weather`, with every rule below a pure function in `modules/weather/policy.js`. Each scheduled cycle steps temperature/cloud/wind/lightning (each toward its own target, each independently lockable), derives precipitation intensity from cloud cover and the rain/snow blend from temperature, rolls the region's phenomena, and synthesizes a display id/label/icon from all of that — priority order: active phenomenon → precipitation-derived (blizzard/storm/rain/snow/mixed) → cloud tiers (clear/partly-cloudy/overcast) as the no-precipitation fallback. The numbers driving all of this (per-axis target/max-step/reversion-strength, precipitation threshold/propensity, lightning threshold/propensity, phenomena chances) are a first pass per region, not physics; retune them once you've run a season at the table — or via the region editor described below.

**The cadence follows the live region and season, not the one the engine booted with.** `region.cadence.seasonal[season]` is read again, and the scheduler key re-registered with the new `minDurationHours`/`maxDurationHours`, on every `region-changed` (both a switch and an `identityChanged:false` edit of the active region, since an edit can rewrite the cadence numbers in place) and every `season-changed`. Re-registering rather than rerolling is the point: the scheduler stores the bounds at registration time, so `reroll` would pick a fresh deadline from the *old* pair — see `todos/archive/done-2026-09-20-weather-cadence-ignores-region.md` for the version that read the cadence once at startup and then held an 18-hour maximum in a region capped at 14. A cycle already in flight is not restarted unless it has to be: the scheduler keeps a pending deadline the new bounds could have produced and rerolls only one that sits beyond the new maximum.

**GM control: four independent per-axis locks, plus a fifth for phenomena (`todos/done-2026-08-16-phenomena-gm-lock.md`).** There's no separate "name" to lock anymore — the display name is always the live synthesis of whatever the axes currently are. `manualTemperatureLock`, `manualCloudLock`, `manualWindLock`, and `manualLightningLock` are each set independently (`weather.setTemperature` / `weather.setCloudCover` / `weather.setWind` / `weather.setLightning`) and released independently (`weather.release*Lock`). Setting one axis only affects that axis — it doesn't step any other axis as a side effect, though it does immediately recompute the derived/synthesized values (precipitation, lightning-active, the display name) so the GM sees the effect right away rather than waiting for the next scheduled cycle.

Fog/sandstorm (`_rollPhenomena`) sat outside that lock scheme entirely until item 8: even with all four axes locked to hold a scene steady, a phenomenon could still reroll every cycle and flip the displayed weather (e.g. "Overcast" to "Fog") out from under the GM. The fifth lock, `manualPhenomenonLock` (`weather.lockPhenomenon` / `weather.releasePhenomenonLock`), closes that gap — but it's different in kind from the other four: fog/sandstorm have no GM-settable *value* (unlike a temperature or cloud-cover number), so `lockPhenomenon` doesn't set anything, it just freezes whatever `activePhenomenonId` happens to be current (including "none") by making `_rollPhenomena` a no-op while the lock holds. That's true even if the frozen phenomenon later falls out of the active season's `phenomena` list (e.g. a season change) — the lock holds the id regardless of whether the list would still offer it.

Switching region clears all five locks, matching the "weather behaviour resets when you leave" premise from step 7. The GM panel's Weather panel exposes a numeric Set/Auto control per axis (temperature °C, cloud cover %, wind %, plus a lightning force-on/auto toggle), a read-only current-weather label, a "Freeze phenomenon"/"let it change automatically again" pair with its own lock badge, and read-only precipitation/snow-depth readouts, grouped under subsection headings (Temperature / Cloud & Precipitation / Wind / Lightning / Phenomenon) rather than one flat list. The wind control carries two labels rather than one, because three scales meet there: the input is a percentage of `windPct`, the parenthesized band is the engine's own `windLevel` (what actually gates phenomena and weather synthesis), and a "Players see" line under it shows the m/s + Beaufort figure the display is showing the table, via the shared `WT.describeWind` in `public/shared/wind.js`. It updates as the box is typed in, not only once Set is pressed, since the question it answers ("what is 50 worth?") is one the GM has *before* committing. Without it, typing 50 and reading "10.0 m/s" off the display read as the two screens disagreeing rather than as a percentage doing its job — see `todos/archive/done-2026-09-06-gm-wind-percent-reads-as-speed.md`. The old weather-option preset-button grid is gone — presets are expected to come back as a "click a saved region's axes onto the current one" convenience once the region editor (below) has been used enough to make that concrete.

### Weather axes ease between checkins, instead of snapping (`todos/done-2026-08-17-gradual-weather-transitions.md`)

Every cadence checkin used to apply a whole step to temperature, cloud cover, wind, and lightning atomically, in the same instant it happened -- fine for the *ground truth* (there's nothing wrong with the walk itself jumping straight to its new value), but every broadcast consumer read that same raw number, so the temperature/wind readout and anything driven off `windPct`/`precipitation` (rain/snow density, cloud drift speed, tree sway) all snapped too. Per the ambient-over-legible stance (`display-shell.md`), a sudden change on screen is exactly what pulls a player's eye onto the display.

**Split ground truth from display.** `this.temperatureC`/`cloudCover`/`windPct`/`lightningIntensity` (and everything derived from them for game logic -- `this.precipitation`, `this.windLevel`, `lightningActive`, `currentWeather`, snow accumulation, phenomena gating) are untouched: they still jump straight to the new value the instant a cycle rolls, exactly as before. What changed is `serialize()`: it no longer broadcasts those raw fields, it broadcasts an *eased* version computed by `_easedAxisValue(key, gameTime)` against a per-axis `{from, to, start, end}` record in `_axisTransitions`, plus a `precipitation`/`windLevel` re-derived from those eased values (`derivePrecipitation()`, the same formula `_computePrecipitation` uses, extracted so it can run against either the raw or the eased inputs). Every consumer of the wire payload -- the display's temperature/Beaufort/wave-height readout, the GM panel's axis inputs and wind-band label, `weatherFx.js`'s rain/snow/cloud rendering, `seasonalTree.js`'s wind sway -- gets the smoothed number for free, with no client-side tweening code of its own.

**Eased, not continuous: quantized to 15-in-game-minute steps.** `_easedAxisValue` doesn't lerp continuously against the real-time broadcast clock -- it holds at the current step and advances once per whole `AXIS_TRANSITION_STEP_MS` (15 in-game minutes) of elapsed span, landing exactly on the target right as the next checkin arrives. Pacing the ramp by *game* time rather than real time means the in-game clock speed (`time.setSpeed`) directly controls how fast a transition visibly plays out -- speed the clock up and the same 15-in-game-minute step arrives sooner in real time, so the ramp visibly speeds up too, consistent with everything else on the display that's keyed off `gameTime` rather than a wall clock.

**When a ramp starts over, snaps, or gets abandoned:**
- **A normal cadence roll** (`_rollCycle`, called from `_maybeAdvanceWeather`) captures each axis's *currently-displayed* eased value as the new ramp's `from` (not the raw pre-step value -- normally the same thing, since a roll fires right at the previous ramp's own scheduled end, but this stays correct even if `gameTime` ever overshoots that boundary), the freshly-stepped value as `to`, and spans from now to the newly-scheduled `weatherChangesAtGameTime`.
- **A manual GM override** (`setTemperature`/`setCloudCover`/`setWind`/`setLightning`) snaps that axis's transition to a zero-length one (`from === to === the typed value`) so the control reads back immediately -- easing in a value the GM just explicitly set would make the control feel laggy.
- **A region switch** (`_onRegionChanged`'s full-reset path) discards all transitions outright before reseeding, and the reseed's own first roll (inside `_initWeather`) immediately snaps every axis to its rolled result rather than easing in from the seasonal seed value -- consistent with region switching being instant, not a travel/transition model (see "Regions" above). The same "first roll snaps instantly" rule covers a fresh boot with no prior save, where there's no previously-*visible* weather to ease away from either.
- **A season boundary's halfway nudge** (`_onSeasonChanged`) re-anchors the nudged axis's `from` to wherever its display currently sits (so there's no backward jump if a ramp was mid-flight) and re-eases toward the nudged value, still finishing by the cadence's already-scheduled next checkin rather than resetting that timer.
- **A server restart** clears `_axisTransitions` in `deserialize()`, so the display shows the restored value immediately rather than easing toward whatever `init()`'s throwaway pre-restore roll happened to land on.

## Region overrides, the expandable tile, and the standalone editor (`todos/done-2026-08-15-gm-screen-rearrangement.md`)

`content/regions/*.json` is the shipped seed data — five built-in regions, unchanged, in git. Everything a GM edits or creates is written to `user-content/regions/<id>.json`, which shadows a built-in of the same id. That override model is the document store's, not this module's: `documents.get('region', id)` returns the user's version if there is one and the shipped one otherwise. Every module that needs region data does the same two-step — read `environment.region.regionId` from world state, then pull the record out of `ctx.documents` — and none of them goes through `RegionModule` at all.

This overlay round-trips through the *existing* `save-state.json` mechanism exactly like every other module's state — no new file format, no REST endpoint, no on-disk JSON writing. `RegionModule.serialize()` emits `regionOverrides` (raw, unmerged — this is what `deserialize()` restores) plus two broadcast conveniences: `catalog` (every region's full *merged* record, keyed by id, so a client can list/load/edit any region without reconstructing the merge itself) and a `builtIn: boolean` per `availableRegions` entry (`id in regions`). Sending the full catalog to every client on every broadcast (after each message, and once a second from the tick loop) is a deliberate tradeoff, not an oversight — five regions is a few KB, negligible on a LAN, and the display tablets ignore `state.region` entirely so it's harmless-if-wasted bytes to them.

Two new `region.*` messages:
- **`region.saveRegion {regionId, region}`** — creates a from-scratch region or overwrites an existing override. The payload is run through `modules/region/schema.js`'s `normalizeRegionRecord(id, input)` before being stored — as is every region on every load, which is what lets an older or hand-edited file come back complete: it fills any missing key from `DEFAULT_REGION_SHAPE` (itself a deep clone of `temperate-inland`, not a separately hand-authored shape, so the schema has one fewer place to drift when it next changes), coerces every scalar leaf the engine dereferences unconditionally through a `Number.isFinite` guard, and replaces array-shaped fields (each season's `phenomena` list, `wildlife`) wholesale rather than merging index-by-index. This is a structural safety net, not semantic validation — its only job is guaranteeing a bad save can't crash the live engine.
- **`region.deleteRegion {regionId}`** — deletes the GM's file, which reverts a built-in id to its shipped document or fully removes a from-scratch custom id.

**`identityChanged` — why editing the active region's data doesn't behave like switching to a different region.** `WeatherModule._onRegionChanged` (the `region-changed` handler) is a hard reset: clearing all five manual locks and reseeding temperature/cloud/wind/lightning from scratch. That's correct for an actual region switch (`setRegion`), but firing the same reset every time the GM tweaks the active region's numbers and clicks Save would wipe every lock and discard current weather on a routine edit. So `saveRegion`/`deleteRegion` emit `region-changed` with an explicit `{ identityChanged: false }` when the edited id is the active one; `WeatherModule` branches on that flag to call its existing `_refresh()` (the same lightweight recompute the per-axis manual setters use) instead of the full reset. `setRegion`'s own emit is untouched — `identityChanged` being `undefined` there still fails the `=== false` check, so a real switch behaves exactly as before. Every other `region-changed` listener (`SoundModule`, `GraphicsThemeModule`, `EncounterModule`) keeps its unconditional handler; recomputing ambient/theme/reschedule on a data-only edit is harmless for all three.

**The GM screen**, `public/gm/modules/region.js`: the region `<select>` (moved out of the Weather panel), a link to the standalone editor, and a `<details><summary>Region settings</summary>` accordion — the first `<details>` element in this codebase — scoped to the *active* region's weather-affecting fields only (cadence/temperature/cloud/precipitation/wind/lightning/phenomena/labels; not id/name/theme/wildlife/food), built from the shared `public/shared/regionForm.js`. Its "Reset to default" button only appears when the active region is `builtIn`, so there's no one-click way to delete the only copy of a custom region from the compact tile. That form is populated once per region selection, not re-rendered on every broadcast — unlike the individual axis controls, which mirror the server's live-stepping value, this is a local edit buffer for static configuration, and a wholesale re-render on every tick would silently discard an in-progress edit (there's no sensible "preserve focus" story for add/remove-row interactions under a live rebuild).

**Every category is fully seasonal, and the form is fully collapsible, two levels deep.** `regionForm.js` renders one collapsible `<details>` per season (Winter/Spring/Summer/Autumn), collapsed by default — with seven categories apiece, having all four seasons open at once is a lot of scrolling for a GM tuning just one. Inside each season, every category that touches that season's weather is its own nested `<details>`, open by default (the season-level collapse already does the decluttering a GM wants; category collapse is a within-season tidying convenience, so it starts open rather than costing two clicks to see anything): Weather cadence, Temperature, Cloud cover, Wind, Precipitation, Lightning, and Phenomena. None of these has a global base value living outside the season blocks anymore — cadence (`minDurationHours`/`maxDurationHours`), lightning (`cloudThreshold`/`propensity`), and phenomena (each phenomenon's enable state, chance, and `requires` gate) all moved fully inside, matching how temperature/cloud/wind/precipitation already worked. A season's categories collapse independently of every other season's — closing "Temperature" in Winter has no effect on Spring's. Only `labels` (the 8 flavor-text fields, still not seasonal — deliberately kept out per interview) has no per-season component, and closes the form as its own collapsed `<details>` after the four seasons.

**Temperature, cloud, and wind each expose an explicit Target field, separate from Range.** Target is what the walk is actually pulled toward, and a GM sets it directly rather than it being computed as the range's midpoint. Range only bounds the walk for temperature (and loosely, via a ±20°C sanity clamp): `stepCloud` and `stepWind` clamp to 0-1 and never read `min`/`max` at all, so for those two Range is a display hint and every shipped region leaves it at the full 0-100%. Tuning cloud or wind means moving Target, maxStep and reversionStrength. This matters for asymmetric seasons — `northern`'s Winter can plunge to -14°C but normally sits around -4°C, not at the -8°C midpoint a pure min/max average would force. `regionForm.js` renders Target as its own row directly under Range in each of those three categories; `seasonTemperatureTarget`/`seasonCloudTarget`/`seasonWindTarget` in `modules/weather/policy.js` read `range.target` directly rather than computing `(range.min + range.max) / 2`. `normalizeSeasonalWalk` in `modules/region/schema.js` falls back to the default shape's own target when a payload omits it — the same fallback-to-default pattern every other field in that normalizer already uses — with a recomputed midpoint only as a last resort if the default shape itself somehow lacks a target. Precipitation and lightning don't get this treatment: neither has a min/max range to begin with (just `cloudThreshold`/`propensity`), so there's no averaging happening there to fix.

Phenomena (fog, sandstorm) are a per-season *list* now, not a region-wide array with a seasonal chance bolted on: each season's Phenomena category has its own enable checkbox, chance-per-cycle, and (for sandstorm) `requires` fields per phenomenon, fully independent of every other season. A phenomenon absent from a season's list simply can't roll that season — there's no separate on/off flag layered on top of an empty chance. `WeatherModule._rollPhenomena(region, season)` reads `region.phenomena.seasonal[season]` directly.

Every field whose unit or mechanic isn't obvious from its label alone has a small circular "i" info-icon next to it (`infoIcon()`/`fieldRowInfo()` in `regionForm.js`). Hovering or focusing it shows a tooltip (pure CSS, `.info-icon` in `public/gm/style.css`, `content: attr(data-tooltip)` on `:hover`/`:focus`) explaining what the number actually controls — e.g. "Cloud cover %" gets "how much of the sky is covered: 0% is clear, 100% is fully overcast." No JS positioning logic; the tooltip is just an absolutely-positioned pseudo-element anchored to the icon, so it can't drift out of sync with layout changes elsewhere on the page.

Two earlier passes at this shape were tried and replaced before shipping (see `todos/done-2026-08-15-weather-independent-axes.md` for the fuller history): first a single global target per axis (`cloud.target`, `wind.target`, `precipitation.propensity`) multiplied by a per-season `seasonBias`, which only let a season nudge the axis up or down rather than actually set what it looked like; then a version where cadence/lightning/phenomena stayed global while only temperature/cloud/wind/precipitation were seasonal and grouped by season in a flat (non-collapsible) list — both were superseded once it was clear every category should be fully seasonal and the resulting form needed to collapse to stay usable.

**Quick presets**, also in `public/gm/modules/weather.js`: a row of buttons above the axis subsections, one per synthesizable weather name (every `DEFAULT_LABELS` id except the two phenomena, which can't be forced on demand — see `todos/done-2026-08-16-phenomena-gm-lock.md`). Each is a canned `{temperatureC, cloudPct, windPct, lightning}` tuple sent through the same `weather.setTemperature`/`setCloudCover`/`setWind`/`setLightning` messages the individual controls already use, so clicking one locks exactly the axes it touches, same as typing the numbers in by hand. The precipitation presets pick a cloud value comfortably above any region's own tunable `precipitation.cloudThreshold` and force lightning directly rather than depending on `lightning.cloudThreshold`, so a click reads correctly regardless of which region is active — the clear/partly-cloudy/overcast presets instead key off `CLOUD_CLEAR_MAX`/`CLOUD_PARTLY_CLOUDY_MAX`, which mirror the *fixed*, non-region-tunable constants of the same name in `modules/weather/policy.js`. Button text and the "currently active" highlight both come from the active region's own `labels`/`currentWeather.id`, the same as the named weather display elsewhere on the page.

**The standalone editor**, `public/gm/region-editor.html`/`.js`/`.css`: a plain page under the existing `/gm` static mount (no server routing change needed), with its own hand-rolled WebSocket client matching `gm.js`'s shape. Two columns: a region list (from `state.region.catalog`, tagged "(custom)" when not `builtIn`) with a "+ New region" flow, and the full edit form on the right — id (fixed once a region exists; only typed when composing a new one, and Save is refused if it collides with an existing id, which is how this app avoids needing rename/migration logic at all), name, the **Visuals** dropdown (which writes `themeId`, filled from the shared catalogue in `public/shared/themes.js` — it was a free-text "Theme ID" box until 21 September 2026, which made a region's visuals effectively unfindable unless you already knew the id string; see `landscape.md`), the shared axes form, and a basic add/remove-row editor for wildlife and food. "Templates" are existing regions, not a separately-authored data set — "+ New region" offers Blank or "start from" any region already in the catalog, cloning its full record as a starting point. Delete is confirm-gated and only ever available here, never from the compact tile.

**Snow accumulation: simulated exactly, not capped — still true, now continuous.** `snowAccumulation` (cm) builds at `SNOW_BUILD_RATE_CM_PER_HOUR_AT_FULL` (1.2 cm/hour at full snow-fraction and full precipitation intensity, scaled down by both) whenever the temperature is at or below freezing, and melts at `0.25` cm per degree Celsius per hour whenever it's above freezing — replacing the old lookup keyed by the discrete `snow`/`blizzard` id with the continuous `precipitation.snowFraction * precipitation.intensity` product. The update still runs off elapsed game-hours since the last check, computed on every `clock-timeJumped` event, so a GM jumping the clock forward three days mid-storm still gets three real days of accumulation math, deliberately uncapped. The floor is still 0. These rates remain a starting guess for what reads as "deep" at the table, not measured physics.
