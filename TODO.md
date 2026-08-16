# To do

Bugs and things to fix, added as they come up. Worked one at a time, top to
bottom. When you say "let's move on to the next issue," pick up whatever is
still open at the top of this list.

## 1. Sun and moon don't set below the horizon — RESOLVED

They reach a low point on one edge of the screen and then just reappear at
the same height on the opposite edge, instead of continuing down and out of
view before the next one rises.

Two things contribute, both in `public/display/modules/celestial.js`:

- The vertical position formula (`yPct = 68 - Math.sin(progress * Math.PI) * 50`
  in `renderDisplay`) is a half sine wave that returns to the same y value
  (68%) at both `progress = 0` and `progress = 1`. It never goes lower than
  that starting height, so there's no dip below the visible area.
- There's no horizon element (ground, treeline, or similar) for the disc to
  pass behind. Right now the sky is just a gradient with the sun/moon
  drawn on top of it all the way down, so even if the formula did send it
  lower, nothing would visually hide it.

Fix needs both: extend the arc so it actually exits below the frame (or
behind a horizon fixture) at each end, and add something for it to disappear
behind.

**Fix:** `celestial.js`'s arc baseline moved from a fixed mid-screen 68% to
115% (well below the frame), so the low points at each end are actually
below the visible area. Added a new static module, `HorizonUI`
(`public/display/modules/horizon.js` + `#horizon-line` in `style.css`), a
stateless silhouette pinned along the bottom of the scene for the disc to
pass behind before that happens. See `Specification/display-shell.md`'s
"The sun and moon setting" section for the detail.

## 2. Save state to a file, reload it on server start — RESOLVED

Right now everything (clock, weather, season, region, food, encounters,
sound, theme) lives only in memory. Stopping and restarting `node server.js`
loses all of it and every module comes back at its hardcoded default. This
overlaps with item 6 in `DEPLOYMENT-TODO.md` ("Decide what happens to state
on restart") but is worth having as its own local-use item too, since it
matters even without ever going online.

What's already there to build on: `GameEngine.serialize()` in
`engine/gameEngine.js` already walks every registered module and calls its
`serialize()`, producing one JSON-shaped snapshot keyed by module id (this
is the same object sent to clients over the WebSocket). There's no matching
"load a snapshot back in" path yet, no module has a `deserialize`/`restore`
method, and nothing currently writes that snapshot to disk on an interval
or on shutdown, or reads it back on startup before `server.listen()`.

Open question before building this: the file format. Requested as an "MD
file," but the state itself is structured data (nested objects, numbers,
enums per module), which markdown isn't a natural fit for round-tripping.
Plain JSON would be simpler and less error-prone to parse back in; a `.md`
file could still work as a human-readable save-file wrapper (e.g. state as
a fenced JSON code block inside a `.md` file) if the requirement is
specifically the `.md` extension rather than markdown formatting. Worth
confirming which is wanted before starting. **Answered: plain JSON.**

**Fix:** New `engine/persistence.js` (`loadSnapshot`/`saveSnapshot`) reads
and writes `save-state.json` (gitignored, project root) using the exact
shape `GameEngine.serialize()` already produces — no separate save format.
`GameEngine` gained `loadSnapshot(snapshot)` plus a restore step inside
`registerModule()`: each module's saved slice is applied via a new
optional `deserialize(data)` method immediately after that module's own
`init(ctx)`, so a later module's `init()` sees earlier modules' *restored*
values (this is why `SeasonModule`, purely derived from `ClockModule`'s
`gameTime`, needs no `deserialize` of its own — it recomputes correctly as
long as the clock restored first, which the existing registration order
already guarantees). Every stateful module implements it: `ClockModule`,
`RegionModule`, `WeatherModule`, `FoodModule`, `EncounterModule` (also
recomputes its local id counter so a post-restart encounter can't reuse a
restored id), `SoundModule` (persists the GM's manual ambient override,
but not the one-shot queue — a queued sting is a moment-in-time
notification, not state), and `GraphicsThemeModule`. `server.js` loads the
snapshot before registering modules, then saves on a 30-second interval
and on `SIGINT`/`SIGTERM` (a graceful `Ctrl+C` stop) — an ungraceful crash
can still lose up to 30 seconds. See `Specification/ARCHITECTURE.md`'s new
"Persisting state across restarts" section for the full design, and
`test/gameEngine.test.js` / `test/persistence.test.js` for coverage.

