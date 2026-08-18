# Fall leaves should drop as individual leaves, not whole clusters

Per the user: right now in Autumn, when a leaf-cluster detaches it falls as
one big blob/lump, which "just looks weird." It should instead look like
individual leaves peeling off the cluster one at a time — with the cluster
itself visibly shrinking down (leaf by leaf) until only a single leaf
remains attached, and that last leaf finally detaches and falls too. The
falling leaf(s) should also change color as they fall (per the user), not
just be a static autumn color.

Relevant code: `public/display/modules/seasonalTree.js`:
- `canopyLeaves` holds one entry per leaf-cluster anchor (`{ el, anchor,
  fallen }`) — currently the whole cluster element is one visual blob.
- `_scheduleNextFall` / `_dropOneLeaf` (~line 263-298) currently pick one
  whole cluster from `canopyLeaves`, mark it `fallen`, animate the whole
  `.leaf-cluster` element off via the `falling` class + `tree-leaf-fall`
  keyframes (`style.css`), then remove it and call `_addLitterLeaf`.
- `.leaf-cluster` CSS (`style.css` ~line 318-334) renders each cluster as a
  fixed set of `box-shadow` dots (built in `seasonalTree.js` around line
  168, `parts.push(...vh ...vh 0 0.5vh var(--leaf-color))`) — i.e. a
  cluster is already made of several individual leaf "dots" via box-shadow,
  which is likely the mechanism to build on: shrink that box-shadow list
  down dot-by-dot instead of animating the whole cluster div at once.

This is a real visual redesign of the fall mechanic, not a one-line tweak —
worth scoping out (how many leaves fall per cluster, timing between them,
what the color transition looks like) before implementing.
