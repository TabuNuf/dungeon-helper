// TimeDateOverlayUI — the #hud block: the big clock, the date/season row,
// and the current weather icon/label. Step 4 turns this into a
// position: fixed corner overlay; for now it keeps the exact markup and
// CSS hooks the old display.js used.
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
      weatherRow.appendChild(this.weatherIcon);
      weatherRow.appendChild(this.weatherText);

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
    },

    destroy() {
      if (this.hud) this.hud.remove();
      this.hud = this.clockTime = this.dateStr = this.seasonStr = null;
      this.weatherIcon = this.weatherText = null;
    }
  };

  window.WT.registerDisplayModule(TimeDateOverlayUI);
})();
