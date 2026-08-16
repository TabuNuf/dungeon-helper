# Players should not see a "forecasting" indicator on the display

The player-facing display currently shows a small uppercase "FORECAST" label
whenever the weather engine is about to change the weather. This is
GM-facing information (or at least not something players should see) — the
engine forecasting internally shouldn't be signaled to players on their
screen.

**Relevant files:**
- `public/display/modules/forecast.js`
  - `ForecastUI.mount()` (lines ~15-22): creates `<div id="forecast-label">`
    with `textContent = 'forecast'`.
  - `renderDisplay(state)` (lines ~24-26): toggles the label's `hidden`
    class directly off `state.weather.forecastPending`.
  - Styled in `public/display/style.css:456-474` (`#forecast-label`, fixed
    bottom-right, semi-transparent).
- `modules/weatherModule.js`
  - `forecastPending()` (lines ~540-544): boolean, true when
    `weatherChangesAtGameTime - _lastKnownGameTime` is within
    `FORECAST_THRESHOLD_MS` (1 in-game hour, line ~42). Deliberately doesn't
    expose the upcoming weather or raw timestamp — just the boolean.
  - `serialize()` (lines ~573-592) sends `forecastPending` to **all**
    connected clients (both GM and display) over the websocket `state`
    message — there's no separation between GM-only and player-facing state
    for this field today.
- Per `Specification/forecast.md`, `forecastPending` is documented as part of
  the wire contract — since this changes which client(s) act on the field,
  update that spec alongside the fix.

**Likely fix shape:** Either remove `public/display/modules/forecast.js`'s
UI entirely (keep `forecastPending` GM-only, e.g. surface it on the GM
screen instead if useful there), or gate it so the label never renders on
the player display build. Decide whether `forecastPending` should still be
sent to the display client at all, or only to GM — whichever is simpler
given the existing shared `serialize()`/wire format.

**Fix:** Removed the player-facing `ForecastUI` module entirely —
deleted `public/display/modules/forecast.js`, its `<script>` tag in
`public/display/index.html`, and the `#forecast-label` CSS in
`public/display/style.css`. Moved the indicator to the GM screen instead
(user chose this over dropping it with no replacement): `public/gm/modules/weather.js`
now shows a small "change coming soon" badge (`.badge.forecast`, new style in
`public/gm/style.css`) next to the current-weather label, toggled off
`state.weather.forecastPending` the same way the other lock badges toggle.
`forecastPending` itself is unchanged on the wire — `WeatherModule.serialize()`
still sends the same boolean to every client, since there's no existing
per-client (GM vs. display) filtering to hook into and building one just for
this field would be disproportionate; the display client now simply has no
module that reads it. Updated `Specification/forecast.md` and
`Specification/ARCHITECTURE.md` (removed `ForecastUI` from the module list
and class diagram) to match. Verified live: 108/108 existing tests still
pass; in the browser, the display page has no forecast DOM element at all,
and fast-forwarding the GM's session clock until `forecastPending` flips
true shows the new badge on the GM panel with no console errors on either
page.
