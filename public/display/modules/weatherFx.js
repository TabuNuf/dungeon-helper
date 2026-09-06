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

  // Instead of yanking existing clouds out immediately on a weather change,
  // let each one finish its current lap: its CSS animation keeps looping
  // exactly as it already was, and this just schedules its removal for the
  // moment it would naturally cross the right edge (translateX(120vw)) and
  // loop back to the left -- so it disappears off-screen instead of
  // snapping away mid-sky.
  function retireClouds(container) {
    Array.from(container.children).forEach((wrapper) => {
      if (wrapper.dataset.retiring) return;
      wrapper.dataset.retiring = '1';
      const duration = parseFloat(wrapper.dataset.duration);
      const offset = parseFloat(wrapper.dataset.offset);
      const spawnedAt = parseFloat(wrapper.dataset.spawnedAt);
      const elapsedSinceSpawn = (Date.now() - spawnedAt) / 1000;
      const elapsedInCycle = (offset + elapsedSinceSpawn) % duration;
      const remaining = duration - elapsedInCycle;
      setTimeout(() => wrapper.remove(), remaining * 1000);
    });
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
  // The shape matters as much as the endpoints. Interpolating linearly
  // between "still" and "racing" would have the sky already moving briskly
  // at a light breeze, since the calm end dominates the average. Scaling
  // the *rate* by a high power of windPct instead keeps clouds nearly
  // parked until wind is well up, then accelerates hard: a lap takes
  // 400-700s at windPct 0 (still, to the eye), still 320-560s at 0.15,
  // 12-22s at 0.5, and 0.8-1.4s at 1.
  const CLOUD_CALM_S = [400, 700];
  const CLOUD_RATE_MAX = 500; // how many times its dead-calm rate a cloud drifts at full wind
  const CLOUD_RATE_EXP = 4; // how late the acceleration arrives; higher keeps low wind stiller

  function cloudDuration(roll, windPct) {
    const w = Math.max(0, Math.min(1, Number(windPct) || 0));
    const rate = 1 + (CLOUD_RATE_MAX - 1) * Math.pow(w, CLOUD_RATE_EXP);
    return (CLOUD_CALM_S[0] + roll * (CLOUD_CALM_S[1] - CLOUD_CALM_S[0])) / rate;
  }

  // Wind changed but the weather category didn't, so the clouds already in
  // the sky need the new speed without being torn down and rebuilt (which
  // would visibly restart the whole layer for what is meant to be a
  // gradual change). Retiming a running animation naively makes it jump,
  // because the elapsed time stays put while the duration under it moves;
  // so each one's progress through its lap is measured first and restored
  // afterwards, and the bookkeeping retireClouds relies on is rewritten to
  // match. Clouds already retiring are left alone -- they're mid-exit.
  function retimeClouds(container, windPct) {
    Array.from(container.children).forEach((wrapper) => {
      if (wrapper.dataset.retiring) return;
      const roll = parseFloat(wrapper.dataset.roll);
      if (!Number.isFinite(roll)) return;
      const next = cloudDuration(roll, windPct);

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

  // On the very first population of the layer, clouds are seeded mid-drift
  // (negative random delay) so the sky isn't empty on load. On every
  // subsequent call -- i.e. a real weather-category change -- `startOffscreen`
  // pins every new cloud's delay to 0 instead, so it visibly drifts in from
  // the left edge rather than popping in already mid-screen. Spawn timing
  // is recorded on the wrapper so `retireClouds` can later work out exactly
  // when each cloud reaches the right edge of its loop.
  function buildClouds(container, { count, dark, scale, windPct, startOffscreen }) {
    for (let i = 0; i < count; i++) {
      const wrapper = document.createElement('div');
      wrapper.className = 'cloud-drift';
      wrapper.style.position = 'absolute';
      wrapper.style.top = `${5 + Math.random() * 35}%`;
      wrapper.style.left = '0';
      // The roll is kept rather than the resulting duration: it's this
      // cloud's fixed place inside the speed range, so a later wind change
      // can recompute its lap time (retimeClouds) without shuffling it
      // relative to its neighbours, and without the layer having to be
      // rebuilt to pick the new wind up.
      const roll = Math.random();
      const duration = cloudDuration(roll, windPct);
      const offset = startOffscreen ? 0 : Math.random() * duration;
      wrapper.style.animationDuration = `${duration}s`;
      wrapper.style.animationDelay = `-${offset}s`;
      wrapper.dataset.spawnedAt = String(Date.now());
      wrapper.dataset.roll = String(roll);
      wrapper.dataset.duration = String(duration);
      wrapper.dataset.offset = String(offset);

      const puffs = [
        { dx: 0, dy: 0, w: 14, h: 8 },
        { dx: 8, dy: -3, w: 10, h: 7 },
        { dx: -6, dy: 2, w: 9, h: 6 },
        { dx: 16, dy: 2, w: 8, h: 6 }
      ];
      const s = scale * (0.7 + Math.random() * 0.6);
      puffs.forEach((p) => {
        const puff = document.createElement('div');
        puff.className = 'cloud' + (dark ? ' dark' : '');
        puff.style.width = `${p.w * s}vmin`;
        puff.style.height = `${p.h * s}vmin`;
        puff.style.left = `${p.dx * s}vmin`;
        puff.style.top = `${p.dy * s}vmin`;
        wrapper.appendChild(puff);
      });
      container.appendChild(wrapper);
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

  const CLOUD_PLANS = {
    'partly-cloudy': { count: 3, dark: false, scale: 1 },
    // Was keyed 'cloud', which no region id ever produces (the real id is
    // 'overcast') -- a pre-existing dead key found while touching this
    // file, fixed here.
    overcast: { count: 6, dark: false, scale: 1.3 },
    rain: { count: 6, dark: true, scale: 1.3 },
    mixed: { count: 6, dark: true, scale: 1.35 },
    storm: { count: 8, dark: true, scale: 1.6 },
    snow: { count: 5, dark: false, scale: 1.2 },
    blizzard: { count: 7, dark: true, scale: 1.5 }
  };

  const WeatherFxUI = {
    id: 'weatherFx',
    root: null,
    clouds: null,
    precip: null,
    fog: null,
    flash: null,
    lastRenderedKey: null,
    lastWeatherId: null,
    lastCloudWindPct: null,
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

    // Rebuild weather effect layers only when the weather category, the
    // precipitation mix, or the wind meaningfully changes (all bucketed to
    // the nearest 5% so this doesn't fire every single walk step) --
    // otherwise the continuous rain/snow/wind blending would only ever
    // apply on the first frame of a given label and then freeze.
    //
    // Clouds are handled separately from that same key, keyed only off
    // `weatherId`: a wind- or precip-only change (e.g. a gust bucket
    // ticking over) shouldn't wipe and rebuild the cloud layer, only an
    // actual category change should -- and even then, existing clouds
    // retire in place (see `retireClouds`) rather than vanishing instantly.
    //
    // That used to mean wind changes didn't reach the clouds at all: drift
    // speed was baked into each cloud when it was built, so winding the GM
    // panel from a breeze to a hurricane left the whole sky sliding along
    // at its original pace until the weather category happened to change
    // (todos/archive/done-2026-09-06-clouds-ignore-wind-changes.md). The
    // rebuild is still category-only; a wind change now re-times the
    // clouds already up there in place instead.
    applyWeatherEffects(weatherId, precipitation, windPct) {
      const key = `${weatherId}:${Math.round(precipitation.rainFraction * 20)}:${Math.round(precipitation.snowFraction * 20)}:${Math.round(precipitation.intensity * 20)}:${Math.round(windPct * 20)}`;
      if (key === this.lastRenderedKey) return;
      this.lastRenderedKey = key;

      if (weatherId !== this.lastWeatherId) {
        const isInitial = this.lastWeatherId === null;
        this.lastWeatherId = weatherId;
        if (isInitial) clearLayer(this.clouds);
        else retireClouds(this.clouds);
        if (CLOUD_PLANS[weatherId]) {
          buildClouds(this.clouds, { ...CLOUD_PLANS[weatherId], windPct, startOffscreen: !isInitial });
        }
      } else if (windPct !== this.lastCloudWindPct) {
        retimeClouds(this.clouds, windPct);
      }
      this.lastCloudWindPct = windPct;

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
      this.applyWeatherEffects(weather.currentWeather.id, weather.precipitation, weather.windPct);
      this.syncLightning(!!weather.lightningActive);
    },

    destroy() {
      this.stopFlashing();
      if (this.root) this.root.remove();
      this.root = this.clouds = this.precip = this.fog = this.flash = null;
      this.lastRenderedKey = null;
      this.lastWeatherId = null;
      this.lastCloudWindPct = null;
      this.lightningActive = false;
    }
  };

  window.WT.registerDisplayModule(WeatherFxUI);
})();
