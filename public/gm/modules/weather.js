// WeatherUI — the climate dropdown, the weather-option buttons, the lock
// badge, and the auto (release-lock) button.
(function () {
  const WeatherUI = {
    id: 'weather',
    send: null,
    climateSelect: null,
    currentWeatherLabel: null,
    lockBadge: null,
    autoBtn: null,
    weatherOptions: null,
    lastClimateId: null,

    mount(container) {
      const section = document.createElement('section');
      section.className = 'panel';
      section.id = 'weather-panel';
      section.innerHTML = `
        <h2>Climate &amp; Weather</h2>
        <div class="row">
          <label>Climate:
            <select id="climate-select"></select>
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

      this.climateSelect = section.querySelector('#climate-select');
      this.currentWeatherLabel = section.querySelector('#current-weather-label');
      this.lockBadge = section.querySelector('#lock-badge');
      this.autoBtn = section.querySelector('#auto-btn');
      this.weatherOptions = section.querySelector('#weather-options');

      this.climateSelect.addEventListener('change', () => {
        if (!this.send) return;
        this.send({ type: 'weather.setClimate', climateId: this.climateSelect.value });
      });

      this.autoBtn.addEventListener('click', () => {
        if (!this.send) return;
        this.send({ type: 'weather.releaseWeatherLock' });
      });

      this.root = section;
      return section;
    },

    rebuildClimateSelect(state) {
      this.climateSelect.innerHTML = '';
      state.weather.availableClimates.forEach((c) => {
        const opt = document.createElement('option');
        opt.value = c.id;
        opt.textContent = c.name;
        this.climateSelect.appendChild(opt);
      });
      this.climateSelect.value = state.weather.climateId;
    },

    rebuildWeatherOptions(state) {
      this.weatherOptions.innerHTML = '';
      state.weather.weatherOptions.forEach((w) => {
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

      if (state.weather.climateId !== this.lastClimateId) {
        this.lastClimateId = state.weather.climateId;
        this.rebuildClimateSelect(state);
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
      this.root = this.climateSelect = this.currentWeatherLabel = null;
      this.lockBadge = this.autoBtn = this.weatherOptions = null;
      this.send = null;
    }
  };

  window.WT.registerGMModule(WeatherUI);
})();
