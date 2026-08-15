// WeatherFxUI — clouds, rain, snow, sand, fog tint, and lightning flash.
// Since the weather-axis redesign (see modules/weatherModule.js), rain and
// snow are no longer picked wholesale by id: `state.weather.precipitation`
// carries continuous rainFraction/snowFraction/intensity, and both particle
// systems are built proportionally every time that changes -- this is what
// makes the 'mixed' (sleet) band actually look mixed rather than being a
// label with no visual behind it. Lightning is driven independently off
// `state.weather.lightningActive`, not off the synthesized id, since
// lightning can now fire without rain (heavy cloud alone).
(function () {
  function clearLayer(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function buildClouds(container, { count, dark, scale }) {
    clearLayer(container);
    for (let i = 0; i < count; i++) {
      const wrapper = document.createElement('div');
      wrapper.className = 'cloud-drift';
      wrapper.style.position = 'absolute';
      wrapper.style.top = `${5 + Math.random() * 35}%`;
      wrapper.style.left = '0';
      const duration = 45 + Math.random() * 40;
      wrapper.style.animationDuration = `${duration}s`;
      wrapper.style.animationDelay = `-${Math.random() * duration}s`;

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
  function buildPrecipitation(container, { rainFraction, snowFraction, intensity, windy }) {
    const rainCount = Math.round(150 * intensity * rainFraction);
    const snowCount = Math.round(170 * intensity * snowFraction);
    if (rainCount > 0) buildRain(container, { count: rainCount, heavy: windy });
    if (snowCount > 0) buildSnow(container, { count: snowCount, blizzard: windy });
  }

  function buildRain(container, { count, heavy }) {
    for (let i = 0; i < count; i++) {
      const drop = document.createElement('div');
      drop.className = 'raindrop';
      drop.style.left = `${Math.random() * 100}%`;
      const duration = heavy ? 0.45 + Math.random() * 0.3 : 0.8 + Math.random() * 0.5;
      drop.style.animationDuration = `${duration}s`;
      drop.style.animationDelay = `-${Math.random() * duration}s`;
      drop.style.opacity = String(0.4 + Math.random() * 0.5);
      container.appendChild(drop);
    }
  }

  function buildSnow(container, { count, blizzard }) {
    for (let i = 0; i < count; i++) {
      const flake = document.createElement('div');
      flake.className = 'snowflake';
      flake.style.left = `${Math.random() * 100}%`;
      const duration = blizzard ? 1.5 + Math.random() * 1.5 : 4 + Math.random() * 5;
      flake.style.animationDuration = `${duration}s`;
      flake.style.animationDelay = `-${Math.random() * duration}s`;
      flake.style.setProperty('--drift', `${(blizzard ? 20 : 4) * (Math.random() * 2 - 1)}vw`);
      const size = 0.4 + Math.random() * (blizzard ? 1.2 : 0.8);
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

    // Rebuild weather effect layers only when the weather category *or*
    // the precipitation mix meaningfully changes (bucketed to the nearest
    // 5% so this doesn't fire every single walk step) -- otherwise the
    // continuous rain/snow blending would only ever apply on the first
    // frame of a given label and then freeze.
    applyWeatherEffects(weatherId, precipitation) {
      const key = `${weatherId}:${Math.round(precipitation.rainFraction * 20)}:${Math.round(precipitation.snowFraction * 20)}:${Math.round(precipitation.intensity * 20)}`;
      if (key === this.lastRenderedKey) return;
      this.lastRenderedKey = key;

      clearLayer(this.clouds);
      clearLayer(this.precip);
      this.fog.className = '';

      if (CLOUD_PLANS[weatherId]) buildClouds(this.clouds, CLOUD_PLANS[weatherId]);

      const windy = weatherId === 'storm' || weatherId === 'blizzard';
      buildPrecipitation(this.precip, { ...precipitation, windy });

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
      this.applyWeatherEffects(state.weather.currentWeather.id, state.weather.precipitation);
      this.syncLightning(!!state.weather.lightningActive);
    },

    destroy() {
      this.stopFlashing();
      if (this.root) this.root.remove();
      this.root = this.clouds = this.precip = this.fog = this.flash = null;
      this.lastRenderedKey = null;
      this.lightningActive = false;
    }
  };

  window.WT.registerDisplayModule(WeatherFxUI);
})();
