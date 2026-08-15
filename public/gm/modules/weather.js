// WeatherUI — a numeric control per weather axis (temperature, cloud
// cover, wind, lightning), each with its own set/auto pair and lock
// badge, grouped into clearly separated subsections (the "cleaner
// layout... visually separates these" ask, TODO.md item 7). The region
// dropdown and the deeper per-region settings now live in
// public/gm/modules/region.js -- this panel is scoped to the currently
// rolling weather state. There's no more "name" to lock or pick from a
// preset grid -- the current-weather label below is always the live
// synthesis of whatever the four axes currently are.
(function () {
  const WeatherUI = {
    id: 'weather',
    send: null,
    currentWeatherLabel: null,

    tempInput: null,
    tempSetBtn: null,
    tempLockBadge: null,
    tempAutoBtn: null,

    cloudInput: null,
    cloudSetBtn: null,
    cloudLockBadge: null,
    cloudAutoBtn: null,

    windInput: null,
    windSetBtn: null,
    windBandLabel: null,
    windLockBadge: null,
    windAutoBtn: null,

    lightningToggleBtn: null,
    lightningLockBadge: null,
    lightningAutoBtn: null,

    precipLabel: null,
    snowDepthLabel: null,

    mount(container) {
      const section = document.createElement('section');
      section.className = 'panel';
      section.id = 'weather-panel';
      section.innerHTML = `
        <h2>Weather</h2>
        <div class="row">
          <span class="row-label">Current weather:</span>
          <span id="current-weather-label">-</span>
        </div>

        <hr class="section-divider" />
        <h3 class="section-heading">Temperature</h3>
        <div class="row">
          <input id="temp-input" type="number" step="1" style="width:5em" />&nbsp;&deg;C
          <button id="temp-set-btn">Set</button>
          <span id="temp-lock-badge" class="badge locked hidden">manually set</span>
        </div>
        <div class="row">
          <button id="temp-auto-btn" class="hidden">Let temperature change automatically again</button>
        </div>

        <hr class="section-divider" />
        <h3 class="section-heading">Cloud &amp; Precipitation</h3>
        <div class="row">
          <span class="row-label">Cloud cover:</span>
          <input id="cloud-input" type="number" step="1" min="0" max="100" style="width:5em" />&nbsp;%
          <button id="cloud-set-btn">Set</button>
          <span id="cloud-lock-badge" class="badge locked hidden">manually set</span>
        </div>
        <div class="row">
          <button id="cloud-auto-btn" class="hidden">Let cloud cover change automatically again</button>
        </div>
        <div class="row">
          <span class="row-label">Precipitation:</span>
          <span id="precip-label">-</span>
        </div>
        <div class="row">
          <span class="row-label">Snow depth:</span>
          <span id="snow-depth-label">-</span>
        </div>

        <hr class="section-divider" />
        <h3 class="section-heading">Wind</h3>
        <div class="row">
          <input id="wind-input" type="number" step="1" min="0" max="100" style="width:5em" />&nbsp;%
          (<span id="wind-band-label">-</span>)
          <button id="wind-set-btn">Set</button>
          <span id="wind-lock-badge" class="badge locked hidden">manually set</span>
        </div>
        <div class="row">
          <button id="wind-auto-btn" class="hidden">Let wind change automatically again</button>
        </div>

        <hr class="section-divider" />
        <h3 class="section-heading">Lightning</h3>
        <div class="row">
          <button id="lightning-toggle-btn" class="toggle-btn">Force on</button>
          <span id="lightning-lock-badge" class="badge locked hidden">manually set</span>
        </div>
        <div class="row">
          <button id="lightning-auto-btn" class="hidden">Let lightning happen automatically again</button>
        </div>
      `;
      container.appendChild(section);

      this.currentWeatherLabel = section.querySelector('#current-weather-label');

      this.tempInput = section.querySelector('#temp-input');
      this.tempSetBtn = section.querySelector('#temp-set-btn');
      this.tempLockBadge = section.querySelector('#temp-lock-badge');
      this.tempAutoBtn = section.querySelector('#temp-auto-btn');

      this.cloudInput = section.querySelector('#cloud-input');
      this.cloudSetBtn = section.querySelector('#cloud-set-btn');
      this.cloudLockBadge = section.querySelector('#cloud-lock-badge');
      this.cloudAutoBtn = section.querySelector('#cloud-auto-btn');

      this.windInput = section.querySelector('#wind-input');
      this.windSetBtn = section.querySelector('#wind-set-btn');
      this.windBandLabel = section.querySelector('#wind-band-label');
      this.windLockBadge = section.querySelector('#wind-lock-badge');
      this.windAutoBtn = section.querySelector('#wind-auto-btn');

      this.lightningToggleBtn = section.querySelector('#lightning-toggle-btn');
      this.lightningLockBadge = section.querySelector('#lightning-lock-badge');
      this.lightningAutoBtn = section.querySelector('#lightning-auto-btn');

      this.precipLabel = section.querySelector('#precip-label');
      this.snowDepthLabel = section.querySelector('#snow-depth-label');

      this.tempSetBtn.addEventListener('click', () => {
        if (!this.send || this.tempInput.value === '') return;
        this.send({ type: 'weather.setTemperature', temperatureC: Number(this.tempInput.value) });
      });
      this.tempAutoBtn.addEventListener('click', () => {
        if (!this.send) return;
        this.send({ type: 'weather.releaseTemperatureLock' });
      });

      this.cloudSetBtn.addEventListener('click', () => {
        if (!this.send || this.cloudInput.value === '') return;
        this.send({ type: 'weather.setCloudCover', cloudPct: Number(this.cloudInput.value) });
      });
      this.cloudAutoBtn.addEventListener('click', () => {
        if (!this.send) return;
        this.send({ type: 'weather.releaseCloudLock' });
      });

      this.windSetBtn.addEventListener('click', () => {
        if (!this.send || this.windInput.value === '') return;
        this.send({ type: 'weather.setWind', windPct: Number(this.windInput.value) });
      });
      this.windAutoBtn.addEventListener('click', () => {
        if (!this.send) return;
        this.send({ type: 'weather.releaseWindLock' });
      });

      this.lightningToggleBtn.addEventListener('click', () => {
        if (!this.send) return;
        this.send({ type: 'weather.setLightning', active: !this.lastLightningActive });
      });
      this.lightningAutoBtn.addEventListener('click', () => {
        if (!this.send) return;
        this.send({ type: 'weather.releaseLightningLock' });
      });

      this.root = section;
      return section;
    },

    renderGM(state, send) {
      this.send = send;

      this.currentWeatherLabel.textContent = state.weather.currentWeather.label;

      // Don't clobber inputs while the GM is mid-edit: only overwrite a
      // number box when it isn't currently focused.
      if (document.activeElement !== this.tempInput) {
        this.tempInput.value = Math.round(state.weather.temperatureC);
      }
      this.tempLockBadge.classList.toggle('hidden', !state.weather.manualTemperatureLock);
      this.tempAutoBtn.classList.toggle('hidden', !state.weather.manualTemperatureLock);

      if (document.activeElement !== this.cloudInput) {
        this.cloudInput.value = Math.round(state.weather.cloudCover * 100);
      }
      this.cloudLockBadge.classList.toggle('hidden', !state.weather.manualCloudLock);
      this.cloudAutoBtn.classList.toggle('hidden', !state.weather.manualCloudLock);

      if (document.activeElement !== this.windInput) {
        this.windInput.value = Math.round(state.weather.windPct * 100);
      }
      this.windBandLabel.textContent = state.weather.windLevel;
      this.windLockBadge.classList.toggle('hidden', !state.weather.manualWindLock);
      this.windAutoBtn.classList.toggle('hidden', !state.weather.manualWindLock);

      this.lastLightningActive = state.weather.lightningActive;
      this.lightningToggleBtn.textContent = state.weather.lightningActive ? 'Force off' : 'Force on';
      this.lightningToggleBtn.classList.toggle('running', state.weather.lightningActive);
      this.lightningLockBadge.classList.toggle('hidden', !state.weather.manualLightningLock);
      this.lightningAutoBtn.classList.toggle('hidden', !state.weather.manualLightningLock);

      const { rainFraction, snowFraction, intensity } = state.weather.precipitation;
      this.precipLabel.textContent =
        intensity > 0
          ? `${Math.round(intensity * 100)}% intensity (${Math.round(rainFraction * 100)}% rain / ${Math.round(snowFraction * 100)}% snow)`
          : 'none';
      this.snowDepthLabel.textContent = `${state.weather.snowAccumulation.toFixed(1)} cm`;
    },

    destroy() {
      if (this.root) this.root.remove();
      this.root = this.currentWeatherLabel = null;
      this.tempInput = this.tempSetBtn = this.tempLockBadge = this.tempAutoBtn = null;
      this.cloudInput = this.cloudSetBtn = this.cloudLockBadge = this.cloudAutoBtn = null;
      this.windInput = this.windSetBtn = this.windBandLabel = this.windLockBadge = this.windAutoBtn = null;
      this.lightningToggleBtn = this.lightningLockBadge = this.lightningAutoBtn = null;
      this.precipLabel = this.snowDepthLabel = null;
      this.send = null;
    }
  };

  window.WT.registerGMModule(WeatherUI);
})();
