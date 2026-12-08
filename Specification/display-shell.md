# Display shell: day/night crossfade, fullscreen, responsive layout

Part of the Dungeon Helper specification — see `README.md` for the index. Covers `SkyUI` and `DisplayShell` from `ARCHITECTURE.md`.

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

- The baseline itself has to be pushed well past the bottom of the frame (115%, vs. the original 68%), so the low points at each end of the arc are actually below both the visible viewport and the landscape, not just low on screen. The peak (18%, at progress 0.5) is unchanged.
- Something needs to exist for the disc to disappear behind before it reaches the raw screen edge, or "sunset" reads as the sun sliding off the bottom of a blank sky rather than actually setting. That was `HorizonUI`, a static silhouette along the bottom; it is now the whole of `LandscapeUI`, whose middle ground starts at the vanishing line (58%) and so occludes the disc far earlier than the old strip did. The celestial bodies are at z-index 100, behind everything in the landscape. `#scene`'s own `overflow: hidden` is the belt-and-braces layer under that — even if the arc math is ever retuned out of sync with the scene, the disc still can't render past the edge of the frame.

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

It shares z-index 500 with `LandscapeUI`'s ground planes and trees but mounts after them (`index.html`), so DOM order puts it visibly on top — the one place the display still uses the "shared z-index, DOM order breaks the tie" convention between modules, now that the clouds no longer do. (`LandscapeUI` uses the same convention internally, between its own planes.)

It sits *above* the sky, the sun and moon and the cloud layer, and *below* precipitation, fog and the lightning flash. The clouds moving under it is a change of behaviour and a deliberate one: they used to sit above the tint at z-index 3, on the rule that weather effects keep their own coloring regardless of time of day. That rule still holds for rain, snow and fog, which are between the viewer and the scene. Clouds are not — they're part of the sky now, at the same distance as everything else the tint dims, and a white cloud sitting undimmed over a tinted midnight scene read as a hole in the night.

Unlike `SkyUI`'s four discrete phases (which need the two-layer crossfade trick because CSS can't interpolate between two gradients), a flat color's opacity animates on its own, so `NightTintUI` just recomputes its overlay's opacity every frame straight off `info.dayProgress` — 1 through the night, ramping down to 0 across the same dawn window `SkyUI` uses (`dayProgress` 0 to 0.12), 0 through the day, ramping back up across the same dusk window (0.88 to 1). Continuous rather than stepped, so it never has anything to snap.

## The landscape

Everything between the sky and the bottom of the screen is one module, `LandscapeUI`, in three depth planes: mountains in the background, rolling hills with a forest line in the middle, grass with bushes, rocks and two trees in the foreground. It replaced `MountainsUI`, `HorizonUI`, `SeasonalTreeUI` and `GroundSnowUI`, which each held one slice of the same picture. **The vanishing point sits at the back edge of the middle ground**, which is the same `WT.sceneDepth.VANISH_PCT` the cloud field converges on, so the sky and the ground agree about where the horizon is without either carrying its own copy of the number. Which landscape gets drawn follows `presentation.theme.activeThemeId`, and therefore the active region.

The whole of it — the planes, the packs, the mountains' geometry, how wind moves the vegetation, and how snow arrives differently on each plane — is in `landscape.md`. What matters here is only that it is one module occupying z-index 500 plus the shared 310-490 range for its mountain ranges, and that `#landscape-layer` must not have a `z-index` of its own for the same reason `#clouds-layer` must not.

## The dev grid

`DevOverlayUI` (`devOverlay.js`) draws the perspective model over the scene, toggled with Ctrl+D and hidden by default. Nothing in world state reaches it and nothing it does reaches the engine.

It exists because `WT.sceneDepth` places the cloud bands, the mountain ranges and the vanishing line by arithmetic, and until that arithmetic is drawn on the scene the only way to check it is to squint at a screenshot and guess. It shows the vanishing line and its vanishing point, a fan of rays converging on it, a line per cloud depth band labelled with its depth, z and height, and a line per mountain range labelled the same way.

Two details it got wrong first. The grid is drawn with `preserveAspectRatio="none"` so a line at `y=58` lands on exactly 58% of the scene's height at any window shape — and SVG text inside that same element is stretched by the identical transform, and clipped away entirely when its baseline sits above `y=0`. The labels are positioned HTML instead. And the mountain markers are read back off the DOM rather than recomputed from the constants in `landscape.js`: a grid carrying its own copy of the numbers could disagree with the thing it is supposed to be measuring. `.mountain-range`, its inline `top`, its `data-scene-depth` and its inline `z-index` are the contract that readback depends on, which is why the class and those three attributes survived the move out of `mountains.js` unchanged.

Ctrl+D is the browser's bookmark shortcut, so the handler calls `preventDefault`, and it is bound on the document because the scene never holds focus.

