# Rebuild the cloud layer: vector clouds, depth parallax, cloud-cover greying

Rebuild the cloud layer: flat cartoon vector clouds, many of them, arranged in depth with parallax, with `cloudCover` driving both how many there are and how grey the sky goes. Scoped in an interview on 2026-09-20; this replaces the original z-index-only version of this task, which is now just one part of it.

## The look

Clouds are drawn as flat cartoon vector shapes with crisp edges, matching the reference image the user supplied: white lobed silhouettes with a pale blue underside, no blur. The current implementation is four `border-radius: 50%` divs with `filter: blur(2px)`, which is why they read as soft blobs.

## Depth and perspective

- Clouds live **entirely above the horizon line**. None below it.
- They are arranged in depth bands following a vanishing point near the horizon: high on the screen means near and large, down toward the horizon means far and small, with the far bands bunched up as true perspective would put them.
- Far bands drift **slower** than near ones, so heavy cover reads as several layers parallaxing past each other rather than one sheet sliding across.

## Cloud cover drives everything

`environment.weather.cloudCover` (0-1) already exists on the server (`modules/weather/policy.js` derives precipitation and lightning from it, the GM panel sets it via `weather.setCloudCover`), but the display has never read it — it only reads the synthesized category label. Drive the cloud field off it continuously and retire the discrete `CLOUD_PLANS` map:

- At 0: clear blue sky, sun visible, no clouds.
- Rising: more clouds, and the sky greys. The **furthest layers wash out into the haze first**, so distance stops being visible before the near clouds do.
- At 1: solid grey overcast. Neither the sky gradient nor the sun is visible any more.

Category thresholds for calibration: `clear` below 0.15, `partly-cloudy` below 0.5, `overcast` at or above 0.5.

## Layering

Sun and moon move to the **very back** of the scene, behind the clouds and behind everything else — they're celestial bodies, they live behind the whole scene. No glow or bloom layer in front of the sun.

Resulting stack, back to front: sky and stars, then sun/moon, then clouds, then horizon/tree/ground snow/night tint, then precipitation/fog/lightning, then the overlays.

## Guardrails

- **Rain, snow, fog and the lightning flash keep their current visuals and behaviour**, and keep rendering in front of the trees. They get their own passes later, one at a time, probably with the same parallax treatment then.
- **The existing wind behaviour stays exactly as it is** — `cloudDuration()`'s rate curve (`CLOUD_RATE_MAX` 500, `CLOUD_RATE_EXP` 4), `retimeClouds()` re-timing running clouds in place rather than rebuilding, and `retireClouds()` letting clouds finish their lap. Depth parallax is a per-band multiplier on top of that, not a replacement for it.

## Done means

Dragging the GM cloud slider from 0 to 100 goes from clear blue sky with a visible sun, through progressively greyer and more crowded sky with distance fading out first, to solid grey overcast with no sky and no sun. At heavy cover the sky reads as several layers moving at different speeds. Rain, snow, fog and lightning look and behave exactly as they did before.

## Open question

How many clouds at full cover. Each is an animated DOM node and `retimeClouds` walks every one of them on each wind change, so a high count may push the implementation toward a different drawing approach.

**Files:** `public/display/modules/weatherFx.js` and `weatherFx.css` (cloud build, the layer split out of the WeatherFx root), `public/display/modules/sky.js` and `sky.css` (the cloud-cover grey), `public/display/modules/celestial.css` (drop to the back), `Specification/display-shell.md` (the layering stack and the cloud notes).

## Fix

**Layering.** Split the cloud layer out of the WeatherFx root and renumbered every depth in `public/display/` onto one scale: sun and moon 1, overcast veil 2, clouds 3, horizon/tree/ground snow/night tint 4, precipitation/fog/lightning 5, vignette 6, overlays 7-9. Clouds now paint behind the trees and in front of the celestial bodies; rain, snow, sand, fog and the flash are untouched at 5, still in front of the scenery. Night tint now covers the clouds, which it did not before, so a white cloud no longer sits undimmed over a tinted midnight scene.

