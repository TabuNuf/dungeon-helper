# Revisit the moon's opacity while up during the day

`public/display/modules/celestial.js` already dims the moon during daylight
hours rather than showing it at full strength like at night — see
`MOON_DAYLIGHT_OPACITY = 0.15`, applied on top of the existing
weather-obscured `dimFactor` inside `renderDisplay()`. Flagged for a second
look: worth confirming in the browser whether a flat 0.15 actually reads
right, or whether daytime moon visibility should vary with something else
(how high it is on its arc, or cloud cover/weather once the weather-axes
rework lands) instead of being one constant regardless of conditions.

**Fix:** Replaced the flat constant with `moonDaylightOpacity(moonProgress)`
in `celestial.js` — continuous, off the moon's own arc height rather than
cloud cover, since that's the more directly-motivated signal (mirrors the
real effect where a low, near-horizon moon reads clearly against a dimmer
part of the sky, while a moon near the top of its arc is competing with the
brightest part of the daytime sky and all but disappears). Interpolates
from `0.35` near the moon's own horizon (rise/set) down to `0.08` at the
peak of its arc, using the same `Math.sin(progress * Math.PI)` elevation
shape the arc position formula already uses. Verified live in the browser
across all three regimes — near-horizon during dusk (moon clearly visible
next to a low sun), mid-elevation, and near-zenith at midday (faint ghost,
not a second sun) — by fast-forwarding the session clock via the GM
screen's day-jump until the moon's drifting window overlapped daylight
hours. `Specification/display-shell.md` updated to match.
