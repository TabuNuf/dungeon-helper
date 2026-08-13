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
    const monthIndex = new Date(ctx.gameTime).getUTCMonth();
    const season = this._seasonForMonth(monthIndex);
    this.daylightWindow = this._daylightWindowForSeason(season);
    if (season !== this.season) {
      this.season = season;
      ctx.emit('season-changed', { season });
    }
  }

  serialize() {
    return {
      season: this.season,
      daylightWindow: this.daylightWindow
    };
  }
}

module.exports = { SeasonModule };
