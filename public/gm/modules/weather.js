// WeatherUI — a numeric control per weather axis (temperature, cloud
// cover, wind, lightning), each with its own set/auto pair and lock
// badge, grouped into clearly separated subsections (the "cleaner
// layout... visually separates these" ask, TODO.md item 7). The region
// dropdown and the deeper per-region settings now live in
// public/gm/modules/region.js -- this panel is scoped to the currently
// rolling weather state. There's no more single "name" to lock -- the
// current-weather label below is always the live synthesis of whatever
// the four axes currently are.
//
// Three scales meet at the wind control, which is why it has two labels
// under it rather than one. The input is a percentage of the engine's
// `windPct`; the parenthesized band is the engine's own internal
// `windLevel` (calm/breezy/strong/gale), which is what gates phenomena and
// weather synthesis; and "Players see" is the m/s + Beaufort figure the
// tablet display shows the table, via the shared scale in
// `public/shared/wind.js`. Before that last one existed, typing 50 here
// and reading "10.0 m/s" off the display looked like the two screens
// disagreed rather than like a percentage doing its job.
//
// Quick presets (TODO.md item 7's last bullet, restored): unlike the old
// weatherStates grid, a preset here isn't a discrete state id to roll --
// it's a canned combination of axis values, sent as the same
// weather.setTemperature/setCloudCover/setWind/setLightning messages the
// individual controls below already use (so it locks every axis it
// touches exactly like typing the numbers in by hand would). Values are
// chosen to synthesize correctly regardless of the active region's own
// tuning: CLOUD_CLEAR_MAX/CLOUD_PARTLY_CLOUDY_MAX below mirror the fixed
// (non-region-tunable) thresholds in modules/weatherModule.js, while the
// precipitation presets use a cloud cover high enough to clear any
// region's own (tunable) precipitation.cloudThreshold, and force lightning
// directly rather than relying on the region's lightning threshold.
// Temperature is only forced for the four presets whose classification
// depends on the freeze band (rain/mixed/snow/blizzard;
// storm reuses rain's warm side) -- clear/partly-cloudy/overcast don't
// depend on temperature at all, so those leave it untouched.
const CLOUD_CLEAR_MAX = 0.15;
const CLOUD_PARTLY_CLOUDY_MAX = 0.5;

const WEATHER_PRESETS = [
  { id: 'clear', cloudPct: Math.round(CLOUD_CLEAR_MAX * 50), windPct: 15, lightning: false, temperatureC: null },
  {
    id: 'partly-cloudy',
    cloudPct: Math.round(((CLOUD_CLEAR_MAX + CLOUD_PARTLY_CLOUDY_MAX) / 2) * 100),
    windPct: 20,
    lightning: false,
    temperatureC: null
  },
  { id: 'overcast', cloudPct: Math.round(CLOUD_PARTLY_CLOUDY_MAX * 100) + 10, windPct: 25, lightning: false, temperatureC: null },
  { id: 'rain', cloudPct: 90, windPct: 40, lightning: false, temperatureC: 12 },
  { id: 'mixed', cloudPct: 90, windPct: 30, lightning: false, temperatureC: 1.5 },
  { id: 'snow', cloudPct: 90, windPct: 40, lightning: false, temperatureC: -4 },
  { id: 'storm', cloudPct: 95, windPct: 80, lightning: true, temperatureC: 12 },
  { id: 'blizzard', cloudPct: 95, windPct: 80, lightning: false, temperatureC: -4 }
];

