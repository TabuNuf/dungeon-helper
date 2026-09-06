// TimeDateOverlayUI — the #hud block: the big clock, the date/season row,
// and the current weather icon/label/temperature. Step 4 turns this into a
// position: fixed corner overlay; for now it keeps the exact markup and
// CSS hooks the old display.js used.
//
// The weather row also carries a small snow-accumulation readout
// (weather.snowAccumulation, cm), shown only once there's a
// nonzero amount on the ground and hidden again once it melts back to
// nothing. It stays styled as quietly as the rest of the row; per
// Specification/README.md's ambient-over-legible stance, the ground-snow
// layer itself is meant to carry this at a glance, and this is a small
// concession for the times someone deliberately looks.
//
// Wind gets the same treatment, always shown (unlike snow, wind is never
// "off") -- players can already feel wind indirectly via cloud drift, rain
// angle, and leaf sway, but nothing before this gave it a readout of its
// own. There's no direction axis in the engine yet, so this is speed/name
// only, shown in player-facing terms (m/s and a Beaufort force name)
// rather than the engine's own internal `windPct`/`windLevel`. The scale
// itself lives in `public/shared/wind.js` because the GM panel echoes the
// same figure back next to its percentage control; see that file for why
// windPct 1 is worth what it is.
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
    windIcon: null,
    windText: null,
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
      this.windIcon = document.createElement('span');
      this.windIcon.id = 'wind-icon';
      this.windIcon.className = 'icon';
      this.windIcon.textContent = '🌬️';
      this.windText = document.createElement('span');
      this.windText.id = 'wind-text';
      this.snowAccum = document.createElement('span');
      this.snowAccum.id = 'snow-accum';
      this.snowAccum.classList.add('hidden');
      weatherRow.appendChild(this.weatherIcon);
      weatherRow.appendChild(this.weatherText);
      weatherRow.appendChild(this.weatherTemp);
      weatherRow.appendChild(this.windIcon);
      weatherRow.appendChild(this.windText);
      weatherRow.appendChild(this.snowAccum);

      this.hud.appendChild(clock);
      this.hud.appendChild(dateRow);
      this.hud.appendChild(weatherRow);
      container.appendChild(this.hud);
      return this.hud;
    },

    renderDisplay(state, info) {
      // The clock and date are the only two lines here that need info;
      // the season/weather row below reads state directly and still
      // renders without TimeInfoUI.
      if (info) {
        this.clockTime.textContent = info.timeStr;
        this.dateStr.textContent = info.dateStr;
      }
      const { season, weather } = state.world.environment;

      this.seasonStr.textContent = season.season;
      this.weatherIcon.textContent = ICONS[weather.currentWeather.icon] || '';
      this.weatherText.textContent = weather.currentWeather.label;
      this.weatherTemp.textContent = `${Math.round(weather.temperatureC)}°C`;

      const wind = window.WT.describeWind(weather.windPct);
      this.windText.textContent = `${wind.name} ${wind.ms.toFixed(1)} m/s · waves ~${wind.waveM}m`;

      const accumulation = weather.snowAccumulation ?? 0;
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
      this.weatherIcon = this.weatherText = this.weatherTemp = null;
      this.windIcon = this.windText = this.snowAccum = null;
    }
  };

  window.WT.registerDisplayModule(TimeDateOverlayUI);
})();
