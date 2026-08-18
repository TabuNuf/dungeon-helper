# Trees don't move enough in high wind

Per the user: when wind is very aggressive, the trees are barely moving —
the sway reads as slow/subtle even at high wind, when it should look
dramatic.

Relevant code: `public/display/modules/seasonalTree.js` (branch generation,
`WIND_BASE_DEG = 6`) and `public/display/style.css` — the sway is driven by
the `--wind` CSS custom property (0 to 1, `state.weather.windPct`), applied
per branch generation via `--depth-mult`:

```css
@keyframes tree-branch-sway {
  from { transform: rotate(calc(-1 * var(--depth-mult, 0) * var(--wind, 0.12) * 6deg)); }
  to   { transform: rotate(calc(var(--depth-mult, 0) * var(--wind, 0.12) * 6deg)); }
}
```

Leaf rustle (`tree-leaf-rustle` keyframes, same file) is driven the same
way with its own base degrees/duration.

Likely needs both a bigger rotation amplitude at high `--wind` (the 6deg
base may need to scale non-linearly with wind, not just linearly) and a
faster sway animation duration at high wind so it doesn't just rotate
further but also more urgently. Check whether animation-duration is fixed
or wind-scaled for branch sway (leaf rustle already varies duration via
`calc(1.8s - var(--wind, 0.12) * 1.1s)` on `.leaf-cluster`).