**Artwork.** Clouds are inline SVG instead of four blurred `border-radius: 50%` divs: a row of overlapping lobes on a flat underside, two flat tones, crisp edges. The flat bottom is the SVG viewport itself, with every lobe hung below the viewBox so the edge cuts it off, since `clipPath` can't intersect a silhouette with a half-plane. The shading is the same silhouette drawn twice, the second time in the light colour shifted up 16 units and clipped back to the first, so the shade survives along the underside and in the crevices with its top edge following the lobes' curves. Five shapes of varying width and lobe count.

**Depth.** Six bands between the top of the screen and a vanishing line at 82%, clear of the horizon silhouette. Each cloud carries one jittered depth value that drives its vertical position (`t^0.75`, bunching toward the vanishing line), its size (hyperbolic, 36vmin down to 15% of that), its drift speed (a `1/scale^0.75` multiplier over the existing wind curve, about 4x slower at the back) and its haze. Measured: the nearest band laps in 434-658s where the furthest takes 1668-2313s, and at `windPct` 0.85 those become 2s and 8s.

**Cover drives it.** `CLOUD_PLANS` is gone; the field is built from `environment.weather.cloudCover`, which the display had never read. Per-band capacities `[5, 7, 9, 12, 15, 19]` scaled by `cover^1.3` give 67 clouds at full. Colour and haze are layer-level custom properties, so one style write recolours the whole sky. `SkyUI` gained `#overcast-veil`, a flat grey sheet between the celestial bodies and the clouds at `((cover - 0.12) / 0.88) ^ 1.15` opacity, fully opaque at cover 1 — which is why the sun had to move to the back, or it would have hung in front of its own overcast.

**Forming, not drifting in.** Clouds added because cover rose fade in where they stand over 3s rather than entering from the left edge; at calm wind a lap is 400-700s and several times that in the far bands, so the old behaviour meant a slider drag showed nothing for ten minutes. Removal mirrors it: the original drift-off-the-right-edge route still applies below 20s remaining, and past that the cloud dissolves in place.

**Change detection.** Nothing rebuilds the cloud layer any more. `syncClouds` diffs each band's target count against what's up there and adds or retires only the difference; `applyWeatherEffects` keeps its own key and now governs only precipitation, fog and lightning.

**Guardrails held.** The wind curve, `retimeClouds` and `retireClouds`'s drift-off behaviour are unchanged apart from carrying depth through. Verified against the rendered `transform` as `done-2026-09-06-clouds-ignore-wind-changes.md` requires: at a wind change all 67 clouds kept their elements (0 rebuilt), all 67 were still advancing, none frozen. The rain, snow, sand, fog and lightning rules are byte-identical in the diff. 213 tests pass.

**Open question answered.** 67 clouds at full cover is about 1,200 nodes in the layer and the display renders at 120fps with rain falling, so the DOM approach has headroom and no different drawing technique is needed.

**Docs.** `Specification/display-shell.md` has a rewritten layering stack and new sections on the cloud field, the artwork, the sky greying, forming vs. drifting, and the wind behaviour that survived. The layering comments in `horizon.css`, `nightTint.css`, `groundSnow.css` and `seasonalTree.css` now describe what the code does. `help.html`'s "What the players see" covers the sun passing behind the clouds and the sky greying with cover.

## Follow-up, same day: cover has to change the kind of cloud, not just the count

The first version met the letter of the brief and missed the point of it. Cover drove the count, but the per-band capacities put nearly all of the growth in the far bands, so going from 35% to 100% added fourteen specks near the horizon and four clouds anyone would actually notice. Every cloud was also roughly one size and one proportion, so a heavy sky was a light sky with more of the same objects in it.

