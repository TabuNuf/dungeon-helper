# Left sidebar in the GM panel with saved pages and an edit mode for tile visibility

The GM control panel is currently one flat grid: `public/gm/index.html` has a
single `<main id="gm-panels">`, and every UI module appends its own
`<section class="panel">` into it in script order (`public/gm/gm.js` just
loops over `window.WT.gmModules`). Every tile is always visible, and the
only way to change what's on screen is to scroll. With clock, region,
weather, food, encounter, characters, battle, treasure, sound, theme and
connection all mounted at once, that's a lot of panel for any one moment of
play.

Wanted: a left sidebar in the GM panel that switches between **saved pages**.
A page is a named selection of tiles — the GM builds their own layouts (e.g.
a "Travel" page with clock/region/weather/food, a "Combat" page with
battle/characters, a "Loot" page with treasure) and clicks between them in
the sidebar instead of scrolling past everything.

Behavior asked for:

- **Left sidebar** listing the saved pages; clicking one makes it the active
  page.
- **Per-page tile visibility.** Each page records which tiles are shown and
  which are hidden.
- **Edit mode.** A toggle that puts the active page into editing. While in
  edit mode, *all* tiles are shown (including the hidden ones) so the GM can
  see what's available and flip each one on or off. Leaving edit mode hides
  every tile not enabled on that page.

Relevant files: `public/gm/index.html` (the fixed `#gm-panels` container and
the module script order), `public/gm/gm.js` (mounts modules, fans out
`renderGM`), `public/gm/style.css`, `public/gm/modules/*.js` (each defines
one panel), and `Specification/display-shell.md` / `Specification/ARCHITECTURE.md`
for the `UIModule` contract — modules would need a stable id and probably a
display name to be listable in the sidebar, which is a contract change.

Open questions (this is big and vague enough to be worth an interview pass
before any code):

- Where do pages live — browser `localStorage` per device, or server state
  synced like everything else? (The GM may run the panel from more than one
  machine.)
- Are pages created/renamed/deleted by the GM, or is there a fixed starter
  set? What happens on first run, before any page exists?
- Does a page control tile *order* as well as visibility, or only visibility?
- Do hidden tiles still mount and receive `renderGM` (cheap, keeps state
  live) or unmount entirely?
- Does the sidebar collapse, and does any of this affect the player-facing
  display client, or is it strictly the GM panel?
- How does a newly added module show up in existing saved pages — hidden by
  default, or shown?

**Fix:** Added `name` (a human-readable label) alongside the existing `id` on
all eleven GM modules, and a new shell file `public/gm/pages.js` that owns the
left sidebar, the saved pages, and edit mode. `gm.js` tags each mounted panel
with `data-module-id` during its mount loop and hands the container plus the
module list to `WT.GMPages.init`.

Answers to the open questions, settled by interview: pages live in the GM
laptop's `localStorage` (`wt.gm.pages.v1`), never on the wire, since the panel
is always the same machine; four starter pages ship (Travel, Combat, Downtime,
Setup) and the GM can create, rename and delete freely; a page controls both
order and visibility, order applied via the CSS `order` property so no node is
ever re-parented; hidden tiles stay mounted and keep receiving `renderGM`,
because the weather doesn't stop during combat; the sidebar collapses from a
header toggle and nothing about this touches the player display; and a module
absent from a page's `tiles` array is hidden, which makes "new modules stay
hidden until deliberately added" fall out with no migration step.

Edit mode materializes an explicit tile entry for every registered module on
the active page, shows all tiles (dimming the ones that are off), and adds a
shell-owned bar with a checkbox and drag grip to each panel. That bar is a
documented, bounded exception to "a module owns exactly one root node".

The shell became a fixed-height column (`body.gm-panel`) with the panel grid
scrolling inside itself so the sidebar stays fully visible; scoped to a class
because `todos.html` shares `style.css`. New spec file
`Specification/gm-pages.md`, indexed in `Specification/README.md`, with the
`UIModule` contract change recorded in `Specification/ARCHITECTURE.md`.
