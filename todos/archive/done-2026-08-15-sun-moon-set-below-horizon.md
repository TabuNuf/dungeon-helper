# Sun and moon don't set below the horizon

They reach a low point on one edge of the screen and then just reappear at
the same height on the opposite edge, instead of continuing down and out of
view before the next one rises.

Two things contribute, both in `public/display/modules/celestial.js`:

- The vertical position formula (`yPct = 68 - Math.sin(progress * Math.PI) * 50`
  in `renderDisplay`) is a half sine wave that returns to the same y value
  (68%) at both `progress = 0` and `progress = 1`. It never goes lower than
  that starting height, so there's no dip below the visible area.
- There's no horizon element (ground, treeline, or similar) for the disc to
  pass behind. Right now the sky is just a gradient with the sun/moon
  drawn on top of it all the way down, so even if the formula did send it
  lower, nothing would visually hide it.

Fix needs both: extend the arc so it actually exits below the frame (or
behind a horizon fixture) at each end, and add something for it to disappear
behind.

**Fix:** `celestial.js`'s arc baseline moved from a fixed mid-screen 68% to
115% (well below the frame), so the low points at each end are actually
below the visible area. Added a new static module, `HorizonUI`
(`public/display/modules/horizon.js` + `#horizon-line` in `style.css`), a
stateless silhouette pinned along the bottom of the scene for the disc to
pass behind before that happens. See `Specification/display-shell.md`'s
"The sun and moon setting" section for the detail.
