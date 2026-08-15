// The moon: a phase cycle and a rise/set window, both derived purely from
// gameTime. Deliberately independent of ClockModule/SeasonModule's daylight
// window -- see TODO.md item 3, which asked for a real second body with its
// own path across the sky (up during the day roughly half the time, same as
// the real moon) rather than the old repaint-the-sun-element-at-night hack.
class MoonModule {
  id = 'moon';

  // "Roughly a month," not the real ~29.5-day synodic cycle exactly, and
  // deliberately not tied to the Gregorian calendar's variable-length
  // months (which would make the phase jump at month boundaries). Just
  // needs to feel lunar -- see TODO.md item 3.
  static CYCLE_DAYS = 29.5;

  static PHASE_NAMES = [
    'New Moon', 'Waxing Crescent', 'First Quarter', 'Waxing Gibbous',
    'Full Moon', 'Waning Gibbous', 'Last Quarter', 'Waning Crescent'
  ];

  constructor() {
    this.phase = null;      // 0 = new, 0.5 = full, back to 1 = new
    this.phaseName = null;
    // { riseHour, setHour }: fractional hours (0-24), always exactly a
    // 12-hour span, wrapping past midnight when riseHour > 12.
    this.window = null;
  }

  init(ctx) {
    ctx.on('clock-timeJumped', () => this._recompute(ctx));
    this._recompute(ctx);
  }

  tick(ctx) {}

  handleMessage(action, payload, ctx) {
    return false;
  }

  _recompute(ctx) {
    const days = ctx.gameTime / 86400000;
    const cycle = MoonModule.CYCLE_DAYS;
    // ((x % n) + n) % n rather than a plain % because gameTime can be
    // negative (the default start date is centuries before the Unix
    // epoch), and JS's % keeps the sign of the dividend.
    const phase = (((days % cycle) + cycle) % cycle) / cycle;
    this.phase = phase;
    this.phaseName = MoonModule.PHASE_NAMES[Math.floor(((phase + 1 / 16) % 1) * 8)];

    // The moon is up for a steady 12-hour span each day; where in the day
    // that span falls drifts across the full 24 hours over one lunar
    // cycle, the same mechanism that makes real moonrise creep ~50
    // minutes later each day. Anchored to the phase itself rather than to
    // sunrise/sunset, so it shares no reference point with the sun's
    // window -- new moon rises with the sun, full moon rises at sunset,
    // and everything in between falls out of the same formula.
    const riseHour = phase * 24;
    this.window = { riseHour, setHour: (riseHour + 12) % 24 };
  }

  serialize() {
    return { phase: this.phase, phaseName: this.phaseName, window: this.window };
  }
}

module.exports = { MoonModule };
