const { climates } = require('./climates');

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

const DEFAULT_START_GAME_TIME = new Date('1372-08-10T08:00:00Z').getTime();

class GameState {
  constructor() {
    this.climateId = 'temperate';
    // speedMultiplier = how many game-seconds pass per real second.
    // 30 means "1 real minute = 30 game minutes".
    this.speedMultiplier = 30;
    this.running = true;
    this.gameTime = DEFAULT_START_GAME_TIME;
    this.lastRealTick = Date.now();
    this.currentWeather = null;
    this.weatherChangesAtGameTime = 0;
    this.manualWeatherLock = false;
    this._initWeather();
  }

  _climate() {
    return climates[this.climateId];
  }

  _initWeather() {
    const climate = this._climate();
    this.currentWeather = weightedPick(climate.weatherStates);
    this._scheduleNextChange();
  }

  _scheduleNextChange() {
    const climate = this._climate();
    const hours =
      climate.minDurationHours +
      Math.random() * (climate.maxDurationHours - climate.minDurationHours);
    this.weatherChangesAtGameTime = this.gameTime + hours * 3600 * 1000;
  }

  _maybeAdvanceWeather() {
    if (this.manualWeatherLock) return;
    if (this.gameTime >= this.weatherChangesAtGameTime) {
      const climate = this._climate();
      this.currentWeather = weightedPick(climate.weatherStates, this.currentWeather.id);
      this._scheduleNextChange();
    }
  }

  setClimate(climateId) {
    if (!climates[climateId] || climateId === this.climateId) return;
    this.climateId = climateId;
    this.manualWeatherLock = false;
    this._initWeather();
  }

  // lock=true means the engine will not auto-roll a new weather until the
  // GM changes climate or explicitly releases the lock.
  setWeather(weatherId, lock = true) {
    const climate = this._climate();
    const state = climate.weatherStates.find((s) => s.id === weatherId);
    if (!state) return;
    this.currentWeather = state;
    this.manualWeatherLock = lock;
    this._scheduleNextChange();
  }

  releaseWeatherLock() {
    this.manualWeatherLock = false;
    this._scheduleNextChange();
  }

  setSpeed(multiplier) {
    const n = Number(multiplier);
    if (Number.isFinite(n) && n >= 0) this.speedMultiplier = n;
  }

  setRunning(running) {
    this.running = !!running;
  }

  jumpMs(ms) {
    this.gameTime += ms;
    this._maybeAdvanceWeather();
  }

  setGameTime(ms) {
    this.gameTime = ms;
    this._maybeAdvanceWeather();
  }

  // Advance the simulation based on how much real time has passed.
  // Call this roughly once a second from a server-side interval.
  tick() {
    const now = Date.now();
    const realElapsed = now - this.lastRealTick;
    this.lastRealTick = now;
    if (this.running && this.speedMultiplier > 0) {
      this.gameTime += realElapsed * this.speedMultiplier;
      this._maybeAdvanceWeather();
    }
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
      manualWeatherLock: this.manualWeatherLock,
      speedMultiplier: this.speedMultiplier,
      running: this.running,
      gameTime: this.gameTime,
      serverNow: Date.now()
    };
  }
}

module.exports = { GameState };
