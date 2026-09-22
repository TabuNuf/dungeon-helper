// Weather as independent mean-reverting axes, superseding the "roll a
// discrete state, then reinterpret" pipeline. See
// Specification/regions-and-weather.md for the design writeup.
//
// The simulation rules are not in this file. They are pure functions in
// policy.js, and that split is the point: this module decides *when* things
// happen and *where* the values live, policy.js decides what they mean.
// paths.js is the third piece and the one to read first -- it is the whole
// data interface in forty lines, rather than something you reconstruct by
// scanning seven hundred.
//
// What this file does:
//   - declares the environment.weather.* paths (init)
//   - runs one cadence cycle when the scheduler says so (_rollCycle)
//   - republishes the eased projection whenever the clock moves (_publish)
//   - handles the five GM locks
//
// GM control: five independent manual locks (temperature, cloud, wind,
// lightning, and phenomenon). There is no "name" to lock, because the
// display name is always the live synthesis of whatever the axes currently
// are. The phenomenon lock is different in kind from the other four: fog
// and sandstorm have no GM-settable value, so locking freezes whichever one
// (if any) is currently active instead of pinning a chosen id.
//
// This module holds exactly one thing, _axisTransitions, and it is scratch
// by the test in Specification/engine-and-modules.md: private, and lost
// harmlessly on a restart, at which point the display simply resolves to
// ground truth.
const { WEATHER, READS, CYCLE_KEY } = require('./paths');
const { REGION } = require('../region/paths');
const { SEASON } = require('../season/paths');
const P = require('./policy');

const FORECAST_THRESHOLD_MS = 3600 * 1000; // 1 in-game hour

// How often a cadence-stepped axis's *displayed* value advances toward its
// new target -- every 15 in-game minutes, not continuously -- so the ramp is
// paced by game time rather than real time: speeding up the clock makes the
// transition visibly faster, same as everything else that's keyed off
// gameTime. See "Weather axes ease between checkins" in
// Specification/regions-and-weather.md.
const AXIS_TRANSITION_STEP_MS = 15 * 60 * 1000;

const TRANSITIONING_AXES = ['temperatureC', 'cloudCover', 'windPct', 'lightningIntensity'];

const DEFAULT_CADENCE = { minDurationHours: 3, maxDurationHours: 18 };

const NO_PRECIPITATION = { rainFraction: 0, snowFraction: 0, intensity: 0 };

class WeatherModule {
  id = 'weather';

  constructor() {
    // One {from, to, start, end} record per transitioning axis, read by
    // _easedAxisValue to compute the displayed value between cadence
    // checkins. null until the first cycle populates it, and null again
    // after a restart.
    this._axisTransitions = { temperatureC: null, cloudCover: null, windPct: null, lightningIntensity: null };
  }

  init(ctx) {
    // The projection -- eased, and what the clients read.
    ctx.world.own(WEATHER.currentWeather, null);
    ctx.world.own(WEATHER.temperatureC, null);
    ctx.world.own(WEATHER.cloudCover, null, { min: 0, max: 1 });
    ctx.world.own(WEATHER.windPct, null, { min: 0, max: 1 });
    ctx.world.own(WEATHER.windLevel, null);
    ctx.world.own(WEATHER.lightningIntensity, 0, { min: 0, max: 1 });
    ctx.world.own(WEATHER.lightningActive, false);
    ctx.world.own(WEATHER.precipitation, NO_PRECIPITATION);
    ctx.world.own(WEATHER.activePhenomenonId, null);
    ctx.world.own(WEATHER.snowAccumulation, 0, { min: 0 });
    ctx.world.own(WEATHER.forecastPending, false);

    ctx.world.own(WEATHER.manualTemperatureLock, false);
    ctx.world.own(WEATHER.manualCloudLock, false);
    ctx.world.own(WEATHER.manualWindLock, false);
    ctx.world.own(WEATHER.manualLightningLock, false);
    ctx.world.own(WEATHER.manualPhenomenonLock, false);

    // Ground truth -- stepped once per cadence, never eased.
    ctx.world.own(WEATHER.truth.temperatureC, null);
    ctx.world.own(WEATHER.truth.cloudCover, null, { min: 0, max: 1 });
    ctx.world.own(WEATHER.truth.windPct, null, { min: 0, max: 1 });
    ctx.world.own(WEATHER.truth.lightningIntensity, 0, { min: 0, max: 1 });
    ctx.world.own(WEATHER.truth.precipitation, NO_PRECIPITATION);
    ctx.world.own(WEATHER.truth.lastSnowUpdateGameTime, 0);

    ctx.world.reads(...READS);

    ctx.on('clock-timeJumped', () => this._onTimeJumped(ctx));
    ctx.on('region-changed', (payload) => this._onRegionChanged(payload, ctx));
    ctx.on('season-changed', () => this._onSeasonChanged(ctx));

    this._scheduleCycle(ctx);

    this._initWeather(ctx);
  }

