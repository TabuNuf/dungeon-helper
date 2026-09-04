# Trees and scene objects look sunlit at night — need a bluish night tint

The sky/stars layer already crossfades through night/dawn/day/dusk phases,
but the trees, horizon, and other scene objects don't get any corresponding
color treatment. At night they still render with full daylight coloring
instead of looking dim and bluish, so the scene doesn't read as nighttime
even though the sky does.

**Relevant files:**
- `public/display/modules/sky.js` — `renderDisplay(state, info)` (~lines
  57-64) is the only place that currently reacts to `info.isDaytime` /
  `info.dayProgress` for a visual phase (`sky-night` / `sky-dawn` /
  `sky-day` / `sky-dusk`), and it only touches the sky gradient + `#stars`
  layer.
- `public/display/style.css:27-30` — `#scene[data-theme="..."]` already
  applies a CSS `filter` (sepia/saturate/hue-rotate/brightness) per region
  theme (arid-highland, northern-pine, coastal-mediterranean,
  temperate-inland). This is the existing precedent for a scene-wide color
  treatment and is the natural mechanism to extend for day/night, e.g. a
  second filter (or blended custom properties) layered on top of / combined
  with the per-theme filter, driven by `info.isDaytime`/`info.dayProgress`
  rather than region.
- `public/display/modules/seasonalTree.js` and
  `public/display/modules/horizon.js` render the trees/ground objects
  themselves but currently have no time-of-day-driven color logic — they'd
  either need to read `info.isDaytime`/`dayProgress` directly, or (simpler)
  just get whatever combined filter/tint `#scene` ends up applying, if the
  fix is done at the `#scene` container level like the existing theme
  filters.

**Root cause:** there's a per-region color filter on `#scene` but no
per-time-of-day one; only the sky/stars layer currently responds to
day/night at all.

**Likely fix shape:** Add a night/dusk/dawn tint (bluer hue-rotate, lower
brightness/saturation) applied at the `#scene` level (or a dedicated overlay
element), driven by the same `info.isDaytime`/`dayProgress` values `sky.js`
already uses, crossfaded smoothly the same way `sky.js` crossfades its
gradient layers so the transition doesn't snap. Should compose with (not
replace) the existing per-region `data-theme` filter.

**Fix:** Added a new `NightTintUI` module (`public/display/modules/nightTint.js`)
that mounts a single flat `rgba(15, 25, 55, 0.45)` overlay, `#night-tint`, over
the scene — a dedicated overlay rather than a second `filter` value, since a
second filter on `#scene` would just overwrite `ThemeUI`'s own per-region
filter rather than composing with it. It shares z-index 2 with
`HorizonUI`/`SeasonalTreeUI`/`GroundSnowUI` but mounts after all three so it
paints on top of them, and sits below the weather-effects layer (z-index 3)
so clouds/precip/fog keep their own coloring regardless of time of day. Its
opacity is recomputed every frame straight off `info.dayProgress`/`isDaytime`
(full at night, ramping to 0 across the same dawn/dusk windows `sky.js`
uses), so — unlike `sky.js`'s gradient — it just animates directly with no
crossfade trick needed. Verified in-browser: trees/horizon read unfiltered
bright green at midday and visibly dim and blue-tinted at night, ramping
smoothly through dawn/dusk with no snap. See `Specification/display-shell.md`
("Night tint for scene objects") and `Specification/ARCHITECTURE.md` for the
updated module list.
