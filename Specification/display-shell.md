# Display shell: day/night crossfade, fullscreen, responsive layout

Part of the Weather & Time specification — see `README.md` for the index. Covers `SkyUI` and `DisplayShell` from `ARCHITECTURE.md`.

## Day and night, crossfading

Currently the sky is a single `#sky` element and `display.js` swaps its class between `sky-dawn`, `sky-day`, `sky-dusk` and `sky-night`, which snaps.

Worth knowing before choosing a fix: `style.css` already declares `transition: background 4s linear` on `#sky`, and it does nothing. The four phase classes each set a `linear-gradient()`, and CSS cannot interpolate between two different gradient images — it swaps them at the halfway point or immediately. So this isn't a missing transition, it's a transition that can't apply to the property it's on.

Two ways out.

The first is to keep one sky element, define its gradient in terms of custom properties (`--sky-top`, `--sky-mid`, `--sky-bottom`), and transition those. Colour custom properties *can* be transitioned, but only if they're registered with `@property` and a `<color>` syntax first, since unregistered properties are treated as raw text and jump. Clean and cheap when it works, and it makes the sky one element with three knobs, which is nice to reason about. The catch is browser support for `@property` — recent enough everywhere, but "recent enough" is doing real work in that sentence and the target is whatever tablet is on the table.

The second is to stack two identical sky layers and cross-fade them on opacity: the visible one holds the current phase, the hidden one gets the next phase's class, opacity swaps over a few seconds, then the roles switch. This is the recommendation. Opacity transitions are the single best-supported animation in the browser, they're compositor-only so they're smooth on a tablet, it needs no new CSS features at all, and the existing four phase classes stay exactly as they are — which matters, because you said the colours are fine and only the transition is wrong. It also generalises for free: any future sky treatment that can be expressed as a CSS class gets crossfaded with no extra work.

Either way the phase decision itself stays where it is, derived from `dayProgress` in `format.js`, and the transition duration wants to be long — several seconds of real time — since the whole point is that nobody catches it happening.

## The shell owns no state, and `TimeInfoUI` owns the frame

`describeGameTime()` has to run once per frame rather than once per module —
thirteen modules recomputing the same sun and moon positions sixty times a
second is the kind of waste worth avoiding. For a long time that meant
`display.js` did it, which meant the shell reached into three specific
modules' state slices by name (`environment.time`,
`environment.season.daylightWindow`, `environment.moon.window`) and threw a
`TypeError` on the first frame if any of them were missing. The optimization
was right; the owner was wrong.

`TimeInfoUI` (`public/display/modules/timeInfo.js`) is that owner now. It is
the one display module that draws nothing: `mount()` creates no element, and
its whole job is to read those three slices, interpolate the current game
time, and publish the resulting `info` object on `window.WT.timeInfo`. The
shell's render loop passes `window.WT.timeInfo` to each module as it goes —
read fresh per module rather than hoisted out of the loop, because
`TimeInfoUI` sets it during its own `renderDisplay` and registers first, so
everything after it sees this frame's value.

Registration order is the contract, and it is `index.html`'s script order, as
it already is for DOM stacking. `modules/timeInfo.js` is the first module tag
in the file, with a comment saying why.

Two consequences worth stating:

- **The shell reads no module's state and knows no module's id.** It owns the
  WebSocket, the `requestAnimationFrame` loop, the module loop, fullscreen,
  and the vignette — nothing else. This is what emptied the core tier in
  `module-boundaries.md`.
- **`info` can be null, and modules must survive that.** Tear `TimeInfoUI`
  out and `window.WT.timeInfo` stays null forever; the modules that need it
  skip their frame. Being genuinely removable is the point, so a module that
  dereferences `info` without guarding is a bug.

The shell also grew a second optional module hook alongside `setConnected`:
`onState(state)`, called once per state message rather than once per frame,
for modules that need to know *when* a state arrived and not just what it
says. `TimeInfoUI` is the only user — it timestamps its interpolation base at
the instant of receipt, which is what keeps the clock exact rather than one
frame behind. The shell calls it the same way it calls `setConnected`, by
feature detection over the whole module list, so it introduces no new
knowledge of any particular module.

