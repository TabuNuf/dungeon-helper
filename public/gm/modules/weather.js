// WeatherUI — the region dropdown, the weather-option buttons, the lock
// badge, and the auto (release-lock) button. The dropdown and the option
// buttons now read from state.region (the menu of what's possible here);
// the current pick and lock status still come from state.weather (what
// actually got rolled).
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
      `;
      container.appendChild(section);

      this.regionSelect = section.querySelector('#region-select');
      this.currentWeatherLabel = section.querySelector('#current-weather-label');
      this.lockBadge = section.querySelector('#lock-badge');
      this.autoBtn = section.querySelector('#auto-btn');
      this.weatherOptions = section.querySelector('#weather-options');

      this.regionSelect.addEventListener('change', () => {
        if (!this.send) return;
        this.send({ type: 'region.setRegion', regionId: this.regionSelect.value });
      });

      this.autoBtn.addEventListener('click', () => {
        if (!this.send) return;
        this.send({ type: 'weather.releaseWeatherLock' });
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
    },

    destroy() {
      if (this.root) this.root.remove();
      this.root = this.regionSelect = this.currentWeatherLabel = null;
      this.lockBadge = this.autoBtn = this.weatherOptions = null;
      this.send = null;
    }
  };

  window.WT.registerGMModule(WeatherUI);
})();
