# GM panel pages

The GM panel used to be one flat grid: every registered UI module appended
its `<section class="panel">` into `#gm-panels` in script order, everything
was visible at once, and the only way to reach anything was to scroll. With
eleven panels mounted that stopped being workable mid-session.

A **page** is a named selection of tiles, in a chosen order. The GM builds
their own — a Travel page with clock/region/weather/food, a Combat page with
battle/characters/treasure — and clicks between them in a left sidebar
instead of scrolling past everything.

This is a GM-panel-only feature. The player-facing display is untouched.

## What a page does and doesn't control

A page controls **which tiles are visible and in what order**, and nothing
else. It is a view over the mounted modules, not a lifecycle for them.

Every registered module mounts once at load and stays mounted for the whole
session, receiving `renderGM` on every state broadcast whether or not it's on
the active page. Hiding is a CSS class (`.gm-tile-hidden`), never an unmount.
The reason is the obvious one at the table: the weather doesn't stop because
the party is in combat, so a module the GM can't currently see still has to
be running and correct the moment they switch back to it.

Order is applied with the CSS `order` property on the grid items, not by
moving nodes. The DOM keeps its registration order, so nothing a module holds
a reference to is ever re-parented.

## Storage

Layout lives in this browser's `localStorage` under `wt.gm.pages.v1`. It is
deliberately *not* server state and not part of `engine.serialize()`.

The GM panel is always the same laptop and the display is always the tablet,
so there is nothing to sync between devices, and a per-device UI preference
has no business on the wire with world state. A GM opening the panel on a
different machine gets the starter pages, which is the correct fallback
rather than a bug.

```json
{
  "version": 1,
  "collapsed": false,
  "activePageId": "combat",
  "pages": [
    {
      "id": "combat",
      "name": "Combat",
      "tiles": [
        { "moduleId": "battle", "visible": true },
        { "moduleId": "clock", "visible": false }
      ]
    }
  ]
}
```

Array position in `tiles` is the tile order. Reads are defensive: an
unparseable or missing value falls back to the starter pages rather than
throwing, and a `tiles` entry naming a module that isn't registered is
ignored at render time rather than deleted, so temporarily unloading a module
doesn't destroy the GM's layout for it.

## A module absent from `tiles` is hidden

That single rule is also the whole migration story. A module added to the app
later appears in no existing page's `tiles`, so it shows up nowhere until the
GM deliberately enables it. No version bump, no migration step, no
per-release decision about whether the new thing should barge onto every
page. It surfaces in edit mode, which is where the GM goes to look for it.

## Starter pages

First run seeds four pages, chosen to be edited rather than obeyed:

| Page | Tiles |
| --- | --- |
| Travel | clock, region, weather, food, encounter |
| Combat | battle, characters, treasure |
| Downtime | clock, characters, food, treasure |
| Setup | connection, theme, sound, region |

The GM creates, renames and deletes pages freely; these exist so the panel is
useful before anyone has configured anything.

## Edit mode

Edit mode applies to the active page. While it's on:

- **All** tiles are shown, including the ones the page hides, so the GM can
  see what's available. Tiles that are off for this page render dimmed.
- Each tile gets a shell-owned bar across its top with a checkbox (on/off for
  this page) and a drag grip (reorder within this page).
- The active page's sidebar entry grows rename and delete controls.

Entering edit mode first *materializes* the page: every registered module
gets an explicit `tiles` entry, defaulting to `visible: false` if it had
none. That makes `tiles` the single source of both order and visibility for
the duration of the drag, instead of splitting ordering between the array and
a fallback registration order.

Leaving edit mode re-hides everything not enabled and persists.

Creating a new page drops straight into edit mode, since a new page starts
empty and would otherwise land the GM on a blank grid.

## The one boundary exception

`ARCHITECTURE.md` says each UI module owns exactly one root node it created
and one `destroy()` that takes it away. Edit mode bends that: the shell
appends a `.gm-tile-edit` bar as a child of the module's own panel, and
removes it when edit mode ends.

This is a deliberate, bounded exception, not a leak to build on. The shell
owns that node exclusively; no module reads it, writes it, or needs to know
it exists, and `destroy()` removing the whole panel still disposes of it for
free. The alternative — re-parenting every panel into a shell-owned wrapper —
would put real shell machinery between modules and their container for a
strictly cosmetic gain.

## What this added to the module contract

`UIModule` gained `name`, a human-readable label, alongside the `id` it
already had. The sidebar's edit mode has to list modules to a person, and
`id` is a slug. Every GM module now sets both; see `ARCHITECTURE.md`.

## Files

- `public/gm/pages.js` — the whole feature: storage, sidebar, layout, edit
  mode. Loaded before `gm.js`, which calls `WT.GMPages.init(main, modules)`.
- `public/gm/gm.js` — tags each mounted panel with `data-module-id` during
  the mount loop, which is how `pages.js` maps a module to its DOM.
- `public/gm/index.html` — the `#gm-layout` wrapper the sidebar is inserted
  into, and the header's sidebar toggle.
- `public/gm/style.css` — the fixed-height shell (`body.gm-panel`, scoped
  because `region-editor.html` shares this stylesheet), the sidebar, and the edit
  chrome.

## Open questions

None outstanding. Sidebar collapse is a persisted per-device preference and
the GM expects to leave it open most of the time; if it turns out never to be
used, the toggle is one button and one CSS rule to remove.
