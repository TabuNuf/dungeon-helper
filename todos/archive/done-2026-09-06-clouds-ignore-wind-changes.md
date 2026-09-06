# Clouds don't react when the wind changes

Per the user: "the clouds should also move according to wind strength."

They already did — but only at the instant they were built. `buildClouds()`
baked each cloud's lap time into an inline `animation-duration`, and
`applyWeatherEffects()` deliberately rebuilt the cloud layer *only* when the
weather category changed:

> Clouds are handled separately from that same key, keyed only off
> `weatherId`: a wind- or precip-only change (e.g. a gust bucket ticking
> over) shouldn't wipe and rebuild the cloud layer

That reasoning is sound — wiping the sky on every gust bucket would be worse
than the problem — but it left no path for a wind change to reach the clouds
at all. Winding the GM panel from a breeze to a hurricane while the weather
stayed "Cold rain" left every cloud drifting at its original pace
indefinitely.

Second, smaller problem: drift speed was linear in `windPct`
(`windLerp(45, 85, 10, 22, windPct)`), the same flat scaling the tree sway
had before `done-2026-08-18-stronger-tree-sway-in-high-wind.md`. Even once
the clouds did pick up a new wind, a hurricane sky only drifted about four
times a dead-calm one, which next to trees thrashing at three times their
calm speed made the storm look like it was happening to the trees and not to
the weather.

**Fix:** The two wind curves moved out of `seasonalTree.js` into
`public/shared/wind.js` as `WT.windGust` (amplitude) and `WT.windRush`
(duration), so the sky and the trees share one sense of how urgent a given
wind feels; the tree module keeps only its own tree-specific numbers
(`WIND_BASE_DEG`, the per-generation multipliers, the canopy figures). Cloud
lap time is now `cloudDuration(roll, windPct)`, where `roll` is the cloud's
fixed position inside the speed range, stored on the element so its speed can
be recomputed for a new wind without shuffling it relative to its neighbours.

Clouds ended up with their own curve rather than the shared `windRush`, after
the user asked for a sky that is *almost standing still* below a real wind and
five times faster than the first attempt at full wind. That is a range of some
500 to 1, where `windRush` spans only 3 to 1. `cloudDuration()` therefore
scales the drift rate by a high power of `windPct` (`CLOUD_RATE_MAX` 500,
`CLOUD_RATE_EXP` 4). The exponent is doing real work: interpolating linearly
between "still" and "racing" would have the sky moving briskly at a light
breeze, because the calm end dominates the average. Measured, a lap takes
406-626s at `windPct` 0, 324-499s at 0.15, 81-124s at 0.3, 13-19s at 0.5, and
0.8-1.3s at 1.

The layer rebuild stays category-only. A wind-only change instead calls the
new `retimeClouds()`, which re-times the clouds already in the sky in place.
Naively changing a running animation's duration makes it jump, because the
elapsed time stays put while the duration under it moves, so each animation's
progress through its lap is measured first and restored afterwards, and the
`spawnedAt`/`duration`/`offset` bookkeeping `retireClouds()` depends on is
rewritten to match. Clouds already retiring are skipped — they're mid-exit.

**Follow-up: the first version of the retime silently froze the sky.** The
user reported clouds still not following the wind, and they were right. Clouds
are seeded mid-drift with a large negative `animation-delay`, so a cloud's
`currentTime` runs well behind the lap it is visibly on. The phase was being
restored as `progress * newDuration + delay`, which gives an arithmetically
correct *local* time (`currentTime - delay`) but a **negative currentTime** —
which parks a running animation in its delay phase. No transform applies at
all, so every cloud stopped dead at `transform: none` and stayed there until
currentTime climbed back to zero (measured: -10091ms, -21680ms, -4119ms — ten,
twenty-one and four seconds of a frozen sky), then restarted from the
beginning.

The fix is to zero the delay when retiming, on both the element
(`style.animationDelay = '0s'`) and the effect
(`effect.updateTiming({ delay: 0 })`), so local time is simply currentTime and
the seek lands where it should.

**The verification was the real failure here, and is worth remembering.** The
original check measured phase drift and reported exactly 0 — because it
computed progress with the same `currentTime - delay` formula it had just
written. A self-consistent formula cannot catch its own error. The check that
found it, and the one to use for anything animation-related, is reading the
*rendered* result: `getComputedStyle(el).transform`, which said `none` the
whole time. An earlier run of the first version had in fact shown every cloud
at x=0 and it was waved off as an artifact of the browser pane being hidden.

Verified after the fix, through the real render path: driving wind 40% -> 100%
re-times every cloud from 31.9/43.9/30.1s to 0.88/1.21/0.83s, `currentTime`
stays positive, the rendered transform stays a real matrix, and position jump
at the moment of the change is 0px. Sampled across two paints, the clouds then
travel 74px in 91ms — they are genuinely moving, not merely holding a new
number. Spec updated in `Specification/display-shell.md` and
`Specification/seasonal-tree.md`.