## The resulting stack, back to front

Corrected twice. An early draft had Ground drawn in front of Precipitation, which is wrong: rain and snow fall in front of whatever's already on the ground. The cloud rebuild (`todos/archive/done-2026-09-06-clouds-behind-trees.md`) then split the weather effects apart, because "clouds and rain are both weather, so both go in front of the scenery" was hiding two opposite facts. Rain, snow, sand, fog and the lightning flash are between the viewer and the scene, so they belong in front of the tree. Clouds are sky. They belong behind it, along with the sun and moon, which moved to the very back at the same time.

The stack runs on one scale in hundreds: the sun and moon at 100, the overcast veil at 200, **the sky-and-mountains range from 310 to 490**, the scenery group of the two ground planes, the trees, the snow drift and the night tint at 500, precipitation/fog/lightning at 600, the vignette at 700, and the overlays above that up to the dev grid at 1100. Adding a layer means renumbering everything above it rather than wedging it in on a tie.

The range in the middle is the part that isn't a flat layer. Clouds and mountains sit at interleaved distances — a mountain is in front of the clouds on the horizon beyond it and behind the clouds overhead — so neither can occupy a single slot. `WT.sceneDepth.z(depth)` maps a depth onto that range, and every cloud, band, wisp and mountain range carries its own z from it. That is also why **neither `#clouds-layer` nor `#landscape-layer` may have a `z-index`**: either one would create a stacking context and flatten everything inside it into one slot that the other could only sit wholly in front of or wholly behind. Both are left at `z-index: auto` and exist only to position their children. The same constraint is why a landscape pack change fades each element's own opacity rather than the layer's — see `landscape.md`.

### The cloud field

Clouds are built from `environment.weather.cloudCover` (0-1), not from the synthesized weather label. The label is a bucket over that same axis (`clear` below 0.15, `partly-cloudy` below 0.5, `overcast` above), and the old `CLOUD_PLANS` map keyed a fixed count and a dark/light flag off it — so the sky could only ever be one of seven discrete states, and a continuous axis the server had computed all along was thrown away at the last step.

The field is organised into six depth bands between the top of the screen and a vanishing line at 58%, just below the middle. The line, the curve that places a depth on the screen, and the depth-to-z mapping all live in `public/shared/sceneDepth.js` rather than here, because the mountain ranges stand on the same line and the dev grid draws it. It sat at 82% first, which is wrong twice over: the vanishing line is the eye's horizon and the ground is a great deal closer than that, and putting it down at the ground left no band between the furthest cloud and the horizon silhouette for anything to occupy. That band is where the mountains are. Each cloud carries one number, its depth `t`, jittered inside its band so the bands don't read as ruled lines, and that single number drives four things at once:

- **Vertical position**, `1% + 81% * t^0.75`. The exponent is below 1 so the bands bunch toward the vanishing line as perspective requires. It isn't far below 1: at 0.6 the five far bands all landed in the bottom half of the screen and left the upper sky empty apart from the nearest band.
- **Height**, hyperbolic rather than a straight lerp — `(near * far) / (far + (near - far) * t)`, from 20vmin at the front to 15% of that at the vanishing line, times a bulk multiplier of 0.55 to 2.4 — so a near cloud at full bulk is about 48vmin tall, half the height of the scene. Density is bought with size rather than with element count. Apparent size falls off with 1/distance, and it's that curve, not the vertical bunching alone, that makes the far bands read as distance. Depth governs *height* specifically; width comes from the shape's own aspect ratio, so a long bank and a single puff at the same distance are the same height and very different widths.
- **Drift speed**, as a multiplier on the existing wind curve rather than a replacement for it. A far cloud takes longer to cross the same screen width. Exact parallax (`1/scale`) would make the furthest band 6.7x slower and leave it looking frozen in anything but a gale, so the multiplier is `1/scale^0.75`, about 4x. Measured at full cover: the nearest band laps in 434-658s where the furthest takes 1668-2313s, and at `windPct` 0.85 those become 2s and 8s.
- **Haze**, as `opacity: 1 - depth * cloud-haze`, where `--cloud-haze` is a layer-level custom property set from cover, topping out at 0.75. This is the aerial perspective: with a clear sky nothing fades, and as cover rises the far bands wash out into the grey before the near ones do, so distance stops being visible first. The ceiling is not higher than 0.75 for a specific reason: at 0.9 a far cloud sits at opacity 0.1, where the only part of it still holding contrast against the grey veil is its darker underside band, so a long shape stopped reading as a cloud and started reading as a scratch across the sky.

Count comes from the same axis: per-band capacities `[5, 6, 7, 10, 13, 18]` scaled by `cloudCover^1.3`, so 59 clouds at full cover and a genuinely light sky below the `clear` threshold. The exponent is above 1 deliberately — a linear fill put a dozen clouds up at 15% cover, which is the engine's own definition of "clear". Measured at full cover with snow falling, the layer holds about 1,240 nodes and the display renders at 120fps, so the count is not near a ceiling.

