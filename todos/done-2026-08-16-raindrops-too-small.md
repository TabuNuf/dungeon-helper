# Raindrops are too small / hard to see on the display

When it's raining, the raindrop particles on the player display are hard to
notice. They should be rendered a bit bigger (and/or more opaque) so rain
reads clearly at a glance.

**Relevant file:**
- `public/display/style.css:162-170` — `.raindrop` rule:
  `width: 2px; height: 2.4vh;` with a `linear-gradient` fade from transparent
  to `rgba(210, 230, 255, 0.75)`. The drop's fall animation is `@keyframes
  fall` (lines 172-174), driven by `--drift`/`--fall-angle` custom
  properties set per-drop in `buildRain()`
  (`public/display/modules/weatherFx.js:114-124`).

**Likely fix shape:** Bump `width`/`height` on `.raindrop` (and/or the
gradient's peak opacity) to make drops more visible. Simple CSS value tweak
— no spec update needed.

**Fix:** Bumped `.raindrop` from `width: 2px; height: 2.4vh` to `width: 3px;
height: 3.2vh`, and raised the gradient's peak opacity from `0.75` to
`0.95`. Verified visually on the display page with weather forced to Rain
— drops read clearly now.
