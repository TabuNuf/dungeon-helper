# The seasonal tree

Part of the Weather & Time specification — see `README.md` for the index.

The first concrete piece of scenery, and a good test of whether the display module boundary is real, because it needs three separate inputs (season, weather, wind) and should still be one self-contained folder, owned by `SeasonalTreeUI` (see `ARCHITECTURE.md`).

In summer it's in full leaf and the canopy ruffles in proportion to the wind — visibly moving in a gale, essentially still on a calm day. In autumn leaves detach and blow off, faster and further with more wind, and settle at the bottom of the screen. In winter snow gathers on the branches, and — see "Ground snow lives outside the tree now" below — a pile builds along the whole bottom edge of the screen, layered *over* whatever leaves already fell there, and the depth of that pile is a read on how much snow there's been: a shallow dusting versus a season's worth, without anyone having to be told.

## Why DOM/CSS, not canvas

Built as layered DOM elements with CSS animations, not canvas or WebGL. The tree is a mostly-static composition with a handful of animated properties driven by three numbers, everything animatable is a transform or an opacity so it stays on the compositor, and the total element count sits in the same range as the existing precipitation layers, which already put 70 to 160 nodes on screen without trouble. Canvas would mean introducing a render loop and an asset pipeline to draw something that CSS draws for free, and it would make the tree the one part of the display that isn't replaceable by editing a stylesheet. If the leaf count ever needs to be in the thousands the calculation changes, but nothing here suggests it will.

## The pieces, roughly

The trunk and branches are one inline SVG silhouette, sized in `vmin` so it scales with the viewport, and colourable from CSS so a future theme can restyle it without new artwork. Anchor points on the branches are just named coordinates in the module.

The canopy is a pool of leaf elements positioned once at mount around those anchors. Wind arrives as a single custom property, `--wind` from 0 to 1, set on the tree's root; the ruffle animation reads it for both amplitude and speed, so calm and gale are the same animation with a different input rather than two code paths. Season decides the canopy's colour and whether it exists at all.

Leaf fall is autumn's behaviour: on a timer, a leaf moves from the canopy pool into a falling state, which is a CSS animation translating it down and sideways with the sideways component scaled by `--wind` and a bit of rotation. When the animation ends the leaf is parked in the litter layer at the bottom of the screen with a random horizontal position. Leaves that fall in a gale should mostly leave the screen rather than land.

Branch snow is a set of white shapes sitting on the branch anchors, their opacity and scale driven by the same `snowAccumulation` number the ground pile below reads.

## Ground snow lives outside the tree now

The ground pile started out as one more piece of `SeasonalTreeUI`, sized to fit inside the tree's own bottom-right box. That undersold what a real blizzard looks like — the pile is a read on *scene-wide* accumulation, not something that should only be visible wherever this one piece of scenery happens to stand. It's now `GroundSnowUI`, a separate module: a single element pinned along the whole bottom edge of the screen, with a soft, scalloped top edge, whose height is computed from `snowAccumulation` (see `regions-and-weather.md`) and transitioned over a few seconds so growth is perceptible but never sudden. It shares `SeasonalTreeUI`'s z-index and mounts right after it, so it paints over the litter layer and the base of the trunk the same way the old tree-scoped pile buried the litter — it's just not part of the tree's own module boundary anymore. When accumulation drops the pile shrinks the same way it grew.

`SeasonalTreeUI` keeps the branch snow (that genuinely is part of the tree) and stops owning any ground pile at all; it doesn't know `GroundSnowUI` exists, same as it doesn't know `WeatherFxUI` exists — both only ever meet through the serialized state, per the module boundary in `ARCHITECTURE.md`.

The current growth/melt rates (`SNOW_BUILD_RATE_CM_PER_HOUR`, `SNOW_MELT_RATE_CM_PER_HOUR_PER_DEGREE`) and the cm-to-vmin scale/cap the pile renders at (`PILE_VMIN_PER_CM`, `PILE_MAX_VMIN` in `groundSnow.js`) are starting guesses, not measured physics — retune once there's been an actual winter run at the table, per the comments alongside each constant.
