# The landscape

Part of the Weather & Time specification — see `README.md` for the index.

Everything the scene draws between the sky and the bottom of the screen, owned by one module: `LandscapeUI` (`public/display/modules/landscape.js`).

It was four modules until 21 September 2026. `MountainsUI` held the distance, `HorizonUI` a gradient silhouette along the bottom, `SeasonalTreeUI` two trees, and `GroundSnowUI` a white bar over the lot. That was the wrong seam. A region does not have a horizon and separately a tree: it has a landscape, and swapping from the British Isles to a northern pine belt has to change the ground, the forest, the trees and the palette together or it does not read as a different place at all. One module owns all of it, and a **landscape pack** is the unit that gets exchanged.

## Flat vector, not pixel art

The task this came from (`todos/archive/done-2026-09-04-pixel-ground-graphics.md`) was written as "pixel-art sprites for the ground" and was wrong on both counts. The reference the GM actually brought is flat vector illustration: layered shapes with no outlines, soft rolling crests, a hazy blue distance, and one warm ribbon of sand-yellow through the green. Pixel art would also have fought the layout, which is fluid `vmin`/percentage throughout and has no fixed logical resolution to scale up from.

## Three planes, and where the vanishing point goes

| Plane | Holds | Sits |
|---|---|---|
| Background | Four mountain ranges | Bases from the vanishing line down to 62% |
| Middle | Four hill bands, a forest line, stands of trees | Crests from the vanishing line (58%) to 77% |
| Foreground | Three grass bands, bushes, rocks, two big trees | Crests from 77% to 99% |

**The vanishing point sits at the back edge of the middle ground.** That is `WT.sceneDepth.VANISH_PCT` (58%), the same line the cloud field converges on — nothing here carries its own copy of the number. The forest line stands on it, the furthest mountain range stands on it, and the eye reads the whole scene off it. `DevOverlayUI` (Ctrl+D) draws it, which is how you check that claim rather than squinting at a screenshot.

The two ground planes each draw into one SVG stretched over the whole scene with `preserveAspectRatio="none"`, so ten viewBox units is one percent of scene height and every crest is expressed in the same percentages the layout constants are. A hill profile has no correct aspect ratio to violate.

Both planes and the two big trees sit at z-index 500 and let DOM order break the tie, which is the convention the scenery group has always used. The order that matters: middle ground, then foreground, then the trees standing in it, then the snow drift over their feet. `NightTintUI` is also 500 and mounts after all of it, so the whole landscape dims at night.

## A pack is selected by the theme id, and nothing else changes

`GraphicsThemeModule` already publishes `presentation.theme.activeThemeId`, derived from the active region's `themeId` with a GM override behind `followRegion`. `LandscapeUI` reads that one value and looks up a pack. **That is the entire swap mechanism.** No server change, no new world-state path, and no region-schema field.

Packs are keyed by **landscape** id, not by theme id, and a theme is resolved to one through `WT.landscapeFor` in **`public/shared/themes.js`**. That indirection is worth the extra hop: this module used to key packs by theme id and silently fall back for anything it did not recognise, which meant the display was deciding for itself which regions had artwork while the GM's dropdown said something else entirely. The catalogue is now the one place the mapping is declared, and the same file fills both dropdowns that offer it.

Three landscapes are built:

- **`british-isles`** — the look designed against the first reference. Broadleaf trees, bright greens, the sand ribbon. Also what every theme without a landscape of its own resolves to.
- **`northern-pine`** — deliberately roughed in rather than separately art-directed: the same country with conifers instead of broadleaf and a colder palette. That is the cheapest thing that proves a swap is a swap, and proving it was the point of building a second one at all.
- **`jungle`** — the one that tested whether a pack is really a pack. See below.

`arid-highland` and `coastal-mediterranean` are themes that currently resolve to `british-isles`: they change the colour grade over the scene and nothing else. The dropdown says so on each option rather than leaving the GM to find out on the tablet. A pack holds the palette of every plane, the tree species, and how dense the vegetation is — giving one of those themes a landscape of its own means adding a pack here and repointing its row in the catalogue.

