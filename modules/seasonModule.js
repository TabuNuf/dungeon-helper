// The season half of what used to live only in the client's
// public/shared/format.js. Moving it server-side means the display's
// daylight window (used for sun/moon positioning) and the season text
// always agree, instead of two implementations of the same rule drifting
// apart in two languages of the same codebase. format.js keeps the pure
// formatting helpers and no longer computes either.
class SeasonModule {
  id = 'season';

  constructor() {
    this.season = null;
    this.daylightWindow = null;
    // Added in step 12 because EncounterModule needs a day/night split to
    // filter its wildlife table (entries carry timeOfDay: 'day' | 'night'
    // | 'any'). This intentionally recomputes the same isDaytime rule
    // public/shared/format.js's describeGameTime already has client-side
    // -- that one exists to drive smooth per-frame sun/moon positioning
    // from an interpolated gameTime, a continuous rendering value with no
    // reason to live on the server. This one is a discrete, edge-triggered
    // world-state flag, recomputed once per clock-timeJumped rather than
    // once per animation frame, and it's what clock-dayNightChanged (step
    // 13, SoundModule) fires from. Two different jobs, so this isn't the
    // kind of drift-prone duplication step 6 moved season server-side to
    // avoid -- but if the sunrise/sunset rule itself ever changes, both
    // copies need updating.
    this.isDaytime = null;
  }

  init(ctx) {
    ctx.on('clock-timeJumped', () => this._recompute(ctx));
    this._recompute(ctx);
  }

  tick(ctx) {}

  handleMessage(action, payload, ctx) {
    return false;
  }

  // Meteorological seasons, Northern-hemisphere-flavored by default.
  // Re-skin freely for your world; nothing downstream cares about the
  // real calendar, only that this stays consistent.
  _seasonForMonth(monthIndex) {
    if ([11, 0, 1].includes(monthIndex)) return 'Winter';
    if ([2, 3, 4].includes(monthIndex)) return 'Spring';
    if ([5, 6, 7].includes(monthIndex)) return 'Summer';
    return 'Autumn';
  }

  // Sunrise/sunset drift a little with the season so winter nights are
  // longer than summer nights, purely for atmosphere.
  _daylightWindowForSeason(season) {
    if (season === 'Summer') return { sunrise: 5.5, sunset: 21 };
    if (season === 'Winter') return { sunrise: 7.5, sunset: 17 };
    return { sunrise: 6.5, sunset: 19 };
  }

  _recompute(ctx) {
    const date = new Date(ctx.gameTime);
    const monthIndex = date.getUTCMonth();
    const season = this._seasonForMonth(monthIndex);
    this.daylightWindow = this._daylightWindowForSeason(season);
    if (season !== this.season) {
      this.season = season;
      ctx.emit('season-changed', { season });
    }

    const fractionalHour = date.getUTCHours() + date.getUTCMinutes() / 60;
    const { sunrise, sunset } = this.daylightWindow;
    const isDaytime = fractionalHour >= sunrise && fractionalHour < sunset;
    if (isDaytime !== this.isDaytime) {
      this.isDaytime = isDaytime;
      ctx.emit('clock-dayNightChanged', { isDaytime });
    }
  }

  serialize() {
    return {
      season: this.season,
      daylightWindow: this.daylightWindow,
      isDaytime: this.isDaytime
    };
  }
}

module.exports = { SeasonModule };
