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
  }

  init(ctx) {}

  // Advance the simulation based on how much real time has passed since
  // the last tick, then tell anyone listening (WeatherModule, for now)
  // that gameTime moved.
  tick(ctx) {
    const now = Date.now();
    const realElapsed = now - this.lastRealTick;
    this.lastRealTick = now;
    if (this.running && this.speedMultiplier > 0 && realElapsed > 0) {
      this.gameTime += realElapsed * this.speedMultiplier;
      ctx.emit('clock-timeJumped', { gameTime: this.gameTime });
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
        ctx.emit('clock-timeJumped', { gameTime: this.gameTime });
        return true;
      case 'setGameTime':
        this.setGameTime(payload.gameTime);
        ctx.emit('clock-timeJumped', { gameTime: this.gameTime });
        return true;
      default:
        return false;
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
      speedMultiplier: this.speedMultiplier
    };
  }
}

module.exports = { ClockModule };