  tick(ctx) {}

  handleMessage(action, payload, ctx) {
    switch (action) {
      case 'setTemperature': {
        const n = Number(payload.temperatureC);
        if (Number.isFinite(n)) this._setAxis(ctx, 'temperatureC', n, WEATHER.manualTemperatureLock);
        return true;
      }
      case 'setCloudCover': {
        const n = Number(payload.cloudPct);
        if (Number.isFinite(n)) this._setAxis(ctx, 'cloudCover', P.clamp(n / 100, 0, 1), WEATHER.manualCloudLock);
        return true;
      }
      case 'setWind': {
        const n = Number(payload.windPct);
        if (Number.isFinite(n)) this._setAxis(ctx, 'windPct', P.clamp(n / 100, 0, 1), WEATHER.manualWindLock);
        return true;
      }
      case 'setLightning':
        this._setAxis(ctx, 'lightningIntensity', payload.active ? 1 : 0, WEATHER.manualLightningLock);
        return true;
      case 'releaseTemperatureLock':
        ctx.world.set(WEATHER.manualTemperatureLock, false);
        return true;
      case 'releaseCloudLock':
        ctx.world.set(WEATHER.manualCloudLock, false);
        return true;
      case 'releaseWindLock':
        ctx.world.set(WEATHER.manualWindLock, false);
        return true;
      case 'releaseLightningLock':
        ctx.world.set(WEATHER.manualLightningLock, false);
        return true;
      case 'lockPhenomenon':
        ctx.world.set(WEATHER.manualPhenomenonLock, true);
        return true;
      case 'releasePhenomenonLock':
        ctx.world.set(WEATHER.manualPhenomenonLock, false);
        return true;
      default:
        return false;
    }
  }

  // The selection is a declared world-state read; the record it names is an
  // authored document. Two stores, one lookup, and no module involved on
  // either side of it.
  _region(ctx) {
    return ctx.documents.get('region', ctx.world.get(REGION.regionId));
  }

  _season(ctx) {
    return ctx.world.get(SEASON.season);
  }

  _cadence(ctx) {
    const region = this._region(ctx);
    return (
      (region.cadence && region.cadence.seasonal && region.cadence.seasonal[this._season(ctx)]) || DEFAULT_CADENCE
    );
  }

  // The cadence, one scheduler registration instead of a hand-rolled
  // deadline plus a time-jump repair handler plus a restore branch. The
  // scheduler adopts a restored deadline rather than rolling a fresh one,
  // so a save resumes mid-cycle -- which the old version could not do,
  // since it never persisted its deadline at all.
  //
  // Called again whenever the region or the season changes, because the
  // bounds are per-region *and* per-season and `schedule.in` stores them at
  // registration time: registering once in init() froze the cycle at
  // whatever the boot-time region and season happened to be, so a region
  // capped at 14 hours kept producing 18-hour gaps. `reroll` cannot fix
  // that -- it re-rolls against the stored bounds -- so the key has to be
  // re-registered. `in`'s own _adoptable check then handles the pending
  // deadline: one further out than the new maximum is rerolled, a
  // plausible one is kept, so an ordinary cadence change doesn't restart
  // the cycle the GM is already halfway through.
  _scheduleCycle(ctx) {
    const cadence = this._cadence(ctx);
    ctx.schedule.in(CYCLE_KEY, cadence.minDurationHours, cadence.maxDurationHours, () => this._rollCycle(ctx));
  }

  _initWeather(ctx) {
    const region = this._region(ctx);
    const season = this._season(ctx);
    const seed = [
      [WEATHER.truth.temperatureC, P.seasonTemperatureTarget(region, season)],
      [WEATHER.truth.cloudCover, P.seasonCloudTarget(region, season)],
      [WEATHER.truth.windPct, P.seasonWindTarget(region, season)]
    ];
    for (const [path, value] of seed) {
      if (ctx.world.get(path) === null) ctx.world.set(path, value);
    }

    // A restored campaign already has a synthesized name, so it resumes
    // where it left off. The old init-then-deserialize sequence had to burn
    // a throwaway roll here and then overwrite it, which is exactly the
    // kind of thing WorldState#own restoring before init() removes.
    if (ctx.world.get(WEATHER.currentWeather) === null) {
      this._rollCycle(ctx);
      ctx.world.set(WEATHER.truth.lastSnowUpdateGameTime, ctx.gameTime);
      // The very first roll (fresh boot, or the reseed after a region
      // switch -- documented as instant, no travel/transition model) has no
      // prior *visible* weather to ease away from, so show its result
      // immediately instead of ramping in from the seasonal seed value over
      // the first cadence interval.
      for (const key of TRANSITIONING_AXES) {
        this._snapAxisTransition(key, ctx.world.get(WEATHER.truth[key]), ctx.gameTime);
      }
    }
    this._refresh(ctx);
  }