The capacities are weighted toward the far bands but not steeply, and both ends of that were found by getting them wrong. Set too heavy at the front, a near band holding five bulked-up clouds is a solid wall by about 70% cover. Set too light — 3 at the front — the nearest band rounds to zero below about 35% cover, which puts every cloud in a light sky down by the horizon and leaves the upper half of the screen empty. 4 is the smallest capacity that still rounds to one cloud there.

### Tiled deck bands

Discrete clouds give a sky its features. They cannot give it a ceiling: covering the screen with them means either enormous single objects or a lot more elements, and both were tried and neither worked. A band is the other half — one element per depth carrying a seamlessly repeating strip of cloud stretched across the scene, drifting at that depth's speed. Density then costs nothing per unit of sky, so the cloud count stays at 59 and the deck is bought with size and repetition instead.

The strip tiles because every lobe crossing an edge is drawn again one tile-width away, so the two halves of the seam complete each other. It is laid out as `<use>` copies of one `<defs>` group rather than as a CSS background image, for one reason: a background image would have to be a data URI with its colours baked in, and would need rebuilding every time cover moved the palette, where `<use>` inherits the custom properties like everything else in the layer. The band drifts its own tile width per lap rather than a screen width, which makes the loop seamless — there is no moment where anything enters or leaves.

The tile is 860 units long and deliberately irregular. A short, evenly-spaced one (400 wide, six similar lobes) was tried first and the repeat was plainly visible at mid cover as a row of identical scallops marching across the band. At 860 the period is longer than the screen for the near bands, and the varied lobe heights and radii stop the eye locking onto a rhythm in the far ones, where it does repeat a few times. Alternate bands are mirrored as a whole so two decks stacked near each other don't march to the same beat; flipping the entire strip keeps the tiling seamless, where reshaping it per band would not.

A band also runs off the top of the frame, by a fraction of its own height that tapers to nothing at the vanishing line. So does a discrete cloud, scaled by its bulk as well as its depth. In the air there is no top edge: a big cloud overhead runs out of view, and only a small high scrap is ever framed whole. Keeping every cloud inside the frame put a tidy row of cloud-tops across the top of the screen, which made the nearest and largest of them read as distant.

Bands are built once and never rebuilt or retired. What follows cover is their `--band-strength`, from nothing below 45% cover to full at 100%, because a deck is what an overcast has and a fair-weather sky does not.

### Wisps

Three more of the same tiled strip, blown up, blurred hard, held at a low opacity, and each placed at its own depth in the stack. Nothing in them should resolve into a cloud.

Placing them is the part that matters. They were first parked at the front of the layer, in front of every band and cloud, on the reasoning that haze lies between the viewer and the scene. It does — but only between the viewer and the things *behind* it. Veiling the nearest clouds with moisture that is meant to be a long way off was enough on its own to invert the whole sky's depth reading: the top of the screen, which holds the nearest and largest clouds, looked like the far distance. Everything in the layer now sits on one z-scale spaced `Z_PER_BAND` apart (band, then the clouds in front of it, with room between depths for a wisp), so a wisp veils what is further away than it is and nothing nearer.

What a photograph of weather has and a field of drawn objects doesn't is stuff *between* the viewer and the sky: soft light and moisture lying across the whole scene, belonging to no particular cloud. The wisps are that. Their blur is flat rather than depth-scaled, since a wisp's job is to lie across the scene rather than to sit at a distance in it, and the mask feathers both top and bottom so they have no edges at all. They drift about twice as slowly as the deck they lie over.

At full cover the layer holds 59 clouds, 6 bands and 3 wisps — 68 elements, about 4,670 nodes, rendering at 101fps with rain falling.

### Cover picks the kind of cloud, not just the number

The first version of this only varied count, and it didn't read: going from 35% to 100% cover added fourteen specks near the horizon and four clouds you would actually notice, because the per-band weighting put nearly all the growth in the far, hazed, tiny bands. More cover has to mean bigger cloud, not just more of the same cloud.

Each cloud rolls a `bulk` value that picks both its shape from the pool and its height multiplier (0.7x to 2.2x). Cover skews that roll's distribution rather than switching on it: `bulk = roll ^ (1 / (0.4 + 2 * cover))`, so at cover 0 the exponent is 2.5 and the roll averages 0.29, and at cover 1 it is 0.42 and averages 0.71 — with the full range still reachable at both ends. A light sky is scattered scraps with the occasional medium one; a heavy sky is mostly big masses with a few scraps still mixed in, rather than a uniform field of identical giants at either extreme. One roll drives both shape and height on purpose, so a scrap is never rendered at the height of a mountain range.