**Fix.** Depth now governs a cloud's *height*, and width falls out of whichever shape it drew, so a long bank and a single puff at the same distance are the same height and very different widths. The shape pool went from five near-identical shapes to ten ordered by mass, from a two-lobe scrap at 1.26:1 to a ten-lobe range at 7.71:1, each one's viewBox width derived from its own lobes rather than written beside them. Each cloud rolls a `bulk` value that picks both its shape and its height multiplier (0.7x to 2.2x), and cover skews that roll's distribution instead of switching on it (`bulk = roll ^ (1 / (0.4 + 2 * cover))`) — so a light sky is scattered scraps with the occasional medium one, a heavy sky is mostly big masses with a few scraps still in it, and neither end is a uniform field. At the top of the range a near-band cloud is about 214vmin wide, wider than the display. Capacities dropped to `[4, 5, 7, 10, 13, 18]`, 57 at full cover, since size is now doing work count used to do.

**Two things this got wrong first, both kept in the comments.** A long shape drawn from a smooth arc of lobe centres over a deep base rectangle is a shelf, not a cloud: the rectangle spans the full width as a solid block and the lit copy is lifted by a fixed amount, so a deep one lays an unbroken stripe of shade down the whole length. Keeping the lowest lobe centre at 74-78 (6-10 units of rectangle) and varying the centres 46 to 78 fixes it. And `CLOUD_MAX_HAZE` came down from 0.9 to 0.75, because at 0.1 opacity the only part of a far cloud still holding contrast against the grey veil is its darker underside, so long shapes near the horizon read as scratches across the sky.

Verified across cover 20/25/40/55/100 in daylight and at night: 57 clouds at full, ~1,240 nodes, 120fps with snow falling, 213 tests passing.

## Second follow-up: match a photograph of a real overcast

Given a photo of a heavy stratus deck over mountains as the target for what 100% cover should look like. The cartoon clouds were right for the light end and wrong for the heavy end, where a real overcast is not a blue sky with more clouds in it but a different thing made of layered sheets with tone running through them.

**Fix, four parts, all about tone rather than shape.**

`#overcast-veil` became a vertical ramp, `#5c6672` overhead to `#c2ccd6` at the horizon, instead of one flat grey. That single change carries most of the reference photo's mood: you see the underside of the deck above you and edge-on through more air at distance, so it thins and brightens as it recedes. Only opacity animates, since CSS can't interpolate gradients, so a light overcast is a faint wash of the same ramp.

Cloud tone now follows depth at heavy cover, near clouds taking the dark underside tone and far ones the pale horizon tone, collapsing to the same white-with-a-blue-underside at a clear sky. Without it the clouds sat on the veil as uniformly-toned stickers.

Shading contrast narrows as cover rises, from about 49 steps at clear to 18 near and 14 far at full. That is how diffuse light behaves, and it also killed an artifact: the shade showing through the crevices between lifted lobes read as sharp dark triangles punched out of the cloud at high contrast on a dark deck.

Distance softens, via `filter: blur(calc(var(--depth) * var(--cloud-softness)))` running to 1.8px at full cover. This is deliberately not a return to the blurred discs the module was rebuilt to remove: it scales with depth and only with cover, so near clouds stay crisp at every cover.

**Also:** three stratus sheet shapes added at the top of the pool (10.45:1, 12.52:1, 15.36:1, shallow ridges, heavily overlapping lobes), reached only at high bulk; rendered width capped at 260vmin by reducing height rather than clipping, since a 15:1 sheet at full bulk would otherwise be 440vmin wide; capacities to `[5, 6, 7, 10, 13, 18]`, 59 at full.

**One bug this surfaced.** `retireExcess` retired whichever clouds were closest to leaving, which was fine when every cloud was the same size. Since a cloud keeps the bulk it was built with, pulling the slider from overcast back to clear left full-cover sheets sitting in a blue sky — a "clear" sky rendered with a stratus deck across it. Bulk is now the primary sort key, so a clearing sky loses its deck first and keeps the scraps.

