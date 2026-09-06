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
// only, shown in player-facing terms rather than the engine's own
// internal ones: `windPct` (0-1) is a made-up scalar, not a real speed, so
// it's scaled to m/s (WIND_SPEED_MAX_MS at windPct 1) and named off the
// real-world Beaufort scale (https://en.wikipedia.org/wiki/Beaufort_scale)
// rather than the engine's internal calm/breezy/strong/gale bands (still
// what the GM panel shows, unchanged) -- the max was chosen so windPct 1
// lands at 20 m/s, solidly inside Beaufort force 8 ("Gale"), which is
// also what the engine's own top internal band happens to be named.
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

  const WIND_SPEED_MAX_MS = 20;

  // Upper bound (m/s) for each Beaufort force, in ascending order, plus
  // its probable open-sea wave height in meters -- named/valued for
  // player-facing display, not the engine's own internal bands. Wave
  // height is the scale's own "probable wave height" figures (Wikipedia's
  // Beaufort scale table), included on the theory that a party might go
  // sailing and want a feel for sea state, not just wind on land.
  const BEAUFORT_SCALE = [
    { maxMs: 0.5, name: 'Calm', waveM: 0 },
    { maxMs: 1.5, name: 'Light air', waveM: 0.1 },
    { maxMs: 3.3, name: 'Light breeze', waveM: 0.2 },
    { maxMs: 5.5, name: 'Gentle breeze', waveM: 0.6 },
    { maxMs: 7.9, name: 'Moderate breeze', waveM: 1 },
    { maxMs: 10.7, name: 'Fresh breeze', waveM: 2 },
    { maxMs: 13.8, name: 'Strong breeze', waveM: 3 },
    { maxMs: 17.1, name: 'Near gale', waveM: 4 },
    { maxMs: 20.7, name: 'Gale', waveM: 5.5 },
    { maxMs: 24.4, name: 'Strong gale', waveM: 7 },
    { maxMs: 28.4, name: 'Storm', waveM: 9 },
    { maxMs: 32.6, name: 'Violent storm', waveM: 11.5 },
    { maxMs: Infinity, name: 'Hurricane', waveM: 14 }
  ];

  function beaufort(windMs) {
    return BEAUFORT_SCALE.find((b) => windMs <= b.maxMs);
  }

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

      const windMs = weather.windPct * WIND_SPEED_MAX_MS;
      const band = beaufort(windMs);
      this.windText.textContent = `${band.name} ${windMs.toFixed(1)} m/s · waves ~${band.waveM}m`;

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
