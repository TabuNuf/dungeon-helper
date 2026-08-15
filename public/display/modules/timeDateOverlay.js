// TimeDateOverlayUI — the #hud block: the big clock, the date/season row,
// and the current weather icon/label/temperature. Step 4 turns this into a
// position: fixed corner overlay; for now it keeps the exact markup and
// CSS hooks the old display.js used.
//
// The weather row also carries a small snow-accumulation readout
// (state.weather.snowAccumulation, cm), shown only once there's a
// nonzero amount on the ground and hidden again once it melts back to
// nothing -- same "only there when it's true" behavior forecast-label
// already uses. It stays styled as quietly as the rest of the row; per
// Specification/README.md's ambient-over-legible stance, the ground-snow
// layer itself is meant to carry this at a glance, and this is a small
// concession for the times someone deliberately looks.
(function () {
  const ICONS = {
    sun: '☀️',
    'partly-cloudy': '🌤️',
    cloud: '☁️',
    rain: '🌧️',
    storm: '⛈️',
    fog: '🌫️',
    snow: '🌨️',
    sandstorm: '💨',
    blizzard: '❄️'
  };

  const TimeDateOverlayUI = {
    id: 'timeDateOverlay',
    hud: null,
    clockTime: null,
    dateStr: null,
    seasonStr: null,
    weatherIcon: null,
    weatherText: null,
    weatherTemp: null,
    snowAccum: null,

    mount(container) {
      this.hud = document.createElement('div');
      this.hud.id = 'hud';

      const clock = document.createElement('div');
      clock.id = 'clock';
      this.clockTime = document.createElement('span');
      this.clockTime.id = 'clock-time';
      this.clockTime.textContent = '--:--';
      clock.appendChild(this.clockTime);

      const dateRow = document.createElement('div');
      dateRow.id = 'date-row';
      this.dateStr = document.createElement('span');
      this.dateStr.id = 'date-str';
      this.dateStr.textContent = '-';
      this.seasonStr = document.createElement('span');
      this.seasonStr.id = 'season-str';
      this.seasonStr.textContent = '-';
      dateRow.appendChild(this.dateStr);
      dateRow.appendChild(this.seasonStr);

      const weatherRow = document.createElement('div');
      weatherRow.id = 'weather-row';
      this.weatherIcon = document.createElement('span');
      this.weatherIcon.id = 'weather-icon';
      this.weatherIcon.className = 'icon';
      this.weatherText = document.createElement('span');
      this.weatherText.id = 'weather-text';
      this.weatherText.textContent = '-';
      this.weatherTemp = document.createElement('span');
      this.weatherTemp.id = 'weather-temp';
      this.snowAccum = document.createElement('span');
      this.snowAccum.id = 'snow-accum';
      this.snowAccum.classList.add('hidden');
      weatherRow.appendChild(this.weatherIcon);
      weatherRow.appendChild(this.weatherText);
      weatherRow.appendChild(this.weatherTemp);
      weatherRow.appendChild(this.snowAccum);

      this.hud.appendChild(clock);
      this.hud.appendChild(dateRow);
      this.hud.appendChild(weatherRow);
      container.appendChild(this.hud);
      return this.hud;
    },

    renderDisplay(state, info) {
      this.clockTime.textContent = info.timeStr;
      this.dateStr.textContent = info.dateStr;
      this.seasonStr.textContent = state.season.season;
      this.weatherIcon.textContent = ICONS[state.weather.currentWeather.icon] || '';
      this.weatherText.textContent = state.weather.currentWeather.label;
      this.weatherTemp.textContent = `${Math.round(state.weather.temperatureC)}°C`;

      const accumulation = state.weather.snowAccumulation ?? 0;
      if (accumulation > 0.05) {
        this.snowAccum.textContent = `❄ ${accumulation.toFixed(1)}cm`;
        this.snowAccum.classList.remove('hidden');
      } else {
        this.snowAccum.classList.add('hidden');
      }
    },

    destroy() {
      if (this.hud) this.hud.remove();
      this.hud = this.clockTime = this.dateStr = this.seasonStr = null;
      this.weatherIcon = this.weatherText = this.weatherTemp = this.snowAccum = null;
    }
  };

  window.WT.registerDisplayModule(TimeDateOverlayUI);
})();