Verified sweeping 12/28/65/100 in daylight and at night, including 100 down to 12: 59 clouds at full, 120fps with snow falling, 213 tests passing.

**Noted and not acted on.** The brief said distance should get "a little bit darker". The reference photograph shows the opposite — overhead is the dark part and the band above the mountains is the palest thing in the frame, which is what aerial perspective does — so the implementation follows the image. Flipping it is swapping `CLOUD_LIGHT_HEAVY_NEAR`/`_FAR` and reversing the veil gradient's stops.

## Third follow-up: density from size and tiling, feathered undersides, haze overlay

Feedback on the previous pass: the distance tone was backwards, there still weren't enough clouds, and the flat bottoms looked wrong. The direction given was to buy density with size and tiling rather than with more elements, and to feather the underside with a mask.

**Tone flipped.** Distance darkens the individual cloud, because looking further through the deck means looking through more cloud. The pale band above the horizon in the reference photograph is haze filling the gaps between clouds, not the clouds there lightening. So tone now darkens with depth and `--cloud-haze` alone does the lightening. The previous pass had it the other way on the reasoning that distance washes out; distance washes out *contrast*, which is the haze's job, and it does not make a thicker column of cloud brighter.

**Undersides feathered with a `mask-image` gradient.** Proposed against, on the grounds that it abandons the flat-bottomed vector look, and overruled: it is the only fix that works at every size at once, since it's a proportion of the shape rather than a geometry. It costs the underside shading, which lives in exactly the band being faded, and that was accepted as the trade. The top stays crisp.

**Density from size, not count.** Base height 13vmin to 20vmin and the bulk multiplier to 0.55-2.4, so a near cloud at full bulk is about 48vmin, half the scene's height. Cloud count stayed at 59.

**Tiled deck bands.** One element per depth carrying a seamlessly repeating strip of cloud stretched across the scene. Every lobe crossing a tile edge is drawn again one tile-width away, so the seam closes; the band drifts exactly one tile width per lap, so the loop has nothing to see. Built from `<use>` copies of a `<defs>` group rather than a CSS background image, because a data URI would bake its colours in and need rebuilding every time cover moved the palette. Bands are built once, never rebuilt or retired; `--band-strength` is what follows cover, from nothing below 45% to full at 100%.

The first tile was 400 wide with six evenly-spaced similar lobes and its repeat was plainly visible at mid cover as a row of identical scallops. At 860 with varied heights and radii the period is longer than the screen for the near bands, and alternate bands are mirrored as a whole so neighbouring decks don't share a rhythm.

**Wisps.** Three more copies of the same strip, blown up, blurred to 2.6vmin, held under 0.34 opacity and floated in front of the whole layer, drifting about twice as slowly as the deck. They are the stuff between the viewer and the sky that a field of drawn objects otherwise has no way to show.

Verified at 15/50/100 in daylight: 59 clouds, 6 bands, 3 wisps, ~2,070 nodes, 101fps with snow falling, 213 tests passing.

## Fourth follow-up: generated silhouettes, and the depth reading was inverted

Three pieces of feedback: the underside mask didn't work, the deck bands should run off the top of the frame, and the perspective read backwards — the top of the screen looked like the far distance. Plus a reference sprite sheet of eight cloud types to match.

**The mask is reverted on discrete clouds.** It softened the straight line but dissolved the cloud into nothing at its base, so the shapes stopped reading as objects and the shading that lives in that band went with them. The deck bands keep theirs: a band is a surface rather than an object and has no underside to lose.

**Bands overhang the top of the frame** by a fraction of their own height, tapering to nothing at the vanishing line. A deck directly overhead has no visible top edge; cutting each band off cleanly at its own top gave the nearest one a horizon of its own.

