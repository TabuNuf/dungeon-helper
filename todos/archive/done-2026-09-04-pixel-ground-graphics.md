# Rebuild the scene as a three-plane flat-vector landscape, swappable per region

A single display module that draws a region's entire landscape as flat vector
illustration in three depth planes, and swaps to a different landscape when
the region changes.

**This replaces the task's original premise.** It was written as "pixel art
for the ground" and is neither: the art direction is flat vector
illustration, and the scope is the whole scene rather than the ground strip.
Scoped by interview on 21 September 2026.

## The job

One module owns a region's entire visual appearance, drawn as flat vector
illustration in three depth planes:

- **Background** — mountains.
- **Middle ground** — hills with trees and forest.
- **Foreground** — grass with a few trees or bushes.

The vanishing point sits at the back edge of the middle ground.

## The why

This is the atmosphere of the display during a session. The players should be
able to read the weather and the season off the scene while they play,
without it being spelled out for them.

## Guardrails

Only the display's landscape rendering and the region data needed to pick a
landscape type. Everything else is left alone.

- The weather engine and the time system stay as they are.
- The landscape module pulls information from other modules and applies
  changes to itself. It does not change any other module.
- Nothing that works today may break.

Today's `HorizonUI`, `GroundSnowUI`, `SeasonalTreeUI` and `MountainsUI` are
absorbed into the new module rather than left alongside it. The whole of a
region's visual appearance is one module.

## Done means

- The British Isles landscape is built: broadleaf trees such as birch, not
  pine-dominated. The reference is flat layered shapes, no outlines.
- The swap mechanism works, proven with a second region roughed in as the
  same landscape with pines substituted.
- Vegetation on all planes still blows in the wind, vector-based with a root
  and an IK chain down the branches, as `SeasonalTreeUI` does today.
- Snow accumulates on all three planes, differently per plane: sparse patches
  of white appearing in the background and growing, the same in the middle
  ground, and the foreground working as it does today.
- Other regions come later.

## Relevant files

`public/display/modules/{horizon,groundSnow,seasonalTree,mountains}.{js,css}`
(all absorbed), `public/shared/sceneDepth.js` (the vanishing line and the
depth-to-z mapping, already shared with the cloud field),
`public/display/index.html` (module registration and DOM stacking order),
`Specification/display-shell.md` (the layer stack),
`Specification/seasonal-tree.md`.

## The swap seam

`presentation.theme.activeThemeId` already follows the active region's
`themeId` (`modules/theme/index.js`, with a GM override via `followRegion`),
and the region editor already exposes `themeId` as an editable field. So the
landscape pack is selected by reading that one value, with no server change
and no change to any other module.

This also resolves a mismatch the task flagged: `Specification/ARCHITECTURE.md`
describes `activeThemeId` as picking "which sprite set to draw with" and calls
it "a named asset pack," while `public/display/modules/theme.js` only applies
a CSS `filter` to `#scene`. Once a theme id selects a landscape pack, the
spec's description becomes true for the first time and its wording should be
corrected to say what is actually there.

**Fix:** Built `LandscapeUI` (`public/display/modules/landscape.{js,css}`), one
module owning the region's whole visual appearance in three depth planes, and
deleted `mountains`, `horizon`, `seasonalTree` and `groundSnow`, whose content
it absorbed. Flat vector throughout, not pixel art: the task's original premise
was rewritten from the scoping interview before any code was written.

The background keeps the four mountain ranges with their geometry intact
(including the `.mountain-range` class and the three attributes `DevOverlayUI`
reads back off the DOM), with their bases moved up from 88% to just below the
vanishing line, since a middle ground starting at 58% hid three of the four.
The middle ground is four smooth Catmull-Rom hill bands with a dense forest
line on the furthest crest and stands of trees on the nearer ones; the
foreground is three more bands with bushes, rocks and the two big trees. The
vanishing point is `WT.sceneDepth.VANISH_PCT`, unchanged and unduplicated, and
Ctrl+D shows it landing on the back edge of the middle ground.

The swap reads `presentation.theme.activeThemeId`, which `GraphicsThemeModule`
already derives from the active region's `themeId`. No server change, no new
world-state path, no region-schema field, and no other module touched. Two
packs: `temperate-inland` (British Isles, broadleaf, the one designed against
the reference and the fallback for every other theme id) and `northern-pine`
(the same landscape with conifers and a colder palette, roughed in to prove the
swap). A pack change crossfades per element rather than per layer, because a
group opacity below 1 would create a stacking context and flatten the ranges
out of their interleaving with the clouds. Pack geometry is seeded from the
pack id, so swapping away and back gives the same hills.

Wind still moves everything: the big trees keep the nested-`<g>` branch chain
(root plus compounding rotation per generation, no IK math), the ridge trees
lean as single crowns, and the forest line leans as one mass by a skew rather
than a rotation, since rotating a screen-wide strip about its bottom centre
swings the ends far further than the middle. Snow arrives differently per
plane: threshold-per-patch fields that trace the mountain skyline in rows and
straddle the hill crests in four rows, full by 10cm and 14cm respectively,
while the foreground drift keeps `GroundSnowUI`'s exact numbers.

Two species from one generator, differing by a `leader` flag (a conifer runs
one central shoot with whorls of side branches; a broadleaf forks) and a
`coneTaper` that scales foliage by height up the tree, including the cluster's
`box-shadow` offsets, without which tapering the radius alone changed nothing
visible.

`Specification/seasonal-tree.md` became `Specification/landscape.md`, rewritten
around the three planes and the packs. `display-shell.md`, `README.md`,
`module-boundaries.md`, `smoke-checklist.md` (five new rows), `build-plan.md`
(step 9 marked superseded) and `help.html` updated with it.
`ARCHITECTURE.md`'s long-standing claim that `activeThemeId` picks "which
sprite set to draw with" from "a named asset pack" was corrected rather than
left aspirational: a landscape pack is a data object, and there are still no
sprites and no asset pipeline anywhere.

Verified in the browser: both packs render, the swap crossfades, wind moves all
three vegetation layers (measured as live transforms), snow lands correctly on
each plane, autumn leaf fall and litter still work, Ctrl+D still labels all
four ranges, a full winter scene holds ~2,500 nodes at 100fps, the boundary
check passes (commenting out the module leaves every other one running with no
console errors and no stranded CSS), and all 217 tests pass.
