// The clock half of what used to be GameState. Owns the environment.time.*
// paths and the real-time-to-game-time math; everything else asks for the
// time through ctx.gameTime or reacts to 'clock-timeJumped' rather than
// reading this module's state directly.
//
// This module holds no state of its own beyond two pieces of scratch (see
// the constructor). Everything a client or a save file could care about
// lives in world state -- see paths.js -- which is why there is no
// serialize()/deserialize() pair here.
const { TIME } = require('./paths');

const DEFAULT_START_GAME_TIME = new Date('1372-08-10T08:00:00Z').getTime();
const DAY_MS = 86400000;

class ClockModule {
  id = 'time';

  constructor() {
    // Scratch, both of them: never serialized, never read by anyone else.
    //
    // lastRealTick is a real-wall-clock bookmark for the next tick's delta.
    // The gap between shutdown and restart is not game time that should be
    // simulated, so restoring it would be wrong even if it were possible.
    this.lastRealTick = Date.now();
    // lastDayIndex is pure edge-detection memory, re-derived from the
    // restored gameTime in init() -- exactly the "re-derivable and private"
    // test for scratch in Specification/engine-and-modules.md.
    this.lastDayIndex = null;
  }

  init(ctx) {
    // speedMultiplier = how many game-seconds pass per real second. 30
    // means "1 real minute = 30 game minutes".
    ctx.world.own(TIME.gameTime, DEFAULT_START_GAME_TIME);
    ctx.world.own(TIME.running, true);
    ctx.world.own(TIME.speedMultiplier, 30, { min: 0 });
    ctx.world.own(TIME.year, 0);
    ctx.world.own(TIME.monthIndex, 0);
    ctx.world.own(TIME.day, 0);

    this.lastDayIndex = Math.floor(ctx.world.get(TIME.gameTime) / DAY_MS);
    this._syncCalendar(ctx);
  }

  _syncCalendar(ctx) {
    const d = new Date(ctx.world.get(TIME.gameTime));
    ctx.world.set(TIME.year, d.getUTCFullYear());
    ctx.world.set(TIME.monthIndex, d.getUTCMonth());
    ctx.world.set(TIME.day, d.getUTCDate());
  }

  // Advance the simulation based on how much real time has passed since
  // the last tick, then tell anyone listening (WeatherModule, SeasonModule)
  // that gameTime moved.
  tick(ctx) {
    const now = Date.now();
    const realElapsed = now - this.lastRealTick;
    this.lastRealTick = now;
    if (ctx.world.get(TIME.running) && ctx.world.get(TIME.speedMultiplier) > 0 && realElapsed > 0) {
      ctx.world.add(TIME.gameTime, realElapsed * ctx.world.get(TIME.speedMultiplier));
      this._afterTimeChange(ctx);
    }
  }

  handleMessage(action, payload, ctx) {
    switch (action) {
      case 'setSpeed':
        this.setSpeed(payload.speedMultiplier, ctx);
        return true;
      case 'setRunning':
        ctx.world.set(TIME.running, !!payload.running);
        return true;
      case 'jumpMs':
        ctx.world.add(TIME.gameTime, payload.ms);
        this._afterTimeChange(ctx);
        return true;
      case 'setGameTime':
        if (!Number.isFinite(Number(payload.gameTime))) return true;
        ctx.world.set(TIME.gameTime, Number(payload.gameTime));
        this._afterTimeChange(ctx);
        return true;
      default:
        return false;
    }
  }

  // Common tail of every gameTime change: tell anyone who recomputes
  // themselves against the clock that it moved, and tell anyone else
  // (FoodModule) when a UTC calendar day boundary was crossed. A jump
  // spanning multiple days still emits this once, not once per day crossed
  // — a listener that cares how many days passed should compute that itself
  // from the gameTime delta rather than counting emissions.
  _afterTimeChange(ctx) {
    const gameTime = ctx.world.get(TIME.gameTime);
    ctx.emit('clock-timeJumped', { gameTime });
    const dayIndex = Math.floor(gameTime / DAY_MS);
    if (dayIndex !== this.lastDayIndex) {
      this.lastDayIndex = dayIndex;
      this._syncCalendar(ctx);
      ctx.emit('clock-dayChanged', {
        gameTime,
        year: ctx.world.get(TIME.year),
        monthIndex: ctx.world.get(TIME.monthIndex),
        day: ctx.world.get(TIME.day)
      });
    }
  }

  setSpeed(multiplier, ctx) {
    const n = Number(multiplier);
    if (Number.isFinite(n) && n >= 0) ctx.world.set(TIME.speedMultiplier, n);
  }
}

module.exports = { ClockModule, DEFAULT_START_GAME_TIME, TIME };
