# Clouds should drift off-screen and be replaced gradually, not swapped instantly

When the weather changes, the player display's cloud layer changes drastically
and instantly instead of transitioning naturally. Existing clouds should be
left alone to keep drifting until they leave the screen (then removed), and
new clouds appropriate to the new weather should spawn off-screen and drift
in, rather than the whole layer being wiped and rebuilt at once.

**Relevant files:**
- `public/display/modules/weatherFx.js`
  - `applyWeatherEffects(weatherId, precipitation, windPct)` (lines ~226-244):
    line 231 calls `clearLayer(this.clouds)` unconditionally whenever the
    change-detection `key` (built from weatherId + bucketed precip/wind,
    lines 227-229) differs from last time — this fires on wind-only or
    precip-only changes too, not just actual weather-category changes. Line
    235 immediately calls `buildClouds(...)` to repopulate a full new set.
  - `buildClouds()` (lines ~67-97): each cloud gets a **negative random
    `animation-delay`** (`-Math.random() * duration`, line 77), which places
    it mid-drift immediately on creation instead of starting off-screen. Fine
    for the very first population of the layer, but wrong for clouds added
    after a weather change (they should start off-screen and drift in).
  - `CLOUD_PLANS` (lines ~164-175) maps weatherId → `{count, dark, scale}`;
    ids not present (e.g. `clear`, `fog`, `sandstorm`) get zero clouds, so
    transitioning into/out of those currently causes an instant wipe with
    nothing to replace it.
- `public/display/style.css:152-158` — the `drift` keyframe
  (`translateX(-20vw)` to `translateX(120vw)`), looped infinitely per cloud;
  clouds never expire on their own, only JS removes them.

**Root cause:** `applyWeatherEffects` treats any change in the detection key
as a reason to synchronously clear and rebuild the whole cloud layer, and new
clouds are seeded mid-animation rather than off-screen.

**Likely fix shape:** Only rebuild the cloud *set* on an actual `weatherId`
change (not precip/wind-only changes). On a real weather change, don't call
`clearLayer` on existing clouds — mark them as "retiring" and let them finish
drifting off-screen naturally (e.g. remove on animation end / once past
`120vw`) before removing their DOM nodes. New clouds for the new weather
should be added with delay `0` (or otherwise pinned to the actual off-screen
start position) instead of the current negative-random-delay trick, so they
visibly drift in from off-screen.

**Fix:** `applyWeatherEffects` now tracks `lastWeatherId` separately from the
existing precip/wind change-detection key, so the cloud layer is only ever
touched on an actual category change. On that change, existing clouds are no
longer cleared — `retireClouds` (new, next to `clearLayer`) reads each cloud
wrapper's recorded spawn time/duration/delay-offset (stashed in `dataset` by
`buildClouds`) to compute exactly when its already-running CSS loop will
carry it past `translateX(120vw)`, and schedules its DOM removal for that
moment via `setTimeout` — no animation properties are touched, so there's no
restart/snap. `buildClouds` gained a `startOffscreen` flag: `true` on every
call except the very first page load, pinning new clouds' `animation-delay`
to `0` so they drift in from the left edge instead of the negative-random
"seed mid-drift" trick (still used only for the initial population).
Verified live in the browser: triggering weather changes from the GM panel
shows old clouds continuing to drift and disappearing only once off-screen,
while new clouds enter from the left and coexist with the retiring ones.
