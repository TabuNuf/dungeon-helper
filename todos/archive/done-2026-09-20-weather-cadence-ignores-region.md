# The weather cadence never follows the region or the season after boot

`region.cadence.seasonal[season]` is read exactly once per server start
and then ignored for the rest of the session. Switching region or crossing a
season boundary does not change how often the weather steps.

## Root cause

`WeatherModule.init` registers the cadence once
(`modules/weather/index.js:101`):

```js
const cadence = this._cadence(ctx);
ctx.schedule.in(CYCLE_KEY, cadence.minDurationHours, cadence.maxDurationHours, () => this._rollCycle(ctx));
```

`Scheduler.in` stores `minHours`/`maxHours` in its `_jobs` map at
registration time (`engine/scheduler.js:69`) and `_roll` uses those stored
bounds forever after. Neither `_onRegionChanged` nor `_onSeasonChanged`
re-registers the key, so the bounds stay at whatever the boot-time region
and season happened to be.

## Verified

Headless engine, Summer, switching from `temperate-inland` (3-18h) to
`tropical-basin` (3-14h) mid-session. Gap in in-game hours between
consecutive cycles:

```
before switch: 11.4 5.1 8.1 17.6 7.2 10.7 6.3 3.9 10.6 10.5 11.7 7.9
after switch:  16.0 4.7 16.0 8.3 17.4 15.6 15.6 10.5 14.4 16.0 12.3 8.9
```

16.0 and 17.4 are impossible under tropical-basin's 14-hour cap.

## Note on the fix

`ctx.schedule.reroll(CYCLE_KEY, ...)` is *not* enough: `reroll` calls
`_roll`, which reuses the stored bounds. The key has to be re-registered
with `schedule.in()` using the new region/season cadence. `in()`'s
`_adoptable` check (`engine/scheduler.js:85`) then handles the pending
deadline correctly on its own: a deadline further out than the new maximum
is rerolled, a plausible one is kept.

`modules/encounter/index.js:59` already rerolls its own scheduler key on
`region-changed`, so weather is the odd one out here.

Both handlers need it: `_onRegionChanged` (the new region has its own
cadence) and `_onSeasonChanged` (cadence is per-season within one region
too).

## Relevant files

- `modules/weather/index.js` -- `init`, `_cadence`, `_onRegionChanged`,
  `_onSeasonChanged`.
- `engine/scheduler.js` -- `in`, `_roll`, `_adoptable`, `reroll`.
- `Specification/regions-and-weather.md` and
  `Specification/engine-and-modules.md` describe the cadence and the
  scheduler; check whether either already claims cadence tracks the region,
  in which case this is the code being wrong rather than an undocumented
  gap.

**Fix:** The cadence registration moved out of `init` into a
`WeatherModule._scheduleCycle(ctx)` helper that re-reads
`region.cadence.seasonal[season]` and calls `ctx.schedule.in(CYCLE_KEY, ...)`
with the current bounds. It is now called from three places instead of one:
`init`, `_onRegionChanged` (at the top, ahead of both the
`identityChanged:false` early return and `_initWeather`, whose roll reads
`nextAt(CYCLE_KEY)` for its ramp end), and `_onSeasonChanged` (ahead of its
own early return, which only skips the axis nudge). Covering the
`identityChanged:false` path too means an edit to the active region's own
cadence numbers takes effect without a region switch. `schedule.in`'s
`_adoptable` check does the rest: a pending deadline the new bounds could
have produced is kept, one beyond the new maximum is rerolled, so an
ordinary cadence change doesn't restart a cycle mid-flight.

Four regression tests in `test/weatherModule.test.js`, all four confirmed
failing against the pre-fix module: a pending 17-hour deadline is rerolled
when switching to tropical-basin's 14-hour cap; 40 consecutive cycles after
a switch all land inside the new region's 3-14h; a saved region with
Summer 3-4h and Autumn 30-31h paces correctly on each side of a season
boundary; and an edit of the active region's cadence to 1-2h takes effect
with no switch.

`Specification/engine-and-modules.md` now states that `in()` stores its
bounds at registration and that a module with a non-constant interval
re-registers rather than rerolls; `Specification/regions-and-weather.md`
records that the cadence tracks the live region and season.