At the top of the range a near-band cloud reaches about 214vmin wide, which is wider than the display, so the largest masses genuinely span the screen.

### Tone, and what makes a deck rather than a field

Matching a photograph of a real heavy overcast took three things beyond size and number, all of them about tone.

**The veil is a vertical ramp, not a flat fill.** The strongest single feature of an overcast sky is tone running dark overhead to pale just above the horizon: you see the underside of the deck above you, and edge-on through progressively more air at distance, so it thins and brightens as it recedes. `#overcast-veil` is `linear-gradient(to bottom, #5c6672, #7c8794 32%, #98a3b0 62%, #c2ccd6)`. The gradient itself never changes; only opacity animates, since CSS can't interpolate between gradient images, so a light overcast is a faint wash of the same ramp and a total one is the whole thing.

**Cloud tone darkens with depth.** A single light/shade pair for every cloud puts uniformly-toned stickers on top of that ramp. At heavy cover a cloud's tone is interpolated from its own depth, and it goes *darker* with distance: looking further through the deck means looking through more cloud, so a far cloud is optically thicker. The pale band above the horizon in a photograph of an overcast is not the clouds there lightening, it's haze filling the gaps between them — so tone darkens with depth and `--cloud-haze` alone does the lightening, the two pulling against each other as they do in the air.

This was built the other way round first, on the reasoning that distance washes out. Distance washes out *contrast*, which is the haze's job; it does not make a thicker column of cloud brighter. Getting it backwards produced a sky that went pale and thin toward the horizon exactly where a real one goes dense and dark.

The spread between near and far tone is deliberately modest. Tone and contrast are different things and only one of them is a depth cue: a far cloud's own grey is darker, but what makes it read as far is losing contrast against the sky behind it, which is the haze's job. Pushed too far apart (193 against 104, as it was first built) the darkening overwhelms the haze, distant clouds stand out harder than near ones, and the sky reads inside out.

Tone can't be a layer-level property the way haze and softness are, since it depends on the individual cloud, so a cover change walks the layer — at most 68 style writes, and only when the cover bucket moves.

**Shading contrast narrows as cover rises.** A lone cloud in a blue sky is lit hard from one side and has a distinct blue underside; under a total overcast the light is diffuse and there is almost nothing to shade with. So the gap between each light/shade pair closes from about 49 steps at clear to 18 near and 14 far at full cover. This also fixes an artifact: the shade shows through the crevices between lifted lobes as small triangles, and at a 40-step contrast on a dark deck those read as sharp notches punched out of the cloud rather than as shading.

**And distance softens.** `.cloud` carries `filter: blur(calc(var(--depth) * var(--cloud-softness)))`, where the layer's softness runs to 1.8px as cover rises. Blur is the thing this module was rebuilt to remove — the old clouds were blurred discs, which is why they read as blobs — and this is deliberately not that. It scales with depth and only with cover, so near clouds stay crisp vector shapes at every cover while the far bands lose edge definition and contrast together, the way no individual cloud edge is resolvable near the horizon in the reference photograph. Measured at full cover with snow falling, 59 blurred clouds render at 120fps.

### Cloud artwork

Each cloud is an inline SVG built from overlapping circles, drawn crisp in two flat tones. The silhouette is filled with the shade colour, then drawn again in the light colour shifted up and clipped back to the original, so the shade survives only along the underside and in the crevices between lobes.

**The silhouettes are generated, not hand-authored**, and that is what finally fixed the underside. Three earlier constructions did not. The original was four `border-radius: 50%` divs under `filter: blur(2px)`, which read as blobs. Those became thirteen hand-written arrays of big smooth lobes sitting on a base rectangle, cut off flat by the SVG viewport edge — fine on a small cloud, a 600-unit straight rule with square corners on a 15:1 sheet. Feathering that line away with a `mask-image` gradient was built and reverted: it softened the edge but dissolved the cloud into nothing at its base, so the shapes stopped reading as objects and the shading in that band went with them.

A generated cloud has no base rectangle and nothing under it. It is a mass of many small overlapping lobes, so its underside is as bumpy as its top and there is no straight edge anywhere to hide. The viewBox is fitted to the lobes after the fact, so aspect ratio is a property of the cloud rather than something declared up front and contradicted by the shape.

There are eight archetypes — `scrap`, `curl`, `scatter`, `rows`, `puff`, `streak`, `bank`, `lowbank` — ordered by how heavy the sky they belong to looks, because that order is what `bulk` indexes into: scraps and wisps at a clear sky, banks and decks at an overcast. Each is a parameter set rather than a drawing: a body chain (how many lobes, how big, how far they sink into each other, how much the chain bows and wobbles), satellite lobes per body lobe and the arc they sit on (the cauliflower), and then the modifiers that make a type a type — `flatBase` levels the lobes' undersides onto a common line, `runs`/`runSpread` stack separate chains for fields and rows, `gap` leaves daylight between lobes, `curl` sweeps the chain round a hook, `taper` thins it along its length instead of bulging in the middle.

