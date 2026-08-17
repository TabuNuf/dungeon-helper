# Player display needs a visible wind indicator

The GM screen shows current wind (numeric % + band label), but the
player-facing display has no wind indicator at all — wind only affects other
visuals indirectly (cloud drift speed, rain/snow angle, leaf sway), with no
readout of its own. Players should be able to see the wind on screen, same
as they can see the weather.

**Relevant files:**
- GM screen (existing wind UI, for reference):
  `public/gm/modules/weather.js` — `windInput` / `windBandLabel` DOM refs
  (mounted ~lines 127-136), populated in `renderGM(state, send)` (~lines
  295-300) from `state.weather.windPct` / `state.weather.windLevel`.
- Player display (no wind UI today):
  - `public/display/modules/weatherFx.js` reads `state.weather.windPct`
    (~line 258) only to drive cloud-drift speed and precip angle — never
    rendered as text/icon.
  - `public/display/modules/seasonalTree.js` reads `state.weather.windLevel`
    (~lines 237-240) only to set a `--wind` CSS custom property for leaf
    sway/fall rate — again no visible readout.
  - No file under `public/display/` currently renders wind as text, icon, or
    arrow.
- Data is already available client-side with no server/engine changes
  needed: `WeatherModule.serialize()` (`modules/weatherModule.js:573-592`)
  already sends both `windPct` and `windLevel` to every connected client
  (GM and display alike) in the `state` websocket message.
- No wind *direction* exists anywhere in the engine today (`windPct`/
  `windLevel` are scalar-only) — an indicator can show speed/band but not
  direction unless direction is added to `WeatherModule` first.

**Likely fix shape:** Add a small display module (mirroring the
`mount`/`renderDisplay`/`destroy` pattern in
`public/display/modules/forecast.js`, registered via
`window.WT.registerDisplayModule`) that renders `windLevel` (and/or
`windPct`) as a persistent on-screen indicator, with new CSS in
`public/display/style.css` alongside the other fixed-corner overlays (e.g.
near `#forecast-label`, lines 456-474). Check `Specification/weather.md` (or
wherever wind is documented) to see if the display-side wind contract needs
updating alongside this.

**Fix:** Rather than a whole new corner-competing module, added the
readout to `TimeDateOverlayUI`'s existing weather row in
`public/display/modules/timeDateOverlay.js` (next to the existing
snow-accumulation readout) — this is the same place `snowAccumulation`
already gets a small textual readout despite belonging to
`WeatherModule`/`GroundSnowUI`, so it matches established precedent rather
than adding a new fixed-position overlay. Always visible since wind has no
"off" state to hide behind (unlike snow). No server changes needed —
`windPct`/`windLevel` were already on the wire. Updated
`Specification/display-shell.md`. Verified live: 108/108 tests pass, and
in the browser the readout renders correctly and updates immediately when
wind changes via the GM panel's weather presets, with no console errors.

**Follow-up (same day):** two refinements requested after the first pass.
`#wind-icon` is now its own `span.icon` (same circular badge `#weather-icon`
already uses) holding the 🌬️ glyph, separate from the `#wind-text` span,
instead of one plain text string — matches the weather icon's visual
language instead of being bare inline text. And the reading itself changed
from the engine's internal calm/breezy/strong/gale band + raw `windPct`
percentage to player-facing terms: `windPct` (0-1, a made-up engine
scalar) is scaled to m/s (`windPct * 20`, chosen so `windPct` 1 lands at 20
m/s, inside Beaufort force 8 "Gale" -- also the name of the engine's own
top internal band) and named off the real-world [Beaufort
scale](https://en.wikipedia.org/wiki/Beaufort_scale) (`BEAUFORT_SCALE` /
`beaufort()`, new in `timeDateOverlay.js`) instead of the internal band
label. The GM panel is unchanged (still shows `windPct`/`windLevel`
directly) since this ask was specifically about the player-facing
display. Verified live again: 108/108 tests still pass, and in the
browser the wind badge now shows e.g. "Moderate breeze 5.6 m/s" with a
circular icon matching the weather icon, with no console errors.

**Second follow-up (same day):** added the scale's own probable open-sea
wave height (meters) to each `BEAUFORT_SCALE` entry and to the readout
("Fresh breeze 7.9 m/s · waves ~2m"), in case a party goes sailing and
wants a feel for sea state. Purely the Beaufort table's own figures for
that force — there's no actual body of water/boat simulation behind it.
Verified live: 108/108 tests pass, browser shows the wave figure updating
alongside wind speed with no console errors.