## Fullscreen and responsive layout

Three separate problems currently tangled together.

**The bottom gets cut off.** `#scene` is `height: 100vh`, and on a tablet browser `100vh` means the viewport as it would be with the browser chrome hidden, which is taller than what you can actually see. Anything anchored to the bottom — which is the entire HUD — sits underneath the address bar. The fix is dynamic viewport units, `100dvh` with a `100%` fallback, or equivalently pinning the scene with `position: fixed; inset: 0`. This is worth fixing on its own regardless of fullscreen, because it's the actual reported bug.

**Fullscreen.** Double-click anywhere on the scene toggles it, YouTube-style: `document.fullscreenElement ? document.exitFullscreen() : scene.requestFullscreen()`, with a `fullscreenchange` listener so the UI stays honest if the user escapes out with the keyboard instead. Owned by `DisplayShell`, not by any content module. One caveat to check on the actual tablet before relying on it: the Fullscreen API on arbitrary elements is well supported on desktop and Android, and historically has *not* been available on iPhone Safari, with iPad support varying by version. If the target tablet turns out to be one of the unsupported ones, the fallback is adding the display to the home screen as a standalone web app, which removes browser chrome entirely and makes the point moot. Worth a two-minute test early rather than a surprise late.

**Responsiveness.** The scene should size off the viewport rather than assume an aspect ratio. Most of the existing CSS is already `vmin`-based, which is most of the way there; the remaining work is capping the type sizes with `clamp()` so a very wide or very tall screen doesn't produce absurd text, and adding `viewport-fit=cover` to the viewport meta so `env(safe-area-inset-*)` is available for padding around notches and home indicators.

**The time and date readout** becomes its own module, `TimeDateOverlayUI`, and moves out of normal flow entirely, to `position: fixed` in the bottom-left with safe-area padding. Fixed rather than absolute so it's pinned to the viewport itself and can't be pushed around by anything else's layout — which is the other half of why the bottom currently breaks.

