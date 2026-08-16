# GM screen rearrangement: separated weather panels, expandable region tile, standalone region editor

Deferred out of the weather-axis redesign (interview + planning session on
2026-08-15) so the engine work could land on its own. Once the axis
engine is in and has been used at the table for a bit, this is the other
half of what came out of that interview:

**Status (checked/completed 2026-08-15): everything below is built and
working, verified live in the browser.** The weather panel's separated
subsections, the region tile's `<details>` accordion, and the standalone
editor (`public/gm/region-editor.html`) with its "start from any region or
blank" template flow, region create/save/delete round-tripping through
`region.saveRegion`/`region.deleteRegion` and persisting via
`save-state.json`, are all in place and match the design recorded in
`Specification/regions-and-weather.md`'s "Region overrides, the expandable
tile, and the standalone editor" section.

Quick-preset buttons (the last open bullet) are now built too:
`public/gm/modules/weather.js`'s `WEATHER_PRESETS` is a canned
temperature/cloud/wind/lightning combination per weather name, sent through
the exact same `weather.set*` messages the individual axis controls use
(so a preset locks whichever axes it touches, same as typing the numbers in
by hand). Cloud values for clear/partly-cloudy/overcast mirror the fixed,
non-region-tunable thresholds in `modules/weatherModule.js`; the
precipitation presets use a cloud value high enough to clear any region's
own tunable `precipitation.cloudThreshold` and force lightning directly
rather than depending on `lightning.cloudThreshold`, so they read correctly
regardless of which region is active -- verified live in both
`temperate-inland` and the much drier `arid-highland`. Button labels come
from the active region's own `labels` map, same as the named weather
display. Fog/sandstorm presets weren't added since there's no way to force
a phenomenon on demand yet (see `done-2026-08-16-phenomena-gm-lock.md`) --
the eight presets cover every label that's reachable purely through the
four settable axes.

- The GM control screen (`public/gm/`) currently stacks one panel per
  module, and the weather panel especially reads as "messy" — temperature,
  wind, and (post axis-redesign) cloud/lightning controls all crammed into one
  section. Wants a cleaner layout that visually separates these instead of
  mixing them together.
- A **standalone HTML page**, opened from the GM screen (e.g.
  `public/gm/region-editor.html`), for creating a brand-new region from
  scratch or deeply editing an existing one's full settings (all the axis
  parameters the redesign introduces, plus wildlife/food/theme). Wants both
  starting **templates** (coastal/mountain/arid/etc. presets to click and
  fill in) and a **reference list** of phenomena/cloud types to pick from
  when authoring a region.
- On the GM screen itself, the currently-active region's tile should be
  **expandable in place** (not just a link out to the editor) for quick
  tweaks without leaving the main screen — a `<details>/<summary>`-style
  accordion, since nothing like that exists anywhere in the codebase today
  (confirmed by research: zero accordion/expand/collapse CSS or precedent
  in `public/`).
- Persistence: since `state/regions.js` is a hardcoded `require`d JS file
  today, GM edits from the region editor need a real place to live. The
  natural fit given the existing architecture (confirmed during the
  axis-redesign planning pass) is an **overlay stored via the existing
  save-state.json mechanism** — `RegionModule` gains an in-memory
  `regionOverrides` map (full region record per edited/created id) merged
  over the static `state/regions.js` defaults, restored via the same
  `deserialize()` pattern every other module already uses. No new REST
  endpoints or on-disk JSON-writing needed — the region editor page just
  connects to the same unauthenticated WebSocket every other page already
  uses (confirmed: no auth boundary anywhere in this app) and sends a new
  `region.saveRegion{regionId, region}` message; `RegionModule.serialize()`
  would need to start sending the full region catalog (not just the
  trimmed `{id,name}` list it sends today) for the editor to have
  something to load and edit.
- The GM screen also wants the **raw axis meters shown alongside** the
  named weather label (the axis redesign already gets this much in its
  "minimal wiring" pass); the display screen should keep showing only the
  named weather type, never raw meters — that split is already the
  intended design, just noting it here since it's part of the same
  interview.
- Presets/quick-set buttons (the old weather-option button grid, dropped in
  the axis redesign's minimal-wiring pass) come back here, once the region
  editor's "template" concept exists to reuse for a "click to set these
  axes" quick-preset row.
