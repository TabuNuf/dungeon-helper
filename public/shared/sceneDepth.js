// The display scene's perspective: one vanishing line, one depth-to-
// position curve, one depth-to-z mapping. Loaded as a plain script before
// the display modules (no bundler), extends window.WT.
//
// This lives here rather than inside WeatherFxUI, which first needed it,
// because three things now have to agree about it and the agreement is
// not optional. The cloud field converges on the vanishing line, the
// mountain ranges stand on it, and the dev overlay draws it. Two of those
// previously carried their own copy of the number: the moment they
// disagreed, the mountains would stand on a horizon the clouds weren't
// converging to, and nothing in the scene would look wrong in a way that
// pointed at the cause.
//
// The z mapping matters just as much. Clouds and mountains are at
// interleaved distances -- a mountain is in front of the clouds on the
// horizon behind it and behind the clouds overhead -- so they cannot each
// occupy their own flat layer. They share one range of the scene's
// stacking order, and a thing's place in that range is its depth. Because
// they interleave, neither `#clouds-layer` nor `#mountains-layer` may
// create a stacking context of its own: both are left at `z-index: auto`
// so their children compete directly in `#scene`'s order.
(function () {
  window.WT = window.WT || {};

  // 0 is directly overhead / nearest, 1 is at the vanishing line.
  const VANISH_PCT = 58; // the eye's horizon, just below the middle of the scene
  const TOP_PCT = 1; // where depth 0 sits
  // Below 1 so distance bunches toward the vanishing line, as perspective
  // requires. Not far below: at 0.6 everything past the nearest band
  // landed in the bottom half and left the upper sky empty.
  const CURVE = 0.75;

  // The slice of #scene's stacking order that the sky and the landscape
  // share. Everything outside it is a fixed layer: celestial 100, the
  // overcast veil 200, the scenery group 500, precipitation 600, and the
  // overlays above that.
  const Z_NEAR = 490;
  const Z_FAR = 310;

  function clamp01(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return 0;
    return Math.max(0, Math.min(1, v));
  }

  window.WT.sceneDepth = {
    VANISH_PCT,
    TOP_PCT,
    CURVE,
    Z_NEAR,
    Z_FAR,

    // Where something at this depth sits vertically, as a percentage of
    // the scene's height.
    topPct(depth) {
      return TOP_PCT + (VANISH_PCT - TOP_PCT) * Math.pow(clamp01(depth), CURVE);
    },

    // Its place in the shared stacking order. Nearer is higher.
    z(depth) {
      return Math.round(Z_NEAR - (Z_NEAR - Z_FAR) * clamp01(depth));
    },

    clamp01
  };
})();
