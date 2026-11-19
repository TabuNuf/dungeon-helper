// WeatherFxUI — clouds, rain, snow, sand, fog tint, and lightning flash.
// Since the weather-axis redesign (see modules/weatherModule.js), rain and
// snow are no longer picked wholesale by id: `state.world.environment.weather.precipitation`
// carries continuous rainFraction/snowFraction/intensity, and both particle
// systems are built proportionally every time that changes -- this is what
// makes the 'mixed' (sleet) band actually look mixed rather than being a
// label with no visual behind it. Lightning is driven independently off
// `state.world.environment.weather.lightningActive`, not off the synthesized id, since
// lightning can now fire without rain (heavy cloud alone). Cloud drift
// speed and rain/snow sideways drift are likewise driven straight off the
// continuous `state.world.environment.weather.windPct` (0-1), not the four-band `windLevel`
// label — see `windLerp()` below and TODO.md item 9.
(function () {
  function clearLayer(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function clamp01(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return 0;
    return Math.max(0, Math.min(1, v));
  }

  // =====================================================================
  // Clouds
  //
  // The sky is a set of depth bands running from the top of the screen
  // down to a vanishing line just above the horizon silhouette. Every
  // cloud carries one number, its depth `t` (0 nearest, 1 at the vanishing
  // line), and that single number drives everything: how far down the
  // screen it sits, how big it is, how slowly it drifts, and how much
  // haze eats it. Driving all four off the same value is what makes heavy
  // cover read as several layers sliding past each other at different
  // speeds rather than as one sheet crossing the sky.
  //
  // Density, colour and haze come off `environment.weather.cloudCover`
  // (0-1), not off the synthesized weather label. The label is a bucket
  // over that same axis (clear below 0.15, partly-cloudy below 0.5,
  // overcast above), so the old CLOUD_PLANS map -- fixed counts and a
  // dark/light flag per category -- could only ever produce seven
  // discrete skies and threw away a continuous axis the server had all
  // along.
  // =====================================================================

  const CLOUD_BAND_COUNT = 6;
  // Depths are spaced 20 apart within the cloud layer's private stack so
  // that anything at a given distance -- a deck band, the clouds in front
  // of it, a wisp of haze -- can be slotted between two bands rather than
  // parked at one end. Haze in particular has to sit at its own depth:
  // parking the wisps at the front veiled the nearest clouds with
  // moisture that is supposed to be a long way behind them, which is
  // exactly what made the top of the screen read as the far distance.
  // The vanishing line, the depth curve and the shared slice of the
  // stacking order all come from WT.sceneDepth
  // (public/shared/sceneDepth.js). The mountain ranges stand on the same
  // vanishing line and interleave with the clouds in the same z range, and
  // that agreement can't be left to two copies of a constant -- see that
  // file.
  const DEPTH = window.WT.sceneDepth;

  // A band sits just behind the discrete clouds at the same depth, and a
  // wisp of haze just in front of them, so the three interleave rather
  // than stacking as three flat layers. These offsets are small against
  // the span of the shared range, so a mountain range at a given depth
  // still lands between the right pair of cloud depths.
  function bandDepth(band) { return band / Math.max(1, CLOUD_BAND_COUNT - 1); }
  function bandZ(band) { return DEPTH.z(bandDepth(band)) - 2; }
  function cloudZ(band) { return DEPTH.z(bandDepth(band)); }
  function depthZ(depth) { return DEPTH.z(depth) + 2; }

  const CLOUD_NEAR_SCALE = 1;
  const CLOUD_FAR_SCALE = 0.15;
  // Depth governs a cloud's HEIGHT, not its width. Width then falls out of
  // whichever shape it drew, so a long bank and a single puff at the same
  // distance are the same height and wildly different widths -- which is
  // what lets a cloud span most of the screen without breaking the
  // perspective the rest of the model depends on.
  // Height of a scale-1, bulk-0 cloud. Raised from 13: density is bought
  // with size rather than with element count, so a near cloud at full
  // bulk is now some 48vmin tall, half the height of the scene.
  const CLOUD_BASE_HEIGHT_VMIN = 20;
  const CLOUD_PARALLAX_EXP = 0.75; // 1 is exact parallax; lower stops far bands looking frozen
  // Clouds per band at full cover. Weighted toward the far bands, and
  // lighter at the front than it used to be: now that cover drives size as
  // well as count, a near band holding five bulked-up clouds is a solid
  // wall by about 70% cover. Not lighter still, though -- at 3 the nearest
  // band rounded to zero below about 35% cover, which put every cloud in a
  // light sky down near the horizon and left the upper half empty. 4 is
  // the smallest capacity that still rounds to one cloud there.
  const CLOUD_BAND_CAPACITY = [5, 6, 7, 10, 13, 18];
  const CLOUD_FILL_EXP = 1.3; // above 1, so a light sky stays genuinely light
  // How far the furthest band fades at full cover. Not higher: at 0.9 a far
  // cloud sits at opacity 0.1, where the only part of it still holding any
  // contrast against the grey veil is its darker underside band, so a long
  // shape stopped reading as a cloud and started reading as a scratch
  // across the sky. 0.75 keeps distance receding without reducing a cloud
  // to its own shading.
  const CLOUD_MAX_HAZE = 0.86;

  // Cover picks the *kind* of cloud, not just how many. Each cloud rolls a
  // bulk value that chooses its shape from the pool below and scales its
  // height; cover skews that roll's distribution rather than switching on
  // it, so a light sky is scattered scraps with the occasional medium one
  // and a heavy sky is mostly big masses with a few scraps still mixed in,
  // instead of a uniform field of identical giants at either end.
  //
  // Without this the sky only ever gained *count*, and the per-band
  // capacities put most of that growth in the far bands -- going from 35%
  // to 100% cover added fourteen specks near the horizon and four clouds
  // you would actually notice, which is why more cover didn't read as more
  // cloud.
  //
  // bulk = roll ^ (1 / (FLOOR + GAIN * cover)). At cover 0 the exponent is
  // 2.5 and the roll averages 0.29; at cover 1 it is 0.42 and averages
  // 0.71, with the full range still reachable at both ends.
  const CLOUD_BULK_FLOOR = 0.4;
  const CLOUD_BULK_GAIN = 2;
  const CLOUD_BULK_HEIGHT = [0.55, 2.4]; // height multiplier across the bulk range
  // Ceiling on rendered width, about 1.5 screens across at 16:9. Applied by
  // reducing the height rather than by clipping, so the shape keeps its
  // proportions: a 15:1 sheet at full bulk would otherwise come out some
  // 440vmin wide, two and a half screens of one object.
  const CLOUD_MAX_WIDTH_VMIN = 260;

  function cloudBulk(cover) {
    return Math.pow(Math.random(), 1 / (CLOUD_BULK_FLOOR + CLOUD_BULK_GAIN * clamp01(cover)));
  }
  const CLOUD_DRIFT_OUT_MAX_S = 20; // past this, a removed cloud fades instead of drifting off

  // Depth is jittered inside its band rather than being exactly the band's
  // value, so the layers don't read as five ruled lines -- but only by 40%
  // of the band spacing, so they still read as layers.
  function cloudDepth(band) {
    const span = CLOUD_BAND_COUNT - 1;
    if (span <= 0) return 0;
    return clamp01(band / span + (Math.random() - 0.5) * (0.8 / span));
  }

  // Hyperbolic, not a straight lerp: apparent size falls off with 1/distance,
  // which is what bunches the far bands into small clouds near the horizon
  // instead of shrinking them evenly down the screen.
  function cloudScale(t) {
    return (CLOUD_NEAR_SCALE * CLOUD_FAR_SCALE) /
      (CLOUD_FAR_SCALE + (CLOUD_NEAR_SCALE - CLOUD_FAR_SCALE) * t);
  }

  function cloudTopPct(t) {
    return DEPTH.topPct(t);
  }

  // Cloud silhouettes are generated, not hand-authored.
  //
  // They used to be thirteen fixed arrays of big smooth lobes sitting on
  // a base rectangle, and that construction has a flat bottom built into
  // it -- the rectangle, cut off by the viewport edge. Masking the line
  // away was tried and made things worse. The bottom is fixed properly
  // here instead: a cloud is a mass of many small overlapping lobes with
  // nothing underneath it, so its underside is as bumpy as its top, and
  // there is no straight edge anywhere to hide.
  //
  // Generating also means the eight archetypes below are eight *kinds* of
  // cloud rather than eight drawings of one. Every cloud built from an
  // archetype differs from every other, which thirteen fixed silhouettes
  // repeated across sixty clouds could never do.
  const CLOUD_GEN_H = 100; // nominal build height; the viewBox is fitted to the lobes after
  const CLOUD_GEN_PAD = 4;
  const CLOUD_GEN_LIFT = 0.13; // lit body's offset, as a fraction of the fitted height

  function rand(range) { return range[0] + Math.random() * (range[1] - range[0]); }
  function randInt(range) { return Math.round(rand(range)); }

  // Ordered by how heavy the sky they belong to looks, because that order
  // is what `bulk` indexes into: scraps and wisps at a clear sky, banks
  // and decks at an overcast.
  //
  //   count/radius   the body chain: how many lobes and how big
  //   overlap        how far consecutive body lobes sink into each other
  //   arch/wander    how much the chain bows and wobbles along its length
  //   sat/satScale   satellite lobes per body lobe -- the cauliflower
  //   satArc         where they sit, in degrees, 0 right and 90 up
  //   flatBase       0 follows the chain, 1 levels every lobe's underside
  //   runs/runSpread separate chains stacked up, for fields and rows
  //   gap            above 1 leaves daylight between lobes
  //   curl           sweeps the chain round a hook of this radius instead
  //   taper          thins the chain along its length instead of bulging
  //   heightCap      ceiling on the bulk height multiplier
  //
  // The cap exists for the texture types. `scatter`, `rows` and `curl` are
  // small-scale detail -- a field of flecks, a run of thin rows, a wisp --
  // and blown up to the height of a bank they stop reading as cloud at all
  // and start reading as foam. They stay small however much bulk the roll
  // hands them, and the bank archetypes carry the size instead.
  const CLOUD_ARCHETYPES = [
    { id: 'scrap', count: [2, 3], radius: [24, 32], overlap: 0.40, arch: 0.04, wander: 0.03,
      sat: [1, 2], satScale: [0.40, 0.58], satArc: [30, 150], flatBase: 0.25, runs: [1, 1] },
    { id: 'curl', count: [8, 10], radius: [13, 21], overlap: 0.30, arch: 0, wander: 0.03,
      sat: [1, 2], satScale: [0.42, 0.62], satArc: [0, 360], flatBase: 0, runs: [1, 1],
      curl: 0.22, taper: 0.55, heightCap: 1.1 },
    { id: 'puff', count: [3, 4], radius: [26, 34], overlap: 0.50, arch: 0.12, wander: 0.05,
      sat: [3, 5], satScale: [0.40, 0.66], satArc: [5, 175], flatBase: 0.35, runs: [1, 1] },
    { id: 'scatter', count: [4, 6], radius: [10, 15], overlap: 0.52, arch: 0.05, wander: 0.08,
      sat: [2, 3], satScale: [0.52, 0.78], satArc: [0, 360], flatBase: 0.3, runs: [3, 4],
      gap: 2.6, runSpread: 0.40, heightCap: 1.0 },
    { id: 'rows', count: [6, 10], radius: [5, 10], overlap: 0.32, arch: 0.02, wander: 0.04,
      sat: [0, 1], satScale: [0.45, 0.70], satArc: [0, 180], flatBase: 0.6, runs: [3, 4],
      gap: 1.4, runSpread: 0.5, heightCap: 0.95 },
    { id: 'streak', count: [8, 12], radius: [9, 16], overlap: 0.36, arch: 0.05, wander: 0.07,
      sat: [1, 2], satScale: [0.40, 0.62], satArc: [0, 180], flatBase: 0.58, runs: [1, 2],
      gap: 1.2, runSpread: 0.22 },
    { id: 'bank', count: [5, 7], radius: [22, 32], overlap: 0.44, arch: 0.18, wander: 0.05,
      sat: [2, 4], satScale: [0.38, 0.62], satArc: [15, 165], flatBase: 0.45, runs: [1, 1] },
    { id: 'lowbank', count: [8, 11], radius: [19, 29], overlap: 0.46, arch: 0.10, wander: 0.04,
      sat: [2, 3], satScale: [0.36, 0.58], satArc: [20, 160], flatBase: 0.72, runs: [1, 1] }
  ];

  function buildLobeRun(arch, lobes, yOffset, xOffset) {
    const count = randInt(arch.count);
    const baseline = CLOUD_GEN_H - CLOUD_GEN_PAD + yOffset;
    let x = xOffset;
    let prevR = 0;
    for (let i = 0; i < count; i++) {
      const t = count > 1 ? i / (count - 1) : 0.5;
      // Fatter in the middle by default; a tapered archetype thins along
      // its length instead, which is what makes a comma a comma.
      const profile = arch.taper ? 1 - arch.taper * t : 0.62 + 0.38 * Math.sin(Math.PI * t);
      const r = rand(arch.radius) * profile;
      if (i === 0) x += r;
      else x += (prevR + r) * (1 - arch.overlap) * (arch.gap || 1);

      let cx = x;
      let spineY = baseline - r - arch.arch * CLOUD_GEN_H * Math.sin(Math.PI * t) +
        (Math.random() - 0.5) * arch.wander * CLOUD_GEN_H;
      if (arch.curl) {
        // Sweep the chain round a hook instead of along a line. The hook's
        // radius has to stay small against the lobe radius or consecutive
        // lobes don't touch and the shape falls apart into loose dots --
        // which is exactly what the first attempt at this did.
        const a = (-0.22 + t * 1.24) * Math.PI; // an open C, not a closed ring
        const hook = CLOUD_GEN_H * arch.curl;
        cx = xOffset + hook * Math.cos(a) * 1.2;
        spineY = baseline - hook - hook * Math.sin(a);
      }
      // flatBase levels the lobes' undersides onto a common line. It is
      // not the old base rectangle coming back: tangent circles still
      // scallop between them, which is what a real flat-bottomed cumulus
      // looks like from below.
      const cy = spineY * (1 - arch.flatBase) + (baseline - r) * arch.flatBase;
      lobes.push([cx, cy, r]);
      prevR = r;

      const sats = randInt(arch.sat);
      for (let k = 0; k < sats; k++) {
        const a = (rand(arch.satArc) * Math.PI) / 180;
        const sr = r * rand(arch.satScale);
        const d = (r + sr) * rand([0.45, 0.72]);
        lobes.push([cx + Math.cos(a) * d, cy - Math.sin(a) * d, sr]);
      }
    }
  }

  // Fit the viewBox to whatever came out, so the aspect ratio is a
  // property of the cloud rather than something declared up front and
  // then contradicted by the lobes.
  function fitCloudArt(lobes) {
    const minX = Math.min.apply(null, lobes.map((l) => l[0] - l[2]));
    const maxX = Math.max.apply(null, lobes.map((l) => l[0] + l[2]));
    const minY = Math.min.apply(null, lobes.map((l) => l[1] - l[2]));
    const maxY = Math.max.apply(null, lobes.map((l) => l[1] + l[2]));
    const dx = CLOUD_GEN_PAD - minX;
    const dy = CLOUD_GEN_PAD - minY;
    const width = maxX - minX + CLOUD_GEN_PAD * 2;
    const height = maxY - minY + CLOUD_GEN_PAD * 2;
    const body = lobes.map((l) =>
      `<circle cx="${(l[0] + dx).toFixed(1)}" cy="${(l[1] + dy).toFixed(1)}" r="${l[2].toFixed(1)}"/>`
    ).join('');
    return { width, height, aspect: width / height, body, lift: height * CLOUD_GEN_LIFT };
  }

  function generateCloudArt(arch) {
    const lobes = [];
    const runs = randInt(arch.runs);
    const spread = (arch.runSpread || 0) * CLOUD_GEN_H;
    for (let r = 0; r < runs; r++) {
      const f = runs > 1 ? r / (runs - 1) : 0;
      buildLobeRun(arch, lobes, -f * spread, (Math.random() - 0.5) * CLOUD_GEN_H * 0.5);
    }
    return fitCloudArt(lobes);
  }

  // The band tile keeps its own hand-authored lobes and its own 84-unit
  // art box: it has to tile seamlessly, which a generated shape would
  // have to be built for explicitly, and it is far enough back that the
  // generated clouds' extra detail would be blurred away regardless.
  const CLOUD_ART_H = 84;
  const CLOUD_LIGHT_LIFT = 16;

  let cloudClipSeq = 0;

  // Two flat tones, no gradient and no blur. The silhouette is filled with
  // the shade colour, then the same silhouette is drawn again in the light
  // colour shifted up and clipped back to the original -- so the shade
  // survives only along the underside and in the crevices between lobes,
  // and its edge follows the lobes' curves. With a generated cloud that
  // means the shading is as irregular as the shape, which is what stops
  // sixty of them reading as the same drawing at different sizes.
  function cloudSvg(art) {
    const id = 'cloud-clip-' + cloudClipSeq++;
    const w = art.width.toFixed(1);
    const h = art.height.toFixed(1);
    return `<svg viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">` +
      `<defs><clipPath id="${id}">${art.body}</clipPath></defs>` +
      `<g clip-path="url(#${id})">` +
      `<rect x="0" y="0" width="${w}" height="${h}" fill="var(--cloud-shade, #cee0f2)"/>` +
      `<g fill="var(--cloud-light, #ffffff)" transform="translate(0,-${art.lift.toFixed(1)})">${art.body}</g>` +
      `</g></svg>`;
  }

  // =====================================================================
  // Tiled deck bands
  //
  // Discrete clouds give a sky its features, but they can't give it a
  // ceiling: covering the screen with them means either enormous single
  // objects or a lot more elements, and both were tried and neither
  // worked. A band is the other half -- one element per depth, carrying a
  // seamlessly repeating strip of cloud stretched the width of the scene,
  // drifting at that depth's speed. Density then costs nothing per unit
  // of sky, so the cloud count stays where it is and the deck is bought
  // with size and repetition instead.
  //
  // The tile repeats because every lobe crossing an edge is drawn again
  // one tile-width away, so the two halves meet exactly. The strip is
  // laid out as `<use>` copies of one `<defs>` group rather than a CSS
  // background image, for one reason: a background image would have to be
  // a data URI with its colours baked in, and would need rebuilding every
  // time cover moved the palette. `<use>` inherits the custom properties
  // like everything else here.
  // The tile is long and irregular on purpose. A short, evenly-spaced one
  // was tried first (400 wide, six similar lobes) and the repeat was
  // plainly visible at mid cover as a row of identical scallops marching
  // across the band. At 860 the period is longer than the screen for the
  // near bands, and the varied lobe heights and radii stop the eye
  // locking onto a rhythm in the far ones, where it repeats a few times.
  const BAND_TILE = {
    width: 860,
    lobes: [[40, 58, 38], [112, 48, 46], [190, 62, 34], [264, 52, 42], [330, 66, 30],
      [404, 50, 48], [484, 60, 36], [560, 46, 44], [632, 64, 32], [700, 54, 40],
      [764, 68, 28], [832, 52, 44]]
  };

  // How wide the strip has to be. 200vmin covers a 16:9 scene (178vmin)
  // with room to spare, and the extra tile is the distance the band
  // travels before it loops.
  const BAND_COVER_VMIN = 200;
  // One screen-crossing in vmin, for converting a cloud's lap time into a
  // band's tile time so the two drift at matching speeds. Approximate by
  // construction -- it's exact only at 16:9 -- but a few percent of drift
  // difference between a band and the clouds in front of it is invisible,
  // where getting the parallax ordering wrong would not be.
  const BAND_TRAVEL_VMIN = 250;
  const BAND_HEIGHT_MUL = 2; // bands are broader than an average cloud at the same depth
  // How much of a band is allowed above the top of the frame, as a
  // fraction of its own height, tapering to nothing at the vanishing
  // line. A deck directly overhead has no visible top edge -- it carries
  // on past the frame -- and cutting every band off cleanly at its own
  // top turned the nearest one into a distant object with a horizon of
  // its own.
  const BAND_OVERHANG = 0.55;
  // The same for a discrete cloud, scaled by its bulk as well as its
  // depth. In the air there is no top edge: a big cloud overhead runs off
  // out of view, and only a small high scrap is ever framed whole. Leaving
  // every cloud fully inside the frame put a tidy row of cloud-tops across
  // the top of the screen and made the nearest ones read as distant.
  const CLOUD_OVERHANG = 0.5;
  const BAND_ONSET = 0.45; // cover below which there is no deck, only weather

  // Wrap any lobe that crosses an edge round to the other side, so the
  // tile's left and right halves complete each other.
  const BAND_TILE_LOBES = (() => {
    const out = [];
    BAND_TILE.lobes.forEach(([cx, cy, r]) => {
      out.push([cx, cy, r]);
      if (cx - r < 0) out.push([cx + BAND_TILE.width, cy, r]);
      if (cx + r > BAND_TILE.width) out.push([cx - BAND_TILE.width, cy, r]);
    });
    return out;
  })();

  let bandSeq = 0;

  function bandSvg(repeats, mirrored) {
    const id = 'cloud-band-tile-' + bandSeq++;
    const baseTop = Math.max.apply(null, BAND_TILE.lobes.map((l) => l[1]));
    const body = BAND_TILE_LOBES.map((l) => `<circle cx="${l[0]}" cy="${l[1]}" r="${l[2]}"/>`).join('') +
      `<rect x="0" y="${baseTop}" width="${BAND_TILE.width}" height="${CLOUD_ART_H - baseTop}"/>`;
    const clipId = id + '-clip';
    const tile =
      `<g><defs><clipPath id="${clipId}">${body}</clipPath></defs>` +
      `<g clip-path="url(#${clipId})">` +
      `<rect x="0" y="0" width="${BAND_TILE.width}" height="${CLOUD_ART_H}" fill="var(--cloud-shade, #cee0f2)"/>` +
      `<g fill="var(--cloud-light, #ffffff)" transform="translate(0,-${CLOUD_LIGHT_LIFT})">${body}</g>` +
      `</g></g>`;
    let uses = '';
    for (let i = 0; i < repeats; i++) {
      uses += `<use href="#${id}" x="${i * BAND_TILE.width}"/>`;
    }
    const span = repeats * BAND_TILE.width;
    // Every other band is mirrored, so two decks stacked near each other
    // don't march to the same rhythm. Flipping the whole strip keeps the
    // tiling seamless, which reshaping it per band would not.
    const flip = mirrored ? ` transform="translate(${span},0) scale(-1,1)"` : '';
    return `<svg viewBox="0 0 ${span} ${CLOUD_ART_H}" ` +
      `xmlns="http://www.w3.org/2000/svg"><defs><g id="${id}">${tile}</g></defs>` +
      `<g${flip}>${uses}</g></svg>`;
  }

  function buildBand(container, band, windPct) {
    const depth = band / Math.max(1, CLOUD_BAND_COUNT - 1);
    const heightVmin = CLOUD_BASE_HEIGHT_VMIN * cloudScale(depth) * BAND_HEIGHT_MUL;
    const tileVmin = heightVmin * (BAND_TILE.width / CLOUD_ART_H);
    const repeats = Math.ceil((BAND_COVER_VMIN + tileVmin) / tileVmin);

    const el = document.createElement('div');
    el.className = 'cloud-band';
    const overhang = heightVmin * BAND_OVERHANG * (1 - depth);
    el.style.top = `calc(${cloudTopPct(depth)}% - ${overhang}vmin)`;
    el.style.height = `${heightVmin}vmin`;
    el.style.width = `${repeats * tileVmin}vmin`;
    el.style.setProperty('--depth', depth.toFixed(3));
    el.style.setProperty('--tile-w', `${tileVmin}vmin`);
    // Just behind the discrete clouds at the same depth, and in front of
    // everything further away: two slots per band, band then clouds.
    el.style.zIndex = String(bandZ(band));

    // A band drifts its own tile width rather than a screen width, so its
    // lap is that fraction of a cloud's. Stored the same way a cloud's is,
    // so retimeClouds can re-time bands and clouds through one path.
    const roll = Math.random();
    const scale = tileVmin / BAND_TRAVEL_VMIN;
    const duration = cloudDuration(roll, windPct, depth) * scale;
    const offset = Math.random() * duration;
    el.style.animationDuration = `${duration}s`;
    el.style.animationDelay = `-${offset}s`;
    el.dataset.spawnedAt = String(Date.now());
    el.dataset.band = String(band);
    el.dataset.roll = String(roll);
    el.dataset.depth = String(depth);
    el.dataset.durscale = String(scale);
    el.dataset.duration = String(duration);
    el.dataset.offset = String(offset);

    el.innerHTML = bandSvg(repeats, band % 2 === 1);
    container.appendChild(el);
    return el;
  }

  // Wisps: the same tiled strip again, but blown up, blurred hard, held at
  // a low opacity and floated in front of everything else in the layer.
  //
  // They are not clouds and are not meant to resolve into any. What a
  // photograph of weather has and a field of drawn objects doesn't is
  // stuff *between* the viewer and the sky -- soft light and moisture
  // lying across the whole scene, belonging to no particular cloud. Three
  // of them at different sizes and speeds give that, and because they
  // reuse the band tile they inherit its seamlessness for free.
  const WISP_COUNT = 3;
  const WISP_DEPTHS = [0.2, 0.45, 0.72];
  const WISP_HEIGHT_MUL = 3.4;
  const WISP_SLOWDOWN = 2.2; // drift slower than the deck they lie over
  const WISP_ONSET = 0.3;
  const WISP_MAX_STRENGTH = 0.34;

  function buildWisp(container, index, windPct) {
    const depth = WISP_DEPTHS[index];
    const heightVmin = CLOUD_BASE_HEIGHT_VMIN * cloudScale(depth) * WISP_HEIGHT_MUL;
    const tileVmin = heightVmin * (BAND_TILE.width / CLOUD_ART_H);
    const repeats = Math.ceil((BAND_COVER_VMIN + tileVmin) / tileVmin);

    const el = document.createElement('div');
    el.className = 'cloud-band cloud-wisp';
    el.style.top = `${cloudTopPct(depth) - heightVmin * 0.25}%`;
    el.style.height = `${heightVmin}vmin`;
    el.style.width = `${repeats * tileVmin}vmin`;
    el.style.setProperty('--depth', depth.toFixed(3));
    el.style.setProperty('--tile-w', `${tileVmin}vmin`);
    // At its own distance, not at the front. A wisp veils what is further
    // away than it is and nothing nearer.
    el.style.zIndex = String(depthZ(depth));

    const roll = Math.random();
    const scale = (tileVmin / BAND_TRAVEL_VMIN) * WISP_SLOWDOWN;
    const duration = cloudDuration(roll, windPct, depth) * scale;
    const offset = Math.random() * duration;
    el.style.animationDuration = `${duration}s`;
    el.style.animationDelay = `-${offset}s`;
    el.dataset.spawnedAt = String(Date.now());
    el.dataset.roll = String(roll);
    el.dataset.depth = String(depth);
    el.dataset.durscale = String(scale);
    el.dataset.duration = String(duration);
    el.dataset.offset = String(offset);

    el.innerHTML = bandSvg(repeats, index % 2 === 0);
    container.appendChild(el);
    return el;
  }

  function applyBandStrength(container, cover) {
    const strength = clamp01((cover - BAND_ONSET) / (1 - BAND_ONSET));
    const wispStrength = WISP_MAX_STRENGTH * clamp01((cover - WISP_ONSET) / (1 - WISP_ONSET));
    Array.from(container.querySelectorAll('.cloud-band')).forEach((el) => {
      const wisp = el.classList.contains('cloud-wisp');
      el.style.setProperty('--band-strength', String(wisp ? wispStrength : strength));
      applyCloudTone(el, cover, parseFloat(el.dataset.depth) || 0);
    });
  }

  // Colour is continuous in cover, and at heavy cover it also varies with
  // depth, which is the thing that turns a field of separate clouds into
  // a deck.
  //
  // Distance darkens the individual cloud. Looking further through the
  // deck means looking through more cloud, so a far cloud is optically
  // thicker and reads darker than a near one, not lighter. The pale band
  // above the horizon in a photograph of an overcast is not the clouds
  // there lightening -- it is haze filling the gaps between them. So tone
  // darkens with depth and `--cloud-haze` alone does the lightening, the
  // two pulling against each other exactly as they do in the air.
  //
  // This was the other way round at first, on the reasoning that distance
  // washes out. Distance washes out *contrast*, which is the haze's job;
  // it does not make a thicker column of cloud brighter.
  //
  // At a clear sky both ends collapse to the same white-with-a-blue-
  // underside, so depth costs nothing until there is weather to see.
  const CLOUD_LIGHT_CLEAR = [255, 255, 255];
  const CLOUD_SHADE_CLEAR = [206, 224, 242];
  //
  // The spread between the two is deliberately modest. Tone and contrast
  // are different things, and only one of them is a depth cue: a far
  // cloud is optically thicker, so its own grey is darker, but what makes
  // it read as far is losing contrast against the sky behind it, which is
  // the haze's job. Pushed too far apart (193 against 104, as it was
  // first built) the darkening overwhelms the haze, distant clouds stand
  // out harder than near ones, and the whole sky reads inside out.
  const CLOUD_LIGHT_HEAVY_NEAR = [196, 203, 212];
  const CLOUD_SHADE_HEAVY_NEAR = [176, 184, 194];
  const CLOUD_LIGHT_HEAVY_FAR = [142, 150, 161];
  const CLOUD_SHADE_HEAVY_FAR = [126, 134, 145];

  // Blur is normally the thing this module was rebuilt to get rid of --
  // the old clouds were blurred discs, which is why they read as blobs.
  // This is not that. It scales with depth and only with cover, so the
  // near clouds stay crisp vector shapes at every cover and the far bands
  // soften into each other the way distance does in the reference
  // photograph, where no individual cloud edge is resolvable near the
  // horizon.
  const CLOUD_MAX_SOFTNESS_PX = 2.6;

  function mixArr(from, to, t) {
    return [from[0] + (to[0] - from[0]) * t,
      from[1] + (to[1] - from[1]) * t,
      from[2] + (to[2] - from[2]) * t];
  }

  function rgbStr(c) {
    return `rgb(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])})`;
  }

  function applyCloudTone(wrapper, cover, depth) {
    const darken = clamp01((cover - 0.25) / 0.75);
    const light = mixArr(CLOUD_LIGHT_HEAVY_NEAR, CLOUD_LIGHT_HEAVY_FAR, depth);
    const shade = mixArr(CLOUD_SHADE_HEAVY_NEAR, CLOUD_SHADE_HEAVY_FAR, depth);
    wrapper.style.setProperty('--cloud-light', rgbStr(mixArr(CLOUD_LIGHT_CLEAR, light, darken)));
    wrapper.style.setProperty('--cloud-shade', rgbStr(mixArr(CLOUD_SHADE_CLEAR, shade, darken)));
  }

  // Haze and softness are layer-level and so cost one write each. Tone
  // can't be: it depends on the individual cloud's depth, so a cover
  // change walks the layer. That is at most 57 style writes, and only
  // when the cover bucket actually moves.
  function applyCloudPalette(layer, cover) {
    layer.style.setProperty('--cloud-haze', String(CLOUD_MAX_HAZE * clamp01((cover - 0.2) / 0.8)));
    layer.style.setProperty(
      '--cloud-softness',
      `${CLOUD_MAX_SOFTNESS_PX * clamp01((cover - 0.3) / 0.7)}px`
    );
    Array.from(layer.children).forEach((el) => {
      const depth = parseFloat(el.dataset.depth);
      if (Number.isFinite(depth)) applyCloudTone(el, cover, depth);
    });
  }

  function bandTargets(cover) {
    const fill = Math.pow(clamp01(cover), CLOUD_FILL_EXP);
    return CLOUD_BAND_CAPACITY.map((capacity) => Math.round(capacity * fill));
  }

  function liveClouds(container, band) {
    return Array.from(container.children).filter(
      (el) => el.classList.contains('cloud') &&
        !el.dataset.retiring &&
        Number(el.dataset.band) === band
    );
  }

  function secondsToRightEdge(wrapper) {
    const duration = parseFloat(wrapper.dataset.duration);
    const offset = parseFloat(wrapper.dataset.offset);
    const spawnedAt = parseFloat(wrapper.dataset.spawnedAt);
    if (!Number.isFinite(duration) || duration <= 0) return 0;
    const elapsed = offset + (Date.now() - spawnedAt) / 1000;
    return duration - (((elapsed % duration) + duration) % duration);
  }

  // Removing a cloud shouldn't snap it out of the middle of the sky, so
  // the original behaviour was to let it finish its lap and delete it the
  // moment it crosses the right edge. That still applies when the lap is
  // nearly done, but it can't be the only route any more: clouds now come
  // and go with cloudCover, and in calm air a lap runs to several minutes
  // (tens of them in the far bands, which are slower again), so a GM
  // pulling the slider down would watch nothing happen for half an hour.
  // Past CLOUD_DRIFT_OUT_MAX_S the cloud dissolves where it stands
  // instead, which is what a thinning sky looks like anyway. Either way it
  // is marked retiring at once, so the live count is correct immediately.
  function retireCloud(wrapper) {
    if (wrapper.dataset.retiring) return;
    wrapper.dataset.retiring = '1';
    const remaining = secondsToRightEdge(wrapper);
    if (remaining <= CLOUD_DRIFT_OUT_MAX_S) {
      setTimeout(() => wrapper.remove(), remaining * 1000);
      return;
    }
    wrapper.classList.add('fading');
    setTimeout(() => wrapper.remove(), 3000);
  }

  // Thin a band by retiring its heaviest clouds first.
  //
  // This used to retire whichever clouds were closest to leaving anyway,
  // which was right when every cloud was the same size and the only
  // question was how to remove one gracefully. It is wrong now that cover
  // picks the kind of cloud: a cloud keeps the bulk it was built with, so
  // pulling the slider from overcast back to clear left the sheets that
  // were built at full cover sitting in a blue sky, and a "clear" sky
  // rendered with a full-width stratus deck across it. A clearing sky
  // loses its deck first and keeps the scraps, so bulk is the primary key
  // and time-to-edge only breaks ties between equals.
  function retireExcess(live, excess) {
    live
      .slice()
      .sort((a, b) => {
        const byBulk = (parseFloat(b.dataset.bulk) || 0) - (parseFloat(a.dataset.bulk) || 0);
        return byBulk !== 0 ? byBulk : secondsToRightEdge(a) - secondsToRightEdge(b);
      })
      .slice(0, excess)
      .forEach(retireCloud);
  }

  // Interpolates a [calmMin, calmMax] range down to a [gustMin, gustMax]
  // range as windPct goes 0 -> 1, then picks a random value inside whatever
  // range that lands on -- this is what makes cloud drift/rain fall/snow
  // drift speed up smoothly with wind instead of jumping between two fixed
  // "windy" and "calm" looks.
  function windLerp(calmMin, calmMax, gustMin, gustMax, windPct) {
    const min = calmMin + (gustMin - calmMin) * windPct;
    const max = calmMax + (gustMax - calmMax) * windPct;
    return min + Math.random() * (max - min);
  }

  // Rain/snow fall at a genuine angle from vertical -- 0deg (straight down)
  // at calm, up to MAX_FALL_ANGLE_DEG at full gale -- rather than an
  // arbitrary sideways wobble layered on top of a still-vertical fall.
  //
  // The angle drives two *separate* things, deliberately decoupled:
  //  - `--fall-angle`, which rotates the particle itself so a raindrop's
  //    streak visually lines up with the direction it's travelling.
  //  - `--drift`, the sideways distance it actually travels. This is NOT
  //    `fullScreenHeight * tan(angle)` -- that's the geometrically "exact"
  //    answer, but at 75 degrees tan() is ~3.7x the vertical distance, so a
  //    drop starting anywhere on screen flies past the opposite edge and
  //    off-screen within a sliver of its fall duration. Since duration also
  //    shrinks with wind, almost every drop ends up already off-screen at
  //    any given instant, which read as "rain barely visible" and "one
  //    side of the screen has none" -- exactly the bug reported. Using a
  //    small reference distance instead keeps the sideways sweep large
  //    enough to read as wind-blown without emptying the screen.
  const MAX_FALL_ANGLE_DEG = 75;
  const ANGLE_CLAMP_DEG = 80; // stay clear of tan()'s asymptote at 90
  const RAIN_DRIFT_REFERENCE_VW = 14;
  const SNOW_DRIFT_REFERENCE_VW = 10;

  // `allowNegative` lets jitter push the angle to the *other* side of
  // vertical -- wanted for snow, which flutters both ways even in a calm
  // breeze, not for rain, which only ever leans the one direction the wind
  // actually blows.
  function fallAngleDeg(windPct, jitterDeg, allowNegative) {
    const minDeg = allowNegative ? -ANGLE_CLAMP_DEG : 0;
    return Math.max(
      minDeg,
      Math.min(ANGLE_CLAMP_DEG, windPct * MAX_FALL_ANGLE_DEG + (Math.random() * 2 - 1) * jitterDeg)
    );
  }

  function driftFromAngle(angleDeg, referenceVw) {
    return referenceVw * Math.tan((angleDeg * Math.PI) / 180);
  }

  // A cloud's lap time across the screen. Clouds get their own curve rather
  // than the shared WT.windRush the trees use, because their range is far
  // wider than anything a branch does: dead calm should look like the sky
  // has stopped, and a hurricane should tear it across in about a second,
  // which is a ratio of some 500 to 1. windRush only spans 3 to 1.
  //
  // The shape matters as much as the endpoints, and one power curve cannot
  // carry the whole range. A single `rate = w^n` that hits 500x at full
  // wind and the ~32x that makes a half-gale read right is forced to n=4,
  // and n=4 leaves 5% wind at a rate of 1.003 -- a sky that has visibly
  // stopped. That is wrong for the shipped regions, whose wind lives at
  // 2-5% (see Specification/regions-and-weather.md): at a light air the
  // sky should be slow, not frozen.
  //
  // So the rate is two terms added together, each owning one end. The
  // breeze term uses an exponent below 1, so it rises steeply the moment
  // wind leaves zero and has spent most of itself by the time wind is
  // moderate; the gale term keeps the old late, hard acceleration. Neither
  // endpoint moves: dead calm is still 1x, full wind is still 500x. A lap
  // takes 400-700s at windPct 0, 67-117s at 0.03, 53-93s at 0.05, 32-56s
  // at 0.15, 8-14s at 0.5, and 0.8-1.4s at 1.
  const CLOUD_CALM_S = [400, 700];
  const CLOUD_RATE_MAX = 500; // how many times its dead-calm rate a cloud drifts at full wind
  const CLOUD_RATE_BREEZE = 30; // how much of that 500 the low-wind term is responsible for
  const CLOUD_BREEZE_EXP = 0.5; // below 1, so a light air already moves the sky
  const CLOUD_GALE_EXP = 4; // how late the hard acceleration arrives

  //
  // Depth multiplies the result rather than replacing any of it: the wind
  // curve above is unchanged, and a cloud in the far band simply takes
  // longer to cross the same screen width than one in the near band. The
  // exponent softens exact parallax (which at CLOUD_FAR_SCALE would make
  // the furthest band 6.7x slower, and look frozen in anything but a gale)
  // down to about 4x.
  function cloudDuration(roll, windPct, depth) {
    const w = Math.max(0, Math.min(1, Number(windPct) || 0));
    const rate =
      1 +
      (CLOUD_RATE_BREEZE - 1) * Math.pow(w, CLOUD_BREEZE_EXP) +
      (CLOUD_RATE_MAX - CLOUD_RATE_BREEZE) * Math.pow(w, CLOUD_GALE_EXP);
    const base = (CLOUD_CALM_S[0] + roll * (CLOUD_CALM_S[1] - CLOUD_CALM_S[0])) / rate;
    return base / Math.pow(cloudScale(clamp01(depth)), CLOUD_PARALLAX_EXP);
  }

  // Wind changed but the weather category didn't, so the clouds already in
  // the sky need the new speed without being torn down and rebuilt (which
  // would visibly restart the whole layer for what is meant to be a
  // gradual change). Retiming a running animation naively makes it jump,
  // because the elapsed time stays put while the duration under it moves;
  // so each one's progress through its lap is measured first and restored
  // afterwards, and the bookkeeping the retire helpers rely on is rewritten
  // to match. Clouds already retiring are left alone -- they're mid-exit.
  function retimeClouds(container, windPct) {
    Array.from(container.children).forEach((wrapper) => {
      if (wrapper.dataset.retiring) return;
      const roll = parseFloat(wrapper.dataset.roll);
      if (!Number.isFinite(roll)) return;
      const scale = parseFloat(wrapper.dataset.durscale);
      const next = cloudDuration(roll, windPct, parseFloat(wrapper.dataset.depth)) *
        (Number.isFinite(scale) ? scale : 1);

      // Measure first, then change the timing through the stylesheet (so the
      // inline style stays the truth about this cloud), then put each
      // animation back to the fraction of its lap it had already covered.
      //
      // The delay is zeroed rather than carried, and that matters. Clouds
      // are seeded mid-drift with a large negative animation-delay, so
      // `currentTime` runs well behind the lap the cloud is visibly on.
      // Restoring the phase as `progress * duration + delay` gives an
      // arithmetically correct local time and a *negative* currentTime,
      // which parks the animation in its delay phase: no transform applies
      // at all and the cloud sits frozen until currentTime climbs back to
      // zero -- tens of seconds, then a restart from the beginning. With
      // the delay zeroed on both the element and the effect, local time is
      // simply currentTime and the seek lands where it should.
      const running = wrapper.getAnimations().map((anim) => {
        const timing = anim.effect.getTiming();
        const dur = Number(timing.duration);
        const delay = Number(timing.delay) || 0;
        if (!Number.isFinite(dur) || dur <= 0) return null;
        const local = Number(anim.currentTime || 0) - delay;
        return { anim, progress: (((local % dur) + dur) % dur) / dur };
      });

      wrapper.style.animationDuration = `${next}s`;
      wrapper.style.animationDelay = '0s';

      let offset = 0;
      running.forEach((r) => {
        if (!r) return;
        r.anim.effect.updateTiming({ delay: 0 });
        r.anim.currentTime = r.progress * next * 1000;
        offset = r.progress * next;
      });

      wrapper.dataset.spawnedAt = String(Date.now());
      wrapper.dataset.duration = String(next);
      wrapper.dataset.offset = String(offset);
    });
  }

  // Every cloud is seeded at a random point in its lap, and fades in where
  // it stands rather than drifting in from the left edge.
  //
  // Drifting in was right when the cloud layer was rebuilt only on a
  // weather-category change: those are rare, and a cloud entering from
  // offscreen never popped into the middle of the sky. It is wrong now
  // that cloudCover drives the count continuously. A lap takes 400-700s
  // in calm air and several times that in the far bands, so a GM pushing
  // the slider from clear to overcast would watch a couple of clouds
  // creep in from the left and nothing else happen for ten minutes. Wind
  // is what moves clouds across the sky; cover is what makes them exist,
  // and cover rising looks like cloud forming in place, which is what the
  // fade is. It pairs with the fade in retireCloud going the other way.
  //
  // Spawn timing is recorded on the wrapper so the retire helpers can work
  // out where in its lap each cloud currently is.
  function buildCloud(container, { band, cover, windPct, fadeIn }) {
    const depth = cloudDepth(band);

    // One roll does both jobs, so a cloud's shape and its size can't
    // disagree: a scrap is never rendered at the height of a mountain
    // range, and the pool's mass ordering carries straight through.
    const bulk = cloudBulk(cover);
    const arch = CLOUD_ARCHETYPES[
      Math.min(CLOUD_ARCHETYPES.length - 1, Math.floor(bulk * CLOUD_ARCHETYPES.length))
    ];
    const art = generateCloudArt(arch);
    let heightMul = CLOUD_BULK_HEIGHT[0] + bulk * (CLOUD_BULK_HEIGHT[1] - CLOUD_BULK_HEIGHT[0]);
    if (arch.heightCap) heightMul = Math.min(heightMul, arch.heightCap);
    const heightVmin = Math.min(
      CLOUD_BASE_HEIGHT_VMIN * cloudScale(depth) * heightMul,
      CLOUD_MAX_WIDTH_VMIN / art.aspect
    );

    const wrapper = document.createElement('div');
    wrapper.className = 'cloud cloud-drift';
    const overhang = heightVmin * CLOUD_OVERHANG * (1 - depth) * bulk;
    wrapper.style.top = `calc(${cloudTopPct(depth)}% - ${overhang.toFixed(2)}vmin)`;
    wrapper.style.height = `${heightVmin}vmin`;
    wrapper.style.width = `${heightVmin * art.aspect}vmin`;
    wrapper.style.setProperty('--depth', depth.toFixed(3));
    // Within the layer, nearer bands paint over further ones. #clouds-layer
    // is itself positioned with a z-index, so this is a private stack and
    // can't reach past the layer's own place in the scene.
    wrapper.style.zIndex = String(cloudZ(band));

    // The roll is kept rather than the resulting duration: it's this
    // cloud's fixed place inside the speed range, so a later wind change
    // can recompute its lap time (retimeClouds) without shuffling it
    // relative to its neighbours, and without the layer having to be
    // rebuilt to pick the new wind up. Depth is kept for the same reason:
    // it's the other half of that recomputation.
    const roll = Math.random();
    const duration = cloudDuration(roll, windPct, depth);
    const offset = Math.random() * duration;
    wrapper.style.animationDuration = `${duration}s`;
    wrapper.style.animationDelay = `-${offset}s`;
    wrapper.dataset.spawnedAt = String(Date.now());
    wrapper.dataset.band = String(band);
    wrapper.dataset.bulk = bulk.toFixed(4);
    wrapper.dataset.kind = arch.id;
    wrapper.dataset.durscale = '1';
    wrapper.dataset.roll = String(roll);
    wrapper.dataset.depth = String(depth);
    wrapper.dataset.duration = String(duration);
    wrapper.dataset.offset = String(offset);

    applyCloudTone(wrapper, cover, depth);
    wrapper.innerHTML = cloudSvg(art);
    if (fadeIn) wrapper.classList.add('forming');
    container.appendChild(wrapper);
    // Two frames, not one: the element has to have been through a style
    // resolution at opacity 0 before the class comes off, or there's no
    // start value for the transition to run from and it snaps in.
    if (fadeIn) {
      requestAnimationFrame(() => requestAnimationFrame(() => wrapper.classList.remove('forming')));
    }
  }

  // Both particle systems can be active at once (the mixed/sleet band),
  // each scaled by intensity * its own fraction of the precipitation mix.
  function buildPrecipitation(container, { rainFraction, snowFraction, intensity, windPct }) {
    const rainCount = Math.round(150 * intensity * rainFraction);
    const snowCount = Math.round(170 * intensity * snowFraction);
    if (rainCount > 0) buildRain(container, { count: rainCount, windPct });
    if (snowCount > 0) buildSnow(container, { count: snowCount, windPct });
  }

  // Angle is always positive (rightward-leaning), matching the direction
  // cloud-drift already blows in -- unlike snow, rain doesn't flutter, it
  // just gets pushed increasingly off-vertical as wind rises. The drop
  // itself rotates to match (`--fall-angle`), so the streak's long axis
  // visually lines up with the direction it's actually travelling instead
  // of staying a vertical mark sliding along a diagonal path.
  function buildRain(container, { count, windPct }) {
    for (let i = 0; i < count; i++) {
      const drop = document.createElement('div');
      drop.className = 'raindrop';
      drop.style.left = `${Math.random() * 100}%`;
      const duration = windLerp(0.8, 1.3, 0.45, 0.75, windPct);
      drop.style.animationDuration = `${duration}s`;
      drop.style.animationDelay = `-${Math.random() * duration}s`;
      drop.style.opacity = String(0.4 + Math.random() * 0.5);
      const angleDeg = fallAngleDeg(windPct, 4, false);
      drop.style.setProperty('--drift', `${driftFromAngle(angleDeg, RAIN_DRIFT_REFERENCE_VW)}vw`);
      drop.style.setProperty('--fall-angle', `${angleDeg}deg`);
      container.appendChild(drop);
    }
  }

  // Wider jitter than rain (flakes flutter, they don't just lean), so the
  // angle wanders further around the wind-driven base rather than tracking
  // it exactly -- still trending toward the same steep angle in a gale.
  function buildSnow(container, { count, windPct }) {
    for (let i = 0; i < count; i++) {
      const flake = document.createElement('div');
      flake.className = 'snowflake';
      flake.style.left = `${Math.random() * 100}%`;
      const duration = windLerp(4, 9, 1.5, 3, windPct);
      const angleDeg = fallAngleDeg(windPct, 20, true);
      flake.style.setProperty('--drift', `${driftFromAngle(angleDeg, SNOW_DRIFT_REFERENCE_VW)}vw`);
      flake.style.animationDuration = `${duration}s`;
      flake.style.animationDelay = `-${Math.random() * duration}s`;
      const size = 0.4 + Math.random() * (0.8 + windPct * 0.4);
      flake.style.width = `${size}vmin`;
      flake.style.height = `${size}vmin`;
      container.appendChild(flake);
    }
  }

  function buildSand(container, { count }) {
    for (let i = 0; i < count; i++) {
      const streak = document.createElement('div');
      streak.className = 'sand-streak';
      streak.style.top = `${Math.random() * 100}%`;
      streak.style.width = `${8 + Math.random() * 18}vw`;
      const duration = 1.2 + Math.random() * 1.6;
      streak.style.animationDuration = `${duration}s`;
      streak.style.animationDelay = `-${Math.random() * duration}s`;
      streak.style.opacity = String(0.3 + Math.random() * 0.5);
      container.appendChild(streak);
    }
  }

  const WeatherFxUI = {
    id: 'weatherFx',
    root: null,
    clouds: null,
    precip: null,
    fog: null,
    flash: null,
    lastRenderedKey: null,
    cloudsSeeded: false,
    lastCoverBucket: null,
    lastCloudWindBucket: null,
    lightningActive: false,
    flashTimer: null,

    mount(container) {
      this.root = document.createElement('div');
      this.clouds = document.createElement('div');
      this.clouds.id = 'clouds-layer';
      this.precip = document.createElement('div');
      this.precip.id = 'precip-layer';
      this.fog = document.createElement('div');
      this.fog.id = 'fog-layer';
      this.flash = document.createElement('div');
      this.flash.id = 'flash-layer';
      this.root.appendChild(this.clouds);
      this.root.appendChild(this.precip);
      this.root.appendChild(this.fog);
      this.root.appendChild(this.flash);
      container.appendChild(this.root);
      return this.root;
    },

    stopFlashing() {
      if (this.flashTimer) clearTimeout(this.flashTimer);
      this.flashTimer = null;
      this.flash.classList.remove('flashing');
    },

    scheduleFlash() {
      const delay = 2500 + Math.random() * 6500;
      this.flashTimer = setTimeout(() => {
        this.flash.classList.add('flashing');
        setTimeout(() => this.flash.classList.remove('flashing'), 120 + Math.random() * 80);
        this.scheduleFlash();
      }, delay);
    },

    // The cloud layer has no rebuild at all, and no dependence on the
    // weather label. Each band's target count is computed from cloudCover,
    // compared against what's actually up there, and only the difference
    // is added or retired -- so a slider drag thickens or thins the sky
    // without disturbing a single cloud already drifting across it, and a
    // precipitation change never touches the sky at all.
    //
    // Wind still never rebuilds anything. Drift speed was once baked into
    // each cloud at build time, so winding the GM panel from a breeze to a
    // hurricane left the sky sliding at its old pace
    // (todos/archive/done-2026-09-06-clouds-ignore-wind-changes.md);
    // `retimeClouds` re-times the clouds already up there in place, which
    // is unchanged here beyond carrying each cloud's depth through.
    syncClouds(cloudCover, windPct) {
      const cover = clamp01(cloudCover);

      // Colour and haze are layer-level custom properties, so this is one
      // style write for the whole sky however many clouds are in it.
      const coverBucket = Math.round(cover * 100);
      const coverChanged = coverBucket !== this.lastCoverBucket;
      if (coverChanged) {
        this.lastCoverBucket = coverBucket;
        applyCloudPalette(this.clouds, cover);
      }

      const windBucket = Math.round(clamp01(windPct) * 20);
      const windChanged = windBucket !== this.lastCloudWindBucket;
      this.lastCloudWindBucket = windBucket;

      const seeding = !this.cloudsSeeded;
      this.cloudsSeeded = true;

      // One band per depth, built once and then left alone: they are
      // always present and it is their strength that follows cover, so
      // there is nothing to add or retire and nothing to rebuild.
      if (seeding) {
        for (let band = 0; band < CLOUD_BAND_COUNT; band++) buildBand(this.clouds, band, windPct);
        for (let i = 0; i < WISP_COUNT; i++) buildWisp(this.clouds, i, windPct);
      }
      if (coverChanged) applyBandStrength(this.clouds, cover);

      bandTargets(cover).forEach((target, band) => {
        const live = liveClouds(this.clouds, band);
        for (let i = live.length; i < target; i++) {
          buildCloud(this.clouds, { band, cover, windPct, fadeIn: !seeding });
        }
        if (live.length > target) retireExcess(live, live.length - target);
      });

      if (windChanged) retimeClouds(this.clouds, windPct);
    },

    // Rebuild the precipitation layers only when the weather category, the
    // precipitation mix, or the wind meaningfully changes (all bucketed to
    // the nearest 5% so this doesn't fire every single walk step) --
    // otherwise the continuous rain/snow/wind blending would only ever
    // apply on the first frame of a given label and then freeze.
    applyWeatherEffects(weatherId, precipitation, windPct) {
      const key = `${weatherId}:${Math.round(precipitation.rainFraction * 20)}:${Math.round(precipitation.snowFraction * 20)}:${Math.round(precipitation.intensity * 20)}:${Math.round(windPct * 20)}`;
      if (key === this.lastRenderedKey) return;
      this.lastRenderedKey = key;

      clearLayer(this.precip);
      this.fog.className = '';

      buildPrecipitation(this.precip, { ...precipitation, windPct });

      if (weatherId === 'sandstorm') buildSand(this.precip, { count: 40 });

      if (weatherId === 'fog') this.fog.className = 'on';
      if (weatherId === 'sandstorm') this.fog.className = 'sand-on';
      if (weatherId === 'blizzard') this.fog.className = 'blizzard-on';
    },

    // Independent of the label/precipitation rebuild above -- lightning
    // can be active with no rain at all (heavy cloud alone), so it's
    // driven purely off the boolean, starting/stopping the flash-timer
    // loop only on an actual true/false transition.
    syncLightning(active) {
      if (active === this.lightningActive) return;
      this.lightningActive = active;
      if (active) this.scheduleFlash();
      else this.stopFlashing();
    },

    renderDisplay(state, info) {
      const weather = state.world.environment.weather;
      this.syncClouds(weather.cloudCover, weather.windPct);
      this.applyWeatherEffects(weather.currentWeather.id, weather.precipitation, weather.windPct);
      this.syncLightning(!!weather.lightningActive);
    },

    destroy() {
      this.stopFlashing();
      if (this.root) this.root.remove();
      this.root = this.clouds = this.precip = this.fog = this.flash = null;
      this.lastRenderedKey = null;
      this.cloudsSeeded = false;
      this.lastCoverBucket = null;
      this.lastCloudWindBucket = null;
      this.lightningActive = false;
    }
  };

  window.WT.registerDisplayModule(WeatherFxUI);
})();
