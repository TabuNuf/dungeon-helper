# Tree creator: define tree types and tune their sway by hand

Per the user: there should be a way to create new *types* of tree — pine trees, big trees, and so on — rather than the single hardcoded shape the display has now. The same editor should expose the sway: how far a tree bends, set manually, with a way to see the extremes rather than having to catch them by eye while the animation runs.

**Why now:** the sway constants have been tuned three times by hand in a single session (`todos/archive/done-2026-08-18-stronger-tree-sway-in-high-wind.md`), each round meaning an edit to `WIND_BASE_DEG` / `SWAY_MULT` in the source, a reload, and squinting at a moving picture to judge the result. The user's words: "the sway and the wind isn't really that great... I need to make sure that I can set manually how far it bends, and I can see the extremes." That loop is the actual problem — the numbers are fine, the way of arriving at them is not.

**Two features, and they should probably ship in that order:**

1. *Tune the existing tree.* A live editor for the sway parameters with a preview that can be pinned to either extreme of the swing (and to a chosen wind level), so "how far does it bend at a hurricane" is a thing you look at, not a thing you wait for. Everything needed is already a CSS custom property on the tree root — `--sway-base`, `--wind-sway`, `--wind-rush`, plus per-branch `--depth-mult`/`--sway-dur` and `--canopy-mult` — so a preview can drive it without rebuilding anything. Pinning the extremes is `element.getAnimations()`, pausing each, zeroing its delay and setting `currentTime` to 0 or the effect duration; that is exactly how the numbers in the archived task above were measured, and it worked well.

2. *Create tree types.* The silhouette is generated once at script load by `generateBranchData()` into a module-level `BRANCH_DATA`, shared by both on-screen instances (deliberately — "same tree simply mirrored", see `Specification/seasonal-tree.md`). A tree type is essentially the inputs to that function plus the leaf/sway settings: `TRUNK_LENGTH`, `MAX_DEPTH`, `CHILD_COUNTS`, `STROKE_WIDTH`, `MIN_LENGTH`, `EARLY_STOP_DEPTH`/`EARLY_STOP_CHANCE`, branch spread, `LEAVES_PER_ANCHOR`, `LEAF_COLOR`, `SWAY_MULT`, `SWAY_DURATION`, `WIND_BASE_DEG`, `CANOPY_SWAY_MULT`. A pine wants a tall straight trunk, many short downward-angled children and a narrow canopy, which the current generator cannot express at all — branch angle is always `parentAngle ± spread`, never a fixed droop, and the canopy is always blob-at-the-tips. Expect the generator to need new parameters, not just new values for the existing ones. Worth deciding early whether a random seed is stored per type so a given tree is reproducible rather than reshuffling on every reload.

**Shape of the data.** Tree types look like a new document kind: `ctx.documents.registerKind('tree', { normalize, seedDir: 'trees' })` alongside `region` (`modules/region/index.js:33`) and `character` (`modules/characters/index.js:41`), with seed files in `content/trees/` mirroring `content/regions/`. That gives save/load/delete and the wire projection for free. Regions would then reference a tree type the way they already reference `themeId`, so a northern region shows pines and a temperate one shows the current broadleaf — worth confirming with the user, since it may be more natural to pick trees per region than globally.

**Precedent to follow, not reinvent:** `public/gm/region-editor.html` + `public/gm/region-editor.js` is the standalone full-CRUD editor page, with its shared form component in `public/shared/regionForm.js` (+ `.css`) so the same fields can also appear inside the GM panel. A tree editor should be the same arrangement. Note that page has its own small WebSocket client rather than going through `gm.js`.

**Files:** `public/display/modules/seasonalTree.js`, `public/display/modules/seasonalTree.css`, `public/shared/wind.js` (the shared `windGust`/`windRush` curves the sway is scaled by), a new editor page under `public/gm/`, a new `modules/tree/`, `content/trees/`, and `Specification/seasonal-tree.md`.

**Open questions for the interview:** is a tree type chosen per region or set globally? How many trees on screen, and can the two be different types? Does the editor tune sway per tree type, or is sway a global feel that all types share? Should existing hand-tuned constants become the seed "broadleaf" type so nothing changes visually on day one?


**Fix:** Nothing was built. The task was created and closed the same day, at
the user's request, without any code being written — there is no tree
creator, no `tree` document kind, and no editor page. The display still uses
the single hardcoded silhouette in `public/display/modules/seasonalTree.js`,
generated once at script load and mirrored to both sides of the screen, and
sway is still tuned by editing `WIND_BASE_DEG` / `SWAY_MULT` in that file by
hand.

The design notes above are kept deliberately rather than deleted with the
task. Two of them cost real work to establish and would otherwise have to be
rediscovered: that the current branch generator cannot express a pine at all
(child angle is always `parentAngle ± spread`, never a fixed droop, and the
canopy is always blobs-at-the-tips), and that pinning the sway to its
extremes for inspection is `getAnimations()` plus zeroing each delay and
setting `currentTime` — which is how the figures in
`done-2026-08-18-stronger-tree-sway-in-high-wind.md` were measured.
