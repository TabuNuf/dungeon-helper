// CelestialUI — the sun and the moon: two independent discs, each on its
// own arc, each able to be on screen (or not) regardless of what the other
// is doing. See TODO.md item 3 -- this used to be a single element whose
// class flipped 'sun'/'moon' and whose position formula was gated to
// info.isDaytime, so "the moon" was really just the sun's slot repainted
// at night. Now each body reads its own up/down flag and its own progress
// value off `info` (isDaytime/dayProgress for the sun, isMoonUp/
// moonProgress for the moon -- see public/shared/format.js) and neither
// one's visibility depends on the other.
(function () {
  const OBSCURED = ['overcast', 'storm', 'fog', 'sandstorm', 'blizzard', 'mixed'];

  // A daytime moon is real (it's up roughly half the time), but it reads as
  // a barely-there ghost against a bright sky, not a second sun -- ambient
  // light drowns out both its glow and most of its disc. Opacity is the one
  // knob that dims both at once: it scales the whole element, box-shadow
  // (the halo) included, so a low enough value makes the halo disappear
  // and leaves only a faint disc, without needing separate CSS for each.
  //
  // TODO.md item 6: a flat constant looked wrong on a second pass -- the
  // moon should be easiest to spot low near the horizon (moonrise/moonset,
  // same dim-sky effect that makes real dawn/dusk moons stand out) and
  // fade the most near the top of its own arc, where it's competing with
  // the brightest part of the daytime sky. Scaled continuously off the
  // moon's own arc progress rather than one number for the whole day.
  const MOON_DAYLIGHT_OPACITY_HORIZON = 0.35;
  const MOON_DAYLIGHT_OPACITY_ZENITH = 0.08;

  function moonDaylightOpacity(moonProgress) {
    const elevation = Math.sin(moonProgress * Math.PI); // 0 at rise/set, 1 at peak
    return MOON_DAYLIGHT_OPACITY_HORIZON
      - elevation * (MOON_DAYLIGHT_OPACITY_HORIZON - MOON_DAYLIGHT_OPACITY_ZENITH);
  }

  // The arc is a half sine wave from horizon to horizon. Its baseline (the
  // y value at progress 0 and 1, where sin is 0) has to sit below both the
  // visible frame and HorizonUI's fixture (horizon.js) so the body is
  // actually hidden at each end, not just low on screen -- see TODO.md
  // item 1. Peak is unchanged from the original formula (highest point in
  // the sky at progress 0.5). Shared by both bodies.
  const ARC_PEAK_YPCT = 18;
  const ARC_HIDDEN_YPCT = 115;

  function arcPosition(progress) {
    const xPct = 8 + progress * 84;
    const yPct = ARC_HIDDEN_YPCT - Math.sin(progress * Math.PI) * (ARC_HIDDEN_YPCT - ARC_PEAK_YPCT);
    return { xPct, yPct };
  }

  // Moon phase shading: a classic two-circle trick. #celestial-moon clips
  // to a circle (overflow: hidden + border-radius: 50%) and its ::after is
  // a same-size dark circle, shifted horizontally by this fraction of the
  // disc's own width. At 0 the two circles coincide exactly (new moon, all
  // dark); at ±1 the shadow circle has moved completely off the disc (full
  // moon, all lit); in between, the visible sliver of the lit disc is a
  // true crescent/gibbous shape, not an approximation. Sign picks which
  // side the shadow retreats to: negative while waxing (phase < 0.5, lit
  // limb grows on the right), positive while waning (lit limb grows on
  // the left). Magnitude is the standard illuminated-fraction formula.
  function moonShadowOffset(phase) {
    const illuminated = (1 - Math.cos(2 * Math.PI * phase)) / 2;
    return phase < 0.5 ? -illuminated : illuminated;
  }

  // renderDisplay runs once per animation frame (~60/sec), but the phase
  // itself only moves meaningfully over game-hours -- recomputing the
  // shadow offset and writing the custom property on every single frame
  // is pure waste for a value that's effectively static frame-to-frame.
  // Recalibrated at most once per this many game-hours; between
  // recalibrations the moon just keeps whatever shape it last got.
  const SHADOW_RECALIBRATE_GAME_MS = 12 * 3600 * 1000;

  const CelestialUI = {
    id: 'celestial',
    root: null,
    sunEl: null,
    moonEl: null,
    lastShadowGameTime: null,

    mount(container) {
      // One wrapper node so this module still has exactly one root to hand
      // back and tear down, per the UIModule contract, even though it now
      // draws two independent bodies into it.
      this.root = document.createElement('div');
      this.root.id = 'celestial';
      container.appendChild(this.root);

      this.sunEl = document.createElement('div');
      this.sunEl.id = 'celestial-sun';
      this.sunEl.className = 'celestial-body sun';
      this.root.appendChild(this.sunEl);

      this.moonEl = document.createElement('div');
      this.moonEl.id = 'celestial-moon';
      this.moonEl.className = 'celestial-body moon';
      this.root.appendChild(this.moonEl);

      return this.root;
    },

    renderDisplay(state, info) {
      // No TimeInfoUI registered, no clock to render from: skip the frame
      // rather than throw (Specification/module-boundaries.md, client rule).
      if (!info) return;

      const obscured = OBSCURED.includes(state.world.environment.weather.currentWeather.id);
      const dimFactor = obscured ? 0.2 : 1;

      if (info.isDaytime) {
        const { xPct, yPct } = arcPosition(info.dayProgress);
        this.sunEl.style.left = `${xPct}%`;
        this.sunEl.style.top = `${yPct}%`;
        this.sunEl.style.opacity = String(dimFactor);
      } else {
        this.sunEl.style.opacity = '0';
      }

      if (info.isMoonUp) {
        const { xPct, yPct } = arcPosition(info.moonProgress);
        this.moonEl.style.left = `${xPct}%`;
        this.moonEl.style.top = `${yPct}%`;
        const moonDaylightFactor = info.isDaytime ? moonDaylightOpacity(info.moonProgress) : 1;
        this.moonEl.style.opacity = String(dimFactor * moonDaylightFactor);
        this.moonEl.classList.toggle('is-daytime', info.isDaytime);

        const gameTime = state.world.environment.time.gameTime;
        const dueForRecalibration = this.lastShadowGameTime === null
          || Math.abs(gameTime - this.lastShadowGameTime) >= SHADOW_RECALIBRATE_GAME_MS;
        if (dueForRecalibration) {
          this.moonEl.style.setProperty('--moon-shadow-offset', moonShadowOffset(state.world.environment.moon.phase));
          this.lastShadowGameTime = gameTime;
        }
      } else {
        this.moonEl.style.opacity = '0';
      }
    },

    destroy() {
      if (this.root) this.root.remove();
      this.root = null;
      this.sunEl = null;
      this.moonEl = null;
      this.lastShadowGameTime = null;
    }
  };

  window.WT.registerDisplayModule(CelestialUI);
})();
