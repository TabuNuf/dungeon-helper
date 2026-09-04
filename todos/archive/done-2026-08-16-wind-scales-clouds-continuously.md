# Wind should scale clouds/rain/snow continuously, not by named level

Split out of the wind/clouds/precipitation item (interview on 2026-08-15).
`modules/weatherModule.js` already serializes a continuous `windPct` (0-1,
the raw mean-reverting axis value the weather-axes redesign introduced)
alongside the four-band `windLevel` label, but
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

Not in scope here: the horizon tree (see `2026-08-15-horizon-tree-redesign.md`).

**Fix:** `public/display/modules/weatherFx.js` gained a `windLerp(calmMin, calmMax, gustMin, gustMax, windPct)` helper — interpolates a range down as `windPct` goes 0→1, then rolls a random value inside whatever range results, so there's a smooth gradient rather than a "calm" and "gale" look with nothing between. Cloud drift duration now runs through it (45-85s at calm down to 10-22s at gale, replacing the old flat `45 + Math.random()*40`). `state.weather.windPct` needed no server-side change — the axes redesign already serializes it.

Rain and snow's sideways motion went through two more passes after that. Pass two: the first cut's arbitrary `vw` sideways wobble layered on top of a still-vertical fall didn't actually read as an angled fall, and wasn't reaching a full 75° lean at gale the way it should. Fix: `fallDrift()` computed a genuine trajectory angle from vertical (`windPct * MAX_FALL_ANGLE_DEG`, 75° at full gale, plus jitter) and derived the sideways `--drift` distance as `FALL_TRAVEL_VH * Math.tan(angle)` using the *actual* full vertical travel distance (~115vh) in `vh` on both axes, for a geometrically exact angle regardless of aspect ratio.

Pass three, after the GM reported rain barely visible and one side of the screen empty at high wind: that "geometrically exact" answer was the bug. `tan(75°)` is ~3.7x the vertical distance, so over a genuine ~115vh fall the sideways travel came out to several hundred `vh` — every drop shot past the opposite edge and off-screen within a sliver of its (wind-shortened) fall duration, so at any instant almost every drop was already off-screen; only a lucky few near the start of their animation-delay were visible at all, unevenly. Fix: decoupled the angle into two uses — `fallAngleDeg()` still returns the true angle and drives `--fall-angle`, which rotates the particle (`.raindrop` in the `fall` keyframe) so its streak visually lines up with its direction of travel; but the actual `--drift` travel distance now comes from `driftFromAngle(angleDeg, referenceVw)`, using a small tuned reference (14vw for rain, 10vw for snow) instead of the real ~115vh fall height, so the sideways sweep stays within a screen-reasonable range (tens of `vw`, not hundreds) while the rotation still communicates the full angle. Angle is also now clamped to 80° (`ANGLE_CLAMP_DEG`), short of `tan()`'s asymptote at 90°, since snow's wide jitter could otherwise land right on it. Snowflakes are circles, so rotating them would be a no-op and they skip `--fall-angle`. Rain's jitter is small (±4°, `allowNegative: false` — it only ever leans the way the wind blows) while snow's is wide (±20°, `allowNegative: true` — flakes flutter both ways even in a light breeze, trending toward the same steep angle in a gale). Verified live in the browser: calm wind gives `0deg`/`0vw` (straight down, evenly spread edge to edge); gale gives ~72-78° with visibly slanted streaks, now spread across the *full* screen width rather than emptied out on one side.
