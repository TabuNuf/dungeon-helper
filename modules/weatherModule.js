// The weather roll, now with temperature, wind, and snow accumulation
// (build-plan step 8, Option C from regions-and-weather.md — recorded
// answer to open question 1). Each cycle: roll a discrete state weighted
// by the region, roll a temperature inside the region's seasonal range,
// roll a wind band from the region's windProfile, then run one
// reinterpretation pass where the axes can override the discrete state
// (cold rain becomes snow, warm snow becomes rain, high wind plus snow
// becomes blizzard, high wind in a sandstorm-prone region turns a clear
// sky into a sandstorm). Cloud cover is derived from whichever state
// survives that pass, not rolled independently.
//
// GM control (open question 2, answered): the GM chose "separate
// temperature and wind controls" over "name only, engine fills axes", so
// weather name, temperature, and wind each carry their own independent
// manual-lock flag. Locking the name skips the reinterpretation pass for
// the name specifically, but temperature and wind still drift on their
// own schedule if the GM hasn't separately locked them — each control
// really does only affect its own axis.
//
// Snow accumulation (open question 3, answered): builds while snow or
// blizzard is falling and the temperature is at or below freezing, melts
// when the temperature is above freezing, and a multi-day clock jump is
// simulated exactly rather than capped — the GM asked for the real
// number, not a clamped one. The rates below are a starting guess, not
// measured physics; retune them once you've seen a winter run at the
// table.
const FREEZE_C = 0;
const SNOW_TO_RAIN_C = 3; // "a few degrees" above freezing, per the spec
const WIND_BANDS = ['calm', 'breezy', 'strong', 'gale'];

const SNOW_BUILD_RATE_CM_PER_HOUR = { snow: 0.4, blizzard: 1.2 };
const SNOW_MELT_RATE_CM_PER_HOUR_PER_DEGREE = 0.25;

// Step 10 (the forecast label). forecastPending() reports only a boolean
// -- how soon a change counts as "coming" -- never the upcoming weather
// itself, so nothing about what's next ever reaches the client. One
// in-game hour of lead time is a starting guess, not a tuned value.
const FORECAST_THRESHOLD_MS = 3600 * 1000;

const CLOUD_COVER_BY_STATE = {
  clear: 0.05,
  'partly-cloudy': 0.35,
  overcast: 0.85,
  rain: 0.9,
  storm: 0.95,
  snow: 0.8,
  blizzard: 0.95,
  fog: 0.7,
  sandstorm: 0.6
};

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

// Same idea as weightedPick, but over a plain { bandName: weight, ... }
// object (the shape region.windProfile uses) instead of an array of
// { id, weight } records.
function pickWeightedBand(profile) {
  const entries = Object.entries(profile);
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  let r = Math.random() * total;
  for (const [band, w] of entries) {
    if (r < w) return band;
    r -= w;
  }
  return entries[entries.length - 1][0];
}

class WeatherModule {
  id = 'weather';

  constructor() {
    this.currentWeather = null;
    this.weatherChangesAtGameTime = 0;
    this.manualWeatherLock = false;

    this.temperatureC = null;
    this.manualTemperatureLock = false;

    this.windLevel = null;
    this.manualWindLock = false;

    this.cloudCover = null;

    this.snowAccumulation = 0;
    this.lastSnowUpdateGameTime = 0;

    // The freshest gameTime this module has seen, so forecastPending()
    // can compare against "now" from inside serialize(), which has no
    // ctx of its own. Updated everywhere else ctx is available.
    this._lastKnownGameTime = null;
  }

