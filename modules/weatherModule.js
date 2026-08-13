// The weather roll itself. As of step 7 it no longer owns a climate id or
// reads state/climates.js directly — it reads the current region's
// weather table through ctx.getModule('region'). The roll and scheduling
// logic is otherwise unchanged from before the region split: weather
// behavior wasn't supposed to change this step, just where the table
// lives.
//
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
    this.currentWeather = null;
    this.weatherChangesAtGameTime = 0;
    this.manualWeatherLock = false;
  }

  init(ctx) {
    ctx.on('clock-timeJumped', () => this._maybeAdvanceWeather(ctx));
    // Deliberately not a behavior change: switching region re-rolls fresh
    // against the new table, the same way switching climate used to.
    ctx.on('region-changed', () => this._onRegionChanged(ctx));
    this._initWeather(ctx);
  }

  tick(ctx) {}

  handleMessage(action, payload, ctx) {
    switch (action) {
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

  _region(ctx) {
    return ctx.getModule('region').region();
  }

  _initWeather(ctx) {
    const region = this._region(ctx);
    this.currentWeather = weightedPick(region.weatherStates);
    this._scheduleNextChange(ctx.gameTime, region);
  }

  _scheduleNextChange(gameTime, region) {
    const hours =
      region.minDurationHours + Math.random() * (region.maxDurationHours - region.minDurationHours);
    this.weatherChangesAtGameTime = gameTime + hours * 3600 * 1000;
  }

  _maybeAdvanceWeather(ctx) {
    if (this.manualWeatherLock) return;
    const gameTime = ctx.gameTime;
    if (gameTime >= this.weatherChangesAtGameTime) {
      const region = this._region(ctx);
      this.currentWeather = weightedPick(region.weatherStates, this.currentWeather.id);
      this._scheduleNextChange(gameTime, region);
    }
  }

  _onRegionChanged(ctx) {
    this.manualWeatherLock = false;
    this._initWeather(ctx);
  }

  // lock=true means the engine will not auto-roll a new weather until the
  // GM changes region or explicitly releases the lock.
  setWeather(weatherId, lock, ctx) {
    const region = this._region(ctx);
    const state = region.weatherStates.find((s) => s.id === weatherId);
    if (!state) return;
    this.currentWeather = state;
    this.manualWeatherLock = lock;
    this._scheduleNextChange(ctx.gameTime, region);
  }

  releaseWeatherLock(ctx) {
    this.manualWeatherLock = false;
    this._scheduleNextChange(ctx.gameTime, this._region(ctx));
  }

  serialize() {
    return {
      currentWeather: this.currentWeather,
      manualWeatherLock: this.manualWeatherLock
    };
  }
}

module.exports = { WeatherModule };