## The jungle, and what it cost

`northern-pine` was a palette swap, so it proved nothing about whether a landscape pack is a real unit of exchange. The jungle is the one that tested it, and four of the five things it needed turned out to be pack flags rather than special cases. The fifth was a genuinely new landform.

**Karst, not folded ranges** (`karst: true`). This is a separate shape function, not the existing one with the numbers moved, and the distinction is the point. A folded range is a continuous ridge with summits along it, which is why every peak in `rangeShapes` fills its whole span. Limestone karst is the opposite: a flat floor with isolated towers standing out of it, sky between them down to the base. Narrowing the peaks in `rangeShapes` gives thin folded mountains, not towers, because the ridge between them is still halfway up the sky. Each tower gets **two kinks per flank**, and where they sit is the whole shape: a tower's profile is concave, a wide shallow skirt turning over into a near-vertical face. One kink near the straight line from foot to summit just gives a triangle, which is what the first pass drew. A pack can also override the range heights (`peakFarPct`/`peakNearPct`), which karst needs because a narrow tower at the folded ranges' height reads as a tent peg.

**The canopy is the ground** (`canopyEverywhere: true`). A jungle has no forest *line* and no grass: the green runs unbroken from the vanishing line to the leaves in front of the lens. So the canopy covers every band on both planes.

**It is drawn as arc chains, not as trees.** This is the part worth reading if you are adding a pack of your own. The first version scattered one `<circle>` per tree, and it needed 2,215 of them across the seven bands before the canopy stopped reading as shrubs dotted on a lawn. That holds 100fps on a desktop and is the wrong shape of cost for the tablet the display actually runs on, because the whole layer re-rasterises on every frame the wind skews it.

What a row of overlapping crowns produces is one specific top edge: a chain of lobes meeting at cusps. That edge can be drawn directly, as one path, and it is almost all of what you can see — the next band forward covers the rest of each band, so the hundreds of crown interiors underneath were being painted over.

**The lobes are leaves, not circle tops** (`leafRun`). Two quadratics per leaf, up one flank and down the other, with the control points pushed outward so the sides are convex and the apex is a cusp. An earlier version used circular `A` arcs, which is cheaper to write and reads as a row of dots — and a jungle canopy is exactly not dots. From above it is all leaf tips, and the tips are what the eye reads. Heights vary by a factor of six across a run rather than by a few percent: even lobes read as a decorative border however leafy each one is, and the raggedness is the whole thing.

So **the band's own crest is the canopy's silhouette** (`bumpyCrestPath`), which costs nothing at all — it is the same one path per band that was always there, with its top edge drawn as arcs instead of as a Catmull-Rom curve. An earlier attempt drew a separate canopy silhouette over a smooth band and paid twice for one edge; the two tones ended up so close together that the silhouette was invisible anyway.

Over that go thirteen **mottling patches** per band, light and shade, each a closed lump with a bumpy top and a bumpy underside. They taper to nothing at both ends: run at constant height the two edges are joined by a vertical line at each end, and the patch reads as a rectangle with a textured top. Not full-width layers of tone — three of those stack into stripes, and what a canopy has is irregular masses.

Nine to fourteen paths a band give the same read as three hundred circles, and arguably a better one: the whole jungle dropped from 4,040 nodes to 1,899 with no change in frame rate and a canopy that looks more like a canopy. The bare-`<circle>` optimisation that preceded this — dropping the crown group and translate holder so each crown was one node — is gone with the crowns, but it is the reason the earlier version was survivable at all.

**Two species in one pack** (`canopySpecies`). The emergents standing out of the canopy are palms. This is also the first answer to the "every tree in a pack is identical" problem the temperate packs still have. It now only governs the emergents, since the canopy itself stopped being made of individual trees.

