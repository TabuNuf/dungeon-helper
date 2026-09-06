# Give each UI module its own CSS file

`public/gm/style.css` (658 lines) and `public/display/style.css` (631
lines) hold every module's rules interleaved with the shells' own chrome.
This is the one part of a module that nothing forces you to delete when
you delete the module, so orphaned rules accumulate invisibly — and it's
why `Specification/ARCHITECTURE.md`'s "delete a folder of UI modules and
write new ones" plan currently costs real archaeology instead of being
free.

**Fix.** Split each stylesheet into per-module files loaded next to their
scripts. There's no build step and no bundler — these are plain
`<script>` tags — so this is one `<link rel="stylesheet">` per module in
`public/gm/index.html` / `public/display/index.html`, sitting next to that
module's existing `<script>` tag.

Suggested layout, mirroring the JS:
- `public/gm/modules/food.css`, `public/display/modules/seasonalTree.css`, etc.
- shell chrome stays in `style.css`: the `#scene` container, `#vignette`,
  the GM panel grid and sidebar (`pages.js`'s own classes, including
  `.gm-tile-hidden`), and the shared design tokens / `:root` custom
  properties.

**Doing the split.** Work module by module, not in one sweep — the
selector-to-module mapping isn't always obvious and getting it wrong is
silent. For each module: find its selectors (the display side is mostly
id-based, so `#ground-snow-layer`, `#night-tint`, `#stars` etc. map
cleanly; the GM side is more class-based and will need reading the
module's `mount()` to see what it creates), move them, reload, compare.

Watch for:
- Rules that genuinely belong to two modules — `seasonalTree` and
  `groundSnow` were one module once and may still share snow styling.
  Shared values belong in the shell's token block, not duplicated.
- Cascade order. Script tag order is already load-bearing for DOM
  stacking (`public/display/index.html` says so); `<link>` order will
  now be load-bearing for specificity ties. Keep the two orders
  identical.
- Anything left in `style.css` after the split that matches no module and
  no shell element — that's already-dead CSS and should be deleted, not
  moved.

**Verify.** `Specification/smoke-checklist.md`, plus a side-by-side
screenshot of `/gm` and `/display` before and after. Purely visual
change; nothing should move.

**Also update:**
- `Specification/module-boundaries.md` — "A module owns its CSS" describes
  the target state as if it already held; make it describe reality, and
  add the `<link>` tag to the boundary test's list of permitted edits
  (it currently names only the `<script>` tag).
- `Specification/ARCHITECTURE.md` — the "Adding a new module" numbered
  list, step 4, should mention the CSS file.


---

## Relationship to the engine redesign

Unaffected. `Specification/engine-and-modules.md` concerns where state
lives and says nothing about stylesheets, so this task is worth doing
whether that design is accepted, rejected or deferred. It is also the only
one of the boundary-leak todos that cannot be made moot by it.

---

**Fix:** Split both stylesheets into one file per module, each loaded by a
`<link rel="stylesheet">` sitting directly above that module's `<script>`
in the shell's HTML — no build step, so that one tag is the whole
mechanism. Twelve files on the display side (`theme`, `sky`, `celestial`,
`horizon`, `seasonalTree`, `groundSnow`, `nightTint`, `weatherFx`,
`timeDateOverlay`, `battle`, `treasure`, `connectionStatus`) and five on
the GM side (`clock`, `weather`, `characters`, `battle`, `connection`).
Modules with no rules of their own got no file and no `<link>`: `timeInfo`
and `sound` on the display, and six GM tiles (`region`, `food`,
`encounter`, `sound`, `theme`, `treasure`) that are built entirely from the
shared vocabulary.

`public/shared/regionForm.js` and `public/shared/characterSheetForm.js` are
shared components rather than modules, so their rules went next to *them*
as `public/shared/<name>.css`, linked by every page that loads the script —
`regionForm.css` by both `gm/index.html` and `gm/region-editor.html`. The
region editor's own `<fieldset>` layout, which only `region-editor.js`
builds, moved to `gm/region-editor.css` instead.

What stayed in `style.css` is shell chrome plus the vocabulary a tile is
built *from*: on the display side `#scene` and `#vignette` (both created by
`display.js`) and the shared `.hidden`; on the GM side the page frame,
`pages.js`'s sidebar and tile-edit rules, and `.panel`, `.row`, `button`,
the input and `details` styling, `.badge`, `.toggle-btn`, `.danger-btn`,
`.info-icon`, `.section-divider`, `.section-heading`, `.hidden` — all
shared by three or more tiles and by `todos.html` and `region-editor.html`,
which load `style.css` and no module stylesheet at all. Single-variant
rules did move: `.badge.forecast` to `modules/weather.css`, `.badge.online`
and `.badge.offline` to `modules/connection.css`, while `.badge` itself and
the three-module `.badge.locked` stayed. ThemeUI's `transition: filter` was
lifted off the shell's `#scene` rule into `modules/theme.css` alongside its
four `[data-theme]` grades, so the whole theme system goes when it goes.

Two rules matched nothing and were deleted rather than moved:
`.custom-tag` (no producer anywhere) and
`.region-form-fieldset--season` (`region-editor.js` only ever builds the
unmodified `.region-form-fieldset`). That is exactly the silent
accumulation this task exists to stop.

**Verification.** Three passes, since "nothing should move" is the bar:

1. *Rule-set equality.* Normalizing declaration bodies and diffing the
   concatenated new files against the original, per page chain: no rule
   lost, none added, no duplicates, on all three GM pages and the display.
   The only content delta is the deliberate `#scene` split and the two
   dead rules.
2. *Cascade equality.* Grouping rules by file reorders them, so every pair
   whose relative order flipped was checked for (a) a shared declared
   property, (b) equal specificity — order only decides a tie — and (c)
   the ability to match one element, tested against every class bundle the
   source can produce. Three candidates survived, all provably false
   positives: `.icon`/`.hidden` never co-occur (only `#snow-accum` is ever
   given `hidden`), the GM's `.hidden` is `!important` and so
   order-independent, and a `button` cannot be an `input`.
3. *Live computed style.* A 62-property fingerprint of every element on
   `/gm` before and after: identical across all 833 elements, the only
   deltas being the seven new `<link>` nodes and one label whose text had
   changed. Same on `/display` for every element present in both runs.
   Screenshots of `/gm`, `/display`, `/gm/region-editor.html` and
   `/gm/todos.html` match, no console errors, all 213 tests pass. States
   the live game wasn't exercising (rain, sand, fog, dark cloud, leaf
   clusters, litter, and a rendered character sheet) were forced
   client-side and checked visually.

The boundary check was then run for real: commenting out `seasonalTree`'s
two adjacent tags left the display working with no console errors, and
nothing in `public/display/style.css` mentioned the tree afterwards.

Spec updated in the same change: `module-boundaries.md` — "A module owns
its CSS" now describes reality and spells out the shared-vocabulary
exception and the mechanical ownership check, the boundary test's permitted
edits include the `<link>` tag, and leak 4 is marked fixed;
`ARCHITECTURE.md` — a new step 6 in "Adding a new module", and the
open-gaps list corrected (its per-module-CSS bullet, and a stale bullet
about the display shell reading module ids that `module-boundaries.md`
already recorded as fixed); `smoke-checklist.md` — the boundary check now
covers the `<link>` and stranded rules; `build-plan.md` — two references
to ThemeUI's rules living in `style.css`. `help.html`'s "Where things
live" table now says one script per tile plus a matching `.css` where
needed.