## 3. Moon needs to be its own thing, not a repaint of the sun — RESOLVED

Right now there's only one celestial body. `public/display/modules/celestial.js`
has a single element whose CSS class flips between `sun` and `moon` based on
`info.isDaytime`, and its position formula is `info.isDaytime ? info.dayProgress
: info.nightProgress` — so "the moon" is really just "the sun's slot, repainted,
while it's night," gated to nighttime and locked to the same arc as the sun.
That's not how the moon actually behaves, and it's the reason it can't
currently be visible during the day.

What's wanted instead:

- A real second entity, independent of the sun, that can be on screen during
  the day as well as at night (moon rises/sets on its own schedule, which
  overlaps daylight hours roughly half the time in reality).
- A lunar phase cycle, full to new and back, on a period around a month long.
  Doesn't need to match the real ~29.5-day cycle or track real-world lunar
  mechanics, just needs to be roughly a month, and given this app already
  runs on in-game time (`ClockModule`'s `gameTime`, with its own calendar and
  speed multiplier), "a month" almost certainly means one in-game month, not
  a month of real wall-clock time.
- Its own path across the sky, moving at its own pace rather than being tied
  to the sunrise/sunset window the way the sun currently is.

This is bigger than a tweak to the existing file. It likely needs a real
data source for phase + rise/set (probably a new server-side module, similar
in shape to `SeasonModule`, computing phase and position from `gameTime` and
serializing it down) plus a genuinely separate client display module (not a
class swap on the sun's element) so the two bodies can render independently
and overlap on screen. Also connects to item 1: whatever new arc/position
logic the moon gets should get the same "actually goes below the horizon"
treatment, ideally solving both at once rather than fixing the sun's arc now
and redoing it for the moon later.

**Fix:** New server-side `modules/moonModule.js` (`MoonModule`), registered
right after `SeasonModule`, computes `phase` (0 = new, 0.5 = full, back to
1 = new, over a fixed ~29.5-game-day cycle — approximate on purpose, and
deliberately not tied to the Gregorian calendar's variable month lengths)
and its own rise/set `window`, always exactly a 12-hour span, anchored to
`phase` itself rather than to `SeasonModule`'s `daylightWindow` (new moon
rises with the sun, full moon rises at sunset, drifting through all 24
hours over one cycle — same mechanism as real moonrise creeping ~50
minutes later each day). It shares no reference point with the sun's
window at all, which is what lets it be up during the day. Purely derived
from `ClockModule`'s `gameTime`, so like `SeasonModule` it needs no
`deserialize` of its own.

`public/shared/format.js`'s `describeGameTime` grew a fourth, optional
`moonWindow` parameter and now computes `isMoonUp`/`moonProgress`
continuously per frame, the same way it already did `isDaytime`/
`dayProgress`. `CelestialUI` (`celestial.js`) now mounts two independent
elements, `#celestial-sun` and `#celestial-moon` (inside one wrapper root
so the module still has a single node to mount/destroy), each reading its
own up/down flag and arc progress — one body's visibility no longer says
anything about the other's. The moon disc also shows its phase visually,
via the classic two-overlapping-circles CSS technique (a same-size dark
circle over the lit disc, shifted by a `--moon-shadow-offset` custom
property set from `MoonModule`'s `phase`, clipped back to a circle by the
parent's `overflow: hidden`), giving a true crescent/gibbous shape rather
than a straight-edged approximation. The GM panel's clock readout now
appends the phase name (e.g. "Waning Gibbous") next to the season. See
`Specification/display-shell.md`'s new "The moon is its own body, not a
repaint of the sun" section for the full detail, and
`test/moonModule.test.js` for coverage.

## 4. Weather needs independent axes — cloudiness, precipitation, wind — instead of one named state — RESOLVED

Some of this is already partway there in `modules/weatherModule.js` (the
"Option C" design noted in its file comment). Temperature and wind are
already rolled and stored as their own fields (`temperatureC`, `windLevel`),
each with its own manual lock, separate from the weather name. But the
"weather" itself is still fundamentally one discrete rolled value
(`currentWeather`, an id like `clear` / `rain` / `storm` / `snow` /
`blizzard` / `fog` / `sandstorm`, picked from each region's `weatherStates`
list in `state/regions.js`), and a few things about that don't match what
you're describing:

- Cloud cover isn't actually its own independent, rolled parameter — it's
  derived after the fact from whichever discrete state wins, via a flat
  lookup (`CLOUD_COVER_BY_STATE`). Two different states are currently the
  only way to get two different cloud amounts.
- `rain` and `storm` are separate named entries in the region tables, not
  "rain, but windier" — same for `snow` and `blizzard`. So right now a storm
  isn't rain combined with high wind, it's a fourth thing the weighted roll
  can land on directly instead. That's the "these need to be separated so
  they can be combined in different shapes" part.
- Temperature already does push rain toward snow: `_reinterpret()` rewrites
  a rolled rain/storm to snow at or below `FREEZE_C`, and rewrites a rolled
  snow back to rain above `SNOW_TO_RAIN_C`. So that part of the idea is
  partly built. Current cutoffs are 0°C and 3°C, not the 1°C you mentioned —
  worth confirming the exact number when this gets picked up. Between those
  two thresholds, whatever it already was just holds; that's not the same
  as a real mixed/sleet state in between, which might be closer to what "there
  should be some stuff in between there" is asking for.

What this item asks for, as a redesign rather than a tweak: cloud cover
becomes its own rolled/graduated value rather than a byproduct of a state
name. Precipitation (none, then increasing intensity, rain or its frozen
equivalent depending on temperature, with a real in-between band rather than
a hard cutoff) becomes something computed from cloud cover and temperature
rather than picked as a name off a weighted list. Wind stays its own axis
(already true today). "Storm" and "blizzard" fall out of combining strong
precipitation with high wind, instead of existing as separate entries
competing for the same roll. That likely means `weatherStates` stops being
what the engine rolls directly and becomes more like labels/icons computed
from the axes underneath.

**Fix:** Landed as a full redesign (interview + planning session on
2026-08-15) rather than a tweak. `modules/weatherModule.js` now steps
temperature, cloud cover, wind, and a new lightning axis each cycle as
independent **mean-reverting random walks** (`stepMeanRevert()`) — at a
region-tunable target, 50/50 odds to drift either way by up to a
region-tunable max step, with both the odds and the step size biasing back
toward the target the further an axis has drifted. Precipitation isn't a
walk: its intensity is derived from cloud cover via a region-tunable
threshold/propensity pair (the orographic knob — a rain-prone region turns
cloud into rain at a lower cloud cover than a dry one), and its rain/snow
split is derived from temperature via a real blend band
(`FREEZE_LOW_C`/`FREEZE_HIGH_C`, 0°C–3°C) rather than a hard cutoff — this
is what produces the new `mixed` (sleet) label. "Storm" and "blizzard" are
no longer rollable states — they're what the display name synthesizes to
when precipitation coincides with strong-or-gale wind (storm additionally
needs active lightning). Fog and sandstorm stay region-defined
`phenomena`, rolled independently each cycle and gated so a phenomenon can
never silently override a genuine storm/blizzard. `state/regions.js` was
rewritten for all five regions to this new shape; the four old manual
locks (name + temperature + wind) became four per-axis locks (temperature,
cloud, wind, lightning) — see `Specification/regions-and-weather.md`'s
"What's built now" section for the full design and
`test/weatherModule.test.js` for coverage. The GM screen only got minimal
wiring (raw numeric controls per axis, replacing the old preset-button
grid) — the fuller GM-screen rearrangement and region-editor page that came
out of the same interview is tracked separately as item 7 below.

## 5. Wind should visibly affect clouds and precipitation on the display — SPLIT (see items 9 and 10)

Interview on 2026-08-15 expanded this into two separate items: the
clouds/rain/snow half stays here and continues as item 9 below; a second,
newly-raised ask (the horizon tree redesign + its own wind sway) was split
out as item 10, since it's a different piece of work than what this item
originally covered.

Right now `public/display/modules/weatherFx.js` never reads wind at all —
`renderDisplay()` only looks at `state.weather.currentWeather.id`, not
`state.weather.windLevel` (the field item 4 is about making more meaningful
in the first place). Specifically:

- Cloud drift speed (`buildClouds`, the `.cloud-drift` animation duration) is
  just `45 + Math.random() * 40` seconds, picked per cloud at random. Same
  range regardless of whether wind is calm or gale.
- Rain (`buildRain`) has a fall duration but no sideways angle or drift at
  all — it only ever falls straight down, whether wind is calm or gale.
- Snow (`buildSnow`) already has a `--drift` custom property for sideways
  wander, but it's keyed off whether the weather id is `blizzard` vs `snow`
  (20vw vs 4vw), not off the actual `windLevel` value. So snow already
  "whirls" a bit today, rain doesn't at all, and neither is driven by wind
  itself.

Once wind is a real independent axis (item 4), this item is: scale cloud
drift speed down (faster = shorter animation duration) as `windLevel` goes
from `calm` → `breezy` → `strong` → `gale`, and give rain/snow a sideways
component (an angle, or a drift range like snow's `--drift`) that increases
the same way, so a viewer can tell "windy" apart from "calm" at a glance
even before reading any text. Worth doing together with item 4 rather than
before it, since this reads `windLevel` off the weather state and that
field's meaning is exactly what item 4 is reworking.

## 6. Revisit the moon's opacity while up during the day — RESOLVED

`public/display/modules/celestial.js` already dims the moon during daylight
hours rather than showing it at full strength like at night — see
`MOON_DAYLIGHT_OPACITY = 0.15`, applied on top of the existing
weather-obscured `dimFactor` inside `renderDisplay()`. Flagged for a second
look: worth confirming in the browser whether a flat 0.15 actually reads
right, or whether daytime moon visibility should vary with something else
(how high it is on its arc, or cloud cover/weather once item 4's rework of
weather axes lands) instead of being one constant regardless of conditions.

**Fix:** Replaced the flat constant with `moonDaylightOpacity(moonProgress)`
in `celestial.js` — continuous, off the moon's own arc height rather than
cloud cover, since that's the more directly-motivated signal (mirrors the
real effect where a low, near-horizon moon reads clearly against a dimmer
part of the sky, while a moon near the top of its arc is competing with the
brightest part of the daytime sky and all but disappears). Interpolates
from `0.35` near the moon's own horizon (rise/set) down to `0.08` at the
peak of its arc, using the same `Math.sin(progress * Math.PI)` elevation
shape the arc position formula already uses. Verified live in the browser
across all three regimes — near-horizon during dusk (moon clearly visible
next to a low sun), mid-elevation, and near-zenith at midday (faint ghost,
not a second sun) — by fast-forwarding the session clock via the GM
screen's day-jump until the moon's drifting window overlapped daylight
hours. `Specification/display-shell.md` updated to match.

## 7. GM screen rearrangement: separated weather panels, expandable region tile, standalone region editor -- RESOLVED

Deferred out of item 4's weather-axis redesign (interview + planning session
on 2026-08-15) so the engine work could land on its own. Once the axis
engine is in and has been used at the table for a bit, this is the other
half of what came out of that interview:

**Status (checked/completed 2026-08-15): everything below is built and
working, verified live in the browser.** The weather panel's separated
subsections, the region tile's `<details>` accordion, and the standalone
editor (`public/gm/region-editor.html`) with its "start from any region or
blank" template flow, region create/save/delete round-tripping through
`region.saveRegion`/`region.deleteRegion` and persisting via
`save-state.json`, are all in place and match the design recorded in
`Specification/regions-and-weather.md`'s "Region overrides, the expandable
tile, and the standalone editor" section.

Quick-preset buttons (the last open bullet) are now built too:
`public/gm/modules/weather.js`'s `WEATHER_PRESETS` is a canned
temperature/cloud/wind/lightning combination per weather name, sent through
the exact same `weather.set*` messages the individual axis controls use
(so a preset locks whichever axes it touches, same as typing the numbers in
by hand). Cloud values for clear/partly-cloudy/overcast mirror the fixed,
non-region-tunable thresholds in `modules/weatherModule.js`; the
precipitation presets use a cloud value high enough to clear any region's
own tunable `precipitation.cloudThreshold` and force lightning directly
rather than depending on `lightning.cloudThreshold`, so they read correctly
regardless of which region is active -- verified live in both
`temperate-inland` and the much drier `arid-highland`. Button labels come
from the active region's own `labels` map, same as the named weather
display. Fog/sandstorm presets weren't added since there's no way to force
a phenomenon on demand yet (see item 8) -- the eight presets cover every
label that's reachable purely through the four settable axes.

- The GM control screen (`public/gm/`) currently stacks one panel per
  module, and the weather panel especially reads as "messy" — temperature,
  wind, and (post item-4) cloud/lightning controls all crammed into one
  section. Wants a cleaner layout that visually separates these instead of
  mixing them together.
- A **standalone HTML page**, opened from the GM screen (e.g.
  `public/gm/region-editor.html`), for creating a brand-new region from
  scratch or deeply editing an existing one's full settings (all the axis
  parameters item 4 introduces, plus wildlife/food/theme). Wants both
  starting **templates** (coastal/mountain/arid/etc. presets to click and
  fill in) and a **reference list** of phenomena/cloud types to pick from
  when authoring a region.
