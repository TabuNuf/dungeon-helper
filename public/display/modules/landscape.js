// LandscapeUI — the region's entire visual appearance, in three depth
// planes, as flat vector illustration.
//
// This replaces four separate modules that each owned a slice of the same
// picture: MountainsUI (the distance), HorizonUI (a gradient silhouette
// along the bottom), SeasonalTreeUI (two trees) and GroundSnowUI (a white
// bar over the lot). Splitting the scenery that way was the wrong seam.
// A region does not have a horizon and separately a tree: it has a
// landscape, and swapping from the British Isles to a northern pine belt
// changes the ground, the forest, the trees and the palette together or
// it does not read as a different place at all. One module owns all of
// it, and a landscape pack is the unit that gets exchanged.
//
// The three planes, per the scoping interview on 21 September 2026:
//
//   background  — mountains, receding to the vanishing line
//   middle      — rolling hills, a forest line, trees on the ridges
//   foreground  — grass, rocks, and a couple of big trees
//
// The vanishing point sits at the *back edge of the middle ground*, which
// is WT.sceneDepth.VANISH_PCT — the same line the cloud field converges
// on and the furthest mountain range stands on. Nothing here carries its
// own copy of that number.
//
// Flat vector, not pixel art. The task this came from was written as
// "pixel-art sprites for the ground"; the reference the GM actually
// brought is layered flat shapes with no outlines, soft rolling crests
// and a hazy blue distance. Pixel art would also have fought the layout,
// which is fluid vmin/percentage throughout and has no fixed logical
// resolution to scale up from.
//
// What it reads, and nothing it writes: activeThemeId (which pack),
// season (foliage), windPct (sway), snowAccumulation (snow on all three
// planes), cloudCover (aerial haze on the distance). Every one of those
// belongs to another module and this one only looks.
(function () {
  // The vanishing line and the shared stacking range, from the one place
  // that owns them (public/shared/sceneDepth.js).
  const DEPTH = window.WT.sceneDepth;
  const VANISH_PCT = DEPTH.VANISH_PCT;

  // Where the middle ground ends and the foreground begins, and where the
  // nearest grass crest sits. Percentages of scene height, like the
  // vanishing line itself, so the whole layout is in one unit.
  const MID_FRONT_PCT = 77;
  const NEAR_FRONT_PCT = 99;

  // The band planes draw into one viewBox stretched over the whole scene
  // with preserveAspectRatio "none", so 10 viewBox units is 1% of scene
  // height and every crest can be written in the same percentages the
  // layout constants above are in. Distortion is not a concern: a hill
  // profile has no correct aspect ratio to violate.
  const VIEW_W = 1000;
  const VIEW_H = 1000;
  const pctY = (pct) => (pct / 100) * VIEW_H;

  // ---------------------------------------------------------------- packs

  // A pack is the whole look of a region: the palette of every plane, the
  // tree species, and how dense the vegetation is. Selected by
  // `presentation.theme.activeThemeId`, which GraphicsThemeModule already
  // derives from the active region's `themeId` (with a GM override). That
  // is the entire swap mechanism — no server change, and nothing else in
  // the app has to know landscapes exist.
  //
  // Packs are keyed by *landscape* id, not by theme id, and a theme is
  // resolved to one through WT.landscapeFor (public/shared/themes.js).
  // This module used to key them by theme id and fall back for anything
  // it didn't recognise, which meant it was deciding on its own which
  // regions had artwork while the GM's dropdown said something else. The
  // catalogue is the one place that mapping is declared now, and the same
  // file fills both dropdowns that offer it.
  //
  // 'british-isles' is the look designed against the reference.
  // 'northern-pine' is the second landscape, deliberately roughed in
  // rather than separately art-directed: the same country with conifers
  // instead of broadleaf and a colder palette, which is the cheapest
  // thing that proves a swap is a swap.
  const DEFAULT_PACK_ID = 'british-isles';

  const PACKS = {
    'british-isles': {
      id: 'british-isles',
      // Aerial perspective on the distance: near ranges are dark and
      // saturated, far ones wash out toward the colour of the air. Which
      // air depends on cloudCover, so the far end of the ramp has a clear
      // value and an overcast one and is mixed between them.
      far: {
        nearRgb: [74, 104, 124],
        farClearRgb: [167, 203, 216],
        farOvercastRgb: [158, 172, 184]
      },
      // Furthest band first. `amp` is the crest's swing in viewBox units,
      // `bumps` how many hills it makes across the screen: few and wide
      // in the distance, more and tighter close up.
      mid: [
        { fill: '#bfd98f', shade: '#b0cc80', amp: 34, bumps: 2 },
        { fill: '#e7da91', shade: '#dccd82', amp: 40, bumps: 3 },
        { fill: '#95c96c', shade: '#86ba5f', amp: 56, bumps: 2 },
        { fill: '#6fba57', shade: '#61aa4b', amp: 52, bumps: 3 }
      ],
      near: [
        { fill: '#4fa74c', shade: '#45944b', amp: 66, bumps: 2 },
        { fill: '#3d9148', shade: '#347d42', amp: 78, bumps: 2 },
        { fill: '#2f7b42', shade: '#28683b', amp: 90, bumps: 2 }
      ],
      rock: '#25384a',
      species: 'broadleaf',
      // How many small trees stand on the middle-ground crests, and how
      // dense the forest line along the back of it is.
      midTrees: 8,
      forestDensity: 90
    },

    'northern-pine': {
      id: 'northern-pine',
      far: {
        nearRgb: [62, 88, 110],
        farClearRgb: [158, 190, 208],
        farOvercastRgb: [150, 162, 176]
      },
      mid: [
        { fill: '#aecb8d', shade: '#a0bd7f', amp: 34, bumps: 2 },
        { fill: '#d6d193', shade: '#c9c485', amp: 40, bumps: 3 },
        { fill: '#7fb266', shade: '#71a35a', amp: 56, bumps: 2 },
        { fill: '#5d9a53', shade: '#508a48', amp: 52, bumps: 3 }
      ],
      near: [
        { fill: '#45904c', shade: '#3b7f47', amp: 66, bumps: 2 },
        { fill: '#356f44', shade: '#2d603e', amp: 78, bumps: 2 },
        { fill: '#28583b', shade: '#224a34', amp: 90, bumps: 2 }
      ],
      rock: '#2b3b46',
      species: 'conifer',
      midTrees: 10,
      forestDensity: 110
    },

    jungle: {
      id: 'jungle',
      // Teal rather than the temperate packs' grey-blue, and the ramp runs
      // shorter: jungle air is wet, so even the near towers are already
      // hazed and the furthest ones are nearly the colour of the sky.
      far: {
        nearRgb: [58, 104, 128],
        farClearRgb: [138, 184, 202],
        farOvercastRgb: [146, 168, 182],
        karst: true,
        peakFarPct: 34,
        peakNearPct: 11
      },
      // The canopy sea, receding. The back bands are desaturated toward
      // the same teal the towers end in, so the canopy and the air meet
      // rather than the green stopping at a line.
      mid: [
        { fill: '#7cb398', shade: '#6fa78c', amp: 30, bumps: 2 },
        { fill: '#589a71', shade: '#4d8d66', amp: 40, bumps: 3 },
        { fill: '#428d55', shade: '#39804c', amp: 48, bumps: 2 },
        { fill: '#33813e', shade: '#2c7437', amp: 46, bumps: 3 }
      ],
      near: [
        { fill: '#256e31', shade: '#1f6129', amp: 62, bumps: 2 },
        { fill: '#195926', shade: '#154c20', amp: 76, bumps: 2 },
        { fill: '#0f431d', shade: '#0c3818', amp: 88, bumps: 2 }
      ],
      rock: '#143a2a',
      // Two species in one pack: the canopy mass is round crowns, the
      // things standing out of it are palms.
      species: 'palm',
      canopySpecies: 'broadleaf',
      // Palms standing out of the canopy, per band. They are planted
      // inside the band rather than over the finished plane, so the band
      // in front buries their feet.
      // Palms standing out of the canopy, in a layer of their own. Nine
      // rather than the eighteen the per-band version planted: fewer and
      // larger reads as a jungle with emergents in it, where more and
      // smaller reads as a field of sticks.
      emergents: 8,
      // Darker than the canopy, not lighter. An emergent up against the
      // hazy middle distance is a silhouette against it, which is what
      // the reference shows; a bright green one reads as something
      // growing in the foreground that has been put in the wrong place.
      emergentFill: '#2d6b39',
      canopyEverywhere: true,
      foreground: 'fronds'
    }
  };

  function packFor(themeId) {
    return PACKS[window.WT.landscapeFor(themeId)] || PACKS[DEFAULT_PACK_ID];
  }

  // -------------------------------------------------------------- species

  // Two tree species, one generator. The shapes differ by parameters
  // rather than by a second rendering path, which is what keeps a third
  // species a data edit.
  //
  // `leader` is the difference that actually matters. A broadleaf forks:
  // every branch splits into siblings of similar length and the trunk
  // stops existing partway up. A conifer does not — it has one central
  // leader running the whole height with whorls of near-horizontal side
  // branches off it. Generated by forking alone, a "pine" comes out as a
  // narrow broadleaf, which is the shape you get if you only tighten the
  // spread angle and is why that was not enough on its own.
  const SPECIES = {
    broadleaf: {
      trunkLength: 30,
      maxDepth: 4,
      childCounts: [3, 3, 3, 2],
      strokeWidth: [3.4, 2.2, 1.4, 0.8, 0.45],
      spreadBase: 34,
      spreadStep: 7,
      lengthRatio: 0.6,
      lengthJitter: 0.12,
      leader: false,
      bark: '#241a12',
      // Round, generous clusters: a broadleaf canopy is one mass with a
      // lumpy edge.
      leafRadiusVh: 4.25,
      leafAspect: 1,
      leavesPerAnchor: 2,
      deciduous: true,
      leaf: {
        Spring: '#7cb64a',
        Summer: '#3f8f34',
        Autumn: '#c97a2e',
        Winter: '#3f8f34'
      },
      // Autumn is not one colour. Each cluster picks one of these at build
      // time and turns toward it on its own clock, which is what makes the
      // canopy mottled instead of turning as one orange mass. `leaf.Autumn`
      // above stays the species' single "this tree is in autumn" tone, for
      // the places where one colour has to stand for the whole canopy: the
      // litter a clock jump dumps, and any species that never turns.
      autumnPalette: ['#d8a821', '#e08b2a', '#c9541f', '#a8341a', '#b4712a', '#8f6b1e'],
      // What the middle-ground forest line and the small ridge trees are
      // drawn as at a size where individual leaves mean nothing.
      crownShape: 'round',
      crownColor: {
        Spring: '#4f8f3f',
        Summer: '#3b7a33',
        Autumn: '#a9702f',
        Winter: '#5d5a4b'
      }
    },

    conifer: {
      // Shorter than the broadleaf's, not taller, because the leader
      // multiplies: four generations at 0.84 each sum to over three times
      // the trunk's own length, where a broadleaf's forking chain at 0.6
      // barely doubles it. At 46 the tree ran half again the height of
      // its own viewBox and sprawled off the top of the screen.
      trunkLength: 26,
      maxDepth: 4,
      childCounts: [3, 3, 3, 2],
      strokeWidth: [3.0, 1.5, 0.9, 0.55, 0.32],
      // Wide, so the side branches come off the leader near horizontal.
      // Wide and short: the side branches come off the leader near
      // horizontal and stay stubby, which is what makes the silhouette a
      // cone. Long side branches off a long leader just gives a taller
      // broadleaf, which is what the first pass produced.
      spreadBase: 134,
      spreadStep: -10,
      lengthRatio: 0.26,
      lengthJitter: 0.06,
      leader: true,
      leaderDepth: 3, // how far up the trunk keeps going as one shoot
      leaderRatio: 0.88,
      bark: '#3a2a1d',
      // Narrow and squashed: a conifer's foliage hangs in flat sprays,
      // not in balls.
      leafRadiusVh: 3.2,
      leafAspect: 0.45,
      leavesPerAnchor: 2,
      // The branch chain alone does not make a conifer read as one: it
      // gives a narrow tree, and a narrow tree with an even canopy is
      // still a broadleaf. Tapering the foliage by how high up the tree
      // an anchor sits is what turns the silhouette into a cone, and it
      // costs one multiplier.
      coneTaper: true,
      deciduous: false,
      leaf: {
        Spring: '#2f6b3c',
        Summer: '#2a6238',
        Autumn: '#2d5f39',
        Winter: '#275634'
      },
      crownShape: 'spire',
      crownColor: {
        Spring: '#26583a',
        Summer: '#224f35',
        Autumn: '#234e36',
        Winter: '#1e4530'
      }
    },

    // A palm is not a tree with a different canopy on it. It has no
    // branching at all: one unbranched curved stem with a whorl of long
    // fronds at the top and nothing anywhere else. None of the branch
    // generator's parameters describe that shape, so the palm does not
    // use it — the jungle pack draws its foreground as frond clusters
    // instead of branch chains (see `foreground: 'fronds'` below), and
    // everything a palm contributes at a distance is a crown.
    palm: {
      bark: '#4a3b28',
      deciduous: false,
      leaf: {
        Spring: '#2f7a45',
        Summer: '#2a6f3f',
        Autumn: '#2d7141',
        Winter: '#28683b'
      },
      crownShape: 'palm',
      crownColor: {
        Spring: '#2f7a45',
        Summer: '#28703e',
        Autumn: '#2b7340',
        Winter: '#266838'
      }
    }
  };

  // How far a branch generation swings, before wind scales it. Carried
  // over unchanged from SeasonalTreeUI along with the whole sway model:
  // amplitude and duration come from the shared WT.windGust/windRush
  // curves so the trees and the sky agree about how urgent a given wind
  // is, and only the per-generation multipliers are local.
  const WIND_BASE_DEG = 12;
  const SWAY_MULT = [0.35, 0.55, 0.8, 1.05, 1.3];
  const SWAY_DURATION = [5.5, 4.2, 3.0, 2.1, 1.4];
  const CANOPY_SWAY_MULT = 0.6;
  const CANOPY_SWAY_DURATION = SWAY_DURATION[1];
  // A middle-ground tree is one mass rather than a chain, so it gets a
  // single gentle rotation about its own foot. The forest line behind it
  // leans by a skew instead, for the reason in landscape.css.
  const CROWN_SWAY_MULT = 0.5;

  const MIN_LENGTH = 2.5;
  const EARLY_STOP_DEPTH = 3;
  const EARLY_STOP_CHANCE = 0.12;

  // The big foreground trees draw into their own portrait box, with the
  // trunk inset from one edge, exactly as the old module did.
  const VB_W = 80;
  const VB_H = 100;
  const TRUNK_X = 16;
  const TRUNK_Y = 100;

  // Branch snow reaches full opacity and scale at this many cm.
  const BRANCH_SNOW_FULL_CM = 8;
  // The foreground drift, unchanged: "the foreground works as it does
  // today" was explicit in the scoping.
  const PILE_VMIN_PER_CM = 0.6;
  const PILE_MAX_VMIN = 26;
  // The other two planes take much longer to whiten over, so snow reads
  // as something arriving from the distance rather than everything going
  // white at once.
  const MID_SNOW_FULL_CM = 14;
  const FAR_SNOW_FULL_CM = 10;

  // -------------------------------------------------------------- autumn

  // Autumn runs September to November, months 8-10, matching
  // `seasonForMonth` in modules/season/index.js. If that rule ever
  // changes this has to change with it: the server broadcasts the
  // season's *name* and nothing else, and a canopy that has to be bare
  // exactly when winter arrives needs to know how far through the season
  // the clock is, so the fraction is derived here from the same gameTime
  // the sun and moon are placed from.
  const AUTUMN_FIRST_MONTH = 8;
  const AUTUMN_MONTHS = 3;
  // Nothing falls in the first stretch of September. After that the shed
  // fraction runs to exactly 1 at the winter boundary, so the tree ends
  // up bare however fast or slow the clock ran through the season, and
  // accelerates toward the end rather than trickling out.
  const SHED_START = 0.12;
  const SHED_EXP = 1.5;
  // Each cluster turns over its own window inside the season. Starts are
  // spread across the first third so the tree is yellow, orange and green
  // at once; spans are long enough that no cluster snaps between colours.
  const TURN_START_MAX = 0.3;
  const TURN_SPAN_MIN = 0.18;
  const TURN_SPAN_RANGE = 0.22;
  // A cluster's colour is quantised to this many steps before it is
  // written, so a fast clock only rewrites a style when the step actually
  // moves. Because every cluster sits on its own window, those writes
  // spread out instead of arriving as one restyle of the whole canopy.
  const TURN_STEPS = 20;
  // How far behind the calendar the animated shed may fall before it
  // stops animating and simply takes the leaves off. This is the
  // clock-jump path: a GM skipping a month should not queue five hundred
  // animations, and at that speed nobody can follow a single leaf anyway.
  const SHED_BURST_MAX = 10;
  const SHED_PER_TICK = 3;
  // Ceilings, for the tablet the display actually runs on.
  const FALL_MAX_CONCURRENT = 16;
  const LITTER_MAX = 90;
  // Steps of autumn progress the frame loop reacts to. Four hundred
  // across three months is finer than a leaf.
  const AUTUMN_BUCKETS = 400;

  // ------------------------------------------------------------- helpers

  // Seeded, so a pack always builds the same landscape: swapping to the
  // northern region and back gives the GM the hills they left, not a
  // fresh roll of the dice.
  function makeRng(seedText) {
    let h = 1779033703 ^ String(seedText).length;
    for (let i = 0; i < String(seedText).length; i++) {
      h = Math.imul(h ^ String(seedText).charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    let a = h >>> 0;
    return function rng() {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function mix(from, to, t) {
    const ch = (i) => Math.round(from[i] + (to[i] - from[i]) * t);
    return `rgb(${ch(0)}, ${ch(1)}, ${ch(2)})`;
  }

  function hexRgb(hex) {
    const h = String(hex).replace('#', '');
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  }

  function darken(rgb, t) {
    return `rgb(${rgb.map((c) => Math.round(c * (1 - t))).join(', ')})`;
  }

  function darkenHex(hex, t) {
    const h = String(hex).replace('#', '');
    return '#' + [0, 2, 4]
      .map((i) => Math.round(parseInt(h.slice(i, i + 2), 16) * (1 - t)).toString(16).padStart(2, '0'))
      .join('');
  }

  function lighten(rgb, t) {
    return `rgb(${rgb.map((c) => Math.round(c + (255 - c) * t)).join(', ')})`;
  }

  function pts(points) {
    return points.map((q) => `${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(' ');
  }

  function svgEl(tag, attrs) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const k in attrs) el.setAttribute(k, attrs[k]);
    return el;
  }

  function clamp(n, lo, hi) {
    return Math.max(lo, Math.min(hi, n));
  }

  function clamp01(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return 0;
    return Math.max(0, Math.min(1, v));
  }

  // How far the clock is through autumn: 0 on the first of September, 1
  // at the stroke of winter, null outside the season entirely.
  function autumnProgress(gameTime) {
    const d = new Date(gameTime);
    if (!Number.isFinite(d.getTime())) return null;
    const month = d.getUTCMonth() - AUTUMN_FIRST_MONTH;
    if (month < 0 || month >= AUTUMN_MONTHS) return null;
    const days = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    const within = (d.getUTCDate() - 1 + d.getUTCHours() / 24) / days;
    return clamp01((month + within) / AUTUMN_MONTHS);
  }

  // What fraction of the canopy should be gone by a given point in the
  // season. Hits 1 exactly at the boundary, which is what makes "bare by
  // winter" true without the winter handler having to force it.
  function shedFraction(progress) {
    return Math.pow(clamp01((progress - SHED_START) / (1 - SHED_START)), SHED_EXP);
  }

  // ------------------------------------------------------- ground crests

  // A rolling crest as a run of control points, jittered in both axes so
  // the hills aren't on a regular pitch. Evenly spaced bumps of equal
  // height read as a repeating wave, which is the one thing a landscape
  // must not do.
  function crestPoints(baseY, amp, bumps, rng, ceilY) {
    const points = [];
    const step = VIEW_W / bumps;
    // One point beyond each edge, so the curve is still being driven by a
    // neighbour where it leaves the screen and doesn't flatten out there.
    for (let i = -1; i <= bumps + 1; i++) {
      const x = i * step + (i > 0 && i < bumps ? (rng() - 0.5) * step * 0.5 : 0);
      // Clamped at the vanishing line rather than jittered freely around
      // the baseline. A hill that rose above it would be ground drawn
      // above the eye's horizon, which is the one thing in this scene
      // that reads as broken rather than as varied.
      const y = Math.max(ceilY, baseY + (rng() - 0.5) * 2 * amp);
      points.push([x, y]);
    }
    return points;
  }

  // Catmull-Rom through the control points, emitted as cubic beziers.
  // Straight segments would give the angular ridgelines the mountains
  // want and this plane must not have: hills are smooth, and the crease
  // is what separates a hill from a peak.
  function crestPath(points, bottomY) {
    let d = `M${points[0][0].toFixed(1)},${points[0][1].toFixed(1)}`;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i - 1] || points[i];
      const p1 = points[i];
      const p2 = points[i + 1];
      const p3 = points[i + 2] || p2;
      const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ` +
        `${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
    }
    // Closed at the bottom of the viewBox, not along the crest: a band is
    // a mass of ground with a crest on top of it. Closed at the crest,
    // each one would be a floating ribbon with the band behind it showing
    // through the gap.
    const last = points[points.length - 1];
    d += ` L${last[0].toFixed(1)},${bottomY} L${points[0][0].toFixed(1)},${bottomY} Z`;
    return d;
  }

  // The same crest, but with a foliage edge instead of a smooth one. Used
  // where the band *is* the canopy rather than the ground the canopy
  // stands on: a jungle's hills have no visible surface, so drawing a
  // separate canopy silhouette over a smooth band was paying twice for
  // one edge — and the two tones ended up so close that the silhouette
  // was invisible anyway. This costs nothing: it is the same one path per
  // band, with its top edge drawn as arcs.
  // Vegetation stands higher at the sides of the frame than in the middle,
  // so the scene is looked at through an arch of it rather than over a
  // level hedge. It is what the reference does and it is most of why that
  // image feels like being inside a jungle instead of looking at one: the
  // eye is caged. Zero at the centre of the frame, full at both edges, and
  // stronger on the nearer bands, which is what turns a flat bow into
  // depth.
  const ARCH_FALLOFF = 2.6;

  function archLift(x, amount) {
    // Raised to a power, so the lift is concentrated in the outer sixth of
    // the frame instead of bowing the whole width. A plain sine bow was
    // the first attempt and it did nothing visible: it lifted the near
    // bands only as far as the middle bands already sat, so the silhouette
    // against the sky never changed. Confined to the edges, the same
    // amount of lift can be several times larger — which is what puts a
    // wall of vegetation up each side of the frame rather than a gentle
    // curve under everything.
    return amount * Math.pow(1 - Math.sin(Math.PI * clamp01(x / VIEW_W)), ARCH_FALLOFF);
  }

  function bumpyCrestPath(points, bottomY, size, rng, arch) {
    const yAt = (x) => crestYAt(points, x) - archLift(x, arch);
    const x0 = -size * 3;
    const x1 = VIEW_W + size * 3;
    return `M${x0.toFixed(1)},${yAt(x0).toFixed(1)}` +
      leafRun(x0, x1, yAt, size, rng, 1) +
      `L${x1.toFixed(1)},${bottomY} L${x0.toFixed(1)},${bottomY} Z`;
  }

  function crestYAt(points, x) {
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      if (x >= a[0] && x <= b[0]) {
        const t = (x - a[0]) / (b[0] - a[0] || 1);
        return a[1] + (b[1] - a[1]) * t;
      }
    }
    return points[points.length - 1][1];
  }

  // The wedge of shadow that makes a band read as a lit surface rather
  // than a flat stripe of colour. One soft diagonal in a slightly darker
  // tone of the band's own fill, clipped to the band — the single cheapest
  // thing that separates flat-vector illustration from paper cutouts.
  function shadeWedge(points, bottomY, rng) {
    const x0 = VIEW_W * (0.1 + rng() * 0.3);
    const x1 = VIEW_W * (0.7 + rng() * 0.4);
    const poly = [[x0, crestYAt(points, x0)]];
    const steps = 6;
    for (let i = 1; i <= steps; i++) {
      const x = x0 + ((x1 - x0) * i) / steps;
      poly.push([x, crestYAt(points, x)]);
    }
    poly.push([x1 + VIEW_W * 0.5, bottomY], [x0 - VIEW_W * 0.15, bottomY]);
    return pts(poly);
  }

  // ------------------------------------------------------------ snow caps

  // Snow on the two distant planes is a set of patches that each switch on
  // at their own depth of accumulation, so the white arrives as scattered
  // spots that spread and join rather than as one sheet fading up. Each
  // carries its threshold as `data-t`; the module walks them when the
  // accumulation bucket moves and gives each its own progress past its own
  // threshold.
  // `rows` is what stops a deep snowfall reading as white piping along
  // each crest with untouched green underneath it: the first row caps the
  // ridge, the ones below it work down the slope and need more
  // accumulation before they show at all.
  function snowPatches(count, atX, rng, sizeX, sizeY, rows, rowGap) {
    const g = svgEl('g', { class: 'landscape-snow-patches' });
    const rowCount = rows || 1;
    for (let r = 0; r < rowCount; r++) {
      for (let i = 0; i < count; i++) {
        const x = ((i + 0.5) / count + (rng() - 0.5) * 0.6 / count) * VIEW_W;
        const y = atX(x) + r * (rowGap || 0) * (0.8 + rng() * 0.4);
        const rx = sizeX * (0.6 + rng() * 0.8);
        const ry = sizeY * (0.6 + rng() * 0.8);
        const patch = svgEl('ellipse', {
          class: 'landscape-snow-patch',
          cx: x.toFixed(1),
          cy: y.toFixed(1),
          rx: rx.toFixed(1),
          ry: ry.toFixed(1)
        });
        // Spread across the range rather than rolled independently, so
        // they don't all land at one depth and appear together.
        patch.dataset.t = Math.min(
          0.95,
          r * (0.55 / rowCount) + (i / Math.max(1, count - 1)) * 0.45 + rng() * 0.12
        ).toFixed(3);
        patch.style.transformOrigin = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
        g.appendChild(patch);
      }
    }
    return g;
  }

  // ---------------------------------------------------------- the far plane

  // Mountains, carried over from MountainsUI with its geometry intact —
  // angular ridgelines, the furthest range tallest, each range taking its
  // own place in the shared stacking order so the clouds interleave with
  // them. The class name, `style.top`, `dataset.sceneDepth` and the inline
  // z-index are all part of that module's contract with the dev overlay
  // (devOverlay.js reads the ranges back off the DOM rather than carrying
  // its own copy of these numbers), so they are kept exactly as they were.
  const RANGE_COUNT = 4;
  // Where the nearest range's base sits. It used to be 88%, because the
  // ground was a 10vmin strip along the very bottom and there was nothing
  // between it and the sky. There is now a middle ground starting at the
  // vanishing line, so a range based any lower than that is drawn
  // entirely behind the first hill and three of the four disappeared.
  // All four now stand in the narrow band just below the vanishing line.
  const GROUND_PCT = 62;
  const BASE_CURVE = 0.8;
  const PEAK_FAR_PCT = 24;
  const PEAK_NEAR_PCT = 7;
  const PEAKS = [2, 3, 4, 5];
  // Towers come in greater numbers than folded summits do, and the count
  // runs the same way: fewer and taller in the distance.
  const KARST_TOWERS = [3, 4, 6, 7];
  const FACET_LIFT = 0.16;
  const RANGE_DEPTH_FAR = 0.88;
  const RANGE_DEPTH_NEAR = 0.45;
  const RANGE_VIEW_W = 1000;
  const RIDGE_UNITS = 100;

  function rangeShapes(peaks, viewH, rng) {
    const bounds = [0];
    for (let i = 1; i < peaks; i++) {
      bounds.push((i / peaks + (rng() - 0.5) * 0.55 / peaks) * RANGE_VIEW_W);
    }
    bounds.push(RANGE_VIEW_W);

    const outline = [[0, RIDGE_UNITS * 0.74]];
    const facets = [];
    const summits = [];

    for (let i = 0; i < peaks; i++) {
      const x0 = bounds[i];
      const x1 = bounds[i + 1];
      const span = x1 - x0;
      const summitX = x0 + span * (0.3 + rng() * 0.4);
      const summitY = RIDGE_UNITS * (0.02 + rng() * 0.2);
      const leftKink = [x0 + span * 0.16, RIDGE_UNITS * (0.52 + rng() * 0.22)];
      const rightKink = [x1 - span * 0.14, RIDGE_UNITS * (0.48 + rng() * 0.26)];

      outline.push(leftKink, [summitX, summitY], rightKink);
      facets.push([[summitX, summitY], rightKink, [summitX + span * 0.06, viewH]]);
      summits.push([summitX, summitY]);
    }

    outline.push([RANGE_VIEW_W, RIDGE_UNITS * 0.76]);
    const silhouette = outline.concat([[RANGE_VIEW_W, viewH], [0, viewH]]);
    return { silhouette: pts(silhouette), facets: facets.map(pts), summits, ridge: outline };
  }

  function ridgeYAt(ridge, x) {
    for (let i = 0; i < ridge.length - 1; i++) {
      const a = ridge[i];
      const b = ridge[i + 1];
      if (x >= a[0] && x <= b[0]) {
        const t = (x - a[0]) / (b[0] - a[0] || 1);
        return a[1] + (b[1] - a[1]) * t;
      }
    }
    return ridge[ridge.length - 1][1];
  }

  // Karst: the jungle's landform, and a different mountain rather than the
  // same one with the numbers moved. A folded range is a continuous ridge
  // with summits along it, which is what rangeShapes draws and why every
  // peak there fills its whole span. Limestone karst is the opposite — a
  // flat floor with isolated towers standing out of it, each one near
  // vertical, with sky between them down to the base. Narrowing the peaks
  // in rangeShapes would give thin folded mountains, not towers, because
  // the ridge between them would still be halfway up the sky.
  //
  // So: a low floor, a handful of towers on it, each rising from its own
  // footprint over a fraction of the span it is allotted. The kinks sit
  // high on the flanks rather than halfway down, which is what makes the
  // profile concave — a karst tower flares at the base and goes vertical
  // near the top.
  const KARST_FLOOR = 0.94; // of RIDGE_UNITS: where the ground between towers runs
  const KARST_WIDTH = 0.44; // fraction of its span a tower's footprint occupies

  function karstShapes(towers, viewH, rng) {
    const floorY = RIDGE_UNITS * KARST_FLOOR;
    const bounds = [0];
    for (let i = 1; i < towers; i++) {
      bounds.push((i / towers + (rng() - 0.5) * 0.5 / towers) * RANGE_VIEW_W);
    }
    bounds.push(RANGE_VIEW_W);

    const outline = [[0, floorY]];
    const facets = [];
    const ridge = [[0, floorY]];

    for (let i = 0; i < towers; i++) {
      const x0 = bounds[i];
      const x1 = bounds[i + 1];
      const span = x1 - x0;
      const summitX = x0 + span * (0.3 + rng() * 0.4);
      const summitY = RIDGE_UNITS * (0.01 + rng() * 0.26);
      const half = (span * KARST_WIDTH * (0.7 + rng() * 0.6)) / 2;
      const footL = Math.max(x0, summitX - half);
      const footR = Math.min(x1, summitX + half);
      const rise = floorY - summitY;

      // Two kinks per flank, and where they sit is the whole shape. A
      // tower's profile is concave: a wide shallow skirt at the bottom
      // that turns over into a near-vertical face near the top. One kink
      // landing near the straight line from foot to summit just gives a
      // triangle, which is what the first pass drew — the lower kink has
      // to sit well outside that line and the upper one well inside it.
      const flankL = (h, inset) => [footL + (summitX - footL) * inset, floorY - rise * h];
      const flankR = (h, inset) => [footR - (footR - summitX) * inset, floorY - rise * h];
      const jig = () => (rng() - 0.5) * 0.08;
      const profile = [
        [footL, floorY],
        flankL(0.30 + jig(), 0.10),
        flankL(0.84 + jig(), 0.90),
        [summitX, summitY],
        flankR(0.86 + jig(), 0.88),
        flankR(0.32 + jig(), 0.09),
        [footR, floorY]
      ];

      outline.push(...profile);
      ridge.push(...profile);
      // The lit face runs down the whole eastern flank to the floor,
      // following the same concave profile so it can't cut across it.
      facets.push([
        [summitX, summitY],
        flankR(0.86, 0.88),
        flankR(0.32, 0.09),
        [footR, floorY],
        [summitX + span * 0.02, viewH]
      ]);
    }

    outline.push([RANGE_VIEW_W, floorY]);
    ridge.push([RANGE_VIEW_W, floorY]);
    const silhouette = outline.concat([[RANGE_VIEW_W, viewH], [0, viewH]]);
    return { silhouette: pts(silhouette), facets: facets.map(pts), ridge };
  }

  // Snow on the mountains follows the skyline the whole way along it, in
  // rows working down from the crease, rather than sitting where the
  // summits happen to be. Placed by summit alone it came out as a handful
  // of white lozenges stuck on the faces: the eye reads a snowcap as an
  // edge that traces the ridge, and three blobs under a peak do not trace
  // anything.
  //
  // A patch's threshold combines its row (lower rows need more snow) with
  // how high its bit of skyline is (a saddle whitens long after the peak
  // beside it). That is what makes the line ragged at a light fall and
  // solid at a deep one.
  function rangeSnow(ridge, rng) {
    const g = svgEl('g', { class: 'landscape-snow-patches' });
    const samples = 30;
    const rows = 3;
    for (let i = 0; i < samples; i++) {
      const x = ((i + 0.5) / samples + (rng() - 0.5) * 0.7 / samples) * RANGE_VIEW_W;
      const ridgeY = ridgeYAt(ridge, x);
      // 0 at the highest summit, 1 down at the shoulders.
      const altitude = clamp01(ridgeY / (RIDGE_UNITS * 0.8));
      for (let j = 0; j < rows; j++) {
        // Sized to overlap heavily at full scale. Patches that only just
        // touch stay legible as individual ellipses however many of them
        // there are, and a ridge lined with white lozenges reads as
        // bubbles stuck to the rock rather than as snow.
        const y = ridgeY + 2 + j * (4 + rng() * 2);
        const patch = svgEl('ellipse', {
          class: 'landscape-snow-patch',
          cx: x.toFixed(1),
          cy: y.toFixed(1),
          rx: (24 + rng() * 10).toFixed(1),
          ry: (5.5 + rng() * 3).toFixed(1)
        });
        patch.dataset.t = Math.min(
          0.95,
          j * 0.26 + altitude * 0.4 + rng() * 0.1
        ).toFixed(3);
        patch.style.transformOrigin = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
        g.appendChild(patch);
      }
    }
    return g;
  }

  function buildFarPlane(pack, rng) {
    const parts = [];
    for (let i = 0; i < RANGE_COUNT; i++) {
      const t = RANGE_COUNT > 1 ? i / (RANGE_COUNT - 1) : 1; // 0 furthest, 1 nearest
      const baseP = VANISH_PCT + (GROUND_PCT - VANISH_PCT) * Math.pow(t, BASE_CURVE);
      // A pack may run its ranges taller or lower than the default. Karst
      // towers are the case that needs it: they are narrow, so at the
      // folded ranges' height they read as tent pegs rather than as the
      // thing the skyline is about.
      const farP = pack.far.peakFarPct ?? PEAK_FAR_PCT;
      const nearP = pack.far.peakNearPct ?? PEAK_NEAR_PCT;
      const peakP = farP + (nearP - farP) * t;
      const topP = baseP - peakP;
      const totalP = 100 - topP;
      const viewH = RIDGE_UNITS * (totalP / peakP);
      const sceneDepth = RANGE_DEPTH_FAR + (RANGE_DEPTH_NEAR - RANGE_DEPTH_FAR) * t;

      const range = document.createElement('div');
      range.className = 'mountain-range landscape-part';
      range.style.top = `${topP.toFixed(2)}%`;
      range.style.height = `${totalP.toFixed(2)}%`;
      range.style.zIndex = String(DEPTH.z(sceneDepth));
      range.dataset.depth = String(t);
      range.dataset.sceneDepth = sceneDepth.toFixed(3);

      const shapes = pack.far.karst
        ? karstShapes(KARST_TOWERS[i], viewH, rng)
        : rangeShapes(PEAKS[i], viewH, rng);
      const clipId = `landscape-range-clip-${i}-${Math.floor(rng() * 1e6)}`;
      const svg = svgEl('svg', {
        viewBox: `0 0 ${RANGE_VIEW_W} ${viewH.toFixed(1)}`,
        preserveAspectRatio: 'none'
      });
      svg.innerHTML =
        `<defs><clipPath id="${clipId}">` +
        `<polygon points="${shapes.silhouette}"/></clipPath></defs>` +
        `<polygon points="${shapes.silhouette}" fill="var(--range-fill)"/>` +
        `<g clip-path="url(#${clipId})" fill="var(--range-facet)">` +
        shapes.facets.map((f) => `<polygon points="${f}"/>`).join('') +
        '</g>';
      const snowGroup = rangeSnow(shapes.ridge, rng);
      snowGroup.setAttribute('clip-path', `url(#${clipId})`);
      svg.appendChild(snowGroup);
      range.appendChild(svg);
      parts.push(range);
    }
    return parts;
  }

  // -------------------------------------------------------- ground planes

  // One SVG per plane holding every band in it, furthest first. Bands are
  // siblings in one element rather than one element each because they do
  // not interleave with anything: unlike the mountains, the whole middle
  // ground is in front of every cloud and the whole foreground is in front
  // of the middle ground.
  function buildBandPlane(className, bands, backPct, frontPct, rng, onBand, bumpRadius, archBase) {
    const host = document.createElement('div');
    host.className = `landscape-plane ${className} landscape-part`;
    const svg = svgEl('svg', {
      viewBox: `0 0 ${VIEW_W} ${VIEW_H}`,
      preserveAspectRatio: 'none'
    });

    const crests = [];
    bands.forEach((band, i) => {
      const t = bands.length > 1 ? i / (bands.length - 1) : 0;
      const baseY = pctY(backPct + (frontPct - backPct) * t);
      const points = crestPoints(baseY, band.amp, band.bumps, rng, pctY(VANISH_PCT));
      crests.push(points);

      // One shape, used for both the fill and the clip, so anything drawn
      // on this band can never spill past the edge it is supposed to stop
      // at — including the arcs of a foliage edge.
      // The arch grows toward the front, so the sides close in as the
      // vegetation gets nearer.
      // Counted across both planes, not restarted on each. Restarting it
      // gave the foreground the weakest arch of anything on screen, which
      // is exactly backwards: the nearest vegetation is what closes in.
      const bandArch = bumpRadius ? (archBase || 0) + i * (archBase > 100 ? 160 : 40) : 0;
      // Everything that sits on this band reads its height through this,
      // not through crestYAt directly, or it will sit below the arched
      // edge at the sides of the frame and the lift will look like a gap.
      const crestAt = (x) => crestYAt(points, x) - archLift(x, bandArch);
      const bandD = bumpRadius
        ? bumpyCrestPath(points, VIEW_H, bumpRadius * (1 + i * 0.24), rng, bandArch)
        : crestPath(points, VIEW_H);

      const clipId = `landscape-band-clip-${className}-${i}-${Math.floor(rng() * 1e6)}`;
      const defs = svgEl('defs', {});
      const clip = svgEl('clipPath', { id: clipId });
      clip.appendChild(svgEl('path', { d: bandD }));
      defs.appendChild(clip);
      svg.appendChild(defs);

      svg.appendChild(svgEl('path', { d: bandD, fill: band.fill }));

      const shade = svgEl('polygon', {
        points: shadeWedge(points, VIEW_H, rng),
        fill: band.shade,
        'clip-path': `url(#${clipId})`
      });
      svg.appendChild(shade);

      // Anything a pack wants growing *on* this band goes in here, after
      // the band is painted and before the next one covers it. Only the
      // strip down to the next crest is ever visible, which is why the
      // depth is handed over rather than left to the caller to guess.
      if (onBand) {
        onBand(svg, crestAt, i, clipId, pctY((frontPct - backPct) / Math.max(1, bands.length - 1)), band);
      }

      // Snow settles along the crest, where it would actually lie:
      // many small patches straddling the crest line rather than a few
      // large ones lying in the middle of the slope. The first pass used
      // a dozen wide ellipses per band and they read as lily pads on a
      // pond. Small and overlapping, they scatter at a light fall and
      // close up into a white cap on the ridge at a deep one, which is
      // the whole point of giving each its own threshold.
      const snow = snowPatches(
        22 + i * 4,
        (x) => crestAt(x) + 3,
        rng,
        VIEW_W * 0.034,
        6,
        4,
        13
      );
      snow.setAttribute('clip-path', `url(#${clipId})`);
      svg.appendChild(snow);
    });

    host.appendChild(svg);
    return { host, svg, crests };
  }

  // Low scrub along the foreground crests: the "grass with a couple of
  // trees or some bushes" half of the near plane. Rounded clumps rather
  // than crowns, because a bush has no trunk to show and no shape worth
  // giving a species to.
  function buildBushes(svg, crests, rng) {
    const clumps = 5;
    for (let c = 0; c < clumps; c++) {
      const crest = crests[Math.floor(rng() * Math.max(1, crests.length - 1))];
      const cx = ((c + 0.5) / clumps + (rng() - 0.5) * 0.6 / clumps) * VIEW_W;
      const count = 2 + Math.floor(rng() * 3);
      const g = svgEl('g', { class: 'landscape-bush' });
      let minX = Infinity;
      let maxY = -Infinity;
      for (let i = 0; i < count; i++) {
        const x = cx + (i - (count - 1) / 2) * (13 + rng() * 9);
        const y = crestYAt(crest, x) + 6 + rng() * 10;
        const r = 9 + rng() * 7;
        g.appendChild(svgEl('ellipse', {
          cx: x.toFixed(1),
          cy: (y - r * 0.55).toFixed(1),
          rx: r.toFixed(1),
          ry: (r * 0.78).toFixed(1),
          fill: 'var(--bush)'
        }));
        minX = Math.min(minX, x);
        maxY = Math.max(maxY, y);
      }
      // Rooted at the clump's own base, so it leans rather than slides.
      g.style.transformOrigin = `${cx.toFixed(1)}px ${maxY.toFixed(1)}px`;
      g.style.setProperty('--sway-dur', `${(2.6 + rng() * 1.4).toFixed(2)}s`);
      g.style.animationDelay = `-${(rng() * 3).toFixed(2)}s`;
      svg.appendChild(g);
    }
  }

  // The jungle's foreground instead of bushes: big leaves standing up out
  // of the bottom edge, rooted below it so no stem is ever visible. What
  // reads as undergrowth at this distance is the overlap, so they are
  // planted in two rows at different depths rather than in a line.
  function buildUndergrowth(svg, rng) {
    const g = svgEl('g', { class: 'landscape-undergrowth' });
    for (let row = 0; row < 2; row++) {
      const count = 13 + row * 5;
      const baseY = VIEW_H + 24 - row * 40;
      for (let i = 0; i < count; i++) {
        const x = ((i + 0.5) / count + (rng() - 0.5) * 0.8 / count) * VIEW_W;
        const len = (row === 0 ? 190 : 135) * (0.7 + rng() * 0.6);
        // Fanned off vertical, so the row reads as a thicket rather than
        // as a comb.
        const angle = -90 + (rng() - 0.5) * 64;
        const leaf = svgEl('path', {
          d: frondPath(len, len * 0.3),
          fill: row === 0 ? 'var(--frond)' : 'var(--frond-back)',
          transform: `translate(${x.toFixed(1)}, ${baseY.toFixed(1)}) rotate(${angle.toFixed(1)})`
        });
        g.appendChild(leaf);
      }
    }
    svg.appendChild(g);
  }

  // Rocks, as the reference has them: angular dark wedges half-buried in
  // the near grass, in clusters rather than dotted evenly about.
  function buildRocks(svg, crests, pack, rng) {
    // On the second crest in, not the last one: the nearest crest sits at
    // the bottom of the frame, and anything standing on it lands below the
    // viewBox entirely.
    const points = crests[Math.max(0, crests.length - 2)];
    const clusters = 3;
    for (let c = 0; c < clusters; c++) {
      const cx = ((c + 0.5) / clusters + (rng() - 0.5) * 0.4 / clusters) * VIEW_W;
      const count = 2 + Math.floor(rng() * 2);
      for (let i = 0; i < count; i++) {
        const x = cx + (i - count / 2) * (26 + rng() * 22);
        const y = crestYAt(points, x) + 20 + rng() * 45;
        const w = 34 + rng() * 30;
        const h = w * (0.55 + rng() * 0.4);
        const poly = [
          [x - w, y],
          [x - w * 0.6, y - h * 0.7],
          [x - w * 0.1, y - h],
          [x + w * 0.5, y - h * 0.55],
          [x + w, y]
        ];
        svg.appendChild(svgEl('polygon', { points: pts(poly), fill: pack.rock }));
      }
    }
  }

  // ---------------------------------------------------------- vegetation

  // One recursive walk, shared by every tree of a species. `nodes` comes
  // back in parent-before-child order, which is what lets the SVG builder
  // nest the <g> chain in a single forward pass.
  function generateBranchData(species, depthLimit, rng) {
    const nodes = [];
    const anchors = [];
    let counter = 0;
    const maxDepth = Math.min(species.maxDepth, depthLimit);

    function recurse(x, y, angleDeg, length, depth, parentId) {
      const id = counter++;
      const wobble = (rng() - 0.5) * length * 0.25;
      const rad = (angleDeg * Math.PI) / 180;
      const endX = x + Math.sin(rad) * length;
      const endY = y - Math.cos(rad) * length;
      const midX = (x + endX) / 2 + wobble;
      const midY = (y + endY) / 2;
      nodes.push({ id, parentId, depth, x, y, endX, endY, midX, midY });

      const stopEarly = depth >= EARLY_STOP_DEPTH && rng() < EARLY_STOP_CHANCE;
      if (depth >= maxDepth || length < MIN_LENGTH || stopEarly) {
        anchors.push({ id: `a${id}`, x: endX, y: endY, depth, branchId: id });
        return;
      }

      const branchCount = species.childCounts[depth] ?? 2;
      // A conifer keeps one shoot going straight up and hangs the rest off
      // it as a whorl; a broadleaf just forks. See the SPECIES comment.
      const useLeader = species.leader && depth < (species.leaderDepth ?? 0);
      const sideCount = useLeader ? branchCount - 1 : branchCount;
      const spread = species.spreadBase + depth * species.spreadStep + rng() * 10;

      for (let i = 0; i < branchCount; i++) {
        let childAngle;
        let childLength;
        if (useLeader && i === 0) {
          childAngle = angleDeg + (rng() - 0.5) * 8;
          childLength = length * species.leaderRatio;
        } else {
          const sideIdx = useLeader ? i - 1 : i;
          const t = sideCount === 1 ? (sideIdx % 2 ? 0.5 : -0.5) : sideIdx / (sideCount - 1) - 0.5;
          childAngle = Math.max(
            -95,
            Math.min(95, angleDeg + t * spread + (rng() - 0.5) * 14)
          );
          childLength = length * (species.lengthRatio + rng() * species.lengthJitter);
        }
        recurse(endX, endY, childAngle, childLength, depth + 1, id);
      }
    }

    recurse(TRUNK_X, TRUNK_Y, 0, species.trunkLength, 0, null);
    return { nodes, anchors };
  }

  // Each generation's rotation goes on its own nested <g>, with the
  // transform-origin pinned to that branch's start point. Because the
  // children live inside their parent's <g>, a twig's sway compounds onto
  // its branch's, onto its limb's, onto the trunk's: the root-and-chain
  // behaviour falls out of plain SVG transform nesting with no inverse
  // kinematics math anywhere.
  function buildTreeSvg(nodes, species) {
    const svg = svgEl('svg', {
      class: 'tree-svg',
      viewBox: `0 0 ${VB_W} ${VB_H}`,
      preserveAspectRatio: 'none'
    });
    const gById = new Map();
    nodes.forEach((n) => {
      const g = svgEl('g', { class: 'tree-branch-group' });
      g.style.transformOrigin = `${n.x}px ${n.y}px`;
      g.style.setProperty('--depth-mult', String(SWAY_MULT[n.depth] ?? 0));
      g.style.setProperty('--sway-dur', `${(SWAY_DURATION[n.depth] ?? 2) - (n.id % 5) * 0.07}s`);
      g.style.animationDelay = `-${(n.id % 17) * 0.13}s`;

      const path = svgEl('path', {
        class: n.depth === 0 ? 'tree-trunk' : 'tree-branch',
        d: `M${n.x},${n.y} Q${n.midX},${n.midY} ${n.endX},${n.endY}`
      });
      path.style.strokeWidth = String(species.strokeWidth[n.depth] ?? 0.6);
      g.appendChild(path);

      const parentG = n.parentId == null ? svg : gById.get(n.parentId);
      parentG.appendChild(g);
      gById.set(n.id, g);
    });
    return svg;
  }

  // A handful of same-colour offset circles via box-shadow, so one div
  // reads as a lumpy cluster of foliage rather than a perfect blob —
  // cheap, and it matches the reference canopy's scalloped edge.
  //
  // Kept as data rather than baked straight into a string because autumn
  // takes them off one at a time: a cluster thins by dropping entries
  // from this list and rewriting the shadow from what is left, which is
  // what lets a blob shrink leaf by leaf instead of falling as one lump.
  function clusterDots(rng, taper) {
    const n = 3 + Math.floor(rng() * 3);
    const dots = [];
    for (let i = 0; i < n; i++) {
      // Scaled by the same taper the cluster's own radius is. Left at
      // fixed offsets these swamp it: the shadow copies, not the element,
      // are most of what a cluster looks like, so tapering the radius
      // alone changed nothing visible and a conifer's crown stayed as
      // wide at the tip as at the foot.
      dots.push({
        dx: (rng() - 0.5) * 5.2 * taper,
        dy: (rng() - 0.5) * 4.6 * taper,
        r: 0.5 * taper
      });
    }
    return dots;
  }

  function shadowFor(dots) {
    return dots
      .map((d) => `${d.dx.toFixed(2)}vh ${d.dy.toFixed(2)}vh 0 ${d.r.toFixed(2)}vh var(--leaf-color)`)
      .join(', ');
  }

  // One leaf, drawn along +x from the origin so a caller only has to
  // rotate it into place. Two cubics: out along the top edge to a
  // drooping tip, back along the underside. The tip lands below the axis
  // rather than on it, which is what gives the leaf its sag — drawn
  // straight it reads as a feather.
  function frondPath(len, width, droop) {
    const d = droop == null ? len * 0.26 : droop;
    return `M0,0 C${(len * 0.3).toFixed(1)},${(-width).toFixed(1)} ` +
      `${(len * 0.72).toFixed(1)},${(-width * 0.72).toFixed(1)} ${len.toFixed(1)},${d.toFixed(1)} ` +
      `C${(len * 0.68).toFixed(1)},${(width * 0.34 + d * 0.4).toFixed(1)} ` +
      `${(len * 0.3).toFixed(1)},${(width * 0.62).toFixed(1)} 0,0 Z`;
  }

  // A palm frond up close, where one smooth leaf shape reads as a green
  // blob and nothing else. What makes it legible as a frond is the
  // leaflets: a curved spine with a comb of narrow blades along both
  // sides, shortening toward the tip and raked back toward the base. That
  // is the one detail the eye needs, and it is cheap — a couple of dozen
  // small paths in a group.
  function pinnateFrond(len, width, rng) {
    const g = svgEl('g');
    const sag = len * 0.3;
    // The spine the leaflets hang off, and the shape they are measured
    // against. Quadratic, so a leaflet's position along it is easy to
    // evaluate at any t.
    const cx = len * 0.55;
    const cy = -width * 0.55;
    const at = (t) => [
      (1 - t) * (1 - t) * 0 + 2 * (1 - t) * t * cx + t * t * len,
      (1 - t) * (1 - t) * 0 + 2 * (1 - t) * t * cy + t * t * sag
    ];

    g.appendChild(svgEl('path', {
      d: `M0,0 Q${cx.toFixed(1)},${cy.toFixed(1)} ${len.toFixed(1)},${sag.toFixed(1)}`,
      stroke: 'currentColor',
      'stroke-width': (width * 0.1).toFixed(2),
      fill: 'none',
      'stroke-linecap': 'round'
    }));

    const pairs = 11;
    for (let i = 1; i <= pairs; i++) {
      const t = i / (pairs + 1);
      const [px, py] = at(t);
      // Longest around the middle of the spine and short at both ends,
      // which is the outline a frond actually has.
      const blade = width * (0.55 + Math.sin(t * Math.PI) * 0.95) * (0.85 + rng() * 0.3);
      // Raked back: the angle off the spine opens out toward the tip.
      const rake = 34 + t * 26;
      [-1, 1].forEach((sideSign) => {
        g.appendChild(svgEl('path', {
          d: frondPath(blade, blade * 0.2, blade * 0.16),
          transform: `translate(${px.toFixed(1)}, ${py.toFixed(1)}) rotate(${(sideSign * rake + t * 16).toFixed(1)})`
        }));
      });
    }
    return g;
  }

  function anchorPct(anchor) {
    return { leftPct: (anchor.x / VB_W) * 100, topPct: (anchor.y / VB_H) * 100 };
  }

  // The canopy and branch-snow layers hang at branch anchors but are HTML
  // overlays, not children of the branch groups, so they don't inherit a
  // twig's compounded rotation. Left alone they'd sit motionless while the
  // trunk whipped out from under them, so each gets one rotation of its
  // own about the foot of the trunk, as a single mass. It is deliberately
  // far smaller than the chain sums to: this pivots at the ground while
  // the branches each pivot at their own start, so a few degrees here
  // moves the canopy as far as tens of degrees does out at a twig.
  function setAnchorLayerSway(layer) {
    layer.style.transformOrigin = `${(TRUNK_X / VB_W) * 100}% ${(TRUNK_Y / VB_H) * 100}%`;
    layer.style.setProperty('--sway-dur', `${CANOPY_SWAY_DURATION}s`);
  }

  // Middle-ground trees and the forest line are drawn as crowns rather
  // than as branch chains. At that size a full chain is a few hundred
  // invisible nodes per tree, and the wind still has to be legible, so
  // each crown is one mass with one rotation about its own foot.
  function crownShape(species, scale, rng, stemUnits) {
    const g = svgEl('g', { class: 'landscape-crown' });
    if (species.crownShape === 'spire') {
      const h = 46 * scale;
      const w = 15 * scale;
      for (let i = 0; i < 3; i++) {
        const t = i / 3;
        const top = -h * (1 - t * 0.42);
        const half = w * (0.5 + t * 0.6);
        g.appendChild(svgEl('polygon', {
          points: pts([[0, top], [half, -h * (0.34 - t * 0.3)], [-half, -h * (0.34 - t * 0.3)]]),
          fill: 'var(--foliage)'
        }));
      }
      g.appendChild(svgEl('rect', {
        x: (-1.3 * scale).toFixed(1),
        y: (-6 * scale).toFixed(1),
        width: (2.6 * scale).toFixed(1),
        height: (6 * scale).toFixed(1),
        fill: 'var(--foliage-trunk)'
      }));
    } else if (species.crownShape === 'palm') {
      // The crown has to be wide against the stem, not proportional to a
      // real palm's. At 40% of the stem's height the fronds read as a
      // knob on a stick from any distance at all, and eighteen of those
      // in a canopy are eighteen sticks.
      // Tall, because an emergent has to clear the band drawn in front of
      // it as well as its own. Its foot is planted well below its own
      // crest so the canopy buries it, and the band in front then covers
      // roughly another crest's worth on top of that — at 46 units of
      // stem the crown was being swallowed along with the trunk on every
      // band but the nearest.
      // Trunk length and crown size are separate knobs, because on a palm
      // they are unrelated: an emergent is a long bare stem with a modest
      // crown on the end of it. Tied together, making the crown reach high
      // enough to clear the foreground also made it enormous, and the
      // palms came out as giant leaves floating over the canopy.
      const h = stemUnits || 46 * scale;
      const frondLen = 30 * scale;
      // The stem leans, and the whorl sits on top of it rather than at the
      // origin, so a stand of palms doesn't read as a row of identical
      // uprights.
      const lean = (rng() - 0.5) * 12 * scale;
      g.appendChild(svgEl('path', {
        d: `M0,0 Q${(lean * 0.4).toFixed(1)},${(-h * 0.55).toFixed(1)} ${lean.toFixed(1)},${(-h).toFixed(1)}`,
        stroke: 'var(--foliage-trunk)',
        'stroke-width': (2.2 * scale).toFixed(1),
        fill: 'none',
        'stroke-linecap': 'round'
      }));
      const crown = svgEl('g', { transform: `translate(${lean.toFixed(1)}, ${(-h).toFixed(1)})` });
      const count = 6 + Math.floor(rng() * 3);
      for (let i = 0; i < count; i++) {
        // The fan runs past horizontal at both ends, so the outer fronds
        // hang below the crown instead of standing up with the rest. An
        // upward-only fan is a burst of spikes, which reads as a grass
        // tuft or a sea urchin at any size — the droop is what makes the
        // silhouette a palm.
        const angle = -200 + (i / (count - 1)) * 220 + (rng() - 0.5) * 14;
        crown.appendChild(svgEl('path', {
          d: frondPath(frondLen * (0.78 + rng() * 0.44), 9 * scale, frondLen * 0.42),
          fill: 'var(--foliage)',
          transform: `rotate(${angle.toFixed(1)})`
        }));
      }
      g.appendChild(crown);
    } else {
      const r = 13 * scale;
      [[0, -r * 1.5, r], [-r * 0.72, -r * 0.95, r * 0.78], [r * 0.7, -r * 1.05, r * 0.8]]
        .forEach(([cx, cy, rr]) => {
          g.appendChild(svgEl('circle', {
            cx: cx.toFixed(1),
            cy: cy.toFixed(1),
            r: rr.toFixed(1),
            fill: 'var(--foliage)'
          }));
        });
      g.appendChild(svgEl('rect', {
        x: (-1.6 * scale).toFixed(1),
        y: (-r * 0.7).toFixed(1),
        width: (3.2 * scale).toFixed(1),
        height: (r * 0.7).toFixed(1),
        fill: 'var(--foliage-trunk)'
      }));
    }
    g.style.setProperty('--sway-dur', `${(3.4 + rng() * 1.6).toFixed(2)}s`);
    g.style.animationDelay = `-${(rng() * 4).toFixed(2)}s`;
    return g;
  }

  // The crown is placed by an outer <g transform="translate(...)"> and
  // rotates inside it, rather than carrying both on one element. An SVG
  // `transform` presentation attribute is overwritten wholesale by a CSS
  // `transform` property, so a group that is animated cannot also be the
  // group that is positioned: the animation's first frame would snap it
  // back to the origin. The inner group pivots on its own fill box's
  // bottom centre, which is where the trunk meets the ground.
  function placeCrown(species, x, y, scale, mult, rng, stemUnits) {
    const holder = svgEl('g', { transform: `translate(${x.toFixed(1)}, ${y.toFixed(1)})` });
    const crown = crownShape(species, scale, rng, stemUnits);
    crown.style.setProperty('--crown-mult', String(mult));
    holder.appendChild(crown);
    return holder;
  }

  // The forest along the back of the middle ground: a dense run of small
  // crowns on the furthest crest, close enough together that they read as
  // one wooded ridge rather than as a row of separate trees. It sways as
  // a single mass, at a fraction of the amplitude anything nearer gets —
  // a whole wood does not whip.
  function buildForestLine(svg, crest, pack, species, rng, count) {
    const g = svgEl('g', { class: 'landscape-forest' });
    for (let i = 0; i < count; i++) {
      const x = ((i + 0.5) / count + (rng() - 0.5) * 0.9 / count) * VIEW_W;
      // Sunk a little below the crest, so the trunks are buried and the
      // strip reads as a wood standing on the far side of the ridge
      // rather than as a row of separate trees balanced on top of it.
      const y = crestYAt(crest, x) + 6;
      const scale = 0.5 + rng() * 0.34;
      const holder = svgEl('g', { transform: `translate(${x.toFixed(1)}, ${y.toFixed(1)})` });
      holder.appendChild(crownShape(species, scale, rng));
      g.appendChild(holder);
    }
    svg.appendChild(g);
  }

  // A jungle has no forest *line*. The canopy is the middle ground and
  // the foreground both: an unbroken mottled sea covering every band from
  // the vanishing line down to the leaves in front of the lens.
  //
  // It is drawn as arc chains, not as crowns. The first version scattered
  // one <circle> per tree and needed 2,215 of them across the seven bands
  // before the canopy stopped reading as shrubs dotted on a lawn. That
  // holds 100fps on a desktop and is the wrong shape of cost for a tablet,
  // where the whole layer has to re-rasterise on every frame the wind
  // skews it.
  //
  // What a row of overlapping circles actually produces is one specific
  // top edge: a chain of upward bulges meeting at cusps. That edge can be
  // drawn directly, as a path of `A` arc commands with jittered radii, and
  // it is almost all of what you can see — the next band forward covers
  // the rest of each band, so the hundreds of crown interiors underneath
  // were being painted over. Nine paths a band give the same read as three
  // hundred circles.
  //
  // Colour comes from the band the canopy grows on, in three tones. One
  // scene-wide foliage colour cannot serve bands running from hazy mint at
  // the vanishing line to near-black green at the bottom of the frame: at
  // the back it glared and on the near plane it was within a few percent
  // of the band under it and vanished. Three tones because a canopy of one
  // green reads as a texture swatch, where a real one is mottled — some of
  // it catching the light, some in the shade of what is beside it.
  //
  // The cost of tying colour to the band is that a jungle canopy no longer
  // turns with the season. That is the right answer anyway: it is
  // evergreen.

  // One chain of arcs from fromX to toX, following whatever line `yAt`
  // returns. Left to right with sweep-flag 1 puts every arc above its
  // chord; right to left with the same flag puts it below — which is how
  // one function gives a blob both a lumpy top and a lumpy underside.
  //
  // Radius and step are rolled per arc and the step is kept under 2r, so
  // neighbouring arcs meet at a cusp the way two overlapping circles do.
  // Equal steps give a scalloped border; unequal ones give foliage.
  function bumpRun(fromX, toX, yAt, radius, rng, jitter) {
    const dir = toX > fromX ? 1 : -1;
    let x = fromX;
    let d = '';
    // The loop is bounded as well as conditioned: a rounding case that
    // stopped advancing would otherwise hang the display on mount.
    for (let guard = 0; guard < 500 && dir * (toX - x) > 0.5; guard++) {
      const r = radius * (0.55 + rng() * 0.95);
      let nx = x + dir * r * (0.8 + rng() * 0.9);
      if (dir * (nx - toX) > 0) nx = toX;
      const ny = yAt(nx) + (rng() - 0.5) * jitter;
      d += `A${r.toFixed(1)},${r.toFixed(1)} 0 0 1 ${nx.toFixed(1)},${ny.toFixed(1)}`;
      x = nx;
    }
    return d;
  }

  // The same idea as bumpRun, but the lobes are leaves rather than circle
  // tops: each one rises to a point instead of curving over. Two
  // quadratics per leaf, up one side and down the other, with the control
  // points pushed outward so the flanks are convex and the apex is a
  // cusp. A chain of circular arcs gives a row of dots, which is what a
  // jungle canopy is exactly not — from above it is all leaf tips, and
  // the tips are what the eye reads.
  //
  // Heights vary by a factor of six across the run, not by a few percent.
  // Even lobes read as a decorative border however leafy each one is; the
  // raggedness is the whole thing.
  function leafRun(fromX, toX, yAt, size, rng, lean) {
    const dir = toX > fromX ? 1 : -1;
    let x = fromX;
    let d = '';
    for (let guard = 0; guard < 600 && dir * (toX - x) > 0.5; guard++) {
      const w = size * (0.5 + rng() * 1.0);
      let nx = x + dir * w;
      if (dir * (nx - toX) > 0) nx = toX;
      const y0 = yAt(x);
      const y1 = yAt(nx);
      // Up is negative y for a top edge and positive for an underside,
      // which is what `lean` carries along with the sideways tilt.
      const h = size * (0.35 + rng() * 2.0) * lean;
      const midX = (x + nx) / 2 + (rng() - 0.5) * w * 0.5;
      const apexY = (y0 + y1) / 2 - h;
      d += `Q${(x + (midX - x) * 0.35).toFixed(1)},${(y0 - h * 0.62).toFixed(1)} ` +
        `${midX.toFixed(1)},${apexY.toFixed(1)}` +
        `Q${(nx - (nx - midX) * 0.35).toFixed(1)},${(y1 - h * 0.62).toFixed(1)} ` +
        `${nx.toFixed(1)},${y1.toFixed(1)}`;
      x = nx;
    }
    return d;
  }

  // A closed clump of vegetation: leaf tips over the top, a softer lumpy
  // underside, tapering to nothing at both ends. The taper is the part
  // that matters — run at a constant height the two edges are joined by a
  // vertical line at each end and the clump reads as a rectangle with a
  // textured top.
  function canopyClump(x0, x1, centreAt, halfHeight, size, rng) {
    const span = x1 - x0 || 1;
    const swell = (x) => halfHeight * Math.sin(Math.PI * clamp01((x - x0) / span));
    const yTop = (x) => centreAt(x) - swell(x);
    const yBot = (x) => centreAt(x) + swell(x);
    return `M${x0.toFixed(1)},${centreAt(x0).toFixed(1)}` +
      leafRun(x0, x1, yTop, size, rng, 1) +
      bumpRun(x1, x0, yBot, size * 0.7, rng, size * 0.3) +
      'Z';
  }

  function buildCanopy(svg, crestAt, index, clipId, visibleDepth, band, pack, species, rng) {
    // Only the furthest band is clipped, and the clipped one is the only
    // one that does not sway.
    //
    // Every band used to be both, and a clipped group that is also being
    // transformed is the one combination a browser cannot composite: the
    // clip has to be re-applied and the region re-painted on the main
    // thread every frame, over an area the size of the band. Seven of
    // those across a full-screen display is far more per-frame painting
    // than the compositor can keep up with, and what that looks like is
    // the whole surface tearing — including anything drawn above it, like
    // the clock. It does not show at a small window because the area is a
    // fraction of the size, and it does not happen in the temperate packs
    // even though they animate four hundred elements to the jungle's
    // thirty, because theirs are small and none of them is clipped.
    //
    // Only the furthest band has sky above it, so only that one has
    // anything to spill into. The rest have another band behind them,
    // where a leaf tip crossing the crest reads as vegetation poking up
    // rather than as a mistake, so they need no clip at all — and once
    // they are unclipped their sway is a plain compositor transform.
    const outer = index === 0
      ? svgEl('g', { 'clip-path': `url(#${clipId})` })
      : svgEl('g', {});
    const g = index === 0 ? outer : svgEl('g', { class: 'landscape-forest' });
    if (index !== 0) outer.appendChild(g);

    const rgb = hexRgb(band.fill);
    const depth = visibleDepth + 20;
    // Nearer bands get bigger leaves, which is the only perspective cue a
    // canopy has: it is the same plants all the way back.
    const size = 11 * (1 + index * 0.24);

    // The band's own edge is already the canopy's silhouette (see
    // bumpyCrestPath), so what is left here is the mass under it. You
    // cannot see the ground in a jungle — only the tops of the plants —
    // so this is not a scatter of highlights over a visible surface, it
    // is enough overlapping clumps that no band fill shows through
    // anywhere. Fourteen a band, in light and shade, at every size from a
    // tenth of the frame to a third of it.
    [[lighten(rgb, 0.17), 8, 0.0], [darken(rgb, 0.16), 6, 0.22]].forEach(
      ([fill, clumps, downBias]) => {
        for (let i = 0; i < clumps; i++) {
          const w = VIEW_W * (0.1 + rng() * 0.24);
          // Spread past both edges, so the run of clumps has no seam at
          // the sides of the frame.
          const x0 = (rng() * 1.3 - 0.15) * VIEW_W;
          // Kept far enough below the crest that an unclipped clump's
          // leaf tips only just cross it, rather than a whole clump
          // floating above the band it belongs to.
          const centre = Math.max(size * 1.2, depth * (downBias + rng() * 0.5));
          const centreAt = (x) => crestAt(x) + centre;
          const half = depth * (0.16 + rng() * 0.28);
          g.appendChild(svgEl('path', {
            fill,
            d: canopyClump(x0, x0 + w, centreAt, half, size * 0.8, rng)
          }));
        }
      }
    );

    svg.appendChild(outer);
  }

  // The emergents get a layer of their own, between the middle ground and
  // the foreground, and that placement is the whole point of them.
  //
  // They were first planted inside each band, so the band in front would
  // bury their feet — which is what stops a palm standing on a lawn, and
  // it worked. What it also did was bury most of the palm: the bands
  // overlap heavily, so everything drawn on band 1 sits behind bands 2, 3
  // and the entire near plane, and only the nearest two or three
  // emergents read at all. Taller stems and a colour of their own both
  // helped and neither fixed it, because the problem was the stacking
  // order rather than the drawing.
  //
  // Drawn here, an emergent is occluded by the near plane and by nothing
  // else. Its feet go *below* the near plane's own back edge, so they are
  // still buried — the near plane does the job all four middle bands were
  // doing — and everything above that is free. It can be as large as it
  // needs to be.
  const EMERGENT_FOOT_BACK_PCT = 80;
  const EMERGENT_FOOT_FRONT_PCT = 96;

  function buildEmergents(pack, species, rng) {
    const host = document.createElement('div');
    host.className = 'landscape-plane landscape-plane--emergent landscape-part';
    const svg = svgEl('svg', {
      viewBox: `0 0 ${VIEW_W} ${VIEW_H}`,
      preserveAspectRatio: 'none'
    });

    const count = pack.emergents;
    const hazeTo = hexRgb(pack.mid[0].fill);
    const own = hexRgb(pack.emergentFill);

    for (let i = 0; i < count; i++) {
      const x = ((i + 0.5) / count + (rng() - 0.5) * 1.3 / count) * VIEW_W;
      // Height and foot depth are rolled separately, and that is the
      // whole reason these read as individual palms. Derived from one
      // roll they moved in lockstep: a deeper foot came with a longer
      // stem and the two cancelled, so all nine crowns landed within two
      // percent of the same height and merged into a dark stripe along
      // the canopy. Real emergents vary enormously in height, and it is
      // the variation that makes them countable.
      const t = rng();
      const footDepth = rng();
      const footPct = EMERGENT_FOOT_BACK_PCT +
        (EMERGENT_FOOT_FRONT_PCT - EMERGENT_FOOT_BACK_PCT) * footDepth;
      // The crown is modest — nine to fourteen percent of the frame across
      // — and the stem is whatever it takes to lift it clear. The foot is
      // planted inside the foreground so it is buried, and the
      // foreground's own leaf tips reach to about 65% of the scene, so
      // that is a sixth to a third of the scene's height of trunk. A
      // deeper foot gets a longer stem, so every crown lands in the band
      // between 60% and 73% whatever its depth.
      const scale = 1.5 + t * 0.8;
      const stemPct = 15 + footDepth * 9 + rng() * 9;
      const palm = placeCrown(
        species, x, pctY(footPct), scale, CROWN_SWAY_MULT, rng, pctY(stemPct)
      );
      palm.style.setProperty('--foliage', mix(hazeTo, own, 0.45 + t * 0.5));
      palm.style.setProperty('--foliage-trunk', mix(hazeTo, darken(own, 0.5), 0.55 + t * 0.4));
      svg.appendChild(palm);
    }

    host.appendChild(svg);
    return host;
  }

  // The handful of trees standing on the middle-ground crests — the ones
  // that give the plane its scale. Bigger than the forest line, still
  // crowns rather than chains, and swaying visibly more.
  function buildMidTrees(svg, crests, pack, species, rng) {
    // In two or three stands rather than sprinkled evenly across the
    // plane. Trees on an even pitch read as a pattern laid over the
    // landscape; a copse on one ridge and a pair on another reads as
    // somewhere that grew.
    const stands = 3;
    const perStand = Math.max(1, Math.round(pack.midTrees / stands));
    for (let c = 0; c < stands; c++) {
      // Skipping the furthest crest: that one already carries the forest.
      const crest = crests[1 + Math.floor(rng() * (crests.length - 1))];
      const cx = ((c + 0.5) / stands + (rng() - 0.5) * 0.5 / stands) * VIEW_W;
      for (let i = 0; i < perStand; i++) {
        const x = cx + (i - (perStand - 1) / 2) * (22 + rng() * 16);
        const y = crestYAt(crest, x) + 4;
        const scale = 0.85 + rng() * 0.75;
        svg.appendChild(placeCrown(species, x, y, scale, CROWN_SWAY_MULT, rng));
      }
    }
  }

  // The fronds hanging into the top corners. They are the jungle's
  // framing, the way the two big trees are the temperate packs', and they
  // are what a palm contributes up close: one whorl of leaves and nothing
  // else, so there is no branch chain here at all.
  //
  // The cluster draws into a square viewBox with the default
  // preserveAspectRatio, not the stretched `none` the ground planes use.
  // A rotation inside a stretched viewBox is sheared by the stretch, and
  // a frond fanned to 40 degrees would come out at some other angle
  // entirely depending on the window's shape.
  const FROND_VIEW = 100;

  function buildFrondCluster(side, rng) {
    const root = document.createElement('div');
    root.className = `landscape-fronds landscape-fronds--${side} landscape-part`;

    const svg = svgEl('svg', { viewBox: `0 0 ${FROND_VIEW} ${FROND_VIEW}` });
    const count = 7;
    for (let i = 0; i < count; i++) {
      // Fanned down and inward from the corner, which is where the frame
      // wants weight and where a palm leaning over the camera would be.
      const angle = 6 + (i / (count - 1)) * 82 + (rng() - 0.5) * 12;
      const len = FROND_VIEW * (0.52 + rng() * 0.46);
      // Each frond pivots at the corner, inside a static <g> holding its
      // fanned-out angle: an SVG transform attribute and an animated CSS
      // transform cannot live on the same element.
      const holder = svgEl('g', { transform: `rotate(${angle.toFixed(1)})` });
      const hinge = svgEl('g', { class: 'landscape-frond' });
      hinge.style.setProperty('--sway-dur', `${(3.2 + rng() * 1.8).toFixed(2)}s`);
      hinge.style.animationDelay = `-${(rng() * 4).toFixed(2)}s`;
      // Every other frond in the lighter tone, so the cluster has depth
      // in it rather than being one silhouette.
      const frond = pinnateFrond(len, len * 0.13, rng);
      frond.setAttribute('fill', i % 3 === 1 ? 'var(--frond-back)' : 'var(--frond)');
      frond.setAttribute('color', i % 3 === 1 ? 'var(--frond-back)' : 'var(--frond)');
      hinge.appendChild(frond);
      holder.appendChild(hinge);
      svg.appendChild(holder);
    }
    root.appendChild(svg);
    return root;
  }

  // ------------------------------------------------------------- module

  const LandscapeUI = {
    id: 'landscape',
    root: null,
    pack: null,
    build: null,
    fading: null,
    lastThemeId: null,
    lastSeason: null,
    lastAutumnBucket: null,
    lastWindPct: null,
    lastSnowBucket: null,
    lastCoverBucket: null,

    mount(container) {
      this.root = document.createElement('div');
      this.root.id = 'landscape-layer';
      container.appendChild(this.root);
      this._applyWind(0.12);
      return this.root;
    },

    // Everything the stylesheet animates reads one of these three, never
    // windPct: --wind for the raw axis, --wind-sway for amplitudes,
    // --wind-rush for durations. Set once on the layer root, inherited by
    // every branch group, crown and leaf below it.
    _applyWind(windPct) {
      this.root.style.setProperty('--wind', String(windPct));
      this.root.style.setProperty('--wind-sway', window.WT.windGust(windPct).toFixed(3));
      this.root.style.setProperty('--wind-rush', window.WT.windRush(windPct).toFixed(3));
      this.root.style.setProperty('--sway-base', `${WIND_BASE_DEG}deg`);
      this.root.style.setProperty('--canopy-mult', String(CANOPY_SWAY_MULT));
    },

    // --------------------------------------------------- build a pack

    _buildPack(pack) {
      const species = SPECIES[pack.species];
      // The mass of canopy and the trees that stand out of it need not be
      // the same species. In the jungle they are not: the canopy is a
      // lumpy sea of round crowns and the emergents are palms.
      const canopySpecies = SPECIES[pack.canopySpecies || pack.species];
      const rng = makeRng(pack.id);
      const parts = [];

      buildFarPlane(pack, rng).forEach((p) => {
        this.root.appendChild(p);
        parts.push(p);
      });

      const mid = buildBandPlane(
        'landscape-plane--mid', pack.mid, VANISH_PCT, MID_FRONT_PCT, rng,
        pack.canopyEverywhere
          ? (svg, crest, i, clipId, depth, band) =>
            buildCanopy(svg, crest, i, clipId, depth, band, pack, species, rng)
          : null,
        pack.canopyEverywhere ? 11 : 0,
        pack.canopyEverywhere ? 30 : 0
      );
      if (!pack.canopyEverywhere) {
        buildForestLine(mid.svg, mid.crests[0], pack, canopySpecies, rng, pack.forestDensity);
        // The jungle's emergents are planted inside each band by
        // buildCanopy, so that the band in front buries their feet. Trees
        // added here are drawn over the finished plane and stand on it.
        buildMidTrees(mid.svg, mid.crests, pack, species, rng);
      }
      this.root.appendChild(mid.host);
      parts.push(mid.host);

      // Between the two ground planes: after the middle ground, so no
      // middle band can bury them, and before the foreground, so the
      // foreground still buries their feet.
      if (pack.emergents) {
        const emergents = buildEmergents(pack, species, rng);
        this.root.appendChild(emergents);
        parts.push(emergents);
      }

      // In the jungle the near plane carries canopy as well. There is no
      // grass anywhere in a rainforest: the green runs unbroken from the
      // vanishing line down to the leaves in front of the lens, and
      // leaving the foreground as bands of flat colour put a lawn under
      // the jungle.
      const near = buildBandPlane(
        'landscape-plane--near', pack.near, MID_FRONT_PCT, NEAR_FRONT_PCT, rng,
        pack.canopyEverywhere
          ? (svg, crest, i, clipId, depth, band) =>
            buildCanopy(svg, crest, i + pack.mid.length, clipId, depth, band, pack, species, rng)
          : null,
        pack.canopyEverywhere ? 11 * (1 + pack.mid.length * 0.24) : 0,
        pack.canopyEverywhere ? 240 : 0
      );
      if (pack.foreground === 'fronds') buildUndergrowth(near.svg, rng);
      else buildBushes(near.svg, near.crests, rng);
      buildRocks(near.svg, near.crests, pack, rng);
      this.root.appendChild(near.host);
      parts.push(near.host);

      // Two branch-chain trees standing in the scene, or two clusters of
      // fronds hanging into the top corners. `trees` stays an array either
      // way, so the season and snow passes below are no-ops in the jungle
      // rather than needing a branch of their own: a jungle sheds no
      // leaves and holds no branch snow.
      const trees = pack.foreground === 'fronds'
        ? []
        : ['left', 'right'].map((side) => this._buildBigTree(side, species, rng));
      trees.forEach((t) => {
        this.root.appendChild(t.root);
        parts.push(t.root);
      });
      if (pack.foreground === 'fronds') {
        ['left', 'right'].forEach((side) => {
          const cluster = buildFrondCluster(side, rng);
          this.root.appendChild(cluster);
          parts.push(cluster);
        });
      }

      // The foreground drift mounts last, so it paints over the feet of
      // the big trees and over any leaf litter already lying there — the
      // same order the old GroundSnowUI relied on.
      const drift = document.createElement('div');
      drift.className = 'landscape-drift landscape-part';
      this.root.appendChild(drift);
      parts.push(drift);

      return {
        pack,
        species,
        parts,
        trees,
        drift,
        snowPatches: parts.reduce(
          (all, p) => all.concat(Array.from(p.querySelectorAll('.landscape-snow-patch'))),
          []
        ),
        foliageHosts: [mid.host, near.host, this.root]
      };
    },

    _buildBigTree(side, species, rng) {
      const root = document.createElement('div');
      root.className = `landscape-tree landscape-tree--${side} landscape-part`;

      const litterLayer = document.createElement('div');
      litterLayer.className = 'tree-litter';
      root.appendChild(litterLayer);

      const data = generateBranchData(species, species.maxDepth, rng);
      root.appendChild(buildTreeSvg(data.nodes, species));
      root.style.setProperty('--bark', species.bark);

      const branchSnowLayer = document.createElement('div');
      branchSnowLayer.className = 'tree-branch-snow';
      setAnchorLayerSway(branchSnowLayer);
      const anchors = data.anchors.map((a) => ({ ...a }));
      anchors.forEach((a) => {
        const { leftPct, topPct } = anchorPct(a);
        const blob = document.createElement('div');
        blob.className = 'branch-snow';
        blob.style.left = `${leftPct}%`;
        blob.style.top = `${topPct}%`;
        branchSnowLayer.appendChild(blob);
        a.snowEl = blob;
      });
      root.appendChild(branchSnowLayer);

      const canopyLayer = document.createElement('div');
      canopyLayer.className = 'tree-canopy';
      setAnchorLayerSway(canopyLayer);
      root.appendChild(canopyLayer);

      return {
        side,
        root,
        species,
        rng,
        canopyLayer,
        litterLayer,
        branchSnowLayer,
        anchors,
        canopyLeaves: [],
        // Autumn bookkeeping. A "unit" is one sheddable leaf: every
        // box-shadow copy in a cluster, plus the cluster element itself
        // as the last one. `shedTarget` is set by the calendar,
        // `shedDone` by the animation, and the gap between them is the
        // whole of what the fall scheduler does.
        shedUnits: 0,
        shedDone: 0,
        shedTarget: 0,
        falling: 0,
        litter: [],
        fallTimer: null,
        season: null
      };
    },

    // A pack change crossfades rather than cutting. Each element fades on
    // its own opacity rather than the layer doing it as a group, because
    // a group opacity below 1 would create a stacking context and flatten
    // the mountain ranges into one slot — which is exactly the
    // interleaving with the clouds that sceneDepth exists to preserve.
    _swapPack(pack) {
      const outgoing = this.build;
      this.build = this._buildPack(pack);
      this.pack = pack;
      if (!outgoing) return;
      outgoing.trees.forEach((t) => this._clearFallTimer(t));
      outgoing.parts.forEach((p) => p.classList.add('is-fading'));
      if (this.fading) clearTimeout(this.fading);
      this.fading = setTimeout(() => {
        outgoing.parts.forEach((p) => p.remove());
        this.fading = null;
      }, 1400);
    },

    // ------------------------------------------------------ per-state

    _applyHaze(cover) {
      const pack = this.pack;
      const c = clamp01(cover);
      const far = [0, 1, 2].map((i) =>
        pack.far.farClearRgb[i] + (pack.far.farOvercastRgb[i] - pack.far.farClearRgb[i]) * c);
      this.build.parts
        .filter((p) => p.classList.contains('mountain-range'))
        .forEach((range) => {
          const t = Number(range.dataset.depth);
          const rgb = [0, 1, 2].map((i) => far[i] + (pack.far.nearRgb[i] - far[i]) * t);
          range.style.setProperty('--range-fill', mix(far, pack.far.nearRgb, t));
          range.style.setProperty('--range-facet', lighten(rgb, FACET_LIFT));
        });
    },

    // Snow on the two distant planes: each patch has its own threshold, so
    // white arrives as scattered spots that spread and join. The
    // foreground keeps the old drift and the old numbers.
    _applySnow(cm) {
      const build = this.build;
      const midRatio = clamp01(cm / MID_SNOW_FULL_CM);
      const farRatio = clamp01(cm / FAR_SNOW_FULL_CM);
      build.snowPatches.forEach((patch) => {
        const isFar = !!patch.closest('.mountain-range');
        const ratio = isFar ? farRatio : midRatio;
        const t = Number(patch.dataset.t) || 0;
        const p = t >= 1 ? 0 : clamp01((ratio - t) / (1 - t));
        patch.style.opacity = String(p);
        patch.style.transform = `scale(${(0.18 + 0.82 * p).toFixed(3)})`;
      });

      const heightVmin = Math.min(PILE_MAX_VMIN, Math.max(0, cm) * PILE_VMIN_PER_CM);
      build.drift.style.height = `${heightVmin}vmin`;

      const branchRatio = clamp01(cm / BRANCH_SNOW_FULL_CM);
      build.trees.forEach((tree) => {
        tree.anchors.forEach((a) => {
          a.snowEl.style.opacity = String(branchRatio);
          a.snowEl.style.transform = `translate(-50%, -50%) scale(${0.4 + 0.6 * branchRatio})`;
        });
      });

      this._applyFoliage();
    },

    _applySeason(season) {
      this.build.trees.forEach((tree) => this._onSeasonChange(tree, season));
      // Autumn's canopy is a gradient through the season rather than a
      // state, so a fresh canopy has to be told where in the season it
      // landed. Dropping the cache makes the next frame do that.
      this.lastAutumnBucket = null;
      this._applyFoliage();
    },

    // Autumn, per point in the season rather than per season change. The
    // calendar owns the two things that have to be true by the boundary:
    // every cluster has finished turning, and the whole canopy is gone.
    _applyAutumnProgress(progress) {
      this.build.trees.forEach((tree) => {
        if (tree.season !== 'Autumn' || !tree.species.deciduous) return;
        tree.shedTarget = Math.round(tree.shedUnits * shedFraction(progress));
        this._applyTurn(tree, progress);
        if (!tree.fallTimer && tree.shedDone < tree.shedUnits) this._scheduleNextFall(tree);
      });
    },

    // Each cluster crosses from the tree's summer green to its own autumn
    // colour over its own window, which is what leaves the tree yellow,
    // orange, red and still-green at once instead of turning as one mass.
    // Quantised first and written only on a change of step, so a
    // fast-forwarded clock doesn't restyle two hundred elements a frame.
    _applyTurn(tree, progress) {
      const green = hexRgb(tree.species.leaf.Summer);
      tree.canopyLeaves.forEach((leaf) => {
        if (leaf.gone) return;
        const step = Math.round(clamp01((progress - leaf.turnStart) / leaf.turnSpan) * TURN_STEPS);
        if (step === leaf.turnStep) return;
        leaf.turnStep = step;
        leaf.colour = mix(green, leaf.autumnRgb, step / TURN_STEPS);
        leaf.el.style.setProperty('--leaf-color', leaf.colour);
      });
    },

    // The middle-ground vegetation is far too small for individual leaves,
    // so it carries the season and the snow as one colour: the season's
    // crown tone, mixed toward white as the hills whiten. A wood left
    // summer-green on a snowed-over hillside reads as a mistake, and
    // giving the forest line its own snow patches at that size just makes
    // it noisy.
    _applyFoliage() {
      const build = this.build;
      if (!build) return;
      const species = build.species;
      const season = this.lastSeason || 'Summer';
      const base = species.crownColor[season] || species.crownColor.Summer;
      const cm = (this.lastSnowBucket ?? 0) / 5;
      const whiten = clamp01(cm / MID_SNOW_FULL_CM) * 0.55;
      build.foliageHosts.forEach((host) => {
        host.style.setProperty('--foliage', lighten(hexRgb(base), whiten));
        host.style.setProperty('--foliage-trunk', species.bark);
        // Bushes are nearer than the wood behind them, so they keep more
        // of their own colour: aerial perspective applies to the snow's
        // washing-out just as much as to the haze on the mountains.
        host.style.setProperty('--bush', lighten(hexRgb(base), whiten * 0.45));
        // The fronds nearest the camera are the darkest thing in the
        // scene, the way the corner leaves are in the reference. They
        // barely whiten: snow lying on a leaf held up over the lens is
        // not what a snowed-over jungle would look like.
        host.style.setProperty('--frond', lighten(hexRgb(darkenHex(base, 0.42)), whiten * 0.2));
        host.style.setProperty('--frond-back', lighten(hexRgb(darkenHex(base, 0.2)), whiten * 0.3));
      });
    },

    // ------------------------------------------- foreground tree season

    // Resolved from scratch on every change rather than assumed to arrive
    // one season at a time: the GM can jump the clock any number of days
    // in one message, so the canopy has to be correct for wherever it
    // landed and not for the path it took.
    _onSeasonChange(tree, season) {
      tree.season = season;
      this._clearFallTimer(tree);

      if (!tree.species.deciduous) {
        // Conifers and palms carry the same canopy all year: no turn, no
        // shed, just the season's own green.
        if (tree.canopyLeaves.length === 0) this._buildFullCanopy(tree, season);
        else {
          const colour = tree.species.leaf[season] || tree.species.leaf.Summer;
          tree.canopyLeaves.forEach((l) => {
            l.colour = colour;
            l.el.style.setProperty('--leaf-color', colour);
          });
        }
        return;
      }

      if (season === 'Spring' || season === 'Summer') {
        // New growth, and last autumn's litter has broken down over the
        // winter.
        this._clearLitter(tree);
        this._buildFullCanopy(tree, season);
      } else if (season === 'Autumn') {
        // Rebuilt green rather than recoloured in place: every cluster
        // needs a fresh turn clock and a full set of dots, and a canopy
        // left half-shed by a clock that bounced out of autumn and back
        // would start the season already thinned. How much of it comes
        // off from here is the calendar's call, not this handler's —
        // `_applyAutumnProgress` sets the target and starts the timer.
        this._buildFullCanopy(tree, 'Summer');
        tree.shedTarget = 0;
      } else if (season === 'Winter') {
        // Bare. Anything still attached goes straight to the ground with
        // no per-leaf animation — this is the path a clock jump takes when
        // it skips autumn's real-time fall schedule entirely. The litter
        // it dumps expires like any other, so this is a carpet that thins
        // out rather than one that lies there until spring.
        const left = Math.min(tree.shedUnits - tree.shedDone, LITTER_MAX);
        for (let i = 0; i < left; i++) this._addLitterLeaf(tree, tree.species.leaf.Autumn);
        tree.canopyLayer.innerHTML = '';
        tree.canopyLeaves = [];
        tree.shedUnits = 0;
        tree.shedDone = 0;
        tree.shedTarget = 0;
        tree.falling = 0;
      }
    },

    _buildFullCanopy(tree, season) {
      const species = tree.species;
      const palette = species.autumnPalette || [species.leaf.Autumn];
      const colour = species.leaf[season] || species.leaf.Summer;
      tree.canopyLayer.innerHTML = '';
      tree.canopyLeaves = [];
      tree.shedUnits = 0;
      tree.shedDone = 0;
      tree.shedTarget = 0;
      tree.anchors.forEach((anchor) => {
        for (let i = 0; i < species.leavesPerAnchor; i++) {
          const { leftPct, topPct } = anchorPct(anchor);
          const left = leftPct + (tree.rng() - 0.5) * 4;
          const top = topPct + (tree.rng() - 0.5) * 3.4;
          const el = document.createElement('div');
          el.className = 'leaf-cluster';
          el.style.left = `${left}%`;
          el.style.top = `${top}%`;
          el.style.setProperty('--leaf-color', colour);
          // 0 at the top of the tree, 1 at its foot.
          const heightT = clamp01(anchor.y / VB_H);
          const taper = species.coneTaper ? 0.18 + 1.05 * heightT : 1;
          const scale = 0.8 + tree.rng() * 0.5;
          el.style.setProperty('--leaf-r', `${(species.leafRadiusVh * taper).toFixed(2)}vh`);
          el.style.setProperty('--leaf-aspect', String(species.leafAspect));
          el.style.setProperty('--leaf-scale', scale.toFixed(2));
          const dots = clusterDots(tree.rng, taper);
          el.style.boxShadow = shadowFor(dots);
          el.style.animationDelay = `-${(tree.rng() * 2.6).toFixed(2)}s`;
          tree.canopyLayer.appendChild(el);
          tree.canopyLeaves.push({
            el,
            anchor,
            left,
            top,
            dots,
            scale,
            // Its own dots plus itself: the element is the last leaf the
            // cluster shrinks down to, and detaching it is the last shed.
            units: dots.length + 1,
            // Rolled once, from the tree's seeded rng, and kept for the
            // whole season so a cluster's colour and its timing are
            // stable rather than re-randomised on every frame.
            turnStart: tree.rng() * TURN_START_MAX,
            turnSpan: TURN_SPAN_MIN + tree.rng() * TURN_SPAN_RANGE,
            autumnRgb: hexRgb(palette[Math.floor(tree.rng() * palette.length)]),
            turnStep: -1,
            colour,
            gone: false
          });
          tree.shedUnits += dots.length + 1;
        }
      });
    },

    _clearFallTimer(tree) {
      if (tree.fallTimer) clearTimeout(tree.fallTimer);
      tree.fallTimer = null;
    },

    // Autumn runs on two clocks, and keeping them separate is the whole
    // design. *How much* of the canopy is gone belongs to the game
    // calendar: `_applyAutumnProgress` derives `shedTarget` from the date,
    // so a slow autumn sheds slowly and the tree is bare exactly when
    // winter arrives, whatever the clock speed did in between. *How often
    // a leaf is seen to come off* is real time (setTimeout), the same
    // convention WeatherFxUI's lightning flash uses, because that part is
    // ambient rather than simulated. This timer never decides how many
    // leaves fall; it only ever takes off a leaf the calendar already
    // owes, and idles when it owes none.
    _scheduleNextFall(tree) {
      this._clearFallTimer(tree);
      const windPct = this.lastWindPct ?? 0.12;
      const minMs = 260 - windPct * 160;
      const maxMs = 1100 - windPct * 700;
      const delay = minMs + Math.random() * Math.max(120, maxMs - minMs);
      tree.fallTimer = setTimeout(() => this._tickFall(tree), delay);
    },

    _tickFall(tree) {
      tree.fallTimer = null;
      if (tree.season !== 'Autumn') return;

      const deficit = tree.shedTarget - tree.shedDone;
      if (deficit > SHED_BURST_MAX) {
        // A clock jump, or a display that opened halfway through autumn.
        // Take the backlog off without animating it and keep only the
        // tail for the eye — the same trade the winter handler makes, for
        // the same reason: at that speed nobody can follow one leaf.
        for (let i = 0; i < deficit - SHED_BURST_MAX; i++) this._shedOne(tree, false);
      }
      const animated = Math.min(Math.max(0, tree.shedTarget - tree.shedDone), SHED_PER_TICK);
      for (let i = 0; i < animated; i++) this._shedOne(tree, true);

      if (tree.shedDone < tree.shedUnits) this._scheduleNextFall(tree);
    },

    // Three candidates, most autumn-coloured wins. Cheap, and it stops a
    // still-green cluster shedding while an orange one beside it hangs
    // on, which is the thing that would read as random rather than as a
    // season turning.
    _pickSheddable(tree) {
      let best = null;
      for (let i = 0; i < 3; i++) {
        const c = tree.canopyLeaves[Math.floor(Math.random() * tree.canopyLeaves.length)];
        if (!c || c.gone) continue;
        if (!best || c.turnStep > best.turnStep) best = c;
      }
      return best || tree.canopyLeaves.find((c) => !c.gone) || null;
    },

    // One unit off one cluster. A cluster's units are its box-shadow
    // copies plus the element itself, so the same call both thins a blob
    // and, on its last unit, detaches what is left of it: the single leaf
    // the cluster has spent the season shrinking down to.
    _shedOne(tree, animate) {
      const leaf = this._pickSheddable(tree);
      if (!leaf) return;
      tree.shedDone++;

      let ox = 0;
      let oy = 0;
      if (leaf.dots.length > 0) {
        const dot = leaf.dots.splice(Math.floor(Math.random() * leaf.dots.length), 1)[0];
        ox = dot.dx;
        oy = dot.dy;
        leaf.el.style.boxShadow = shadowFor(leaf.dots);
        // The blob also draws in on itself as it empties. Dropping shadow
        // copies alone thins the edge but leaves the middle as wide as it
        // started, and the brief for this was that it has to read as
        // thinning from across the room, not only up close.
        const remaining = leaf.dots.length + 1;
        leaf.el.style.setProperty(
          '--leaf-scale',
          (leaf.scale * Math.pow(remaining / leaf.units, 0.45)).toFixed(3)
        );
      } else {
        leaf.gone = true;
        leaf.el.remove();
      }

      if (animate) this._spawnFallingLeaf(tree, leaf, ox, oy);
      else if (Math.random() < 0.25) this._addLitterLeaf(tree, leaf.colour);
    },

    // What detaches is leaf-sized, not blob-sized. A cluster is a mass of
    // foliage and what comes off it is one leaf out of that mass —
    // animating the cluster element itself is exactly what made the old
    // version read as a lump dropping off the tree. It also dries on the
    // way down, from the colour it was hanging at to a browner one, which
    // costs two custom properties and a keyframe and no per-frame JS.
    _spawnFallingLeaf(tree, leaf, ox, oy) {
      if (tree.falling >= FALL_MAX_CONCURRENT) return;
      tree.falling++;

      const windPct = this.lastWindPct ?? 0.12;
      const dry = darken(leaf.autumnRgb, 0.34);
      const sideways = (4 + Math.random() * 10) * (0.4 + windPct) * (Math.random() < 0.5 ? -1 : 1);
      const offScreen = windPct > 0.65 && Math.random() < 0.6;
      const travel = offScreen ? 70 : 45 + Math.random() * 10;

      const el = document.createElement('div');
      el.className = 'falling-leaf';
      el.style.left = `calc(${leaf.left.toFixed(2)}% + ${ox.toFixed(2)}vh)`;
      el.style.top = `calc(${leaf.top.toFixed(2)}% + ${oy.toFixed(2)}vh)`;
      el.style.setProperty('--fall-from', leaf.colour);
      el.style.setProperty('--fall-to', dry);
      el.style.setProperty('--fall-x', `${(sideways * (offScreen ? 3 : 1)).toFixed(2)}vh`);
      el.style.setProperty('--fall-y', `${travel.toFixed(1)}vh`);
      el.style.setProperty('--fall-rot', `${Math.round(180 + Math.random() * 260)}deg`);
      el.style.animationDuration = `${(1.6 + Math.random() * 1.1 - windPct * 0.4).toFixed(2)}s`;
      tree.canopyLayer.appendChild(el);

      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        el.remove();
        tree.falling = Math.max(0, tree.falling - 1);
        if (!offScreen) this._addLitterLeaf(tree, dry);
      };
      el.addEventListener('animationend', done, { once: true });
      // Belt and braces, in case animationend never fires: the layer torn
      // out by a season change mid-flight, or a browser quirk.
      setTimeout(done, 3400);
    },

    // Litter carpets the ground but does not accumulate for the rest of
    // the year: each leaf breaks down on its own animation and takes
    // itself off the DOM, and the layer is capped on top of that so a
    // long autumn never leaves the tablet holding a thousand divs.
    _addLitterLeaf(tree, colour) {
      const el = document.createElement('div');
      el.className = 'litter-leaf';
      el.style.left = `${(Math.random() * 100).toFixed(1)}%`;
      el.style.setProperty('--leaf-color', colour || tree.species.leaf.Autumn);
      el.style.transform = `rotate(${Math.floor(Math.random() * 360)}deg)`;
      el.addEventListener('animationend', () => {
        el.remove();
        const i = tree.litter.indexOf(el);
        if (i >= 0) tree.litter.splice(i, 1);
      }, { once: true });
      tree.litterLayer.appendChild(el);
      tree.litter.push(el);
      while (tree.litter.length > LITTER_MAX) tree.litter.shift().remove();
    },

    _clearLitter(tree) {
      tree.litterLayer.innerHTML = '';
      tree.litter = [];
    },

    // ------------------------------------------------------- per frame

    renderDisplay(state) {
      const world = state.world || {};
      const env = world.environment || {};
      const weather = env.weather || {};
      const themeId = world.presentation && world.presentation.theme
        ? world.presentation.theme.activeThemeId
        : null;

      const pack = packFor(themeId);
      if (!this.build || pack.id !== this.lastThemeId) {
        this.lastThemeId = pack.id;
        this._swapPack(pack);
        // Everything derived has to be reapplied to the new build, so the
        // caches are dropped rather than compared against.
        this.lastSeason = null;
        this.lastAutumnBucket = null;
        this.lastSnowBucket = null;
        this.lastCoverBucket = null;
      }

      const windPct = weather.windPct ?? 0.12;
      if (windPct !== this.lastWindPct) {
        this.lastWindPct = windPct;
        this._applyWind(windPct);
      }

      const season = env.season ? env.season.season : null;
      if (season && season !== this.lastSeason) {
        this.lastSeason = season;
        this._applySeason(season);
      }

      // The season name alone can't drive autumn: the canopy has to know
      // how far through it the clock is to be bare exactly at winter, and
      // the server broadcasts only the name. Derived here from the same
      // gameTime the sun and moon are placed from, and bucketed like the
      // snow and the haze below so a running clock doesn't rewrite the
      // whole canopy sixty times a second.
      const gameTime = env.time ? env.time.gameTime : null;
      const autumnBucket = gameTime == null
        ? null
        : (() => {
            const p = autumnProgress(gameTime);
            return p == null ? null : Math.round(p * AUTUMN_BUCKETS);
          })();
      if (autumnBucket !== this.lastAutumnBucket) {
        this.lastAutumnBucket = autumnBucket;
        if (autumnBucket != null) this._applyAutumnProgress(autumnBucket / AUTUMN_BUCKETS);
      }

      // Bucketed, so a drifting axis doesn't rewrite a hundred styles
      // sixty times a second. Snow to a fifth of a centimetre, cover to
      // two percent — both finer than the eye can follow the change at.
      const snowBucket = Math.round(Math.max(0, weather.snowAccumulation ?? 0) * 5);
      if (snowBucket !== this.lastSnowBucket) {
        this.lastSnowBucket = snowBucket;
        this._applySnow(snowBucket / 5);
      }

      const coverBucket = Math.round(clamp01(weather.cloudCover) * 50);
      if (coverBucket !== this.lastCoverBucket) {
        this.lastCoverBucket = coverBucket;
        this._applyHaze(coverBucket / 50);
      }
    },

    destroy() {
      if (this.fading) clearTimeout(this.fading);
      if (this.build) this.build.trees.forEach((t) => this._clearFallTimer(t));
      if (this.root) this.root.remove();
      this.root = null;
      this.build = null;
      this.pack = null;
      this.fading = null;
      this.lastThemeId = null;
      this.lastSeason = null;
      this.lastAutumnBucket = null;
      this.lastWindPct = null;
      this.lastSnowBucket = null;
      this.lastCoverBucket = null;
    }
  };

  window.WT.registerDisplayModule(LandscapeUI);
})();