(function () {
  const WeatherUI = {
    id: 'weather',
    name: 'Weather',
    send: null,
    currentWeatherLabel: null,
    forecastBadge: null,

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
    windSpeedLabel: null,
    windLockBadge: null,
    windAutoBtn: null,

    lightningToggleBtn: null,
    lightningLockBadge: null,
    lightningAutoBtn: null,

    phenomenonLockBtn: null,
    phenomenonLockBadge: null,
    phenomenonAutoBtn: null,

    precipLabel: null,
    snowDepthLabel: null,
    presetButtons: null,

    mount(container) {
      const section = document.createElement('section');
      section.className = 'panel';
      section.id = 'weather-panel';
      section.innerHTML = `
        <h2>Weather</h2>
        <div class="row">
          <span class="row-label">Current weather:</span>
          <span id="current-weather-label">-</span>
          <span id="forecast-badge" class="badge forecast hidden">change coming soon</span>
        </div>

        <h3 class="section-heading">Quick presets</h3>
        <div id="weather-presets" class="weather-grid"></div>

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
          <span class="row-label">Players see:</span>
          <span id="wind-speed-label">-</span>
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

        <hr class="section-divider" />
        <h3 class="section-heading">Phenomenon</h3>
        <div class="row">
          <span class="row-label">Active:</span>
          <span id="phenomenon-active-label">none</span>
        </div>
        <div class="row">
          <button id="phenomenon-lock-btn">Freeze phenomenon</button>
          <span id="phenomenon-lock-badge" class="badge locked hidden">manually set</span>
        </div>
        <div class="row">
          <button id="phenomenon-auto-btn" class="hidden">Let phenomenon change automatically again</button>
        </div>
      `;
      container.appendChild(section);

      this.currentWeatherLabel = section.querySelector('#current-weather-label');
      this.forecastBadge = section.querySelector('#forecast-badge');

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
      this.windSpeedLabel = section.querySelector('#wind-speed-label');
      this.windLockBadge = section.querySelector('#wind-lock-badge');
      this.windAutoBtn = section.querySelector('#wind-auto-btn');

      this.lightningToggleBtn = section.querySelector('#lightning-toggle-btn');
      this.lightningLockBadge = section.querySelector('#lightning-lock-badge');
      this.lightningAutoBtn = section.querySelector('#lightning-auto-btn');

      this.phenomenonActiveLabel = section.querySelector('#phenomenon-active-label');
      this.phenomenonLockBtn = section.querySelector('#phenomenon-lock-btn');
      this.phenomenonLockBadge = section.querySelector('#phenomenon-lock-badge');
      this.phenomenonAutoBtn = section.querySelector('#phenomenon-auto-btn');

      this.precipLabel = section.querySelector('#precip-label');
      this.snowDepthLabel = section.querySelector('#snow-depth-label');

      const presetsContainer = section.querySelector('#weather-presets');
      this.presetButtons = {};
      WEATHER_PRESETS.forEach((preset) => {
        const btn = document.createElement('button');
        btn.textContent = preset.id;
        btn.addEventListener('click', () => this._applyPreset(preset));
        presetsContainer.appendChild(btn);
        this.presetButtons[preset.id] = btn;
      });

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

      this.windInput.addEventListener('input', () => this._renderWindSpeed());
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

      this.phenomenonLockBtn.addEventListener('click', () => {
        if (!this.send) return;
        this.send({ type: 'weather.lockPhenomenon' });
      });
      this.phenomenonAutoBtn.addEventListener('click', () => {
        if (!this.send) return;
        this.send({ type: 'weather.releasePhenomenonLock' });
      });

      this.root = section;
      return section;
    },

    // Reads the wind box rather than world state so it answers the
    // question the GM is actually asking while typing -- "what is 50
    // worth?" -- before they've pressed Set. renderGM already keeps the
    // box in sync with the server whenever it isn't focused, so outside of
    // a mid-edit this is the live value either way.
    _renderWindSpeed() {
      if (this.windInput.value === '') {
        this.windSpeedLabel.textContent = '-';
        return;
      }
      const wind = window.WT.describeWind(Number(this.windInput.value) / 100);
      this.windSpeedLabel.textContent = `${wind.name} ${wind.ms.toFixed(1)} m/s`;
    },

    // Sends the same per-axis messages the individual controls above use,
    // so a preset locks exactly the axes it sets (temperature only for the
    // presets that need it -- see the WEATHER_PRESETS comment) and leaves
    // everything else, including the GM's other manual locks, untouched.
    _applyPreset(preset) {
      if (!this.send) return;
      if (preset.temperatureC !== null) {
        this.send({ type: 'weather.setTemperature', temperatureC: preset.temperatureC });
      }
      this.send({ type: 'weather.setCloudCover', cloudPct: preset.cloudPct });
      this.send({ type: 'weather.setWind', windPct: preset.windPct });
      this.send({ type: 'weather.setLightning', active: preset.lightning });
    },

    renderGM(state, send) {
      this.send = send;

      const weather = state.world.environment.weather;

      this.currentWeatherLabel.textContent = weather.currentWeather.label;
      this.forecastBadge.classList.toggle('hidden', !weather.forecastPending);

      // The selection is world state; the record it points at is a
      // document. Two stores, one lookup.
      const region = state.documents.region.records[state.world.environment.region.regionId];
      const currentWeatherId = weather.currentWeather.id;
      WEATHER_PRESETS.forEach((preset) => {
        const btn = this.presetButtons[preset.id];
        const label = (region && region.labels && region.labels[preset.id]) || preset.id;
        btn.textContent = label;
        btn.classList.toggle('active', preset.id === currentWeatherId);
      });

      // Don't clobber inputs while the GM is mid-edit: only overwrite a
      // number box when it isn't currently focused.
      if (document.activeElement !== this.tempInput) {
        this.tempInput.value = Math.round(weather.temperatureC);
      }
      this.tempLockBadge.classList.toggle('hidden', !weather.manualTemperatureLock);
      this.tempAutoBtn.classList.toggle('hidden', !weather.manualTemperatureLock);

      if (document.activeElement !== this.cloudInput) {
        this.cloudInput.value = Math.round(weather.cloudCover * 100);
      }
      this.cloudLockBadge.classList.toggle('hidden', !weather.manualCloudLock);
      this.cloudAutoBtn.classList.toggle('hidden', !weather.manualCloudLock);

      if (document.activeElement !== this.windInput) {
        this.windInput.value = Math.round(weather.windPct * 100);
      }
      this.windBandLabel.textContent = weather.windLevel;
      this._renderWindSpeed();
      this.windLockBadge.classList.toggle('hidden', !weather.manualWindLock);
      this.windAutoBtn.classList.toggle('hidden', !weather.manualWindLock);

      this.lastLightningActive = weather.lightningActive;
      this.lightningToggleBtn.textContent = weather.lightningActive ? 'Force off' : 'Force on';
      this.lightningToggleBtn.classList.toggle('running', weather.lightningActive);
      this.lightningLockBadge.classList.toggle('hidden', !weather.manualLightningLock);
      this.lightningAutoBtn.classList.toggle('hidden', !weather.manualLightningLock);

      this.phenomenonActiveLabel.textContent = weather.activePhenomenonId || 'none';
      this.phenomenonLockBtn.classList.toggle('hidden', weather.manualPhenomenonLock);
      this.phenomenonLockBadge.classList.toggle('hidden', !weather.manualPhenomenonLock);
      this.phenomenonAutoBtn.classList.toggle('hidden', !weather.manualPhenomenonLock);

      const { rainFraction, snowFraction, intensity } = weather.precipitation;
      this.precipLabel.textContent =
        intensity > 0
          ? `${Math.round(intensity * 100)}% intensity (${Math.round(rainFraction * 100)}% rain / ${Math.round(snowFraction * 100)}% snow)`
          : 'none';
      this.snowDepthLabel.textContent = `${weather.snowAccumulation.toFixed(1)} cm`;
    },

    destroy() {
      if (this.root) this.root.remove();
      this.root = this.currentWeatherLabel = this.forecastBadge = null;
      this.tempInput = this.tempSetBtn = this.tempLockBadge = this.tempAutoBtn = null;
      this.cloudInput = this.cloudSetBtn = this.cloudLockBadge = this.cloudAutoBtn = null;
      this.windInput = this.windSetBtn = this.windBandLabel = this.windLockBadge = this.windAutoBtn = null;
      this.lightningToggleBtn = this.lightningLockBadge = this.lightningAutoBtn = null;
      this.phenomenonActiveLabel = this.phenomenonLockBtn = this.phenomenonLockBadge = this.phenomenonAutoBtn = null;
      this.precipLabel = this.snowDepthLabel = null;
      this.presetButtons = null;
      this.send = null;
    }
  };

  window.WT.registerGMModule(WeatherUI);
})();