- On the GM screen itself, the currently-active region's tile should be
  **expandable in place** (not just a link out to the editor) for quick
  tweaks without leaving the main screen — a `<details>/<summary>`-style
  accordion, since nothing like that exists anywhere in the codebase today
  (confirmed by research: zero accordion/expand/collapse CSS or precedent
  in `public/`).
- Persistence: since `state/regions.js` is a hardcoded `require`d JS file
  today, GM edits from the region editor need a real place to live. The
  natural fit given the existing architecture (confirmed during the item-4
  planning pass) is an **overlay stored via the existing save-state.json
  mechanism** — `RegionModule` gains an in-memory `regionOverrides` map
  (full region record per edited/created id) merged over the static
  `state/regions.js` defaults, restored via the same `deserialize()`
  pattern every other module already uses. No new REST endpoints or
  on-disk JSON-writing needed — the region editor page just connects to
  the same unauthenticated WebSocket every other page already uses
  (confirmed: no auth boundary anywhere in this app) and sends a new
  `region.saveRegion{regionId, region}` message; `RegionModule.serialize()`
  would need to start sending the full region catalog (not just the
  trimmed `{id,name}` list it sends today) for the editor to have
  something to load and edit.
- The GM screen also wants the **raw axis meters shown alongside** the
  named weather label (item 4 already gets this much in its "minimal
  wiring" pass); the display screen should keep showing only the named
  weather type, never raw meters — that split is already the intended
  design, just noting it here since it's part of the same interview.
- Presets/quick-set buttons (the old weather-option button grid, dropped in
  item 4's minimal-wiring pass) come back here, once the region editor's
  "template" concept exists to reuse for a "click to set these axes"
  quick-preset row.

## 8. Phenomena (fog/sandstorm) aren't covered by any GM lock — RESOLVED

Discovered while chasing a flaky test during the item-7 (GM screen
rearrangement) work: `modules/weatherModule.js` has four manual locks —
`manualTemperatureLock`, `manualCloudLock`, `manualWindLock`,
`manualLightningLock` — one per axis. Locking all four is meant to freeze
the weather in place, but `_rollPhenomena()` isn't gated by any of them —
fog/sandstorm reroll on every scheduled cycle regardless. So a GM who
locks every axis to hold a specific scene steady can still see the
displayed weather flip (e.g. "Overcast" to "Fog") out from under them, with
no control to stop it and no lock badge suggesting it could happen.

Two ways to close this: add a fifth lock (`manualPhenomenonLock`, set via
something like `weather.setPhenomenon`/`weather.releasePhenomenonLock`,
mirroring the other four), or fold "phenomenon active" into the existing
lock set implicitly — e.g. locking all four axes also freezes
`activePhenomenonId` until any one of them is released. The former is more
explicit and consistent with "each control affects its own axis"; the
latter needs no new GM-facing control but is a slightly surprising
implicit coupling. Worth deciding when this gets picked up.

**Fix:** Went with the explicit fifth lock. `WeatherModule` gained
`manualPhenomenonLock`, set via `weather.lockPhenomenon` and released via
`weather.releasePhenomenonLock`. It's shaped differently from the other
four locks because there's no GM-settable *value* for a phenomenon the way
there is for temperature/cloud/wind/lightning — `lockPhenomenon` doesn't
set anything, it just freezes whatever `activePhenomenonId` currently is
(fog, sandstorm, or none) by making `_rollPhenomena()` a no-op while the
lock holds, even across a season boundary that would otherwise drop the
frozen phenomenon from that season's list. Reset alongside the other four
on an actual region switch (`_onRegionChanged`), left untouched on a
data-only region edit, and round-trips through `serialize()`/`deserialize()`
like every other lock. GM panel (`public/gm/modules/weather.js`) gained a
"Phenomenon" subsection: an active-phenomenon readout, a "Freeze
phenomenon"/"let it change automatically again" button pair, and a lock
badge, matching the pattern the other four axes already use. See
`Specification/regions-and-weather.md`'s "GM control" section for the
detail, and `test/weatherModule.test.js` for coverage.

## 9. Wind should scale clouds/rain/snow continuously, not by named level — RESOLVED

Split out of item 5 (interview on 2026-08-15). `modules/weatherModule.js`
already serializes a continuous `windPct` (0-1, the raw mean-reverting axis
value item 4 introduced) alongside the four-band `windLevel` label, but
`public/display/modules/weatherFx.js` reads neither today — cloud drift
duration is flat random (45-85s regardless of wind), rain only falls
straight down, and snow's sideways `--drift` is keyed off whether the
*weather id* is `blizzard` vs `snow`, not off wind itself.

Decided in interview: scale continuously off `windPct`, not in steps off
`windLevel` — no "four distinct looks," a smooth gradient from calm to
gale. In scope:

- Cloud drift speed (`buildClouds`'s per-cloud `animationDuration`) should
  shorten (faster drift) as `windPct` rises.
- Rain (`buildRain`) needs a sideways component (currently pure vertical
  `fall` keyframe) that increases with `windPct`, on top of the existing
  fall-duration speedup.
- Snow's existing `--drift` sideways wander should scale off `windPct`
  directly instead of the `blizzard`/`snow` id check.

Not in scope here: the tree (see item 10).

**Fix:** `public/display/modules/weatherFx.js` gained a `windLerp(calmMin, calmMax, gustMin, gustMax, windPct)` helper — interpolates a range down as `windPct` goes 0→1, then rolls a random value inside whatever range results, so there's a smooth gradient rather than a "calm" and "gale" look with nothing between. Cloud drift duration now runs through it (45-85s at calm down to 10-22s at gale, replacing the old flat `45 + Math.random()*40`). `state.weather.windPct` needed no server-side change — item 4 already serializes it.

Rain and snow's sideways motion went through two more passes after that. Pass two: the first cut's arbitrary `vw` sideways wobble layered on top of a still-vertical fall didn't actually read as an angled fall, and wasn't reaching a full 75° lean at gale the way it should. Fix: `fallDrift()` computed a genuine trajectory angle from vertical (`windPct * MAX_FALL_ANGLE_DEG`, 75° at full gale, plus jitter) and derived the sideways `--drift` distance as `FALL_TRAVEL_VH * Math.tan(angle)` using the *actual* full vertical travel distance (~115vh) in `vh` on both axes, for a geometrically exact angle regardless of aspect ratio.

Pass three, after the GM reported rain barely visible and one side of the screen empty at high wind: that "geometrically exact" answer was the bug. `tan(75°)` is ~3.7x the vertical distance, so over a genuine ~115vh fall the sideways travel came out to several hundred `vh` — every drop shot past the opposite edge and off-screen within a sliver of its (wind-shortened) fall duration, so at any instant almost every drop was already off-screen; only a lucky few near the start of their animation-delay were visible at all, unevenly. Fix: decoupled the angle into two uses — `fallAngleDeg()` still returns the true angle and drives `--fall-angle`, which rotates the particle (`.raindrop` in the `fall` keyframe) so its streak visually lines up with its direction of travel; but the actual `--drift` travel distance now comes from `driftFromAngle(angleDeg, referenceVw)`, using a small tuned reference (14vw for rain, 10vw for snow) instead of the real ~115vh fall height, so the sideways sweep stays within a screen-reasonable range (tens of `vw`, not hundreds) while the rotation still communicates the full angle. Angle is also now clamped to 80° (`ANGLE_CLAMP_DEG`), short of `tan()`'s asymptote at 90°, since snow's wide jitter could otherwise land right on it. Snowflakes are circles, so rotating them would be a no-op and they skip `--fall-angle`. Rain's jitter is small (±4°, `allowNegative: false` — it only ever leans the way the wind blows) while snow's is wide (±20°, `allowNegative: true` — flakes flutter both ways even in a light breeze, trending toward the same steep angle in a gale). Verified live in the browser: calm wind gives `0deg`/`0vw` (straight down, evenly spread edge to edge); gale gives ~72-78° with visibly slanted streaks, now spread across the *full* screen width rather than emptied out on one side.

## 10. Horizon tree redesign — bigger, more detailed, wind-swayed, one per side

Split out of item 5 (interview on 2026-08-15). Note there are actually two
tree things in this codebase already: the static horizon silhouette
(`public/display/modules/horizon.js`) and a separate, already-built
`SeasonalTreeUI` (`public/display/modules/seasonalTree.js` +
`#seasonal-tree` in `style.css`) which already has leaf canopy, falling
leaves, and a `--wind` custom property driving a ruffle animation off
`windLevel` (the four-band label, not continuous `windPct`). Whichever of
these the redesign below targets, check current behavior in the browser
first rather than assuming it's static — this item may be more of a rework
than a from-scratch build.

Decided in interview:

- **Look**: current leaves render as round blobs (`.leaf`'s
  `border-radius: 60% 40% 55% 45%` circles), not individual leaf shapes,
  and branch detail is thin. Wanted: a real branching silhouette with
  individually-shaped leaves — see the reference image shared in chat
  (dense black silhouette, visible branch fork structure, pointed/oval
  leaf clusters rather than circles).
- **Count/placement**: two trees, one per side of the screen — same tree
  simply mirrored (horizontal flip) for this pass, not two distinct
  designs. Varying tree types/species is explicit future work, not now.
  Trunk must stay on-screen, inset a bit from the edge; canopy/branches
  are allowed to extend past the screen edge and get clipped.
- **Size**: proportional to viewport, not a fixed vmin size like today's
  `#seasonal-tree` (`width: 30vmin; height: 58vmin`) — target height is
  75% of screen height (`75vh`), rescaling responsively on window resize
  rather than staying a fixed size.
- **Wind sway**: layered/hierarchical motion, not a single uniform ruffle
  — trunk base is solid/fixed, the trunk itself sways slightly (more as
  wind increases), branches sway more than the trunk, leaves rustle the
  most. Should scale continuously off `windPct` (same axis item 9 uses),
  not the four-band `windLevel` the current `--wind` property reads. GM's
  words: "the further away from the trunk... the more it moves" — akin to
  inverse kinematics, but a simplified/approximated version is fine.
  Performance is a soft concern, not a hard constraint — full physics sim
  isn't needed, layered CSS transforms scaled by distance-from-trunk
  should be enough.

---

Add new issues below this line as they come up.