  init(ctx) {
    ctx.on('clock-timeJumped', () => this._onTimeJumped(ctx));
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
      case 'setTemperature':
        this.setTemperature(payload.temperatureC);
        return true;
      case 'releaseTemperatureLock':
        this.releaseTemperatureLock();
        return true;
      case 'setWind':
        this.setWind(payload.windLevel);
        return true;
      case 'releaseWindLock':
        this.releaseWindLock();
        return true;
      default:
        return false;
    }
  }

  _region(ctx) {
    return ctx.getModule('region').region();
  }

  _season(ctx) {
    const seasonModule = ctx.getModule('season');
    return seasonModule ? seasonModule.season : null;
  }

  _initWeather(ctx) {
    this._lastKnownGameTime = ctx.gameTime;
    this._rollCycle(ctx);
    this._scheduleNextChange(ctx.gameTime, this._region(ctx));
    this.snowAccumulation = 0;
    this.lastSnowUpdateGameTime = ctx.gameTime;
  }

  _onTimeJumped(ctx) {
    this._lastKnownGameTime = ctx.gameTime;
    this._updateSnowAccumulation(ctx.gameTime);
    this._maybeAdvanceWeather(ctx);
  }

  _onRegionChanged(ctx) {
    this.manualWeatherLock = false;
    this.manualTemperatureLock = false;
    this.manualWindLock = false;
    this._initWeather(ctx);
  }

  _scheduleNextChange(gameTime, region) {
    const hours =
      region.minDurationHours + Math.random() * (region.maxDurationHours - region.minDurationHours);
    this.weatherChangesAtGameTime = gameTime + hours * 3600 * 1000;
  }

  _maybeAdvanceWeather(ctx) {
    const gameTime = ctx.gameTime;
    if (gameTime < this.weatherChangesAtGameTime) return;
    this._rollCycle(ctx);
    this._scheduleNextChange(gameTime, this._region(ctx));
  }

  // The whole Option C pipeline for one cycle: roll (or keep, if locked)
  // each axis independently, then reinterpret the name — unless the name
  // itself is locked, in which case reinterpretation is skipped entirely
  // and only temperature/wind (if unlocked) still move.
  _rollCycle(ctx) {
    const region = this._region(ctx);
    const season = this._season(ctx);

    const rolledDiscrete = this.manualWeatherLock
      ? this.currentWeather
      : weightedPick(region.weatherStates, this.currentWeather ? this.currentWeather.id : undefined);

    const temperatureC =
      this.manualTemperatureLock && this.temperatureC !== null
        ? this.temperatureC
        : this._rollTemperature(region, season);

    const windLevel =
      this.manualWindLock && this.windLevel !== null ? this.windLevel : this._rollWind(region);

    const finalId = this.manualWeatherLock
      ? rolledDiscrete.id
      : this._reinterpret(rolledDiscrete.id, temperatureC, windLevel, region);
    const finalState = region.weatherStates.find((s) => s.id === finalId) || rolledDiscrete;

    const fromId = this.currentWeather ? this.currentWeather.id : null;
    this.currentWeather = finalState;
    this.temperatureC = temperatureC;
    this.windLevel = windLevel;
    this.cloudCover = this._cloudCoverFor(finalState.id);

    // Step 13 (SoundModule) hook: only fires when the name genuinely
    // changed, so a locked/rerolled-to-the-same-id cycle stays silent.
    if (finalState.id !== fromId) ctx.emit('weather-changed', { fromId, toId: finalState.id });
  }

  _rollTemperature(region, season) {
    const range = region.seasonalTemperature[season] || { min: 10, max: 20 };
    return range.min + Math.random() * (range.max - range.min);
  }

  _rollWind(region) {
    return pickWeightedBand(region.windProfile);
  }

  // The reinterpretation pass. Each rule is guarded by whether the
  // region's table actually has the target state — e.g. coastal has no
  // snow, arid-highland has no blizzard — so a rule that doesn't apply to
  // a given region is just a no-op rather than reaching for a state that
  // doesn't exist there.
  _reinterpret(stateId, temperatureC, windLevel, region) {
    const has = (id) => region.weatherStates.some((s) => s.id === id);
    let id = stateId;

    if (['rain', 'storm'].includes(id) && temperatureC <= FREEZE_C && has('snow')) {
      id = 'snow';
    }
    if (id === 'snow' && temperatureC > SNOW_TO_RAIN_C && has('rain')) {
      id = 'rain';
    }
    if (id === 'snow' && (windLevel === 'strong' || windLevel === 'gale') && has('blizzard')) {
      id = 'blizzard';
    }
    if (
      windLevel === 'gale' &&
      has('sandstorm') &&
      ['clear', 'partly-cloudy', 'overcast'].includes(id)
    ) {
      id = 'sandstorm';
    }

    return id;
  }

  _cloudCoverFor(stateId) {
    return CLOUD_COVER_BY_STATE[stateId] ?? 0.3;
  }

  // Snow accumulation is computed off the elapsed game-hours since the
  // last update, using whatever weather/temperature was in effect over
  // that span — including across a single big jump, which is exactly the
  // "simulate exactly, don't cap it" behavior the GM asked for.
  _updateSnowAccumulation(gameTime) {
    const elapsedHours = (gameTime - this.lastSnowUpdateGameTime) / 3600000;
    this.lastSnowUpdateGameTime = gameTime;
    if (elapsedHours <= 0) return;

    if (this.temperatureC !== null && this.temperatureC > FREEZE_C) {
      this.snowAccumulation -= SNOW_MELT_RATE_CM_PER_HOUR_PER_DEGREE * this.temperatureC * elapsedHours;
    } else {
      const buildRate = SNOW_BUILD_RATE_CM_PER_HOUR[this.currentWeather ? this.currentWeather.id : null] || 0;
      if (buildRate > 0) this.snowAccumulation += buildRate * elapsedHours;
    }

    this.snowAccumulation = Math.max(0, this.snowAccumulation);
  }

  // lock=true means the engine will not auto-roll a new weather name
  // until the GM changes region or explicitly releases the lock.
  // Temperature and wind are untouched — this only controls the name.
  setWeather(weatherId, lock, ctx) {
    const region = this._region(ctx);
    const state = region.weatherStates.find((s) => s.id === weatherId);
    if (!state) return;
    const fromId = this.currentWeather ? this.currentWeather.id : null;
    this.currentWeather = state;
    this.manualWeatherLock = lock;
    this.cloudCover = this._cloudCoverFor(state.id);
    this._scheduleNextChange(ctx.gameTime, region);
    if (state.id !== fromId) ctx.emit('weather-changed', { fromId, toId: state.id });
  }

  releaseWeatherLock(ctx) {
    this.manualWeatherLock = false;
    this._scheduleNextChange(ctx.gameTime, this._region(ctx));
  }

  setTemperature(temperatureC) {
    const n = Number(temperatureC);
    if (!Number.isFinite(n)) return;
    this.temperatureC = n;
    this.manualTemperatureLock = true;
  }

  releaseTemperatureLock() {
    this.manualTemperatureLock = false;
  }

  setWind(windLevel) {
    if (!WIND_BANDS.includes(windLevel)) return;
    this.windLevel = windLevel;
    this.manualWindLock = true;
  }

  releaseWindLock() {
    this.manualWindLock = false;
  }

  // A boolean only -- see the FORECAST_THRESHOLD_MS comment above. Safe
  // to call before any ctx has ever been seen (returns false rather than
  // NaN-comparing against null).
  forecastPending() {
    if (this._lastKnownGameTime === null) return false;
    const remaining = this.weatherChangesAtGameTime - this._lastKnownGameTime;
    return remaining >= 0 && remaining <= FORECAST_THRESHOLD_MS;
  }

  serialize() {
    return {
      currentWeather: this.currentWeather,
      manualWeatherLock: this.manualWeatherLock,
      temperatureC: this.temperatureC,
      manualTemperatureLock: this.manualTemperatureLock,
      windLevel: this.windLevel,
      manualWindLock: this.manualWindLock,
      cloudCover: this.cloudCover,
      snowAccumulation: this.snowAccumulation,
      forecastPending: this.forecastPending()
    };
  }
}

module.exports = { WeatherModule };
