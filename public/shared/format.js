// Shared formatting helpers, used by both the GM panel and the tablet
// display. Loaded as a plain script (no bundler), exposes window.WT.

(function () {
  const MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  // Season and the daylight window it implies are server state now
  // (modules/seasonModule.js) — this file only formats. daylightWindow is
  // whatever the server last sent under state.world.environment.season.daylightWindow;
  // passing it in here instead of deriving it from the month keeps there
  // from being two implementations of the same rule that can drift.
  //
  // calendarDate ({ year, monthIndex, day }) is ClockModule's cached
  // calendar state (state.world.environment.time), not derived from ms here — it only
  // changes once, server-side, at the instant a UTC day boundary is
  // crossed. Only hours/minutes still come from ms, since those need to
  // move continuously (interpolated gameTime, sun/moon position) rather
  // than jump once a day.
  //
  // moonWindow ({ riseHour, setHour }, state.world.environment.moon.window) is optional so
  // callers that only care about the sun/date (e.g. ClockUI's readout)
  // can omit it. It's MoonModule's own rise/set span, unrelated to
  // daylightWindow -- see modules/moonModule.js.
  function describeGameTime(ms, daylightWindow, calendarDate, moonWindow) {
    const d = new Date(ms);
    const hours = d.getUTCHours();
    const minutes = d.getUTCMinutes();
    const { year, monthIndex, day } = calendarDate;
    const fractionalHour = hours + minutes / 60;
    const { sunrise, sunset } = daylightWindow;
    const isDaytime = fractionalHour >= sunrise && fractionalHour < sunset;

    // 0 at sunrise, 1 at sunset, used to position the sun and to decide
    // how "deep" into night or day we are for background color.
    let dayProgress = null;
    let nightProgress = null;
    if (isDaytime) {
      dayProgress = (fractionalHour - sunrise) / (sunset - sunrise);
    } else {
      const nightLength = 24 - (sunset - sunrise);
      const sinceSunset = fractionalHour >= sunset
        ? fractionalHour - sunset
        : fractionalHour + (24 - sunset);
      nightProgress = sinceSunset / nightLength;
    }

    // Same shape of calculation as dayProgress/nightProgress above, but
    // against the moon's own 12-hour window instead of the sun's -- so the
    // moon can be up (or not) independently of whether it's day or night.
    let isMoonUp = null;
    let moonProgress = null;
    if (moonWindow) {
      const sinceRise = ((fractionalHour - moonWindow.riseHour) + 24) % 24;
      isMoonUp = sinceRise < 12;
      moonProgress = isMoonUp ? sinceRise / 12 : null;
    }

    return {
      hours,
      minutes,
      monthIndex,
      monthName: MONTH_NAMES[monthIndex],
      day,
      year,
      isDaytime,
      dayProgress,
      nightProgress,
      sunrise,
      sunset,
      isMoonUp,
      moonProgress,
      timeStr: `${pad(hours)}:${pad(minutes)}`,
      dateStr: `${day} ${MONTH_NAMES[monthIndex]}, Year ${year}`
    };
  }

  // Client module registry (build-plan step 3). Each UI module's <script>
  // tag calls WT.registerDisplayModule / WT.registerGMModule on itself as
  // it loads, so script order in index.html decides both registration
  // order and DOM stacking order. display.js / gm.js are the only code
  // that reads these arrays; see their file comments for the UIModule
  // contract each entry is expected to implement.
  const displayModules = [];
  const gmModules = [];

  window.WT = {
    describeGameTime,
    MONTH_NAMES,
    displayModules,
    gmModules,
    registerDisplayModule(mod) { displayModules.push(mod); },
    registerGMModule(mod) { gmModules.push(mod); }
  };
})();