**The inverted perspective was the wisps.** They were parked at the front of the layer on the reasoning that haze lies between the viewer and the scene — which it does, but only between the viewer and what is *behind* it. Veiling the nearest, largest clouds with moisture meant to be a long way off was enough on its own to invert the sky's depth reading. Everything now sits on one z-scale spaced `Z_PER_BAND` apart, with room between depths for a wisp, so a wisp veils what is further than it and nothing nearer. The near/far tone spread was also pulled in from 193-vs-104 to 196-vs-142: tone and contrast are different things, and at that spread the darkening was overwhelming the haze, so distant clouds stood out harder than near ones and worked against the same reading.

**Silhouettes are now generated.** The hand-authored pool is gone. A cloud is a mass of many small overlapping lobes with no base rectangle and nothing under it, so its underside is as bumpy as its top and there is no straight edge left to hide — which is the real fix for the flat bottom, rather than masking it. The viewBox is fitted to the lobes afterwards, so aspect ratio is a property of the cloud.

Eight archetypes matching the reference sheet — `scrap`, `curl`, `scatter`, `rows`, `puff`, `streak`, `bank`, `lowbank` — ordered by how heavy a sky they belong to, since that order is what `bulk` indexes into. Each is a parameter set (body chain, satellite lobes and their arc, then `flatBase`, `runs`, `gap`, `curl`, `taper`) rather than a drawing, so every cloud differs from every other.

Iterated against a throwaway sprite sheet served from the dev server and compared side by side with the reference, which caught two failures a screenshot of the running app would have hidden: a `curl` whose hook radius was too large against its lobe radius fell apart into a ring of loose dots, and `scatter` read as pebbles until its clumps got more satellites and more overlap.

Node count rose from ~2,070 to ~4,670 with the extra lobes; still 101fps at full cover with rain. 213 tests passing.

## Fifth follow-up: vanishing line lifted, mountains added, clouds run off the top

**Vanishing line from 82% to 58%**, just below the middle of the screen. It was wrong twice over down at the ground: the vanishing line is the eye's horizon and the ground is much closer than that, and putting it at 82% left no band between the furthest cloud and the horizon silhouette for anything to occupy.

**`MountainsUI` fills that band** (`public/display/modules/mountains.js` + `.css`, mounted in `index.html` before HorizonUI). Four ranges at z-index 4, between the cloud layer and the scenery group. Each is placed by its base rather than its top, because a mountain stands on the ground plane and it is the base perspective positions; the furthest sits on the vanishing line, sharing the cloud field's constant so the two agree about where the horizon is. Peak heights are deliberately large against the spacing between bases, since without overlap the ranges read as separate stripes rather than as one behind another.

The skyline is generated and smoothed — summits and saddles with each pair of points contributing a quadratic through their midpoint. The first version used straight lines over deep saddles and produced a sawtooth that read as a row of conifers. The module is otherwise static like HorizonUI, except that it reads `cloudCover` for the far end of its aerial-perspective ramp: a distant range left blue under a solid grey overcast is the one thing in the scene that looks obviously wrong, because haze is the sky's own colour seen edge-on and can't disagree with it.

**Discrete clouds now overhang the top of the frame** too, scaled by bulk as well as depth, so a big cloud overhead runs out of view and only small high scraps are framed whole. Keeping every cloud inside the frame put a tidy row of cloud-tops across the top of the screen and made the nearest, largest ones read as distant.

**Layer scale renumbered** to open the slot: celestial 1, overcast veil 2, clouds 3, mountains 4, scenery 5, precipitation 6, vignette 7, overlays 8-10.

**Also:** the texture archetypes (`scatter`, `rows`, `curl`) gained a `heightCap`. Blown up to the height of a bank they stopped reading as cloud and started reading as foam, which showed up immediately at low cover where the bulk roll was handing them mid-range sizes. They stay small now and the bank archetypes carry the size. `puff` moved ahead of them in the pool so a light sky gets a proper cloud rather than a field of flecks.

