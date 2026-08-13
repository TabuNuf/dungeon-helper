// WeatherUI — the region dropdown, the weather-option buttons, the lock
// badge, and the auto (release-lock) button. The dropdown and the option
// buttons now read from state.region (the menu of what's possible here);
// the current pick and lock status still come from state.weather (what
// actually got rolled).
//
// Step 8 adds explicit Temperature and Wind controls (open question 2,
// answered: the GM chose separate controls over "name only"). Each axis
// has its own set/auto pair and its own lock badge, mirroring the weather
// name control but reading/writing state.weather.temperatureC /
// windLevel and the matching manualTemperatureLock / manualWindLock
// flags. Cloud cover and snow depth are read-only derived values, shown
// so the GM can see them without cracking open the display.
const WIND_BANDS = ['calm', 'breezy', 'strong', 'gale'];

(function () {
  const WeatherUI = {
    id: 'weather',
    send: null,
    regionSelect: null,
    currentWeatherLabel: null,
    lockBadge: null,
    autoBtn: null,
    weatherOptions: null,
    lastRegionId: null,

    tempInput: null,
    tempSetBtn: null,
    tempLockBadge: null,
    tempAutoBtn: null,

    windSelect: null,
    windSetBtn: null,
    windLockBadge: null,
    windAutoBtn: null,

    cloudCoverLabel: null,
    snowDepthLabel: null,

    mount(container) {
      const section = document.createElement('section');
      section.className = 'panel';
      section.id = 'weather-panel';
      section.innerHTML = `
        <h2>Region &amp; Weather</h2>
        <div class="row">
          <label>Region:
            <select id="region-select"></select>
          </label>
        </div>
        <div class="row">
          <span class="row-label">Current weather:</span>
          <span id="current-weather-label">-</span>
          <span id="lock-badge" class="badge locked hidden">manually set</span>
        </div>
        <div class="row">
          <button id="auto-btn" class="hidden">Let it change automatically again</button>
        </div>
        <div id="weather-options" class="weather-grid"></div>

        <div class="row">
          <span class="row-label">Temperature:</span>
          <input id="temp-input" type="number" step="1" style="width:5em" />&nbsp;&deg;C
          <button id="temp-set-btn">Set</button>
          <span id="temp-lock-badge" class="badge locked hidden">manually set</span>
        </div>
        <div class="row">
          <button id="temp-auto-btn" class="hidden">Let temperature change automatically again</button>
        </div>

        <div class="row">
          <span class="row-label">Wind:</span>
          <select id="wind-select">
            ${WIND_BANDS.map((b) => `<option value="${b}">${b}</option>`).join('')}
          </select>
          <button id="wind-set-btn">Set</button>
          <span id="wind-lock-badge" class="badge locked hidden">manually set</span>
        </div>
        <div class="row">
          <button id="wind-auto-btn" class="hidden">Let wind change automatically again</button>
        </div>

        <div class="row">
          <span class="row-label">Cloud cover:</span>
          <span id="cloud-cover-label">-</span>
        </div>
        <div class="row">
          <span class="row-label">Snow depth:</span>
          <span id="snow-depth-label">-</span>
        </div>
      `;
      container.appendChild(section);

      this.regionSelect = section.querySelector('#region-select');
      this.currentWeatherLabel = section.querySelector('#current-weather-label');
      this.lockBadge = section.querySelector('#lock-badge');
      this.autoBtn = section.querySelector('#auto-btn');
      this.weatherOptions = section.querySelector('#weather-options');

      this.tempInput = section.querySelector('#temp-input');
      this.tempSetBtn = section.querySelector('#temp-set-btn');
      this.tempLockBadge = section.querySelector('#temp-lock-badge');
      this.tempAutoBtn = section.querySelector('#temp-auto-btn');

      this.windSelect = section.querySelector('#wind-select');
      this.windSetBtn = section.querySelector('#wind-set-btn');
      this.windLockBadge = section.querySelector('#wind-lock-badge');
      this.windAutoBtn = section.querySelector('#wind-auto-btn');

      this.cloudCoverLabel = section.querySelector('#cloud-cover-label');
      this.snowDepthLabel = section.querySelector('#snow-depth-label');

      this.regionSelect.addEventListener('change', () => {
        if (!this.send) return;
        this.send({ type: 'region.setRegion', regionId: this.regionSelect.value });
      });

      this.autoBtn.addEventListener('click', () => {
        if (!this.send) return;
        this.send({ type: 'weather.releaseWeatherLock' });
      });

      this.tempSetBtn.addEventListener('click', () => {
        if (!this.send || this.tempInput.value === '') return;
        this.send({ type: 'weather.setTemperature', temperatureC: Number(this.tempInput.value) });
      });

      this.tempAutoBtn.addEventListener('click', () => {
        if (!this.send) return;
        this.send({ type: 'weather.releaseTemperatureLock' });
      });

      this.windSetBtn.addEventListener('click', () => {
        if (!this.send) return;
        this.send({ type: 'weather.setWind', windLevel: this.windSelect.value });
      });

      this.windAutoBtn.addEventListener('click', () => {
        if (!this.send) return;
        this.send({ type: 'weather.releaseWindLock' });
      });

      this.root = section;
      return section;
    },

    rebuildRegionSelect(state) {
      this.regionSelect.innerHTML = '';
      state.region.availableRegions.forEach((r) => {
        const opt = document.createElement('option');
        opt.value = r.id;
        opt.textContent = r.name;
        this.regionSelect.appendChild(opt);
      });
      this.regionSelect.value = state.region.regionId;
    },

    rebuildWeatherOptions(state) {
      this.weatherOptions.innerHTML = '';
      state.region.weatherOptions.forEach((w) => {
        const btn = document.createElement('button');
        btn.textContent = w.label;
        btn.dataset.weatherId = w.id;
        btn.addEventListener('click', () => {
          if (!this.send) return;
          this.send({ type: 'weather.setWeather', weatherId: w.id });
        });
        this.weatherOptions.appendChild(btn);
      });
    },

    renderGM(state, send) {
      this.send = send;

      if (state.region.regionId !== this.lastRegionId) {
        this.lastRegionId = state.region.regionId;
        this.rebuildRegionSelect(state);
        this.rebuildWeatherOptions(state);
      }

      this.currentWeatherLabel.textContent = state.weather.currentWeather.label;
      this.lockBadge.classList.toggle('hidden', !state.weather.manualWeatherLock);
      this.autoBtn.classList.toggle('hidden', !state.weather.manualWeatherLock);

      Array.from(this.weatherOptions.children).forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.weatherId === state.weather.currentWeather.id);
      });

      // Don't clobber the input while the GM is mid-edit: only overwrite
      // the temperature box when it isn't currently focused.
      if (document.activeElement !== this.tempInput) {
        this.tempInput.value = Math.round(state.weather.temperatureC);
      }
      this.tempLockBadge.classList.toggle('hidden', !state.weather.manualTemperatureLock);
      this.tempAutoBtn.classList.toggle('hidden', !state.weather.manualTemperatureLock);

      this.windSelect.value = state.weather.windLevel;
      this.windLockBadge.classList.toggle('hidden', !state.weather.manualWindLock);
      this.windAutoBtn.classList.toggle('hidden', !state.weather.manualWindLock);

      this.cloudCoverLabel.textContent = `${Math.round(state.weather.cloudCover * 100)}%`;
      this.snowDepthLabel.textContent = `${state.weather.snowAccumulation.toFixed(1)} cm`;
    },

    destroy() {
      if (this.root) this.root.remove();
      this.root = this.regionSelect = this.currentWeatherLabel = null;
      this.lockBadge = this.autoBtn = this.weatherOptions = null;
      this.tempInput = this.tempSetBtn = this.tempLockBadge = this.tempAutoBtn = null;
      this.windSelect = this.windSetBtn = this.windLockBadge = this.windAutoBtn = null;
      this.cloudCoverLabel = this.snowDepthLabel = null;
      this.send = null;
    }
  };

  window.WT.registerGMModule(WeatherUI);
})();
