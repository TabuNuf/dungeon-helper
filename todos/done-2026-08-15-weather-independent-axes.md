# Weather needs independent axes — cloudiness, precipitation, wind — instead of one named state

Some of this is already partway there in `modules/weatherModule.js` (the
"Option C" design noted in its file comment). Temperature and wind are
already rolled and stored as their own fields (`temperatureC`, `windLevel`),
each with its own manual lock, separate from the weather name. But the
"weather" itself is still fundamentally one discrete rolled value
(`currentWeather`, an id like `clear` / `rain` / `storm` / `snow` /
`blizzard` / `fog` / `sandstorm`, picked from each region's `weatherStates`
list in `state/regions.js`), and a few things about that don't match what
you're describing:

- Cloud cover isn't actually its own independent, rolled parameter — it's
  derived after the fact from whichever discrete state wins, via a flat
  lookup (`CLOUD_COVER_BY_STATE`). Two different states are currently the
  only way to get two different cloud amounts.
- `rain` and `storm` are separate named entries in the region tables, not
  "rain, but windier" — same for `snow` and `blizzard`. So right now a storm
  isn't rain combined with high wind, it's a fourth thing the weighted roll
  can land on directly instead. That's the "these need to be separated so
  they can be combined in different shapes" part.
- Temperature already does push rain toward snow: `_reinterpret()` rewrites
  a rolled rain/storm to snow at or below `FREEZE_C`, and rewrites a rolled
  snow back to rain above `SNOW_TO_RAIN_C`. So that part of the idea is
  partly built. Current cutoffs are 0°C and 3°C, not the 1°C you mentioned —
  worth confirming the exact number when this gets picked up. Between those
  two thresholds, whatever it already was just holds; that's not the same
  as a real mixed/sleet state in between, which might be closer to what "there
  should be some stuff in between there" is asking for.

What this item asks for, as a redesign rather than a tweak: cloud cover
becomes its own rolled/graduated value rather than a byproduct of a state
name. Precipitation (none, then increasing intensity, rain or its frozen
equivalent depending on temperature, with a real in-between band rather than
a hard cutoff) becomes something computed from cloud cover and temperature
rather than picked as a name off a weighted list. Wind stays its own axis
(already true today). "Storm" and "blizzard" fall out of combining strong
precipitation with high wind, instead of existing as separate entries
competing for the same roll. That likely means `weatherStates` stops being
what the engine rolls directly and becomes more like labels/icons computed
from the axes underneath.

**Fix:** Landed as a full redesign (interview + planning session on
2026-08-15) rather than a tweak. `modules/weatherModule.js` now steps
temperature, cloud cover, wind, and a new lightning axis each cycle as
independent **mean-reverting random walks** (`stepMeanRevert()`) — at a
region-tunable target, 50/50 odds to drift either way by up to a
region-tunable max step, with both the odds and the step size biasing back
toward the target the further an axis has drifted. Precipitation isn't a
walk: its intensity is derived from cloud cover via a region-tunable
threshold/propensity pair (the orographic knob — a rain-prone region turns
cloud into rain at a lower cloud cover than a dry one), and its rain/snow
split is derived from temperature via a real blend band
(`FREEZE_LOW_C`/`FREEZE_HIGH_C`, 0°C–3°C) rather than a hard cutoff — this
is what produces the new `mixed` (sleet) label. "Storm" and "blizzard" are
no longer rollable states — they're what the display name synthesizes to
when precipitation coincides with strong-or-gale wind (storm additionally
needs active lightning). Fog and sandstorm stay region-defined
`phenomena`, rolled independently each cycle and gated so a phenomenon can
never silently override a genuine storm/blizzard. `state/regions.js` was
rewritten for all five regions to this new shape; the four old manual
locks (name + temperature + wind) became four per-axis locks (temperature,
cloud, wind, lightning) — see `Specification/regions-and-weather.md`'s
"What's built now" section for the full design and
`test/weatherModule.test.js` for coverage. The GM screen only got minimal
wiring (raw numeric controls per axis, replacing the old preset-button
grid) — the fuller GM-screen rearrangement and region-editor page that came
out of the same interview is tracked separately (see
`done-2026-08-15-gm-screen-rearrangement.md`).