Verified at 18% and 100% cover in daylight and at dusk. 213 tests passing.

## Sixth follow-up: mountains rebuilt as angular faceted ranges

Given a reference landscape: tall angular massifs with faceted ridgelines receding in strong tonal steps. The first version was rolling hills, and wrong in three ways.

**The height ramp was backwards.** Far ranges had the smallest peaks and near ranges the largest, so every range hid behind the one in front and the result was a stack of rolling stripes with no summit anywhere. Reversed: the furthest range is now the tallest (26% of scene height against the nearest's 9%), with the near ridges as low foothills overlapping its base. Peak counts run the same way, two dramatic summits in the distance against five low bumps close up.

**Ridgelines are angular now.** Straight segments between summits and shoulders, summits placed off-centre in their span so one flank is a long shallow approach and the other a short steep drop, with a kink partway down each flank. The smoothing that turned every joint into a quadratic is gone — a ridgeline is a crease, and rounding it off is what made the first version read as moorland. Peak spans are jittered rather than evenly divided, since a regular pitch reads as a sawtooth however angular the peaks are.

**Each peak carries a lit facet**, a lighter wedge from the summit down its shallow flank, clipped to the silhouette. Four flat silhouettes stacked up read as four strips of paper; the facets are what give them a third dimension.

**And a range now fills down to the ground** rather than only its own band. Closing the polygon at the bottom of the ridge left each range a floating strip with sky showing through the gap down to the next one — plainly visible as horizontal bands of dusk sky between the ranges. Everything moved from `vmin` to percentage of scene height so a ridge and its skirt stay in step at any window shape, with the viewBox height scaled by the same ratio so the ridge keeps its share of the element.

Verified in daylight and at dusk at 25% cover. 213 tests passing.

## Seventh follow-up: one shared depth model, mountains interleaved, and a dev grid

**`public/shared/sceneDepth.js`** now holds the scene's perspective: the vanishing line, the curve that places a depth on the screen, and the slice of the stacking order the sky and the landscape share. `WeatherFxUI`, `MountainsUI` and `DevOverlayUI` all build off it. Two of them previously carried their own copy of the vanishing line, and the moment those disagreed the mountains would have stood on a horizon the clouds weren't converging to, with nothing on screen pointing at the cause.

**Mountains interleave with the clouds by depth** rather than sitting in front of all of them. The furthest range stands on the vanishing line at scene depth 0.88, so the clouds at the horizon are further still and pass behind it while everything from the middle distance forward passes in front; the nearest range is a foothill at 0.45. This required removing the `z-index` from both `#clouds-layer` and `#mountains-layer`: either one creates a stacking context and flattens everything inside it into a single slot that the other can only sit wholly in front of or wholly behind. Both are now `z-index: auto` and exist only to position their children, with every cloud, band, wisp and range carrying its own z from the shared model. The fixed layers moved onto a hundreds scale to leave the range free: celestial 100, veil 200, sky/landscape 310-490, scenery 500, precipitation 600, vignette 700, overlays to 1100.

**`DevOverlayUI` draws the model over the scene**, toggled with Ctrl+D and hidden by default. Vanishing line and vanishing point, a fan of rays converging on it, a line per cloud depth band and per mountain range, each labelled with its depth, z and height. `preventDefault` on the handler, since Ctrl+D is the browser's bookmark shortcut, and bound on the document because the scene never holds focus.

Two things it got wrong first. SVG text inside the grid is stretched by the same `preserveAspectRatio="none"` that makes the lines land on exact percentages, and is clipped away entirely when its baseline sits above `y=0` — the labels are positioned HTML now. And the mountain markers are read back off the DOM rather than recomputed from `mountains.js`'s constants, because a grid carrying its own copy of the numbers could disagree with the thing it is measuring.

Verified at 45% and 85% cover with the grid on and off: clouds visibly pass both in front of and behind the far massif. 213 tests passing.