`flatBase` is not the base rectangle coming back. Tangent circles still scallop between them, which is what a flat-bottomed cumulus actually looks like from below.

Two things the generator gets wrong if the parameters drift. A `curl`'s hook radius has to stay small against its lobe radius, or consecutive lobes stop touching and the comma falls apart into a ring of loose dots. And `scatter` needs enough satellites and overlap within each clump, or it reads as scattered pebbles rather than as a field of small cloud.

Generating also means eight *kinds* of cloud rather than eight drawings of one: every cloud differs from every other, which a fixed pool repeated across sixty of them could never do. At full cover the layer holds about 4,670 nodes and still renders at 101fps.

The band tile keeps its own hand-authored lobes and its own 84-unit art box. It has to tile seamlessly, which a generated shape would need to be built for explicitly, and it sits far enough back that the generated clouds' extra detail would be blurred away anyway.

### Tiled deck bands

Discrete clouds give a sky its features. They cannot give it a ceiling: covering the screen with them means either enormous single objects or a lot more elements, and both were tried and neither worked. A band is the other half — one element per depth carrying a seamlessly repeating strip of cloud stretched across the scene, drifting at that depth's speed. Density then costs nothing per unit of sky, so the cloud count stays at 59 and the deck is bought with size and repetition instead.

The strip tiles because every lobe crossing an edge is drawn again one tile-width away, so the two halves of the seam complete each other. It is laid out as `<use>` copies of one `<defs>` group rather than as a CSS background image, for one reason: a background image would have to be a data URI with its colours baked in, and would need rebuilding every time cover moved the palette, where `<use>` inherits the custom properties like everything else in the layer. The band drifts its own tile width per lap rather than a screen width, which makes the loop seamless — there is no moment where anything enters or leaves.

The tile is 860 units long and deliberately irregular. A short, evenly-spaced one (400 wide, six similar lobes) was tried first and the repeat was plainly visible at mid cover as a row of identical scallops marching across the band. At 860 the period is longer than the screen for the near bands, and the varied lobe heights and radii stop the eye locking onto a rhythm in the far ones, where it does repeat a few times. Alternate bands are mirrored as a whole so two decks stacked near each other don't march to the same beat; flipping the entire strip keeps the tiling seamless, where reshaping it per band would not.

A band also runs off the top of the frame, by a fraction of its own height that tapers to nothing at the vanishing line. So does a discrete cloud, scaled by its bulk as well as its depth. In the air there is no top edge: a big cloud overhead runs out of view, and only a small high scrap is ever framed whole. Keeping every cloud inside the frame put a tidy row of cloud-tops across the top of the screen, which made the nearest and largest of them read as distant.

Bands are built once and never rebuilt or retired. What follows cover is their `--band-strength`, from nothing below 45% cover to full at 100%, because a deck is what an overcast has and a fair-weather sky does not.

### Wisps

Three more of the same tiled strip, blown up, blurred hard, held at a low opacity, and each placed at its own depth in the stack. Nothing in them should resolve into a cloud.

Placing them is the part that matters. They were first parked at the front of the layer, in front of every band and cloud, on the reasoning that haze lies between the viewer and the scene. It does — but only between the viewer and the things *behind* it. Veiling the nearest clouds with moisture that is meant to be a long way off was enough on its own to invert the whole sky's depth reading: the top of the screen, which holds the nearest and largest clouds, looked like the far distance. Everything in the layer now sits on one z-scale spaced `Z_PER_BAND` apart (band, then the clouds in front of it, with room between depths for a wisp), so a wisp veils what is further away than it is and nothing nearer.

What a photograph of weather has and a field of drawn objects doesn't is stuff *between* the viewer and the sky: soft light and moisture lying across the whole scene, belonging to no particular cloud. The wisps are that. Their blur is flat rather than depth-scaled, since a wisp's job is to lie across the scene rather than to sit at a distance in it, and the mask feathers both top and bottom so they have no edges at all. They drift about twice as slowly as the deck they lie over.

At full cover the layer holds 59 clouds, 6 bands and 3 wisps — 68 elements, about 4,670 nodes, rendering at 101fps with rain falling.

### Cover picks the kind of cloud, not just the number

The first version of this only varied count, and it didn't read: going from 35% to 100% cover added fourteen specks near the horizon and four clouds you would actually notice, because the per-band weighting put nearly all the growth in the far, hazed, tiny bands. More cover has to mean bigger cloud, not just more of the same cloud.

