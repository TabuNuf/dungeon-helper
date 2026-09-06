# Trees don't move enough in high wind

Per the user: when wind is very aggressive, the trees are barely moving —
the sway reads as slow/subtle even at high wind, when it should look
dramatic. At hurricane strength the tree should look close to breaking, and
the leaves like they're about to be torn off.

Two causes, as the task guessed:

- **Amplitude was plain linear in `windPct`.** `--depth-mult * --wind * 6deg`
  per generation, so a hurricane was only twice a fresh breeze. Compounded
  down the branch chain that came to about 20° at the twigs and 0.3° at the
  trunk — the trunk was effectively nailed in place.
- **Duration was fixed.** Branch sway used a per-depth `SWAY_DURATION` with no
  wind term at all (only leaf rustle varied), so high wind swung further over
  exactly the same five seconds and read as heavy rather than urgent.

A third cause the task didn't mention, and the one that capped how far the
first two could be pushed: **the canopy and branch-snow layers are HTML
overlays positioned by percentage, not children of the SVG branch groups**,
so they never inherited any sway at all. At the old amplitudes that didn't
show. At the new ones the trunk would have whipped out from under a
motionless green mass.

**Fix:** `seasonalTree.js` now derives two curves from `windPct` and publishes
them as custom properties on each tree root, alongside the raw `--wind`:
`--wind-sway` scales every amplitude, `--wind-rush` scales every duration.
`gustFactor(w) = w * (1 + 3w³)` is deliberately super-linear, so calm and
middling wind stay where they were and full wind swings four times as far as
linear would give; `rushFactor(w) = 1 - 0.667w^1.4` takes every animation down
to a third of its dead-calm duration at `windPct` 1 — branch sway had no wind
term in its duration at all before, so that is exactly 3x the speed the
branches used to move at. Per-branch durations moved
from an inline `animation-duration` to a `--sway-dur` property so the
stylesheet can scale them without recomputing per node. The trunk's
`SWAY_MULT` went from 0.05 to 0.35 (whole array retuned to
`[0.35, 0.55, 0.8, 1.05, 1.3]`) and `WIND_BASE_DEG` from 6 to 4 to keep the
compounded total in range. `WIND_BASE_DEG` was previously declared in the
module *and* hard-coded as `6deg` in the stylesheet; it's now published as
`--sway-base`, so every tuning number lives in the module.

The canopy and branch-snow layers got one rotation each about the foot of the
trunk (`tree-canopy-sway`, origin derived from the same `TRUNK_X`/`VB_W`
constants the branches are drawn from), on the limbs' timing, so the tree
moves as one mass with the twigs whipping inside it. The litter layer is
excluded — those leaves are on the ground already.

The user reviewed the first pass and asked for three times more again, on the
grounds that a storm has to look like a storm, and confirmed that trees
swinging partly out of frame at the extremes is acceptable. `WIND_BASE_DEG`
went 4 → 12 and the leaf-rustle coefficient 7deg → 21deg to match.

Measured at one extreme, `windPct` 1, original → after: trunk 0.3° → 16.8°,
compounded twig 20° → 194°, leaf cluster 13° → 88°, canopy 0° → 28.8°, trunk
cycle 5.5s → 1.8s. Measured as travel rather than angle, on a 1280px-wide
screen, a branch tip moves 60px between extremes originally and 438px after.
Worth knowing for any future tuning: tip travel does not scale with angle
past about 90° of compounded rotation, because the extra angle curls a twig
back on itself rather than sweeping it further — the last 3x on angle bought
only 1.75x on displacement. The canopy, a single rotation about the foot of
the trunk rather than a compounded chain, scales as expected: 90px → 260px. At `windPct` 0.15 it lands within a fraction of a degree
of the old linear behaviour (2.5° at the twigs against 3.1°), which is the
point of the curve. Verified in the browser across the whole scale by
pinning the animations to their extremes and reading back the composed
transform matrices. Spec updated in `Specification/seasonal-tree.md`.