  _onTimeJumped(ctx) {
    this._updateSnowAccumulation(ctx);
    this._publish(ctx);
  }

  // identityChanged:false means the *active region's own data* changed (a
  // region.saveRegion/deleteRegion edit), not which region is active --
  // setRegion's ordinary region-changed payload has no such flag, so it
  // still falls through to the full reset below exactly as before. A
  // data-only edit shouldn't discard the GM's manual locks or current
  // weather; it just needs the derived values resynced against whatever the
  // axes' new thresholds now are, the same light path the manual setters
  // already use.
  _onRegionChanged(payload, ctx) {
    // Ahead of the identityChanged branch, and ahead of _initWeather below
    // (which rolls a cycle whose ramp ends at nextAt(CYCLE_KEY)): both
    // kinds of change can move the cadence -- a different region brings its
    // own, and an edit of the active one can rewrite the numbers in place.
    this._scheduleCycle(ctx);

    if (payload && payload.identityChanged === false) {
      this._refresh(ctx);
      return;
    }

    for (const lock of [
      WEATHER.manualTemperatureLock, WEATHER.manualCloudLock, WEATHER.manualWindLock,
      WEATHER.manualLightningLock, WEATHER.manualPhenomenonLock
    ]) {
      ctx.world.set(lock, false);
    }
    // Reset to null/0 so _initWeather reseeds at the *new* region's target
    // instead of carrying over a value that might sit way outside it.
    ctx.world.set(WEATHER.truth.temperatureC, null);
    ctx.world.set(WEATHER.truth.cloudCover, null);
    ctx.world.set(WEATHER.truth.windPct, null);
    ctx.world.set(WEATHER.truth.lightningIntensity, 0);
    ctx.world.set(WEATHER.currentWeather, null);
    // A new region's numbers can be a totally different scale (desert vs.
    // arctic) -- switching is meant to be instant, so any in-flight ramp
    // from the old region must be discarded rather than eased from.
    this._axisTransitions = { temperatureC: null, cloudCover: null, windPct: null, lightningIntensity: null };
    ctx.world.set(WEATHER.snowAccumulation, 0);
    ctx.world.set(WEATHER.truth.lastSnowUpdateGameTime, ctx.gameTime);
    this._initWeather(ctx);
  }

  // A season boundary can move a target a long way in one step (a ~12-13°C
  // jump between a region's Winter and Spring midpoints). Left purely to
  // stepMeanRevert's per-cycle max step, closing that gap would take many
  // cycles and feel like a multi-day lag every season change. A one-time
  // halfway nudge avoids that without abandoning the walk -- stepping still
  // governs everything within a season.
  _onSeasonChanged(ctx) {
    // Cadence is per-season within one region too, so it moves at a season
    // boundary even when the region does not. Ahead of the early return,
    // which only skips the axis nudge.
    this._scheduleCycle(ctx);

    if (ctx.world.get(WEATHER.truth.temperatureC) === null || ctx.world.get(WEATHER.truth.cloudCover) === null) {
      return;
    }
    const region = this._region(ctx);
    const season = this._season(ctx);
    const gameTime = ctx.gameTime;
    const nudges = [
      [WEATHER.manualTemperatureLock, 'temperatureC', P.seasonTemperatureTarget(region, season)],
      [WEATHER.manualCloudLock, 'cloudCover', P.seasonCloudTarget(region, season)],
      [WEATHER.manualWindLock, 'windPct', P.seasonWindTarget(region, season)]
    ];
    for (const [lockPath, key, target] of nudges) {
      if (ctx.world.get(lockPath)) continue;
      const current = ctx.world.get(WEATHER.truth[key]);
      const next = current + (target - current) * 0.5;
      ctx.world.set(WEATHER.truth[key], next);
      this._rebaseAxisTransition(ctx, key, ctx.world.get(WEATHER.truth[key]), gameTime);
    }
    this._publish(ctx);
  }