Each cloud rolls a `bulk` value that picks both its shape from the pool and its height multiplier (0.7x to 2.2x). Cover skews that roll's distribution rather than switching on it: `bulk = roll ^ (1 / (0.4 + 2 * cover))`, so at cover 0 the exponent is 2.5 and the roll averages 0.29, and at cover 1 it is 0.42 and averages 0.71 — with the full range still reachable at both ends. A light sky is scattered scraps with the occasional medium one; a heavy sky is mostly big masses with a few scraps still mixed in, rather than a uniform field of identical giants at either extreme. One roll drives both shape and height on purpose, so a scrap is never rendered at the height of a mountain range.

At the top of the range a near-band cloud reaches about 214vmin wide, which is wider than the display, so the largest masses genuinely span the screen.

### Tone, and what makes a deck rather than a field

Matching a photograph of a real heavy overcast took three things beyond size and number, all of them about tone.

**The veil is a vertical ramp, not a flat fill.** The strongest single feature of an overcast sky is tone running dark overhead to pale just above the horizon: you see the underside of the deck above you, and edge-on through progressively more air at distance, so it thins and brightens as it recedes. `#overcast-veil` is `linear-gradient(to bottom, #5c6672, #7c8794 32%, #98a3b0 62%, #c2ccd6)`. The gradient itself never changes; only opacity animates, since CSS can't interpolate between gradient images, so a light overcast is a faint wash of the same ramp and a total one is the whole thing.

**Cloud tone darkens with depth.** A single light/shade pair for every cloud puts uniformly-toned stickers on top of that ramp. At heavy cover a cloud's tone is interpolated from its own depth, and it goes *darker* with distance: looking further through the deck means looking through more cloud, so a far cloud is optically thicker. The pale band above the horizon in a photograph of an overcast is not the clouds there lightening, it's haze filling the gaps between them — so tone darkens with depth and `--cloud-haze` alone does the lightening, the two pulling against each other as they do in the air.

This was built the other way round first, on the reasoning that distance washes out. Distance washes out *contrast*, which is the haze's job; it does not make a thicker column of cloud brighter. Getting it backwards produced a sky that went pale and thin toward the horizon exactly where a real one goes dense and dark.

The spread between near and far tone is deliberately modest. Tone and contrast are different things and only one of them is a depth cue: a far cloud's own grey is darker, but what makes it read as far is losing contrast against the sky behind it, which is the haze's job. Pushed too far apart (193 against 104, as it was first built) the darkening overwhelms the haze, distant clouds stand out harder than near ones, and the sky reads inside out.

Tone can't be a layer-level property the way haze and softness are, since it depends on the individual cloud, so a cover change walks the layer — at most 68 style writes, and only when the cover bucket moves.

**Shading contrast narrows as cover rises.** A lone cloud in a blue sky is lit hard from one side and has a distinct blue underside; under a total overcast the light is diffuse and there is almost nothing to shade with. So the gap between each light/shade pair closes from about 49 steps at clear to 18 near and 14 far at full cover. This also fixes an artifact: the shade shows through the crevices between lifted lobes as small triangles, and at a 40-step contrast on a dark deck those read as sharp notches punched out of the cloud rather than as shading.

**And distance softens.** `.cloud` carries `filter: blur(calc(var(--depth) * var(--cloud-softness)))`, where the layer's softness runs to 1.8px as cover rises. Blur is the thing this module was rebuilt to remove — the old clouds were blurred discs, which is why they read as blobs — and this is deliberately not that. It scales with depth and only with cover, so near clouds stay crisp vector shapes at every cover while the far bands lose edge definition and contrast together, the way no individual cloud edge is resolvable near the horizon in the reference photograph. Measured at full cover with snow falling, 59 blurred clouds render at 120fps.

### Cloud artwork

Each cloud is an inline SVG: a row of overlapping lobes on a flat underside, crisp-edged, in two flat tones. Previously it was four `border-radius: 50%` divs under `filter: blur(2px)`, which read as soft blobs rather than as clouds.

There are thirteen shapes, ordered by mass because that ordering is what `bulk` indexes into: a two-lobe scrap at 1.26:1 at the start, a ten-lobe range at 7.71:1, and then three stratus sheets at 10.45:1, 12.52:1 and 15.36:1. The sheets have shallow ridges and heavily overlapping lobes so they read as a layer of deck rather than a row of lumps, and they only come up at high bulk, which only happens at high cover. That is the point: a heavy overcast is not a clear sky with more clouds in it, it is a different thing, made of sheets.

Rendered width is capped at 260vmin, about a screen and a half at 16:9, applied by reducing the height rather than by clipping so the shape keeps its proportions. Without it a 15:1 sheet at full bulk comes out some 440vmin wide, two and a half screens of a single object. Each one's viewBox width is derived from its own lobes (`minX + maxX`, padding both sides equally) rather than written beside them, so a shape can be edited without leaving a stale width next to it.

