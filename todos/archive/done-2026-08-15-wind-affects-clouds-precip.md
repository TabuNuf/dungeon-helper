# Wind should visibly affect clouds and precipitation on the display

Interview on 2026-08-15 expanded this into two separate items: the
clouds/rain/snow half continues as `done-2026-08-16-wind-scales-clouds-continuously.md`;
a second, newly-raised ask (the horizon tree redesign + its own wind sway)
was split out as `2026-08-15-horizon-tree-redesign.md`, since it's a
different piece of work than what this item originally covered. This item
itself is closed as split, not resolved — kept here for the reasoning
trail.

Right now `public/display/modules/weatherFx.js` never reads wind at all —
`renderDisplay()` only looks at `state.weather.currentWeather.id`, not
`state.weather.windLevel` (the field the weather-axes redesign made more
meaningful in the first place). Specifically:

- Cloud drift speed (`buildClouds`, the `.cloud-drift` animation duration) is
  just `45 + Math.random() * 40` seconds, picked per cloud at random. Same
  range regardless of whether wind is calm or gale.
- Rain (`buildRain`) has a fall duration but no sideways angle or drift at
  all — it only ever falls straight down, whether wind is calm or gale.
- Snow (`buildSnow`) already has a `--drift` custom property for sideways
  wander, but it's keyed off whether the weather id is `blizzard` vs `snow`
  (20vw vs 4vw), not off the actual `windLevel` value. So snow already
  "whirls" a bit today, rain doesn't at all, and neither is driven by wind
  itself.

Once wind is a real independent axis, this item is: scale cloud drift speed
down (faster = shorter animation duration) as `windLevel` goes from `calm` →
`breezy` → `strong` → `gale`, and give rain/snow a sideways component (an
angle, or a drift range like snow's `--drift`) that increases the same way,
so a viewer can tell "windy" apart from "calm" at a glance even before
reading any text. Worth doing together with the weather-axes redesign
rather than before it, since this reads `windLevel` off the weather state
and that field's meaning is exactly what that redesign reworks.