Its weather row is also where small textual readouts for otherwise-ambient-only values live, rather than each getting its own competing corner overlay: `snowAccumulation` (hidden until there's actually snow on the ground) and, since `todos/done-2026-08-16-wind-indicator-on-display.md`, wind — shown at all times (wind has no "off" state to hide behind, unlike snow), since before this players could only feel wind indirectly through cloud drift, precipitation angle, and leaf sway, with no readout of their own the way the GM panel already has. There's no wind *direction* in the engine, so this is speed/name only, and deliberately in different terms than the GM panel's own `windPct`/`windLevel` control: `windPct` (0-1) is a made-up engine scalar, not a real speed, so it's scaled to m/s (`windPct * WIND_SPEED_MAX_MS`) and named off the real-world [Beaufort scale](https://en.wikipedia.org/wiki/Beaufort_scale) instead of the engine's internal calm/breezy/strong/gale bands. That scale lives in **`public/shared/wind.js`** (`WT.describeWind`), not in the display module that first needed it, because the GM panel echoes the same figure back under its percentage control — see `Specification/regions-and-weather.md`. `WIND_SPEED_MAX_MS` is 33, so `windPct` 1 is a hurricane and every force in the table is reachable. It was originally 20, chosen so full wind landed inside force 8 "Gale" (the name of the engine's own top internal band); that capped the app at force 8 and left the top four rows of the table unreachable, which `todos/archive/done-2026-09-06-gm-wind-percent-reads-as-speed.md` raised the ceiling to fix. Each force also carries the scale's own probable open-sea wave height in meters, shown alongside the wind speed on the theory that a party might go sailing and want a feel for sea state — there's no actual body of water or boat simulation in the engine, it's just the Beaufort table's own figure for that wind speed. The wind readout gets its own icon (🌬️) in the same circular `.icon` badge `#weather-icon` uses, for visual consistency between the two readouts in the row.

## The sun and moon setting

`CelestialUI` (`celestial.js`) moves a disc along a half sine wave keyed off a 0-1 progress value. The wave's baseline — its value at progress 0 and 1, where `sin` is 0 — used to be a fixed mid-screen height (68%), so the disc reached a low point on one edge of the screen and reappeared at the same height on the opposite edge instead of continuing down and out of view. Two things were needed to fix it, not one:

- The baseline itself has to be pushed well past the bottom of the frame (115%, vs. the original 68%), so the low points at each end of the arc are actually below both the visible viewport and `HorizonUI`'s fixture, not just low on screen. The peak (18%, at progress 0.5) is unchanged.
- Something needs to exist for the disc to disappear behind before it reaches the raw screen edge, or "sunset" reads as the sun sliding off the bottom of a blank sky rather than actually setting. That's `HorizonUI` (`horizon.js`): a static, stateless silhouette pinned along the bottom of the scene, sharing `CelestialUI`'s z-index (2) but mounted after it so same-z-index DOM order puts it on top. `#scene`'s own `overflow: hidden` is the belt-and-braces layer under that — even if the horizon fixture's height is ever retuned out of sync with the arc math, the disc still can't render past the edge of the frame.

## The moon is its own body, not a repaint of the sun

Originally there was only one disc: a single element whose CSS class flipped `sun`/`moon` based on `info.isDaytime`, and whose position formula was `info.isDaytime ? info.dayProgress : info.nightProgress` — so "the moon" was really just the sun's slot, repainted, gated to nighttime, locked to the sun's own arc. See `todos/done-2026-08-15-moon-independent-body.md` for the full complaint. Fixed by making the moon a genuinely separate body:

- **`modules/moon`** (server) computes `phase` (0 = new, 0.5 = full, back to 1 = new, over a fixed ~29.5-game-day cycle — not the real synodic period exactly, and deliberately not tied to the Gregorian calendar's variable month lengths, just "roughly a month") and its own rise/set `window`, `{ riseHour, setHour }`, always exactly a 12-hour span. The window is anchored to `phase` itself, not to the season's `daylightWindow`: new moon rises with the sun (`riseHour` near 0), full moon rises at sunset (`riseHour` near 12), and everything between falls out of the same formula. That anchoring is what lets the window drift across the full 24 hours over one cycle — the same mechanism that makes real moonrise creep about 50 minutes later each day — with no reference point shared with the sun's window at all, which is what makes "up during the day" fall out naturally instead of needing a special case.
- **`public/shared/format.js`**'s `describeGameTime` grew a fourth, optional parameter, `moonWindow`, and computes `isMoonUp`/`moonProgress` from it the same way it already computes `isDaytime`/`dayProgress` from `daylightWindow` — continuous, recomputed every frame from the interpolated `gameTime`, not a discrete server-pushed flag.
- **`CelestialUI`** now mounts two elements, `#celestial-sun` and `#celestial-moon`, inside one wrapper root (`#celestial`) so the module still has exactly one node to mount/destroy. Each reads its own up/down flag and its own progress value — the sun's visibility no longer implies anything about the moon's, and vice versa; both use the identical arc math above, just with different inputs.
- The moon disc also renders its phase, using the classic two-overlapping-circles technique: the disc clips to a circle (`overflow: hidden` + `border-radius: 50%`) and a same-size dark circle sits over it via `::after`, shifted horizontally by a CSS custom property (`--moon-shadow-offset`, derived from `MoonModule`'s `phase`) that ranges from 0 (the two circles coincide exactly — new moon, all dark) to ±1 (the shadow circle has moved entirely clear of the disc — full moon, all lit). Because both circles are actually circular and the parent clips to its own circle, the visible sliver in between is a true crescent/gibbous shape, not a straight-edged approximation. The sign of the offset (which side the shadow retreats to) flips at `phase = 0.5`, distinguishing waxing from waning. `--moon-shadow-offset` is deliberately *not* recomputed on every animation frame the way position is — `renderDisplay` runs ~60 times a second but the phase only moves meaningfully over game-hours, so `CelestialUI` only recalibrates the shadow at most once per 12 game-hours (tracked against `state.time.gameTime`, not real time, so it stays correct regardless of the session's speed multiplier), and just leaves the shape alone between recalibrations.
- A daytime moon is dimmed (vs. `1` at night), on top of whatever the weather-obscured dimming already applies (the two multiply). A moon at night behind a storm and a moon at noon on a clear day both end up faint, for different reasons, and that's fine — neither should be a second sun. Opacity is the one property that dims the whole element, `box-shadow` glow included, so a single number is also what makes the daytime halo disappear rather than needing separate handling for the disc and the glow. That number isn't flat, though (`todos/done-2026-08-15-moon-daylight-opacity.md`): it's `moonDaylightOpacity(moonProgress)`, interpolating from `0.35` near the moon's own horizon (moonrise/moonset) down to `0.08` at the peak of its arc — the moon reads easiest to spot low in the sky the way a real dawn/dusk moon does, and fades the most when it's competing with the brightest part of a daytime sky overhead.
- The phase shadow's own color also isn't fixed: at night the unlit limb is black (`#08090d`); in daylight it swaps to `#3f72ab`, a darkened version of `.sky-day`'s top stop (`#4f8fd6`), toggled via an `.is-daytime` class `celestial.js` sets off `info.isDaytime`, so the dark side of a daytime moon reads as picking up ambient sky color rather than as a hole cut in the disc. Darkened rather than using the sky color exactly, because at the disc's actual size the shadow sliver sits right next to the lit gradient's own pale blue-grey outer stop (`#b9c3d6`) — too close in lightness and the two read as one undifferentiated pale-blue blob instead of a visible phase.

The GM panel's clock readout (`public/gm/modules/clock.js`) also appends `state.moon.phaseName` next to the season name, since it's cheap, matches the existing pattern, and phase is otherwise invisible unless you're staring at the sky at the right moment.

## Night tint for scene objects

`SkyUI`'s gradient and `#stars` already crossfade through night/dawn/day/dusk, but nothing else in the scene reacted to time of day at all — trees, the horizon, and the ground-snow pile rendered with the same coloring at midnight as at noon (`todos/done-2026-08-16-night-tint-for-scene-objects.md`).

`ThemeUI` already reskins the whole scene with a per-region `filter` on `#scene` (see the "fullscreen and responsive layout" precedent below), but a second, independent filter can't be layered on top of it: CSS `filter` is a single property, and one rule's value on `#scene` fully overwrites another's rather than composing. So `NightTintUI` (`nightTint.js`) instead mounts one flat `rgba` overlay, `#night-tint`, sized to the whole scene — the same technique `#fog-layer` and `#vignette` already use, which composes with any filter underneath it for free since it's a separate layer, not a second value on the same property.

It shares z-index 2 with `HorizonUI`/`SeasonalTreeUI`/`GroundSnowUI` but mounts after all three (`index.html`), so DOM order puts it visibly on top of them, the same "shared z-index, DOM order breaks the tie" convention `#horizon-line` already relies on. It sits below the weather-effects layer (z-index 3) on purpose — clouds, rain, snow, and fog keep their own established coloring regardless of time of day; only the ground-level scenery gets tinted.

Unlike `SkyUI`'s four discrete phases (which need the two-layer crossfade trick because CSS can't interpolate between two gradients), a flat color's opacity animates on its own, so `NightTintUI` just recomputes its overlay's opacity every frame straight off `info.dayProgress` — 1 through the night, ramping down to 0 across the same dawn window `SkyUI` uses (`dayProgress` 0 to 0.12), 0 through the day, ramping back up across the same dusk window (0.88 to 1). Continuous rather than stepped, so it never has anything to snap.

## The resulting stack, back to front

Corrected from an earlier draft of this diagram, which had Ground drawn in front of Precipitation. What's actually built (see `WeatherFxUI`'s mount comment in `weatherFx.js`) puts scenery — the tree and the ground snow — *behind* clouds/precipitation/fog, on purpose: rain and snow are meant to visibly fall in front of whatever's already on the ground, not behind it.

Wind is also visible in this layer, continuously rather than in the four named bands (`windLerp()` in `weatherFx.js`, `todos/done-2026-08-16-wind-scales-clouds-continuously.md`): cloud drift speeds up, rain gains a rightward sideways drift on top of its fall (matching the direction cloud drift already blows), and snow's existing sideways wander scales off the same `windPct` instead of being a flat "blizzard vs. not" toggle.

Cloud drift is the one of those that has to survive a wind change *without* a rebuild, and `todos/archive/done-2026-09-06-clouds-ignore-wind-changes.md` is why it now does. The cloud layer is rebuilt only on an actual weather-category change — a gust bucket ticking over must not wipe the sky — which originally meant a wind change never reached the clouds at all, since each one's lap time was baked into an inline `animation-duration` when it was built. `retimeClouds()` re-times the clouds already up there instead: each one stores the `roll` fixing its place inside the speed range rather than the resulting duration, so `cloudDuration(roll, windPct)` can be recomputed for the new wind without shuffling it relative to its neighbours. Changing a running animation's duration naively makes it jump — elapsed time stays put while the duration under it moves — so each animation's progress through its lap is measured first and restored afterwards, and the bookkeeping `retireClouds()` depends on is rewritten to match. Restoring that phase **must zero the animation delay**, on both the element and the effect. Clouds are seeded mid-drift with a large negative `animation-delay`, so carrying it through the seek (`progress * duration + delay`) yields a correct local time but a negative `currentTime`, which parks the animation in its delay phase: no transform applies and the cloud freezes for tens of seconds before restarting. That bug shipped once and is described in `todos/archive/done-2026-09-06-clouds-ignore-wind-changes.md`, along with why a phase-drift check could not detect it — verify animation changes against the rendered `transform`, not against a progress figure computed with the same formula that set it. Drift speed is also no longer linear, and unlike the trees the clouds do *not* borrow the shared `WT.windRush` curve: their range is far wider than anything a branch does. Dead calm should look like the sky has stopped and a hurricane should tear it across in about a second, a ratio of some 500 to 1, where `windRush` spans only 3 to 1. So `cloudDuration()` scales the drift *rate* by a high power of `windPct` (`CLOUD_RATE_MAX` 500, `CLOUD_RATE_EXP` 4) instead. The shape matters as much as the endpoints: interpolating linearly between "still" and "racing" would have the sky already moving briskly at a light breeze, because the calm end dominates the average. Measured, a lap takes 406-626s at `windPct` 0, 324-499s at 0.15, 81-124s at 0.3, 13-19s at 0.5, and 0.8-1.3s at 1.

Clouds transition rather than snap. `applyWeatherEffects` in `weatherFx.js` tracks the last-seen `weatherId` separately from the full precip/wind change-detection key, so a wind- or precipitation-only change never touches the cloud layer — only an actual category change does. On a real change, existing clouds aren't cleared; each is left to keep drifting on its already-running CSS loop, and `retireClouds` schedules its DOM removal for the exact moment its loop would carry it past the right edge, so it disappears off-screen rather than vanishing mid-sky. New clouds for the new category are added with their animation delay pinned to 0 (instead of the negative-random-delay trick used only for the very first population) so they visibly drift in from the left edge.

```mermaid
flowchart TB
    L1["Sky - two crossfading layers"] --> L2["Stars"] --> L3["Sun and moon - independent bodies, same layer"]
    L3 --> L3b["Horizon - static silhouette the sun/moon sets behind"]
    L3b --> L4["Seasonal tree - trunk, canopy, branch snow, leaf litter"]
    L4 --> L5["Ground snow - full-width pile along the bottom, painted over the tree's base"]
    L5 --> L5b["Night tint - flat overlay dimming/blueing horizon, tree, ground snow at night"]
    L5b --> L6["Clouds"] --> L7["Precipitation - rain, snow, sand"]
    L7 --> L8["Fog and lightning flash"] --> L9["Vignette"]
    L9 --> L10["Fixed overlays - time and date bottom left, forecast bottom right"]
```