**The underside is flat, and stays flat.** It is the SVG viewport edge cutting the lobes off, and on a small cloud that reads as the cartoon flat base it is meant to be. Feathering it out with a `mask-image` gradient was built and then reverted: it did soften the straight line, but it also dissolved the cloud into nothing at its base, so the shapes stopped reading as objects with a defined underside, and the shading that lives in that band went with them. The deck bands keep their mask, because a band is a surface rather than an object and has no underside to lose.

Two further constraints keep a long shape reading as a cloud rather than as a shelf, and the first attempt at this pool broke both. **The base rectangle has to stay thin.** It spans the full width as a solid block from the lowest lobe centre down, and the lit copy of it is lifted by the same fixed amount every time, so a deep rectangle puts an unbroken horizontal stripe of shade down the entire length — which at 7:1 is a bar, not a cloud. Keeping the lowest lobe centre at 74-78 leaves it 6-10 units deep, and the shade is then shaped by the lifted lobes above it, which scallops it. **And the lobe centres have to vary widely**, 46 to 78 here, so the ridge is lumpy. A smooth arc of centres across ten lobes is a bar with a bump on it.

Per lobe the rules are: clear the top edge (`cy >= r`), reach the base rectangle (`cy + r >=` the lowest centre), and overlap the horizontal neighbour. Break any of the three and the silhouette comes apart.

Two further details carry the look. The flat underside is the SVG viewport itself — every lobe is positioned to hang below the viewBox and get cut off by the edge, which gives a straight bottom without having to intersect the silhouette with a half-plane, something `clipPath` can't express. And the two-tone shading is the same silhouette drawn twice: once filled with the shade colour, then again in the light colour shifted up 16 units and clipped back to the original, so the shade survives only along the underside and in the crevices between lobes, with its top edge following the lobes' curves instead of running straight across the shape.

### The sky greys with the cover

`SkyUI` owns this rather than `WeatherFxUI`, because it's the sky's appearance: `#overcast-veil`, a flat grey sheet between the celestial bodies and the cloud layer whose opacity is `((cover - 0.12) / 0.88) ^ 1.15`. Flat rather than a gradient for the same reason `#night-tint` is flat — a plain colour's opacity animates on its own, where two gradients can't be interpolated between.

Nothing happens below cover 0.12: a few fair-weather clouds in an otherwise blue sky should leave the blue alone. At cover 1 the veil is fully opaque, which is what makes a total overcast a grey ceiling rather than a dimmed sky — the gradient, the stars and the sun all go behind it. That is also why the sun and moon had to move to the back of the scene: a veil that hides the sky but leaves the disc hanging in front of it would read as a hole in the overcast. Night is not the veil's problem; `#night-tint` sits above it and darkens it along with everything else.

### Clouds appear and leave by forming, not by drifting in

Wind is what moves clouds across the sky; cover is what makes them exist. Those were conflated while the cloud layer was rebuilt only on a weather-category change: a new cloud was pinned to the left edge and drifted in, which never popped anything into the middle of the sky, and category changes were rare enough that the wait didn't matter.

It matters now. A lap takes 400-700s in calm air and several times that in the far bands, so a GM pushing the slider from clear to overcast would watch two clouds creep in from the left and nothing else happen for ten minutes. Clouds added because cover rose are seeded at a random point in their lap and fade in where they stand over 3s, which is what cover rising actually looks like. The fade needs two `requestAnimationFrame`s before the class comes off, not one: the element has to have been through a style resolution at opacity 0 or there's no start value for the transition to run from and it snaps in.

Removal is the mirror of it, with two wrinkles. The first is which clouds go. Thinning used to retire whichever were closest to leaving anyway, which was right when every cloud was the same size and the only question was how to remove one gracefully. It is wrong now that cover picks the kind of cloud: a cloud keeps the bulk it was built with, so pulling the slider from overcast back to clear left the sheets built at full cover sitting in a blue sky, and "clear" rendered with a full-width stratus deck across it. A clearing sky loses its deck first and keeps the scraps, so bulk is the primary sort key and time-to-edge only breaks ties.

The second wrinkle is how they go. The original behaviour — let the cloud finish its lap and delete it the moment it crosses the right edge, so it never vanishes mid-sky — is still right when the lap is nearly done, and still applies below 20 seconds remaining. Past that the cloud dissolves where it stands instead, because the same arithmetic that made drifting in too slow makes drifting out far too slow: a GM pulling the slider down in calm air would wait out a 40-minute lap. Either route marks the cloud retiring immediately, so the live count is correct at once and the next frame doesn't try to retire it again.

### Wind still drives drift, and still without a rebuild

Unchanged by the rebuild except for the depth multiplier described above, and deliberately so. `todos/archive/done-2026-09-06-clouds-ignore-wind-changes.md` is why it works this way.

