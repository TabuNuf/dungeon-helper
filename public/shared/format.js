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

  function getSeason(monthIndex) {
    // Meteorological seasons, Northern-hemisphere-flavored by default.
    // Re-skin freely for your world; the game only uses this for flavor text.
    if ([11, 0, 1].includes(monthIndex)) return 'Winter';
    if ([2, 3, 4].includes(monthIndex)) return 'Spring';
    if ([5, 6, 7].includes(monthIndex)) return 'Summer';
    return 'Autumn';
  }

  // Sunrise/sunset drift a little with the season so winter nights are
  // longer than summer nights, purely for atmosphere.
  function getDaylightWindow(monthIndex) {
    const season = getSeason(monthIndex);
    if (season === 'Summer') return { sunrise: 5.5, sunset: 21 };
    if (season === 'Winter') return { sunrise: 7.5, sunset: 17 };
    return { sunrise: 6.5, sunset: 19 };
  }

  function describeGameTime(ms) {
    const d = new Date(ms);
    const hours = d.getUTCHours();
    const minutes = d.getUTCMinutes();
    const monthIndex = d.getUTCMonth();
    const day = d.getUTCDate();
    const year = d.getUTCFullYear();
    const fractionalHour = hours + minutes / 60;
    const { sunrise, sunset } = getDaylightWindow(monthIndex);
    const isDaytime = fractionalHour >= sunrise && fractionalHour < sunset;

    // 0 at sunrise, 1 at sunset, used to position the sun/moon and to
    // decide how "deep" into night or day we are for background color.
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

    return {
      hours,
      minutes,
      monthIndex,
      monthName: MONTH_NAMES[monthIndex],
      day,
      year,
      season: getSeason(monthIndex),
      isDaytime,
      dayProgress,
      nightProgress,
      sunrise,
      sunset,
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