  // Re-anchors one axis's ramp mid-cycle: "from" becomes wherever the
  // display currently sits (not the raw pre-nudge value, so there's no
  // backward jump if a ramp was already in progress), "to" is the new
  // ground-truth value, and it still finishes at the cadence's
  // already-scheduled next checkin rather than resetting that timer.
  _rebaseAxisTransition(ctx, key, newTo, gameTime) {
    const from = this._easedAxisValue(ctx, key, gameTime);
    this._axisTransitions[key] = { from, to: newTo, start: gameTime, end: ctx.schedule.nextAt(CYCLE_KEY) };
  }

  // A GM typing or toggling a value is a deliberate override, not ambient
  // drift, so it should read back immediately -- easing it in would make
  // the control feel laggy. from === to gives a zero-length ramp that
  // always resolves to the new value.
  _snapAxisTransition(key, value, gameTime) {
    this._axisTransitions[key] = { from: value, to: value, start: gameTime, end: gameTime };
  }

  // The value each transitioning axis should currently display: eased from
  // where it started this ramp toward its target, quantized to whole
  // 15-in-game-minute increments of the ramp's total span so it advances in
  // game-time-paced steps rather than continuously with the real-time
  // broadcast clock. Falls back to ground truth when no ramp is recorded --
  // before the first cycle, and after a restart.
  _easedAxisValue(ctx, key, gameTime) {
    const t = this._axisTransitions[key];
    if (!t) return ctx.world.get(WEATHER.truth[key]);
    const span = t.end - t.start;
    if (span <= 0) return t.to;
    const elapsed = P.clamp(gameTime - t.start, 0, span);
    const quantized = Math.floor(elapsed / AXIS_TRANSITION_STEP_MS) * AXIS_TRANSITION_STEP_MS;
    return t.from + (t.to - t.from) * (quantized / span);
  }

  // Recomputes every projected path from ground truth plus the current
  // ramps. Under the old design this ran inside serialize(), which is why
  // the module had to cache a last-known gameTime and a last-used
  // precipitation config to compensate for serialize() having no ctx. Both
  // of those fields are gone: this runs where ctx exists.
  _publish(ctx) {
    const gameTime = ctx.gameTime;
    const region = this._region(ctx);
    const season = this._season(ctx);
    const shown = {};
    for (const key of TRANSITIONING_AXES) shown[key] = this._easedAxisValue(ctx, key, gameTime);

    ctx.world.set(WEATHER.temperatureC, shown.temperatureC);
    ctx.world.set(WEATHER.cloudCover, shown.cloudCover);
    ctx.world.set(WEATHER.windPct, shown.windPct);
    ctx.world.set(WEATHER.windLevel, P.windBand(shown.windPct));
    ctx.world.set(WEATHER.lightningIntensity, shown.lightningIntensity);
    ctx.world.set(
      WEATHER.precipitation,
      P.derivePrecipitation(shown.cloudCover, shown.temperatureC, P.precipitationSeasonal(region, season))
    );

    // A boolean only: the GM gets "something is about to change," not a
    // preview of what, and not the raw deadline.
    const due = ctx.schedule.nextAt(CYCLE_KEY);
    const remaining = Number.isFinite(due) ? due - gameTime : Infinity;
    ctx.world.set(WEATHER.forecastPending, remaining >= 0 && remaining <= FORECAST_THRESHOLD_MS);
  }

  // One full cycle: step every unlocked axis, roll this cycle's phenomena
  // against the freshly-computed precipitation, synthesize the name, then
  // record how each stepped axis should ease from its pre-step value to its
  // new one until the next checkin. The "from" values are read *before*
  // anything is stepped, so they are wherever the previous ramp had
  // actually gotten to.
  //
  // The next deadline is already in place when this runs: the scheduler
  // rerolls before calling back, precisely so the ramps can be given an end.
  _rollCycle(ctx) {
    const region = this._region(ctx);
    const season = this._season(ctx);
    const gameTime = ctx.gameTime;
    const from = {};
    for (const key of TRANSITIONING_AXES) from[key] = this._easedAxisValue(ctx, key, gameTime);

    this._stepAxes(ctx, region, season);
    this._computePrecipitation(ctx, region, season);

    ctx.world.set(
      WEATHER.activePhenomenonId,
      P.nextPhenomenonId(
        ctx.world.get(WEATHER.activePhenomenonId),
        ctx.world.get(WEATHER.manualPhenomenonLock),
        region,
        season,
        {
          windPct: ctx.world.get(WEATHER.truth.windPct),
          precipitationIntensity: ctx.world.get(WEATHER.truth.precipitation).intensity
        },
        ctx.random
      )
    );

    this._finalize(ctx, region, season);

    const end = ctx.schedule.nextAt(CYCLE_KEY);
    for (const key of TRANSITIONING_AXES) {
      this._axisTransitions[key] = { from: from[key], to: ctx.world.get(WEATHER.truth[key]), start: gameTime, end };
    }
    this._publish(ctx);
  }