Drift speed used to be baked into each cloud's inline `animation-duration` when it was built, and the layer was rebuilt only on a weather-category change, so winding the GM panel from a breeze to a hurricane left the whole sky sliding along at its original pace until the category happened to change. `retimeClouds()` re-times the clouds already up there instead. Each one stores the `roll` fixing its place inside the speed range rather than the resulting duration — and now its `depth` alongside it — so `cloudDuration(roll, windPct, depth)` can be recomputed for the new wind without shuffling it relative to its neighbours.

Changing a running animation's duration naively makes it jump, because elapsed time stays put while the duration under it moves, so each animation's progress through its lap is measured first and restored afterwards, and the bookkeeping the retire helpers depend on is rewritten to match. **Restoring that phase must zero the animation delay**, on both the element and the effect. Clouds are seeded mid-drift with a large negative `animation-delay`, so carrying it through the seek (`progress * duration + delay`) yields a correct local time but a negative `currentTime`, which parks the animation in its delay phase: no transform applies and the cloud freezes for tens of seconds before restarting. That bug shipped once, and the archived note also records why a phase-drift check could not detect it — **verify animation changes against the rendered `transform`, not against a progress figure computed with the same formula that set it.**

Drift speed is not linear in wind, and unlike the trees the clouds do *not* borrow the shared `WT.windRush` curve: their range is far wider than anything a branch does. Dead calm should look like the sky has stopped and a hurricane should tear it across in about a second, a ratio of some 500 to 1, where `windRush` spans only 3 to 1. So `cloudDuration()` scales the drift *rate* by a power of `windPct` instead of interpolating linearly, which would have the sky already moving briskly at a light breeze because the calm end dominates the average.

One power curve cannot carry that whole range, though, and the first version tried. Pinning `rate(1)` at 500x and `rate(0.5)` at the ~32x that makes a half-gale read right forces the exponent to 4, and an exponent of 4 puts `windPct` 0.05 at a rate of 1.003 — a sky that has visibly stopped. Once every shipped region's wind target dropped to 2-5% (`regions-and-weather.md`), that was the normal condition rather than an edge case, so the rate became two added terms, each owning one end: `(CLOUD_RATE_BREEZE - 1) * w^CLOUD_BREEZE_EXP` with `CLOUD_RATE_BREEZE` 30 and an exponent of 0.5, so it rises steeply the moment wind leaves zero and has spent itself by the time wind is moderate, plus `(CLOUD_RATE_MAX - CLOUD_RATE_BREEZE) * w^CLOUD_GALE_EXP` with `CLOUD_RATE_MAX` 500 and the original exponent of 4 for the late, hard acceleration. Both endpoints are unchanged by construction: 1x at dead calm, exactly 500x at full wind.

Measured in the nearest band, a lap now takes 400-700s at `windPct` 0, 66-116s at 0.03, 53-93s at 0.05, 32-56s at 0.15, 19-34s at 0.3, 8-14s at 0.5, and 0.8-1.4s at 1; every other band is the same figures divided by its depth multiplier. The old single-curve figures at the same points were 400-700s, 400-700s, 399-698s, 319-559s, 79-139s, 12-22s and 0.8-1.4s — identical at both ends, five to seven times stiller everywhere a shipped region actually sits.

### Cloud density and wind are separate change detectors

`WeatherFxUI` runs two independent change checks, and neither one rebuilds the cloud layer. `syncClouds` computes each band's target count from cover, compares it against what is actually up there, and adds or retires only the difference — so a slider drag thickens or thins the sky without disturbing a single cloud already drifting across it, and a precipitation change never touches the sky at all. `applyWeatherEffects` keeps its own key over the weather label, the precipitation mix and wind, and now governs only rain, snow, sand, fog and lightning.

```mermaid
flowchart TB
    L1["Sky - two crossfading layers"] --> L2["Stars"]
    L2 --> L3["Sun and moon - independent bodies, z-index 1, behind everything else"]
    L3 --> L3b["Overcast veil - flat grey, opacity from cloudCover, z-index 2"]
    L3b --> L4["Clouds - six parallaxing depth bands, size and kind from cover, z 310-490 by depth"]
    L4 --> L3c["Mountains - four receding ranges, haze from cover, interleaved into the same z range"]
    L3c --> L5["Horizon - static silhouette the sun/moon sets behind, z-index 500"]
    L5 --> L6["Seasonal tree - trunk, canopy, branch snow, leaf litter"]
    L6 --> L7["Ground snow - full-width pile along the bottom, painted over the tree's base"]
    L7 --> L8["Night tint - flat overlay dimming/blueing the sky, clouds, horizon, tree and ground snow"]
    L8 --> L9["Precipitation - rain, snow, sand, z-index 600"]
    L9 --> L10["Fog and lightning flash"] --> L11["Vignette, z-index 700"]
    L11 --> L12["Fixed overlays - time and date bottom left, forecast bottom right"]
    L12 --> L13["Dev grid - Ctrl+D, z-index 1100"]
```
