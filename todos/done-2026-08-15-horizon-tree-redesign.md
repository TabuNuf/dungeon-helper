# Horizon tree redesign — bigger, more detailed, wind-swayed, one per side

Split out of the wind/clouds/precipitation item (interview on 2026-08-15).
Note there are actually two tree things in this codebase already: the
static horizon silhouette (`public/display/modules/horizon.js`) and a
separate, already-built `SeasonalTreeUI`
(`public/display/modules/seasonalTree.js` + `#seasonal-tree` in
`style.css`) which already has leaf canopy, falling leaves, and a `--wind`
custom property driving a ruffle animation off `windLevel` (the four-band
label, not continuous `windPct`). Whichever of these the redesign below
targets, check current behavior in the browser first rather than assuming
it's static — this item may be more of a rework than a from-scratch build.

Decided in interview:

- **Look**: current leaves render as round blobs (`.leaf`'s
  `border-radius: 60% 40% 55% 45%` circles), not individual leaf shapes,
  and branch detail is thin. Wanted: a real branching silhouette with
  individually-shaped leaves — see the reference image shared in chat
  (dense black silhouette, visible branch fork structure, pointed/oval
  leaf clusters rather than circles).
- **Count/placement**: two trees, one per side of the screen — same tree
  simply mirrored (horizontal flip) for this pass, not two distinct
  designs. Varying tree types/species is explicit future work, not now.
  Trunk must stay on-screen, inset a bit from the edge; canopy/branches
  are allowed to extend past the screen edge and get clipped.
- **Size**: proportional to viewport, not a fixed vmin size like today's
  `#seasonal-tree` (`width: 30vmin; height: 58vmin`) — target height is
  75% of screen height (`75vh`), rescaling responsively on window resize
  rather than staying a fixed size.
- **Wind sway**: layered/hierarchical motion, not a single uniform ruffle
  — trunk base is solid/fixed, the trunk itself sways slightly (more as
  wind increases), branches sway more than the trunk, leaves rustle the
  most. Should scale continuously off `windPct` (same axis
  `done-2026-08-16-wind-scales-clouds-continuously.md` uses), not the
  four-band `windLevel` the current `--wind` property reads. GM's words:
  "the further away from the trunk... the more it moves" — akin to
  inverse kinematics, but a simplified/approximated version is fine.
  Performance is a soft concern, not a hard constraint — full physics sim
  isn't needed, layered CSS transforms scaled by distance-from-trunk
  should be enough.

**Fix:** Rewrote `public/display/modules/seasonalTree.js`. Two reference
silhouettes were shared in chat (bare-branch and full-leaf) to pin down
the target look.

- **Branch structure**: replaced the fixed 5-anchor trunk with a
  recursive generator (`generateBranchData`) — trunk forks into limbs,
  branches, sub-branches, and twigs (5 generations), computed once at
  script load and shared by both trees so they're the same shape, not two
  independent random ones. Terminal twig tips become the anchor points
  leaves/branch-snow attach to (~90 nodes/tree).
- **Wind sway**: each generation's branches sit in their own nested SVG
  `<g>` (`transform-box: view-box` so `transform-origin` can be an
  absolute coordinate), one generation's `<g>` inside its parent's. SVG
  transforms compose down the DOM tree, so a twig's rotation adds on top
  of its branch's, on top of its limb's, on top of the trunk's — the
  hierarchical "further from the trunk, more it moves" falls out of plain
  nested CSS transforms scaled by a per-depth multiplier
  (`SWAY_MULT`/`--depth-mult`), no actual IK needed. Reads
  `state.weather.windPct` (continuous), not `windLevel`.
- **Leaf clusters**: `.leaf-cluster` divs (one circle each) get a lumpy,
  multi-lobed silhouette via a few offset `box-shadow` copies of the same
  color (`clusterShadow()`) — cheap (no extra DOM), reads as a cluster of
  foliage rather than one perfect blob. Two per twig anchor, sized and
  jittered to overlap neighbors into one dense mass instead of a sparse
  scatter with visible gaps.
- **Two mirrored trees, 75vh**: `mount()` now builds two instances (one
  `.seasonal-tree--left`, one `--right`) from the shared branch geometry;
  the right one is mirrored with CSS `scaleX(-1)` on its whole box rather
  than a second independently-generated tree. `.seasonal-tree` is sized
  `height: 75vh; width: 60vh` (was a fixed `30vmin x 58vmin`), so it
  rescales with the window; `.tree-svg` has `overflow: visible` so
  branches/canopy can spread past the box and get clipped by the true
  screen edge rather than the SVG viewBox.

Verified live in the browser (screenshots at each season, wind pushed to
1 and checked `--depth-mult` varies per branch generation, window resized
from 800x450 up through 1200x700 and down to 900x700 with no overlap
between the two trees, no console errors on a fresh page load). Full test
suite (108/108) still passes — this was a display-only rework, no
server-side state or wire format changed.