**Palms are not trees with a different canopy.** A palm has no branching at all — one unbranched curved stem with a whorl of fronds on top. None of the branch generator's parameters describe that, so the palm does not use it: it is a crown at a distance and a frond cluster up close.

**The sides arch up** (`archLift`). Vegetation stands higher at the edges of the frame than in the middle, so the scene is looked at through an arch of it rather than over a level hedge. It is what the reference does and it is most of why that image feels like being inside a jungle rather than looking at one: the eye is caged.

The lift is raised to a power, so it is concentrated in the outer sixth of the frame instead of bowing the whole width. A plain sine bow was the first attempt and did nothing visible — it lifted the near bands only as far as the middle bands already sat, so the silhouette against the sky never changed. Confined to the edges, the same lift can be several times larger, which is what puts a wall of vegetation up each side instead of a gentle curve under everything. The amount is counted across both planes rather than restarting on each, because restarting gave the foreground the weakest arch on screen, which is backwards: the nearest vegetation is what closes in.

Everything standing on a band reads its height through that band's arch-aware `crestAt`, not through `crestYAt` directly, or it sits below the lifted edge at the sides and the arch looks like a gap.

**Emergent palms get a layer of their own, between the two ground planes**, and that placement is the whole point of them.

They were first planted inside each band, so the band in front would bury their feet — which is what stops a palm standing on a lawn, and it worked. What it also did was bury most of the palm: the bands overlap heavily, so anything drawn on band 1 sits behind bands 2, 3 and the entire near plane, and only the nearest two or three emergents read at all. Taller stems and a colour of their own both helped and neither fixed it, because the problem was the stacking order rather than the drawing.

Drawn in their own layer, an emergent is occluded by the near plane and by nothing else. Its foot goes *below* the near plane's own back edge, so it is still buried — the foreground does the job all four middle bands were doing — and everything above that is free.

Three things about them are not obvious and each was a wrong turn first:

- **Trunk length and crown size are separate knobs** (`crownShape`'s `stemUnits`). On a palm they are unrelated: an emergent is a long bare stem with a modest crown on the end. Tied together, making the crown reach high enough to clear the foreground also made it enormous, and the palms came out as giant leaves floating over the canopy. The crown is nine to fourteen percent of the frame across; the stem is a sixth to a third of the scene's height, whatever it takes to lift the crown clear.
- **Height and foot depth are rolled separately.** Derived from one roll they moved in lockstep — a deeper foot came with a longer stem and the two cancelled, so every crown landed within two percent of the same height and the palms merged into a dark stripe along the canopy. Real emergents vary enormously in height, and the variation is what makes them countable.
- **The fan of fronds runs past horizontal at both ends**, so the outer fronds hang below the crown. An upward-only fan is a burst of spikes, which reads as a grass tuft at any size. They are also *darker* than the canopy rather than lighter: an emergent against the hazy middle distance is a silhouette against it, and a bright green one reads as foreground vegetation put in the wrong place.

**The foreground is leaves** (`foreground: 'fronds'`). Instead of two branch-chain trees standing in the scene, two clusters of fronds hang into the top corners, plus rows of big leaves standing out of the bottom edge. `build.trees` stays an array either way, so the season and snow passes are no-ops in the jungle rather than needing branches of their own — a jungle sheds no leaves and holds no branch snow, which is correct rather than a gap.

Up close a frond has to be **pinnate** or it is a green blob: a curved spine with a comb of narrow blades along both sides, longest at the middle and raked back toward the base. That one detail is what makes it legible, and it is a couple of dozen small paths. The cluster draws into a square viewBox with the default `preserveAspectRatio`, not the stretched `none` the ground planes use — a rotation inside a stretched viewBox is sheared by the stretch, and a frond fanned to 40 degrees would come out at some other angle depending on the window's shape.

**Canopy colour comes from the band, not from the season.** One scene-wide foliage colour cannot serve bands running from hazy mint at the vanishing line to near-black green at the bottom of the frame: at the back it glared, and on the near plane it was within a few percent of the band under it and simply vanished. Each band's canopy is toned from its own fill. The cost is that a jungle canopy does not turn with the season, which is the right answer anyway: it is evergreen.

### Never animate a clipped element

The one hard rule in this module, learned the expensive way. A clipped
group that is *also* being transformed is the combination a browser cannot
composite: the clip has to be re-applied and the region re-painted on the
main thread every frame, over whatever area the clip covers.

Every jungle band was originally both — clipped to its own shape and
skewed by the wind. Seven of those across a full-screen display is far
more per-frame painting than the compositor can keep up with, and what it
looks like is the whole surface tearing: every layer flickering, including
things drawn well above the landscape, like the clock. It does not show in
a small window, because the area is a fraction of the size, and it is not
a question of how *many* things are animated — the temperate packs animate
four hundred and twenty three elements to the jungle's thirty without
trouble, because theirs are small and none of them is clipped.

So: only the furthest band is clipped, and the clipped one is the only one
that does not sway. Every other band has another band behind it, where a
leaf tip crossing the crest reads as vegetation poking up rather than as a
mistake, so none of them needs a clip — and unclipped, their sway is a
plain compositor transform again.

**The snow patches are the remaining instance of this pattern.** They are
clipped to their band, and their opacity and scale are on a three-second
CSS transition, so while accumulation is changing there are 1,120 clipped
ellipses animating at once. That cannot be fixed by dropping the clip the
way the canopy was — white spilling above a crest onto the hillside behind
is very visible where green on green is not — so if flicker turns up
during snowfall specifically, the answer is to shorten or remove the
transition and let the patches step instead.

**The wind is one shear, not a simulation.** `.landscape-forest` skews about its own bottom edge, so the tops of the vegetation move and the bases stay planted — one transform on one group for the whole plane. Nothing in the canopy sways individually and nothing in it needs an element of its own to sway with, which is what makes the arc-chain representation possible: there is nothing left that needs to be an individual tree.

A pack change **crossfades** rather than cutting, over 1.2s. Each element fades on its own opacity rather than the layer doing it as a group, and that is not a stylistic choice: a group at opacity below 1 creates a stacking context, which would flatten the mountain ranges into one slot and make the clouds jump in front of the mountains and back for the length of the fade.

A pack's geometry is **seeded from its own id**, so the same pack always builds the same landscape. Swapping to the northern region and back gives the GM the hills they left, not a fresh roll of the dice.

## The background: mountains

Carried over from `MountainsUI` with its geometry intact. Four ranges, each carrying its own z from `WT.sceneDepth`, which places it among the clouds by distance rather than in front of all of them: the furthest range stands on the vanishing line at scene depth 0.88, so the clouds at the horizon are further still and pass behind it, while everything from the middle distance forward passes in front. The nearest is a foothill at depth 0.45.

A range is placed by its **base**, not its top, because a mountain stands on the ground plane and it is the base that perspective positions.

**The furthest range is the tallest and the nearest the lowest.** That looks backwards written down, and it is what a layered landscape actually does: the distant massif towers over everything while the near ridges are low foothills overlapping its base, and the far range is only visible at all by being enormous. Built the other way round, every range hides behind the one in front and the result is a stack of rolling stripes with no summit anywhere. Peak counts run the same way: two dramatic summits in the distance, five low bumps close up.

**Ridgelines are angular.** Straight segments between summits and shoulders, each summit off-centre in its span so one flank is a long shallow approach and the other a short steep drop, and a kink partway down each flank. The first version smoothed every joint into a quadratic and produced soft rolling hills — a ridgeline is a crease, and rounding it off is what made those read as moorland. Peak spans are jittered rather than evenly divided, because a regular pitch reads as a sawtooth however angular the individual peaks are.

**Each peak carries a lit facet**, clipped to the silhouette so it can never spill past its own ridge. Without it, four flat silhouettes stacked up read as four strips of paper rather than as distance.

**A range fills down to the ground, not just its own band.** Closing the polygon at the bottom of the ridge left each range a floating strip with sky showing through the gap down to the next one.

**The bases moved up when the middle ground arrived.** The nearest range used to sit at 88%, because the ground was a 10vmin strip along the very bottom and there was nothing between it and the sky. There is now a middle ground starting at the vanishing line, so a range based any lower is drawn entirely behind the first hill: three of the four disappeared. All four now stand in the narrow band between 58% and 62%.

Aerial perspective is the one thing here that reads state: distance is lighter, bluer and lower in contrast, ending close to the colour of the sky it stands against — and which sky that is depends on `environment.weather.cloudCover`. A distant range left blue under a solid grey overcast is the one thing in the scene that looks obviously wrong, because haze is the sky's own colour seen edge-on and cannot disagree with it.

## The two ground planes

Each band is a **smooth crest** filled down to the bottom of the viewBox. Catmull-Rom through jittered control points, emitted as cubic beziers: hills are smooth, and the crease is what separates a hill from a peak, so the angular treatment the mountains get is exactly wrong here. Control points are jittered in both axes, because evenly spaced bumps of equal height read as a repeating wave, which is the one thing a landscape must not do. There is one control point beyond each edge so the curve is still being driven by a neighbour where it leaves the screen.

A crest is **clamped at the vanishing line**. A hill that rose above it would be ground drawn above the eye's horizon, which is the one thing in this scene that reads as broken rather than as varied.

Like the mountains, a band closes at the bottom of the viewBox rather than along its own crest, so nearer bands occlude further ones instead of floating.

Each band carries **one soft diagonal wedge of shade**, in a slightly darker tone of its own fill, clipped to the band. It is the single cheapest thing that separates flat-vector illustration from paper cutouts.

The foreground also gets **bushes** (rounded clumps along the crests, the "grass with a couple of trees or some bushes" half of the plane) and **rocks** (angular dark wedges half-buried in the grass, in clusters rather than dotted evenly about). Rocks stand on the second crest in, not the nearest one: the nearest crest sits at the bottom of the frame and anything standing on it lands below the viewBox entirely.

## Vegetation, and how wind moves it

Three levels of detail, because the same treatment at every distance is either unreadably expensive or invisibly small.

**The two big foreground trees** are full branch chains. One recursive walk generates the geometry; each generation's branches live inside their own SVG `<g>`, nested inside their parent generation's, each rotating about its own start point (`transform-origin`, via `transform-box: view-box` so the origin can be an absolute coordinate). Because SVG transforms compose down the DOM tree, a twig's rotation adds on top of its branch's, on top of its limb's, on top of the trunk's — "the further from the trunk, the more it moves" falls out of plain nested transforms scaled by a per-generation multiplier, with no physics or inverse-kinematics simulation anywhere. They are mirrored rather than independently generated: the same tree seen from the other side of the frame. They were sized 60vh × 75vh when they were the only scenery, and are 42vh × 54vh now that there is a landscape for them to stand in rather than fill.

**Stands of trees on the middle-ground crests** are crowns, not chains: one mass each with one rotation about its own foot. At that size a full chain is a few hundred nodes nobody can resolve. They stand in two or three stands rather than sprinkled evenly, because trees on an even pitch read as a pattern laid over the landscape while a copse on one ridge and a pair on another reads as somewhere that grew.

**The forest line along the back of the middle ground** is a dense run of the same crowns on the furthest crest, sunk a little below it so the trunks are buried and the strip reads as a wood on the far side of the ridge rather than a row of separate trees balanced on top of it. It leans **as one mass, by a skew rather than a rotation**. Rotating a strip that spans the screen about its own bottom centre would swing the trees at the edges a hundred times as far as the ones in the middle; a skew about the same edge leans every trunk by the same angle and moves no base at all.

Wind arrives as three custom properties set once on the layer root and inherited by everything below it. `--wind` is the raw axis (`environment.weather.windPct`, 0 to 1, the same continuous axis the cloud field uses — not the four-band `windLevel`). The other two are what the stylesheet reads: `--wind-sway` scales every amplitude, `--wind-rush` scales every duration. Both come from `WT.windGust`/`WT.windRush` in `public/shared/wind.js` rather than from this module, because the sky uses the same two curves for cloud drift and a hurricane that felt urgent in the branches but not in the weather would read as the storm happening only to the trees. What stays local is how far a *tree* swings: `WIND_BASE_DEG`, the per-generation multipliers, the canopy figure, and the crown and forest multipliers.

**Wind is exaggerated at the top of the scale, and it gets faster rather than just wider** (`todos/archive/done-2026-08-18-stronger-tree-sway-in-high-wind.md`). Amplitude was originally plain linear in `windPct`, which made a hurricane only twice a fresh breeze. `--wind-sway` is super-linear (`w * (1 + 3w³)`): calm and middling wind stay roughly where they were and full wind swings four times as far. Swinging further is only half of it — a tree covering twice the distance over the same five seconds looks heavy — so `--wind-rush` shortens every duration as wind rises, down to a third of the dead-calm figure at `windPct` 1. At these amplitudes the big trees swing partly out of frame at the extremes, which is accepted rather than a defect.

Leaf clusters and branch snow are absolutely-positioned elements anchored at branch tips by percentage but *not* nested in the SVG group chain, so they don't inherit a twig's compounded rotation. Each cluster has its own rustle, and on top of that both layers rotate as a single mass about the foot of the trunk — otherwise they would hang motionless while the trunk whipped out from under them. That rotation is much smaller than the branch chain sums to, precisely because it pivots at the ground rather than out at a twig. The litter layer is deliberately excluded: those leaves are already on the ground.

Each cluster is a single div given a lumpy, multi-lobed silhouette cheaply via several offset `box-shadow` copies of the same colour, matching the reference canopy's scalloped texture without extra DOM nodes.

## Two species, one generator

Broadleaf and conifer differ by parameters rather than by a second rendering path, which is what keeps a third species a data edit. Two of those parameters carry the difference:

**`leader`.** A broadleaf forks: every branch splits into siblings of similar length and the trunk stops existing partway up. A conifer does not — it has one central leader running the whole height with whorls of near-horizontal side branches off it. Generated by forking alone, a "pine" comes out as a narrow broadleaf, which is what you get if you only tighten the spread angle, and is why that was not enough on its own. The conifer's trunk is *shorter* than the broadleaf's, not taller, because the leader multiplies: four generations at 0.88 each sum to over three times the trunk's own length, where a broadleaf's forking chain at 0.6 barely doubles it.

**`coneTaper`.** The branch chain alone still is not enough: it gives a narrow tree, and a narrow tree with an even canopy is still a broadleaf. Scaling the foliage by how high up the tree an anchor sits is what turns the silhouette into a cone. The taper has to scale the cluster's `box-shadow` offsets too, not just its radius — the shadow copies are most of what a cluster looks like, so tapering the radius alone changed nothing visible.

## Season

The big trees carry the full year. In spring and summer they are in full leaf and the canopy rustles with the wind. In autumn the canopy turns colour and thins leaf by leaf until the tree is bare. In winter it is bare and snow gathers on the branches. Only a **deciduous** species does any of this: the conifer and the palm keep one canopy all year and never enter the turn or the shed at all.

Season is **resolved from scratch on every change** rather than assumed to arrive one step at a time, because the GM can jump the clock from summer to winter in one message: entering winter drops any still-attached leaves to litter instantly with no per-leaf animation, entering spring or summer clears the litter and regrows a full canopy, entering autumn rebuilds the canopy green with a fresh set of turn clocks.

### Autumn runs on two clocks

Keeping them apart is the whole of the design, and they answer two different questions.

**How much of the canopy is gone** belongs to the **game calendar**. `autumnProgress()` derives a 0-to-1 fraction from `gameTime` (September to November, matching `seasonForMonth` in `modules/season/index.js`; the server broadcasts the season's *name* and nothing else, so the fraction has to be derived client-side, the same way the sun and moon are placed). `shedFraction()` maps that to a target, reaching exactly 1 at the boundary, so the tree is bare when winter arrives however fast or slow the clock ran through the season. A slow autumn sheds slowly.

**How often a leaf is seen to come off** is **real time** (`setTimeout`), the same convention `WeatherFxUI`'s lightning flash uses, because that part is ambient rather than simulated. The timer never decides how many leaves fall: it only takes off leaves the calendar already owes, and idles when it owes none. Wind shortens the interval, so a gale delivers the same seasonal total in faster bursts.

When the two diverge far enough that the animation cannot catch up (a clock jump, or a display opening halfway through autumn), everything past `SHED_BURST_MAX` comes off without animating and only the tail is played. That is the same trade the winter handler makes, for the same reason: at that speed nobody can follow one leaf.

### A cluster thins, it does not drop

A cluster is a div plus a list of `box-shadow` copies of itself (`clusterDots`). Those copies are **most of what a cluster looks like**, so they are the unit autumn works in: one shed removes one dot, rewrites the shadow from what is left, and spawns a small leaf-sized element that falls. The cluster's own scale draws in with each shed as well, because dropping shadow copies alone thins the edge while leaving the middle as wide as it started, and this has to read as thinning from across the room and not only up close. The last unit is the element itself: the single leaf the cluster has spent the season shrinking down to, replaced by one faller and removed.

Animating the cluster element itself is what the earlier version did, and it is exactly why a detaching cluster read as a lump of foliage sliding down the screen.

### Mottled, not uniform

Each cluster rolls its own colour from `species.autumnPalette` and its own window inside the season (`turnStart`, `turnSpan`) from the tree's seeded rng, then crosses from the summer green to that colour across its window. Starts spread over the first third, so the tree is yellow, orange, red and still-green at once rather than turning as one mass. `species.leaf.Autumn` survives as the single tone for the places where one colour has to stand for the whole canopy: the litter a clock jump dumps, and any species that never turns.

Colour is quantised to `TURN_STEPS` before it is written and written only on a change of step, so a fast-forwarded clock does not restyle two hundred elements a frame; because every cluster sits on its own window those writes spread out rather than arriving as one restyle. A falling leaf dries on the way down, from the colour it was hanging at to a browner one, in the same keyframe that carries it: two custom properties, no per-frame JS.

### Litter expires

Fallen leaves still carpet the ground, but each one breaks down on its own CSS animation and the module drops it from the DOM when that ends, with a hard `LITTER_MAX` cap on top. Concurrent fallers are capped too. Both ceilings exist for the tablet the display actually runs on, not for the development machine.

The middle-ground vegetation is far too small for individual leaves, so it carries the season and the snow as **one colour**: the season's crown tone, mixed toward white as the hills whiten. A wood left summer-green on a snowed-over hillside reads as a mistake, and giving the forest line its own snow patches at that size just makes it noisy. Conifers keep their colour through the year; broadleaf goes green, orange, then a bare grey-brown.

## Snow, differently on every plane

`environment.weather.snowAccumulation` (cm) drives all three, and the whole point is that it does not arrive everywhere at once.

**Background and middle ground** get fields of small patches, each with **its own threshold**. A patch shows nothing until accumulation passes its threshold, then fades and scales up over the remaining range. Scattered white spots appear, spread, and join. Patches are sized to overlap heavily at full scale: ones that only just touch stay legible as individual ellipses however many there are, and a ridge lined with white lozenges reads as bubbles stuck to the rock.

On the mountains, patches follow the **skyline** the whole way along it, in rows working down from the crease. Placed by summit alone they came out as a handful of white lozenges stuck on the faces: the eye reads a snowcap as an edge that traces the ridge, and three blobs under a peak do not trace anything. A patch's threshold combines its row with how high its bit of skyline is, so a saddle whitens long after the peak beside it.

On the hills, patches straddle the crest and run in four rows down the slope. One row is not enough: a deep fall then reads as white piping along each crest with untouched green underneath it.

The mountains fill in by 10cm and the hills by 14cm, so snow reads as something arriving from the distance rather than everything going white at once.

**The foreground** works exactly as `GroundSnowUI` did — that was explicit in the scoping. One full-width drift along the bottom edge with a scalloped top, height `0.6 vmin/cm` capped at 26 vmin, transitioned over three seconds so growth is perceptible but never sudden. It mounts last so it paints over the feet of the big trees and over any leaf litter lying there. When accumulation drops it shrinks the same way it grew.

**Branch snow** on the big trees reaches full opacity and scale at 8cm.

The growth and melt rates (`SNOW_BUILD_RATE_CM_PER_HOUR`, `SNOW_MELT_RATE_CM_PER_HOUR_PER_DEGREE` in `modules/weather/`) and the cm-to-vmin scale and cap are starting guesses, not measured physics. Retune once there has been an actual winter run at the table.

## Why DOM/CSS and SVG, not canvas

Everything animatable is a transform or an opacity, so it stays on the compositor, and the whole landscape is a mostly-static composition driven by five numbers. Canvas would mean a render loop and an asset pipeline to draw what CSS draws for free, and it would make the landscape the one part of the display that is not replaceable by editing a stylesheet.

Measured with a full winter scene up — four snowcapped ranges, four hill bands, a 90-crown forest line, bushes, rocks and two trees, with a thunderstorm running: about 2,500 nodes at 100fps. The jungle is 1,899, also at 100fps, down from 4,040 before the canopy became arc chains.

**The snow is now the largest single block in the scene**, at 1,120 ellipses, which is 59% of the jungle's nodes. It is conceptually the same thing the canopy was — a bumpy edge along a crest, drawn as hundreds of small shapes — and the same arc-chain treatment applies to it. It is walked only when the accumulation bucket moves (a fifth of a centimetre) rather than per frame, so it costs nothing to update; the cost is that it exists at all, on every frame the wind skews something over it. Cloud cover is bucketed to two percent the same way.

## Where a GM sets it

The **region editor**'s "Visuals" dropdown, which writes the region's `themeId`. It was a free-text "Theme ID" box until 21 September 2026, which meant changing a region's look required already knowing the exact id string, and in practice nobody could find it.

The GM screen's **Theme tile** overrides it for the session without touching the region, and "Follow region" hands control back. Its dropdown reads the same catalogue; it used to carry its own hard-coded list of four ids that omitted `tropical-jungle`, so the theme `content/regions/tropical-basin.json` actually ships with could not be selected from the only dropdown in the app that offered any.

The GM screen's compact "Region settings" accordion deliberately does not include this, the same as `id` and `name`: those only ever need editing on the standalone page (see `regions-and-weather.md`).

## Still open

- Two of the five themes have no landscape of their own: `arid-highland` and `coastal-mediterranean` both resolve to the British Isles one and change only the colour grade.
- `tropical-jungle` has no colour-grade rule in `modules/theme.css`, so the jungle currently renders ungraded — the same as `temperate-inland`, which is the deliberate baseline. Now that it has a landscape, a grade would be doing a second job rather than the only one.
- The two temperate packs still use one tree species for every tree at every distance, so a wood is ninety copies of one crown. The jungle shows the fix: `canopySpecies` alongside `species`. A proper answer is a mix rolled per tree.
- `northern-pine` still shares its landforms with `british-isles`. The jungle got karst; a northern belt probably wants something of its own too.
- Snow falls on the jungle exactly as it does everywhere else, because `snowAccumulation` is scene-wide and this module only reads it. A snowed-over rainforest looks absurd, which is a question for the weather engine's region model rather than for the renderer.
- `northern-pine` is the same geometry as `temperate-inland` with a different palette and species. A northern landscape probably wants different landforms too, not just different trees.
- There is no water anywhere, in any pack.
