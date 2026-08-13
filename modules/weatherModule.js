// The weather half of what used to be GameState. Still keyed by climateId
// and reading state/climates.js directly — step 7 replaces both with
// Region. The one structural change from the original is how it learns
// time has passed: it listens for ClockModule's 'clock-timeJumped' event
// instead of being called directly, since the two now live in separate
// modules.
const { climates } = require('../state/climates');

// Pick a weather state at random, weighted by its "weight" value. If
// excludeId is given, that state is skipped when possible so the weather
// doesn't just re-roll the same thing it already was.
function weightedPick(states, excludeId) {
  const pool = excludeId ? states.filter((s) => s.id !== excludeId) : states;
  const useList = pool.length ? pool : states;
  const total = useList.reduce((sum, s) => sum + s.weight, 0);
  let r = Math.random() * total;
  for (const s of useList) {
    if (r < s.weight) return s;
    r -= s.weight;
  }
  return useList[useList.length - 1];
}

class WeatherModule {
  id = 'weather';

  constructor() {
    this.climateId = 'temperate';
    this.currentWeather = null;
    this.weatherChangesAtGameTime = 0;
    this.manualWeatherLock = false;
  }

  init(ctx) {
    ctx.on('clock-timeJumped', () => this._maybeAdvanceWeather(ctx));
    this._initWeather(ctx);
  }

  tick(ctx) {}

  handleMessage(action, payload, ctx) {
    switch (action) {
      case 'setClimate':
        this.setClimate(payload.climateId, ctx);
        return true;
      case 'setWeather':
        this.setWeather(payload.weatherId, true, ctx);
        return true;
      case 'releaseWeatherLock':
        this.releaseWeatherLock(ctx);
        return true;
      default:
        return false;
    }
  }

  _climate() {
    return climates[this.climateId];
  }

  _initWeather(ctx) {
    const climate = this._climate();
    this.currentWeather = weightedPick(climate.weatherStates);
    this._scheduleNextChange(ctx.gameTime);
  }

  _scheduleNextChange(gameTime) {
    const climate = this._climate();
    const hours =
      climate.minDurationHours +
      Math.random() * (climate.maxDurationHours - climate.minDurationHours);
    this.weatherChangesAtGameTime = gameTime + hours * 3600 * 1000;
  }

  _maybeAdvanceWeather(ctx) {
    if (this.manualWeatherLock) return;
    const gameTime = ctx.gameTime;
    if (gameTime >= this.weatherChangesAtGameTime) {
      const climate = this._climate();
      this.currentWeather = weightedPick(climate.weatherStates, this.currentWeather.id);
      this._scheduleNextChange(gameTime);
    }
  }

  setClimate(climateId, ctx) {
    if (!climates[climateId] || climateId === this.climateId) return;
    this.climateId = climateId;
    this.manualWeatherLock = false;
    this._initWeather(ctx);
  }

  // lock=true means the engine will not auto-roll a new weather until the
  // GM changes climate or explicitly releases the lock.
  setWeather(weatherId, lock, ctx) {
    const climate = this._climate();
    const state = climate.weatherStates.find((s) => s.id === weatherId);
    if (!state) return;
    this.currentWeather = state;
    this.manualWeatherLock = lock;
    this._scheduleNextChange(ctx.gameTime);
  }

  releaseWeatherLock(ctx) {
    this.manualWeatherLock = false;
    this._scheduleNextChange(ctx.gameTime);
  }

  serialize() {
    const climate = this._climate();
    return {
      climateId: this.climateId,
      climateName: climate.name,
      availableClimates: Object.values(climates).map((c) => ({ id: c.id, name: c.name })),
      weatherOptions: climate.weatherStates.map((s) => ({
        id: s.id,
        label: s.label,
        icon: s.icon
      })),
      currentWeather: this.currentWeather,
      manualWeatherLock: this.manualWeatherLock
    };
  }
}

module.exports = { WeatherModule };
