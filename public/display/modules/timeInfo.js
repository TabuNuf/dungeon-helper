// TimeInfoUI — the one display module that draws nothing. It owns the
// per-frame `info` object every other module renders from: the game-time
// interpolation between server updates, and the describeGameTime() call
// that turns an interpolated timestamp into hours/date/sun/moon values.
//
// This used to live in display.js, which meant the shell read three
// specific modules' state slices by name (`environment.time`,
// `environment.season.daylightWindow`, `environment.moon.window`) and
// crashed on the first frame if any of them were missing. The
// optimization was right -- describeGameTime() should run once per frame,
// not once per module -- but the place it lived was not. Moving it behind
// a module leaves the shell with no knowledge of any module's state shape,
// and drops `time`/`season`/`moon` from the core tier to the hub tier (see
// Specification/module-boundaries.md).
//
// It must be registered first (its <script> tag is first in index.html),
// because the shell hands every module `window.WT.timeInfo` as it goes:
// whatever this module publishes on its own renderDisplay is what the rest
// of the frame sees. If it's torn out, `info` stays null forever and the
// modules that need it skip their frame rather than throwing -- which is
// the whole point of it being removable.
(function () {
  const TimeInfoUI = {
    id: 'timeInfo',

    // Captured at message-receipt time via onState(), not on the next
    // frame, so the interpolated clock has no per-message lag to make up.
    baseGameTime: 0,
    baseReceivedAt: 0,

    mount(container) {
      window.WT.timeInfo = null;
      return container;
    },

    // Optional shell hook, called once per state message rather than once
    // per frame (same shape as setConnected). See display.js.
    onState(state) {
      const time = state.world.environment.time;
      if (!time) return;
      this.baseGameTime = time.gameTime;
      this.baseReceivedAt = performance.now();
    },

    currentGameTime(time) {
      if (!time.running || time.speedMultiplier === 0) return this.baseGameTime;
      const elapsedReal = performance.now() - this.baseReceivedAt;
      return this.baseGameTime + elapsedReal * time.speedMultiplier;
    },

    renderDisplay(state) {
      const env = state.world.environment;
      const time = env.time;
      const season = env.season;

      // Guarded rather than declared, per module-boundaries.md's client
      // rule: a client module can't declare reads, so it degrades. Without
      // `time` there is no clock to interpolate and without `season` there
      // is no daylight window to place it in, so there is no info to
      // publish. `moon` is genuinely optional -- describeGameTime()'s
      // fourth argument already is.
      if (!time || !season || !season.daylightWindow) {
        window.WT.timeInfo = null;
        return;
      }

      window.WT.timeInfo = window.WT.describeGameTime(
        this.currentGameTime(time),
        season.daylightWindow,
        time,
        env.moon && env.moon.window
      );
    },

    destroy() {
      window.WT.timeInfo = null;
    }
  };

  window.WT.registerDisplayModule(TimeInfoUI);
})();
