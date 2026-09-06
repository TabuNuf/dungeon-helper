# GM wind box reads as a speed, and the scale stops at gale

Per the user: setting wind to "50 m/s" on the GM panel doesn't show up on the
client display, which seems to max out at 10 m/s.

Traced live against the running server. Nothing was being dropped — the two
ends were in different units:

- The GM wind box is a **percentage** (labelled `%`,
  `public/gm/modules/weather.js`); the server divides it by 100 into
  `windPct` (`modules/weather/index.js`, `setWind`).
- The display converts that 0-1 scalar to m/s with `WIND_SPEED_MAX_MS = 20`
  (`public/display/modules/timeDateOverlay.js`).

So 50 meant 50%, which is 10.0 m/s, and 100% capped at 20 m/s. Confirmed
end to end: GM 50 -> `windPct` 0.5 -> "Fresh breeze 10.0 m/s"; GM 100 ->
`windPct` 1 -> "Gale 20.0 m/s". Every link in the chain was delivering the
value correctly.

Two real problems behind the confusion:

1. **Unit mismatch with nothing to bridge it.** You set a percentage and read
   back a speed, and nothing on the GM panel said what 100% was worth. The
   band label next to the box says `gale` while the display says
   `Gale 20.0 m/s` — different scales, similar words.
2. **The ceiling was low.** `windPct` 1 = 20 m/s is Beaufort force 8. The
   Beaufort table in the display already ran up through Storm, Violent storm
   and Hurricane (32.6+ m/s), none of which were reachable.

**Fix:** Extracted the m/s + Beaufort scale out of `timeDateOverlay.js` into a
new shared `public/shared/wind.js` (`WT.describeWind(windPct)` ->
`{ ms, name, waveM }`), loaded by both `display/index.html` and
`gm/index.html` after `format.js`. The GM weather panel's Wind section grew a
"Players see" row showing the same `Name 00.0 m/s` figure the display shows the
table, recomputed as the box is typed in (not only on Set), so the percentage
and the speed are visible together. Raised `WIND_SPEED_MAX_MS` from 20 to 33,
so full wind is a hurricane and every row of the Beaufort table is reachable;
this rescales what every existing `windPct` is worth in m/s, deliberately. The
engine, the wire format, and `windLevel` are untouched — this was only ever a
client-side presentation problem. Updated `Specification/display-shell.md`,
`Specification/regions-and-weather.md`, `Specification/module-boundaries.md`,
and `help.html`. Verified in the browser: GM shows "Hurricane 33.0 m/s" at 100%
and "Near gale 16.5 m/s" at 50%, display agrees ("Hurricane 33.0 m/s · waves
~14m"), no console errors, 213 tests pass.
