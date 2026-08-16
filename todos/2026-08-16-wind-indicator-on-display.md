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
