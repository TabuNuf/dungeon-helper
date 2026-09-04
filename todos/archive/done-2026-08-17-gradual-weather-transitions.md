# Weather axes snap instantly at each cadence "checkin" instead of easing toward it

Temperature, wind, and the other weather axes only change at the scheduled
cadence "checkin" (every 3-20 in-game hours depending on region/season), and
when that checkin happens the new value is applied in one instant, discrete
jump rather than being eased in over time. Per
`Specification/README.md`'s ambient-over-legible stance, a sudden change on
screen is exactly what pulls player attention off the game and onto the
display — this is the same category of problem as the day/night hard-snap
bug documented in `Specification/display-shell.md`, just for weather axes
instead of the sky.

**Relevant files:**
- `modules/weatherModule.js` — `_maybeAdvanceWeather(ctx)` (called from
  `_onTimeJumped`, itself fired on every `clock-timeJumped` event) checks
  game time against `weatherChangesAtGameTime` and, once passed, calls
  `_rollCycle(ctx)` which steps every unlocked axis via `stepMeanRevert`
  (bounded by that axis's seasonal `maxStep`/`maxStepC`) all in one call,
  then `_scheduleNextChange()` picks the next interval from
  `region.cadence.seasonal[season]`. The bound on step *size* doesn't help
  here — the whole step still lands in a single instant rather than being
  spread across the interval until the next checkin.
- `server.js` (~line 78-81) broadcasts full engine state to every client
  once a second (`setInterval(broadcast, 1000)`), independent of the
  weather cadence above — this is the mechanism that could carry an
  interpolated-toward-target value each tick instead of the raw stepped
  value.
- `public/display/modules/timeDateOverlay.js` `renderDisplay()` sets
  `weatherTemp.textContent` / `windText.textContent` straight from
  `state.weather.temperatureC` / `windPct` on every render — a plain
  snap, no tweening.
- `public/display/modules/weatherFx.js` already has precedent for easing
  instead of snapping: `windLerp()` continuously lerps rain/snow/cloud
  drift speed off `windPct`, and `retireClouds` fades cloud sprites
  off-screen on a weather-category change instead of vanishing them
  instantly (see recent commit "Fade clouds off-screen on weather change
  instead of snapping"). This bug is that same fix, just not yet applied to
  the temperature/wind axis values themselves.

**Root cause:** `_rollCycle` computes and applies a whole cadence-step to
each axis atomically, in the same tick it happens. There's no notion of
"currently transitioning from old value to new value" between checkins —
every consumer (the temperature/wind readout, and anything else that reads
`temperatureC`/`windPct` directly) sees the post-step value the instant the
cycle rolls, with no ramp.

**Likely fix shape:** Have `WeatherModule` retain the pre-step value and
checkin timestamps (cycle start / `weatherChangesAtGameTime`) alongside the
post-step target, and expose a value each broadcast that's linearly (or
eased) interpolated between the two based on how far through the current
interval game time has progressed — landing exactly on the stepped value
right as the *next* checkin rolls, then repeating. This should live
server-side (in `_refresh`/state serialization) so every consumer — the HUD
readout, and any future visual effect keyed off temperature/wind — gets the
smoothed value for free, rather than requiring each client-side consumer to
re-implement its own tweening.

**Fix:** Every cadence-stepped axis (temperature, cloud cover, wind,
lightning — audited the whole module per the interview, not just temp/wind)
now carries a `{from, to, start, end}` transition record in
`WeatherModule._axisTransitions`, and `serialize()` broadcasts
`_easedAxisValue(key, gameTime)` instead of the raw ground-truth field.
Ground truth (`this.temperatureC` etc., and everything derived from it for
game logic — precipitation, snow accumulation, phenomena gating,
`currentWeather` synthesis) is untouched, still snapping the instant a cycle
rolls; only the broadcast/display value eases toward it. Per the interview,
the ease is quantized to whole 15-in-game-minute steps of the ramp's span
(not continuous against the real-time broadcast clock), so the ramp is
paced by the in-game clock — speeding up `time.setSpeed` makes it visibly
faster. `precipitation`/`windLevel` in the broadcast are re-derived from the
eased cloud/wind/temperature values (`derivePrecipitation()`, pulled out of
`_computePrecipitation` so both the raw and eased paths share it), so rain/
snow density and the wind-band label ease too, with no client-side tweening
needed anywhere. Manual GM overrides snap their axis's transition to
zero-length so the control reads back immediately; a region switch discards
all transitions and the reseed's first roll snaps to its result immediately
(switching is documented as instant, not a travel/transition model); a
season boundary's halfway nudge re-anchors from the currently-displayed
value rather than the raw one, so there's no backward jump. See
"Weather axes ease between checkins" in
`Specification/regions-and-weather.md` for the full writeup, and
`test/weatherModule.test.js` for coverage of the easing math and each of
those edge cases.
