# Fall leaves should drop as individual leaves, not whole clusters

Per the user: right now in Autumn, when a leaf-cluster detaches it falls as
one big blob/lump, which "just looks weird." It should instead look like
individual leaves peeling off the cluster one at a time — with the cluster
itself visibly shrinking down (leaf by leaf) until only a single leaf
remains attached, and that last leaf finally detaches and falls too. The
falling leaf(s) should also change color as they fall (per the user), not
just be a static autumn color.

Relevant code: at the time this was written, `public/display/modules/seasonalTree.js`.
That module no longer exists: the tree moved into
`public/display/modules/landscape.js` in the landscape rewrite, with
`canopyLeaves`, `_scheduleNextFall`, `_dropOneLeaf`, `clusterShadow` and the
`.leaf-cluster` CSS all carried across.

This is a real visual redesign of the fall mechanic, not a one-line tweak —
worth scoping out (how many leaves fall per cluster, timing between them,
what the color transition looks like) before implementing.

**Scoped by interview before implementation.** What came out of it: the
canopy turns mottled rather than uniformly, each cluster on its own colour
clock and its own shrink clock; canopy depletion is paced against the game
calendar and must reach bare by winter, while the individual leaf-fall
animations stay ambient real time; litter still carpets the ground but each
piece expires; the jungle and the conifers are out of scope; and the display
runs on a tablet, so that is the frame budget. Reading as autumn from across
the room was named as the primary test, with close-up detail second.

**Fix:** `landscape.js` and `landscape.css`.

Autumn now runs on two clocks. *How much* of the canopy is gone comes from
the game calendar: `autumnProgress()` derives a 0-to-1 fraction from
`gameTime` (September to November, matching `seasonForMonth` server-side,
since the server broadcasts only the season's name), and `shedFraction()`
maps it to a shed target that reaches exactly 1 at the winter boundary. *How
often a leaf is seen to come off* stays real time (`setTimeout`), wind
shortening the interval; that timer never decides how many leaves fall, it
only takes off ones the calendar already owes and idles otherwise. A clock
jump past `SHED_BURST_MAX` takes the backlog off without animating it.

A cluster now thins instead of dropping. `clusterShadow` became
`clusterDots` + `shadowFor`, keeping the `box-shadow` copies as data: one
shed removes one dot, rewrites the shadow from what is left, draws the
cluster's own scale in, and spawns a small leaf-sized `.falling-leaf` that
drifts down and dries from the colour it hung at to a browner one in the
same keyframe. The last unit is the cluster element itself, replaced by one
faller and removed.

Colour is per cluster: each rolls one of the new `broadleaf.autumnPalette`
entries and its own `turnStart`/`turnSpan` from the tree's seeded rng, then
crosses from summer green to that colour across its own window, quantised to
`TURN_STEPS` and written only on a change of step so a fast clock does not
restyle the canopy every frame. The cluster's `box-shadow` joined its
`background-color` in the transition, so the shadow copies no longer snap
while the middle fades.

Litter leaves shrank to leaf size, carpet as before, and now expire on their
own CSS animation with a `LITTER_MAX` cap and a concurrent-faller cap on top,
both sized for the tablet. The winter clock-jump path dumps a capped carpet
that then breaks down rather than lying there until spring.

Conifers and palms are untouched: `deciduous` gates the whole path, and both
were verified to shed nothing through a full autumn. Verified by driving the
module against synthetic states in the browser: a full season sweep ended at
`shedDone === shedUnits` with zero clusters left on the exact winter
boundary, mid-season showed 48-63 distinct cluster colours at once, a summer
to late-autumn jump caught up 400 units in under a second without queueing
400 animations, and spring regrew a full green canopy with the litter
cleared. 217/217 tests pass.

Screenshots across the season confirmed the intended read from a distance:
solid green in summer, mottled yellow/orange/red/green mid-autumn, visibly
sparse with branches showing through by late November.

A pre-existing bug surfaced during testing and was filed separately as
`2026-09-22-swappack-orphans-fast-second-swap`: two pack swaps inside 1400ms
orphan the first outgoing build's DOM permanently.
