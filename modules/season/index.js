// The season half of what used to live only in the client's
// public/shared/format.js. Moving it server-side means the display's
// daylight window (used for sun/moon positioning) and the season text
// always agree, instead of two implementations of the same rule drifting
// apart in two languages of the same codebase. format.js keeps the pure
// formatting helpers and no longer computes either.
//
// Pure policy: this module holds nothing at all, not even scratch. Its
// three values are derived from gameTime on every clock movement and
// written straight to world state -- see paths.js.
const { SEASON, READS } = require('./paths');

// Meteorological seasons, Northern-hemisphere-flavored by default.
// Re-skin freely for your world; nothing downstream cares about the real
// calendar, only that this stays consistent.
function seasonForMonth(monthIndex) {
  if ([11, 0, 1].includes(monthIndex)) return 'Winter';
  if ([2, 3, 4].includes(monthIndex)) return 'Spring';
  if ([5, 6, 7].includes(monthIndex)) return 'Summer';
  return 'Autumn';
}

// Sunrise/sunset drift a little with the season so winter nights are
// longer than summer nights, purely for atmosphere.
function daylightWindowForSeason(season) {
  if (season === 'Summer') return { sunrise: 5.5, sunset: 21 };
  if (season === 'Winter') return { sunrise: 7.5, sunset: 17 };
  return { sunrise: 6.5, sunset: 19 };
}

class SeasonModule {
  id = 'season';

  init(ctx) {
    ctx.world.own(SEASON.season, null);
    ctx.world.own(SEASON.daylightWindow, null);
    // isDaytime exists because EncounterModule needs a day/night split to
    // filter its wildlife table (entries carry timeOfDay: 'day' | 'night' |
    // 'any'). This intentionally recomputes the same isDaytime rule
    // public/shared/format.js's describeGameTime already has client-side --
    // that one exists to drive smooth per-frame sun/moon positioning from
    // an interpolated gameTime, a continuous rendering value with no reason
    // to live on the server. This one is a discrete, edge-triggered
    // world-state flag, recomputed once per clock movement rather than once
    // per animation frame, and it's what clock-dayNightChanged fires from.
    // Two different jobs, so this isn't drift-prone duplication -- but if
    // the sunrise/sunset rule itself ever changes, both copies need
    // updating.
    ctx.world.own(SEASON.isDaytime, null);
    ctx.world.reads(...READS);

    ctx.on('clock-timeJumped', () => this._recompute(ctx));
    this._recompute(ctx);
  }

  tick(ctx) {}

  handleMessage(action, payload, ctx) {
    return false;
  }

  // Both emits are edge-triggered off the value already in world state, so
  // this is safe to call on every clock movement -- which it is.
  _recompute(ctx) {
    const date = new Date(ctx.gameTime);
    const season = seasonForMonth(date.getUTCMonth());
    const daylightWindow = daylightWindowForSeason(season);
    ctx.world.set(SEASON.daylightWindow, daylightWindow);
    if (season !== ctx.world.get(SEASON.season)) {
      ctx.world.set(SEASON.season, season);
      ctx.emit('season-changed', { season });
    }

    const fractionalHour = date.getUTCHours() + date.getUTCMinutes() / 60;
    const { sunrise, sunset } = daylightWindow;
    const isDaytime = fractionalHour >= sunrise && fractionalHour < sunset;
    if (isDaytime !== ctx.world.get(SEASON.isDaytime)) {
      ctx.world.set(SEASON.isDaytime, isDaytime);
      ctx.emit('clock-dayNightChanged', { isDaytime });
    }
  }
}

module.exports = { SeasonModule, SEASON };