  // The lightweight path a manual axis-set uses: recompute everything
  // derived from the current axis values without stepping any axis (so
  // setting cloud cover doesn't also nudge temperature and wind as a side
  // effect) and without re-rolling phenomena, which are a once-a-cycle
  // event rather than something a single control tweak should re-trigger.
  _refresh(ctx) {
    const region = this._region(ctx);
    const season = this._season(ctx);
    this._computePrecipitation(ctx, region, season);
    this._finalize(ctx, region, season);
    this._publish(ctx);
  }

  _stepAxes(ctx, region, season) {
    const truth = WEATHER.truth;
    if (!ctx.world.get(WEATHER.manualTemperatureLock)) {
      ctx.world.set(truth.temperatureC, P.stepTemperature(ctx.world.get(truth.temperatureC), region, season, ctx.random));
    }
    if (!ctx.world.get(WEATHER.manualCloudLock)) {
      ctx.world.set(truth.cloudCover, P.stepCloud(ctx.world.get(truth.cloudCover), region, season, ctx.random));
    }
    if (!ctx.world.get(WEATHER.manualWindLock)) {
      ctx.world.set(truth.windPct, P.stepWind(ctx.world.get(truth.windPct), region, season, ctx.random));
    }
    if (!ctx.world.get(WEATHER.manualLightningLock)) {
      ctx.world.set(
        truth.lightningIntensity,
        P.stepLightning(ctx.world.get(truth.lightningIntensity), ctx.world.get(truth.cloudCover), region, season, ctx.random)
      );
    }
  }

  _computePrecipitation(ctx, region, season) {
    ctx.world.set(
      WEATHER.truth.precipitation,
      P.derivePrecipitation(
        ctx.world.get(WEATHER.truth.cloudCover),
        ctx.world.get(WEATHER.truth.temperatureC),
        P.precipitationSeasonal(region, season)
      )
    );
  }

  // lightningActive and currentWeather are derived values that double as
  // edge memory: the previous value is what decides whether an event fires.
  // That is why they are world state rather than scratch -- losing them on a
  // restart would mean a spurious thunderclap or a missed weather-changed.
  _finalize(ctx, region, season) {
    const wasActive = ctx.world.get(WEATHER.lightningActive);
    const isActive = P.isLightningActive(ctx.world.get(WEATHER.truth.lightningIntensity));
    ctx.world.set(WEATHER.lightningActive, isActive);
    if (isActive && !wasActive) ctx.emit('weather-lightningStruck');

    const previous = ctx.world.get(WEATHER.currentWeather);
    const fromId = previous ? previous.id : null;
    const next = P.synthesizeWeather(
      region,
      P.phenomenonRecord(region, season, ctx.world.get(WEATHER.activePhenomenonId)),
      {
        precipitation: ctx.world.get(WEATHER.truth.precipitation),
        windPct: ctx.world.get(WEATHER.truth.windPct),
        cloudCover: ctx.world.get(WEATHER.truth.cloudCover),
        lightningActive: isActive
      }
    );
    ctx.world.set(WEATHER.currentWeather, next);
    if (next.id !== fromId) ctx.emit('weather-changed', { fromId, toId: next.id });
  }

  _updateSnowAccumulation(ctx) {
    const gameTime = ctx.gameTime;
    const elapsedHours = (gameTime - ctx.world.get(WEATHER.truth.lastSnowUpdateGameTime)) / 3600000;
    ctx.world.set(WEATHER.truth.lastSnowUpdateGameTime, gameTime);
    ctx.world.set(
      WEATHER.snowAccumulation,
      P.stepSnowAccumulation(
        ctx.world.get(WEATHER.snowAccumulation),
        {
          temperatureC: ctx.world.get(WEATHER.truth.temperatureC),
          precipitation: ctx.world.get(WEATHER.truth.precipitation)
        },
        elapsedHours
      )
    );
  }

  _setAxis(ctx, key, value, lockPath) {
    ctx.world.set(WEATHER.truth[key], value);
    ctx.world.set(lockPath, true);
    this._snapAxisTransition(key, ctx.world.get(WEATHER.truth[key]), ctx.gameTime);
    this._refresh(ctx);
  }
}

module.exports = { WeatherModule, WEATHER, CYCLE_KEY, AXIS_TRANSITION_STEP_MS };
