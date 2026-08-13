// WeatherFxUI — clouds, rain, snow, sand, fog tint, and lightning flash.
// Ported unchanged from the old display.js; the only difference is that
// the four layers now live under this module's own root instead of being
// static markup in index.html.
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
    cloud: { count: 6, dark: false, scale: 1.3 },
    rain: { count: 6, dark: true, scale: 1.3 },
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
    lastRenderedWeatherId: null,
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

    // Rebuild weather effect layers only when the weather category
    // changes, so animations don't restart every render tick.
    applyWeatherEffects(weatherId) {
      if (weatherId === this.lastRenderedWeatherId) return;
      this.lastRenderedWeatherId = weatherId;

      clearLayer(this.clouds);
      clearLayer(this.precip);
      this.fog.className = '';
      this.stopFlashing();

      if (CLOUD_PLANS[weatherId]) buildClouds(this.clouds, CLOUD_PLANS[weatherId]);

      if (weatherId === 'rain') buildRain(this.precip, { count: 90, heavy: false });
      if (weatherId === 'storm') {
        buildRain(this.precip, { count: 140, heavy: true });
        this.scheduleFlash();
      }
      if (weatherId === 'snow') buildSnow(this.precip, { count: 70, blizzard: false });
      if (weatherId === 'blizzard') buildSnow(this.precip, { count: 160, blizzard: true });
      if (weatherId === 'sandstorm') buildSand(this.precip, { count: 40 });

      if (weatherId === 'fog') this.fog.className = 'on';
      if (weatherId === 'sandstorm') this.fog.className = 'sand-on';
      if (weatherId === 'blizzard') this.fog.className = 'blizzard-on';
    },

    renderDisplay(state, info) {
      this.applyWeatherEffects(state.weather.currentWeather.id);
    },

    destroy() {
      this.stopFlashing();
      if (this.root) this.root.remove();
      this.root = this.clouds = this.precip = this.fog = this.flash = null;
      this.lastRenderedWeatherId = null;
    }
  };

  window.WT.registerDisplayModule(WeatherFxUI);
})();
