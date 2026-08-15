// The clock half of what used to be GameState. Owns gameTime and the
// real-time-to-game-time math; everything else asks for the time through
// ctx.gameTime or reacts to 'clock-timeJumped' rather than reading this
// module's fields directly.
const DEFAULT_START_GAME_TIME = new Date('1372-08-10T08:00:00Z').getTime();

class ClockModule {
  id = 'time';

  constructor() {
    // speedMultiplier = how many game-seconds pass per real second.
    // 30 means "1 real minute = 30 game minutes".
    this.gameTime = DEFAULT_START_GAME_TIME;
    this.speedMultiplier = 30;
    this.running = true;
    this.lastRealTick = Date.now();
    this.lastDayIndex = Math.floor(this.gameTime / 86400000);
    // year/monthIndex/day: the calendar date, cached here rather than
    // derived from gameTime wherever it's needed. Refreshed only in
    // _syncCalendar(), which only runs when _afterTimeChange() detects an
    // actual day-boundary crossing — so "what day is it" is a discrete
    // value that changes once, right at midnight, instead of a formula
    // every caller (server and both clients) re-evaluates from a raw
    // millisecond count on its own schedule.
    this._syncCalendar();
  }

  _syncCalendar() {
    const d = new Date(this.gameTime);
    this.year = d.getUTCFullYear();
    this.monthIndex = d.getUTCMonth();
    this.day = d.getUTCDate();
  }

  init(ctx) {}

  // Advance the simulation based on how much real time has passed since
  // the last tick, then tell anyone listening (WeatherModule, SeasonModule)
  // that gameTime moved.
  tick(ctx) {
    const now = Date.now();
    const realElapsed = now - this.lastRealTick;
    this.lastRealTick = now;
    if (this.running && this.speedMultiplier > 0 && realElapsed > 0) {
      this.gameTime += realElapsed * this.speedMultiplier;
      this._afterTimeChange(ctx);
    }
  }

  handleMessage(action, payload, ctx) {
    switch (action) {
      case 'setSpeed':
        this.setSpeed(payload.speedMultiplier);
        return true;
      case 'setRunning':
        this.setRunning(payload.running);
        return true;
      case 'jumpMs':
        this.jumpMs(payload.ms);
        this._afterTimeChange(ctx);
        return true;
      case 'setGameTime':
        this.setGameTime(payload.gameTime);
        this._afterTimeChange(ctx);
        return true;
      default:
        return false;
    }
  }

  // Common tail of every gameTime change: tell WeatherModule time moved,
  // and tell anyone else (FoodModule, eventually) when a UTC calendar day
  // boundary was crossed. A jump spanning multiple days still emits this
  // once, not once per day crossed — a listener that cares how many days
  // passed should compute that itself from the gameTime delta rather than
  // counting emissions.
  _afterTimeChange(ctx) {
    ctx.emit('clock-timeJumped', { gameTime: this.gameTime });
    const dayIndex = Math.floor(this.gameTime / 86400000);
    if (dayIndex !== this.lastDayIndex) {
      this.lastDayIndex = dayIndex;
      this._syncCalendar();
      ctx.emit('clock-dayChanged', {
        gameTime: this.gameTime,
        year: this.year,
        monthIndex: this.monthIndex,
        day: this.day
      });
    }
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
  }

  setGameTime(ms) {
    this.gameTime = ms;
  }

  serialize() {
    return {
      gameTime: this.gameTime,
      running: this.running,
      speedMultiplier: this.speedMultiplier,
      year: this.year,
      monthIndex: this.monthIndex,
      day: this.day
    };
  }

  // Restores a previously-saved snapshot (see engine/persistence.js).
  // lastRealTick is reset to now rather than restored -- it's a real-wall-
  // clock bookmark for the next tick()'s delta, and the gap between
  // shutdown and this restart isn't game time that should be simulated.
  deserialize(data) {
    if (!data) return;
    if (Number.isFinite(data.gameTime)) this.gameTime = data.gameTime;
    if (typeof data.running === 'boolean') this.running = data.running;
    if (Number.isFinite(data.speedMultiplier) && data.speedMultiplier >= 0) {
      this.speedMultiplier = data.speedMultiplier;
    }
    this.lastRealTick = Date.now();
    this.lastDayIndex = Math.floor(this.gameTime / 86400000);
    this._syncCalendar();
  }
}

module.exports = { ClockModule };
