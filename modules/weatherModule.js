// Weather as independent mean-reverting axes (superseding the "roll a
// discrete state, then reinterpret" pipeline — see
// Specification/regions-and-weather.md for the full design writeup and
// TODO.md item 4 for the ask that drove this). Every cycle steps
// temperature, cloud cover, and wind each toward their region's target via
// stepMeanRevert() — at the target, 50/50 odds to drift either way by up to
// a configurable max step; the further an axis has drifted, the more the
// odds *and* the step size bias back toward the target. Precipitation is
// not its own walk: its intensity is derived from cloud cover (a
// region-tunable threshold/propensity, the "orographic" knob) and its
// rain/snow split is derived from temperature (a real blend band, not a
// hard cutoff — see FREEZE_LOW_C/FREEZE_HIGH_C). Lightning is a fourth
// walk, mean-reverting toward a target that itself moves with cloud cover.
// "Storm" and "blizzard" are no longer rollable states — they're what the
// display name synthesizes to when rain/snow coincides with strong wind
// (storm additionally requires active lightning). Fog/sandstorm stay
// region-defined "phenomena," rolled independently per cycle, gated so they
// can never silently override a genuine storm/blizzard.
//
// GM control: five independent manual locks (temperature, cloud, wind,
// lightning, and phenomenon) replace the old name+temperature+wind
// three-lock setup — there's no separate "name" to lock anymore, since the
// display name is always the live synthesis of whatever the axes currently
// are. The phenomenon lock is different in kind from the other four: fog/
// sandstorm have no GM-settable value, so locking just freezes whichever
// one (if any) is currently active instead of letting it reroll each cycle.
const FREEZE_LOW_C = 0;
const FREEZE_HIGH_C = 3;

const WIND_BANDS = ['calm', 'breezy', 'strong', 'gale'];

const LIGHTNING_MAX_STEP = 0.2;
const LIGHTNING_REVERSION_STRENGTH = 0.2;
const LIGHTNING_ACTIVE_THRESHOLD = 0.5;

const CLOUD_CLEAR_MAX = 0.15;
const CLOUD_PARTLY_CLOUDY_MAX = 0.5;

const SNOW_BUILD_RATE_CM_PER_HOUR_AT_FULL = 1.2;
const SNOW_MELT_RATE_CM_PER_HOUR_PER_DEGREE = 0.25;

const FORECAST_THRESHOLD_MS = 3600 * 1000; // 1 in-game hour

// How often a cadence-stepped axis's *displayed* value advances toward its
// new target -- every 15 in-game minutes, not continuously -- so the ramp is
// paced by game time rather than real time: speeding up the clock makes the
// transition visibly faster, same as everything else that's keyed off
// gameTime. See "Weather axes ease between checkins" in
// Specification/regions-and-weather.md.
const AXIS_TRANSITION_STEP_MS = 15 * 60 * 1000;

const TRANSITIONING_AXES = ['temperatureC', 'cloudCover', 'windPct', 'lightningIntensity'];

const GLOBAL_ICONS = {
  clear: 'sun',
  'partly-cloudy': 'partly-cloudy',
  overcast: 'cloud',
  rain: 'rain',
  snow: 'snow',
  mixed: 'rain',
  storm: 'storm',
  blizzard: 'blizzard'
};

const DEFAULT_LABELS = {
  clear: 'Clear',
  'partly-cloudy': 'Partly cloudy',
  overcast: 'Overcast',
  rain: 'Rain',
  snow: 'Snow',
  mixed: 'Sleet',
  storm: 'Storm',
  blizzard: 'Blizzard'
};

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

// The shared random-walk step used by temperature, cloud cover, wind, and
// lightning. `maxStep` is floored to avoid a division by zero (and the NaN
// poisoning that would follow) if a region config ever sets it to 0.
function stepMeanRevert(current, target, maxStep, reversionStrength) {
  const safeMaxStep = Math.max(maxStep, 0.01);
  const deviation = current - target;
  const stepsAway = Math.abs(deviation) / safeMaxStep;
  const towardChance = clamp(0.5 + reversionStrength * stepsAway, 0.5, 0.95);
  const effectiveMaxStep = safeMaxStep * clamp(1 - 0.15 * stepsAway, 0.35, 1);
  const movingToward = Math.random() < towardChance;
  const direction =
    deviation === 0
      ? Math.random() < 0.5
        ? 1
        : -1
      : movingToward
        ? -Math.sign(deviation)
        : Math.sign(deviation);
  return current + direction * Math.random() * effectiveMaxStep;
}

// Pulled out of _computePrecipitation so it can be re-run against the eased
// display values (see _easedAxisValue) without touching the ground-truth
// `this.precipitation` that snow accumulation depends on.
function derivePrecipitation(cloudCover, temperatureC, seasonal) {
  const { cloudThreshold: threshold = 0.35, propensity = 1 } = seasonal || {};
  const rawIntensity = clamp((cloudCover - threshold) / Math.max(1 - threshold, 0.01), 0, 1) * propensity;
  const snowFraction = clamp((FREEZE_HIGH_C - temperatureC) / (FREEZE_HIGH_C - FREEZE_LOW_C), 0, 1);
  return {
    rainFraction: 1 - snowFraction,
    snowFraction,
    intensity: clamp(rawIntensity, 0, 1)
  };
}

function windBand(windPct) {
  if (windPct < 0.25) return 'calm';
  if (windPct < 0.5) return 'breezy';
  if (windPct < 0.75) return 'strong';
  return 'gale';
}

function windAtLeast(bandActual, bandRequired) {
  return WIND_BANDS.indexOf(bandActual) >= WIND_BANDS.indexOf(bandRequired);
}

class WeatherModule {
  id = 'weather';

  constructor() {
    this.temperatureC = null;
    this.manualTemperatureLock = false;

    this.cloudCover = null;
    this.manualCloudLock = false;

    this.windPct = null;
    this.windLevel = null;
    this.manualWindLock = false;

    this.lightningIntensity = 0;
    this.lightningActive = false;
    this.manualLightningLock = false;

    this.precipitation = { rainFraction: 0, snowFraction: 0, intensity: 0 };
    this.activePhenomenonId = null;
    this.manualPhenomenonLock = false;
    this.currentWeather = null;

    this.snowAccumulation = 0;
    this.lastSnowUpdateGameTime = 0;

    this.weatherChangesAtGameTime = 0;

    // The freshest gameTime this module has seen, so forecastPending()
    // can compare against "now" from inside serialize(), which has no
    // ctx of its own. Updated everywhere else ctx is available.
    this._lastKnownGameTime = null;

    // The precipitation seasonal config ({cloudThreshold, propensity}) most
    // recently used by _computePrecipitation, cached for the same reason:
    // serialize() has no ctx/region of its own but needs it to re-derive
    // precipitation against the eased display axes on every broadcast.
    this._lastPrecipSeasonal = null;

    // One {from, to, start, end} record per axis in TRANSITIONING_AXES,
    // read by _easedAxisValue to compute the displayed value between
    // checkins. null until the first _rollCycle populates it.
    this._axisTransitions = {
      temperatureC: null,
      cloudCover: null,
      windPct: null,
      lightningIntensity: null
    };
  }

  init(ctx) {
    ctx.on('clock-timeJumped', () => this._onTimeJumped(ctx));
    ctx.on('region-changed', (payload) => this._onRegionChanged(payload, ctx));
    ctx.on('season-changed', () => this._onSeasonChanged(ctx));
    this._initWeather(ctx);
  }

  tick(ctx) {}

  handleMessage(action, payload, ctx) {
    switch (action) {
      case 'setTemperature':
        this.setTemperature(payload.temperatureC, ctx);
        return true;
      case 'releaseTemperatureLock':
        this.releaseTemperatureLock();
        return true;
      case 'setCloudCover':
        this.setCloudCover(payload.cloudPct, ctx);
        return true;
      case 'releaseCloudLock':
        this.releaseCloudLock();
        return true;
      case 'setWind':
        this.setWind(payload.windPct, ctx);
        return true;
      case 'releaseWindLock':
        this.releaseWindLock();
        return true;
      case 'setLightning':
        this.setLightning(payload.active, ctx);
        return true;
      case 'releaseLightningLock':
        this.releaseLightningLock();
        return true;
      case 'lockPhenomenon':
        this.lockPhenomenon();
        return true;
      case 'releasePhenomenonLock':
        this.releasePhenomenonLock();
        return true;
      default:
        return false;
    }
  }

  _region(ctx) {
    return ctx.getModule('region').region();
  }

  _season(ctx) {
    const seasonModule = ctx.getModule('season');
    return seasonModule ? seasonModule.season : null;
  }

  // `target` is set explicitly per season rather than derived as
  // (min+max)/2 -- a GM can give a season a skewed "typical" value (e.g.
  // rarely plunging far below its usual range but never spiking above it)
  // instead of being forced into a symmetric one.
  _seasonTemperatureTarget(region, season) {
    const range = region.temperature.seasonal[season] || { min: 10, max: 20, target: 15 };
    return range.target;
  }

  // Cloud and wind are each a fully seasonal walk too -- same {min, max,
  // target} shape as temperature, just clamped to the 0-1 fraction both are
  // already stored as (temperature has no such natural bound, hence its own
  // wider sanity clamp in _stepAxes below).
  _seasonCloudTarget(region, season) {
    const range = region.cloud.seasonal[season] || { min: 0.2, max: 0.5, target: 0.35 };
    return clamp(range.target, 0, 1);
  }

  _seasonWindTarget(region, season) {
    const range = region.wind.seasonal[season] || { min: 0.2, max: 0.5, target: 0.35 };
    return clamp(range.target, 0, 1);
  }

  _initWeather(ctx) {
    this._lastKnownGameTime = ctx.gameTime;
    const region = this._region(ctx);
    const season = this._season(ctx);
    if (this.temperatureC === null) this.temperatureC = this._seasonTemperatureTarget(region, season);
    if (this.cloudCover === null) this.cloudCover = this._seasonCloudTarget(region, season);
    if (this.windPct === null) this.windPct = this._seasonWindTarget(region, season);
    this._rollCycle(ctx);
    // The very first roll (fresh boot, or the reseed after a region switch
    // -- documented as instant, no travel/transition model) has no prior
    // *visible* weather to ease away from, so show its result immediately
    // instead of ramping in from the seasonal seed value over the first
    // cadence interval.
    for (const key of TRANSITIONING_AXES) this._snapAxisTransition(key, this[key], ctx.gameTime);
    this.snowAccumulation = 0;
    this.lastSnowUpdateGameTime = ctx.gameTime;
  }

  _onTimeJumped(ctx) {
    this._lastKnownGameTime = ctx.gameTime;
    this._updateSnowAccumulation(ctx.gameTime);
    this._maybeAdvanceWeather(ctx);
  }

  // identityChanged:false means the *active region's own data* changed
  // (a region.saveRegion/deleteRegion edit), not which region is active --
  // RegionModule.setRegion's ordinary region-changed payload has no such
  // flag, so it still falls through to the full reset below exactly as
  // before. A data-only edit shouldn't discard the GM's manual locks or
  // current weather table-wide; it just needs the derived/synthesized
  // values (precipitation, lightning-active, the display name) resynced
  // against whatever the axes' new thresholds now are -- the same light
  // path the per-axis manual setters already use.
  _onRegionChanged(payload, ctx) {
    if (payload && payload.identityChanged === false) {
      this._refresh(ctx);
      return;
    }

    this.manualTemperatureLock = false;
    this.manualCloudLock = false;
    this.manualWindLock = false;
    this.manualLightningLock = false;
    this.manualPhenomenonLock = false;
    // Reset to null/0 so _initWeather reseeds at the *new* region's target
    // instead of carrying over a value that might sit way outside it.
    this.temperatureC = null;
    this.cloudCover = null;
    this.windPct = null;
    this.lightningIntensity = 0;
    // A new region's numbers can be a totally different scale (desert vs.
    // arctic) -- switching is meant to be instant (see
    // Specification/regions-and-weather.md), so any in-flight ramp from the
    // old region must be discarded rather than eased from.
    this._axisTransitions = { temperatureC: null, cloudCover: null, windPct: null, lightningIntensity: null };
    this._initWeather(ctx);
  }

  // A season boundary can move the temperature/cloud/wind target a long way
  // in one step (e.g. a ~12-13°C jump between a region's Winter and Spring
  // midpoints). Left purely to stepMeanRevert's per-cycle max step, closing
  // that gap would take many cycles and feel like a multi-day lag every
  // season change. A one-time halfway nudge toward the new target avoids
  // that without abandoning the walk (stepping still governs everything
  // within a season).
  _onSeasonChanged(ctx) {
    if (this.temperatureC === null || this.cloudCover === null) return;
    const region = this._region(ctx);
    const season = this._season(ctx);
    const gameTime = ctx.gameTime;
    if (!this.manualTemperatureLock) {
      const target = this._seasonTemperatureTarget(region, season);
      this.temperatureC += (target - this.temperatureC) * 0.5;
      this._rebaseAxisTransition('temperatureC', this.temperatureC, gameTime);
    }
    if (!this.manualCloudLock) {
      const target = this._seasonCloudTarget(region, season);
      this.cloudCover += (target - this.cloudCover) * 0.5;
      this._rebaseAxisTransition('cloudCover', this.cloudCover, gameTime);
    }
    if (!this.manualWindLock) {
      const target = this._seasonWindTarget(region, season);
      this.windPct += (target - this.windPct) * 0.5;
      this._rebaseAxisTransition('windPct', this.windPct, gameTime);
    }
  }

  // Re-anchors one axis's ramp mid-cycle: "from" becomes wherever the
  // display currently sits (not the raw pre-nudge value, so there's no
  // backward jump if a ramp was already in progress), "to" is the new
  // ground-truth value, and it still finishes by the cadence's
  // already-scheduled next checkin rather than resetting that timer.
  _rebaseAxisTransition(key, newTo, gameTime) {
    const from = this._easedAxisValue(key, gameTime);
    this._axisTransitions[key] = { from, to: newTo, start: gameTime, end: this.weatherChangesAtGameTime };
  }

  // The value each transitioning axis should currently display: eased from
  // where it started this ramp toward its target, quantized to whole
  // AXIS_TRANSITION_STEP_MS (15 in-game-minute) increments of the ramp's
  // total span so it advances in game-time-paced steps rather than
  // continuously with the real-time broadcast clock. Falls back to the raw
  // ground-truth value if no transition has been recorded yet (e.g. before
  // the first cycle ever rolls).
  _easedAxisValue(key, gameTime) {
    const t = this._axisTransitions[key];
    if (!t) return this[key];
    const span = t.end - t.start;
    if (span <= 0) return t.to;
    const elapsed = clamp(gameTime - t.start, 0, span);
    const quantizedElapsed = Math.floor(elapsed / AXIS_TRANSITION_STEP_MS) * AXIS_TRANSITION_STEP_MS;
    const fraction = quantizedElapsed / span;
    return t.from + (t.to - t.from) * fraction;
  }

  _easedAxisValues(gameTime) {
    const values = {};
    for (const key of TRANSITIONING_AXES) values[key] = this._easedAxisValue(key, gameTime);
    return values;
  }

  // Cadence is seasonal too -- how long this season's weather tends to hold
  // before stepping again.
  _scheduleNextChange(gameTime, region, season) {
    const cadence = (region.cadence && region.cadence.seasonal && region.cadence.seasonal[season]) || {
      minDurationHours: 3,
      maxDurationHours: 18
    };
    const hours = cadence.minDurationHours + Math.random() * (cadence.maxDurationHours - cadence.minDurationHours);
    this.weatherChangesAtGameTime = gameTime + hours * 3600 * 1000;
  }

  _maybeAdvanceWeather(ctx) {
    const gameTime = ctx.gameTime;
    if (gameTime < this.weatherChangesAtGameTime) return;
    this._rollCycle(ctx);
  }

  // One full cycle: step every unlocked axis, roll this cycle's phenomena
  // (using freshly-computed precipitation), derive+synthesize, then
  // schedule the next checkin and record how each stepped axis should ease
  // from its pre-step value to its new one until that checkin arrives (see
  // _easedAxisValue). The "from" is read via _easedAxisValue *before*
  // _stepAxes mutates anything, so it's wherever the previous ramp had
  // actually gotten to -- normally that's already equal to the previous
  // "to" (a cycle rolls right at its own scheduled end), but this stays
  // correct even if gameTime ever overshoots that boundary.
  _rollCycle(ctx) {
    const region = this._region(ctx);
    const season = this._season(ctx);
    const gameTime = ctx.gameTime;
    const fromValues = this._easedAxisValues(gameTime);
    this._stepAxes(region, season);
    this._computePrecipitation(region, season);
    this._rollPhenomena(region, season);
    this._finalize(ctx, region, season);
    this._scheduleNextChange(gameTime, region, season);
    for (const key of TRANSITIONING_AXES) {
      this._axisTransitions[key] = { from: fromValues[key], to: this[key], start: gameTime, end: this.weatherChangesAtGameTime };
    }
  }

  // The lightweight path a manual axis-set uses: recompute everything
  // *derived* from the current axis values without stepping any axis (so
  // e.g. setting cloud cover doesn't also nudge temperature/wind as a
  // side effect) and without re-rolling phenomena (those are a once-a-cycle
  // event, not something a single control tweak should re-trigger).
  _refresh(ctx) {
    const region = this._region(ctx);
    const season = this._season(ctx);
    this.windLevel = windBand(this.windPct);
    this._computePrecipitation(region, season);
    this._finalize(ctx, region, season);
  }

  _stepAxes(region, season) {
    if (!this.manualTemperatureLock) {
      const range = region.temperature.seasonal[season] || { min: 10, max: 20, maxStepC: 2, reversionStrength: 0.15 };
      const target = this._seasonTemperatureTarget(region, season);
      const next = stepMeanRevert(this.temperatureC, target, range.maxStepC, range.reversionStrength);
      this.temperatureC = clamp(next, range.min - 20, range.max + 20);
    }

    if (!this.manualCloudLock) {
      const range = region.cloud.seasonal[season] || { min: 0.2, max: 0.5, maxStep: 0.12, reversionStrength: 0.15 };
      const target = this._seasonCloudTarget(region, season);
      const next = stepMeanRevert(this.cloudCover, target, range.maxStep, range.reversionStrength);
      this.cloudCover = clamp(next, 0, 1);
    }

    if (!this.manualWindLock) {
      const range = region.wind.seasonal[season] || { min: 0.2, max: 0.5, maxStep: 0.15, reversionStrength: 0.15 };
      const target = this._seasonWindTarget(region, season);
      const next = stepMeanRevert(this.windPct, target, range.maxStep, range.reversionStrength);
      this.windPct = clamp(next, 0, 1);
    }
    this.windLevel = windBand(this.windPct);

    if (!this.manualLightningLock) {
      const seasonal = (region.lightning.seasonal && region.lightning.seasonal[season]) || {
        cloudThreshold: 0.75,
        propensity: 0.4
      };
      const target =
        clamp((this.cloudCover - seasonal.cloudThreshold) / Math.max(1 - seasonal.cloudThreshold, 0.01), 0, 1) *
        seasonal.propensity;
      const next = stepMeanRevert(this.lightningIntensity, target, LIGHTNING_MAX_STEP, LIGHTNING_REVERSION_STRENGTH);
      this.lightningIntensity = clamp(next, 0, 1);
    }
  }

  // Precipitation isn't a walk -- it's derived fresh from cloud cover every
  // cycle -- so it just reads this season's {cloudThreshold, propensity}
  // directly rather than stepping toward them. The seasonal config is
  // cached so serialize() can re-derive a display version of this against
  // the eased cloud/temperature values, without needing region/ctx of its
  // own.
  _computePrecipitation(region, season) {
    const seasonal = (region.precipitation.seasonal && region.precipitation.seasonal[season]) || {
      cloudThreshold: 0.35,
      propensity: 1
    };
    this._lastPrecipSeasonal = seasonal;
    this.precipitation = derivePrecipitation(this.cloudCover, this.temperatureC, seasonal);
  }

  // Independent per-cycle rolls, gated so a phenomenon can never silently
  // win the display slot over a genuine storm/blizzard (both require
  // precipitation intensity to be light or absent first). Phenomena are a
  // per-season *list* -- a phenomenon absent from this season's list simply
  // can't roll this cycle, rather than needing its own on/off flag.
  //
  // Also gated on manualPhenomenonLock, the fifth manual lock -- without
  // it, a GM who locks all four axes to hold a scene steady could still
  // see fog/sandstorm reroll out from under them every cycle (TODO.md item
  // 8). Locking freezes whatever activePhenomenonId happens to be current
  // (including "none") rather than pinning a GM-chosen id, since there's no
  // axis value to set for a phenomenon the way there is for the other four.
  _rollPhenomena(region, season) {
    if (this.manualPhenomenonLock) return;
    this.activePhenomenonId = null;
    const list = (region.phenomena && region.phenomena.seasonal && region.phenomena.seasonal[season]) || [];
    for (const phenomenon of list) {
      const requires = phenomenon.requires;
      if (requires) {
        if (requires.windAtLeast && !windAtLeast(this.windLevel, requires.windAtLeast)) continue;
        if (typeof requires.maxPrecipIntensity === 'number' && this.precipitation.intensity > requires.maxPrecipIntensity) {
          continue;
        }
      }
      if (Math.random() < (phenomenon.chancePerCycle || 0)) {
        this.activePhenomenonId = phenomenon.id;
        break;
      }
    }
  }

  _activePhenomenonRecord(region, season) {
    if (!this.activePhenomenonId) return null;
    const list = (region.phenomena && region.phenomena.seasonal && region.phenomena.seasonal[season]) || [];
    return list.find((p) => p.id === this.activePhenomenonId) || null;
  }

  _labeled(region, id) {
    const label = (region.labels && region.labels[id]) || DEFAULT_LABELS[id] || id;
    const icon = GLOBAL_ICONS[id] || id;
    return { id, label, icon };
  }

  // Priority: active phenomenon > precipitation-derived (blizzard/storm
  // need strong+ wind on top of snow/rain dominance; storm additionally
  // needs active lightning; a near-even rain/snow split synthesizes as
  // 'mixed' instead of favoring whichever fraction is barely ahead) >
  // cloud tiers as the no-precipitation fallback.
  _synthesizeWeather(region, activePhenomenon) {
    if (activePhenomenon) {
      return { id: activePhenomenon.id, label: activePhenomenon.label, icon: activePhenomenon.icon };
    }
    const { rainFraction, snowFraction, intensity } = this.precipitation;
    const windy = this.windLevel === 'strong' || this.windLevel === 'gale';
    if (intensity > 0) {
      if (Math.abs(rainFraction - snowFraction) < 0.2) return this._labeled(region, 'mixed');
      const snowDominant = snowFraction > rainFraction;
      if (snowDominant) return this._labeled(region, windy ? 'blizzard' : 'snow');
      return this._labeled(region, windy && this.lightningActive ? 'storm' : 'rain');
    }
    if (this.cloudCover < CLOUD_CLEAR_MAX) return this._labeled(region, 'clear');
    if (this.cloudCover < CLOUD_PARTLY_CLOUDY_MAX) return this._labeled(region, 'partly-cloudy');
    return this._labeled(region, 'overcast');
  }

  _finalize(ctx, region, season) {
    const wasLightningActive = this.lightningActive;
    this.lightningActive = this.lightningIntensity > LIGHTNING_ACTIVE_THRESHOLD;
    if (this.lightningActive && !wasLightningActive) ctx.emit('weather-lightningStruck');

    const activePhenomenon = this._activePhenomenonRecord(region, season);
    const fromId = this.currentWeather ? this.currentWeather.id : null;
    this.currentWeather = this._synthesizeWeather(region, activePhenomenon);
    if (this.currentWeather.id !== fromId) ctx.emit('weather-changed', { fromId, toId: this.currentWeather.id });
  }

  // Driven by the continuous snow fraction/intensity rather than a
  // discrete state id. Elapsed hours are computed since the last check
  // (not since weather last changed), so — same as before — a big jump is
  // simulated across its whole span using whatever axis values were in
  // effect at the end of it, uncapped.
  _updateSnowAccumulation(gameTime) {
    const elapsedHours = (gameTime - this.lastSnowUpdateGameTime) / 3600000;
    this.lastSnowUpdateGameTime = gameTime;
    if (elapsedHours <= 0) return;

    if (this.temperatureC !== null && this.temperatureC > FREEZE_LOW_C) {
      this.snowAccumulation -= SNOW_MELT_RATE_CM_PER_HOUR_PER_DEGREE * this.temperatureC * elapsedHours;
    } else {
      const buildRate = SNOW_BUILD_RATE_CM_PER_HOUR_AT_FULL * this.precipitation.snowFraction * this.precipitation.intensity;
      if (buildRate > 0) this.snowAccumulation += buildRate * elapsedHours;
    }

    this.snowAccumulation = Math.max(0, this.snowAccumulation);
  }

  // A GM typing/toggling a value is a deliberate override, not an ambient
  // background drift, so it should read back immediately -- easing it in
  // would make the control feel laggy. from===to gives _easedAxisValue a
  // zero-length ramp that always resolves to the new value.
  _snapAxisTransition(key, value, gameTime) {
    this._axisTransitions[key] = { from: value, to: value, start: gameTime, end: gameTime };
  }

  setTemperature(temperatureC, ctx) {
    const n = Number(temperatureC);
    if (!Number.isFinite(n)) return;
    this.temperatureC = n;
    this.manualTemperatureLock = true;
    this._snapAxisTransition('temperatureC', n, ctx.gameTime);
    this._refresh(ctx);
  }

  releaseTemperatureLock() {
    this.manualTemperatureLock = false;
  }

  setCloudCover(cloudPct, ctx) {
    const n = Number(cloudPct);
    if (!Number.isFinite(n)) return;
    this.cloudCover = clamp(n / 100, 0, 1);
    this.manualCloudLock = true;
    this._snapAxisTransition('cloudCover', this.cloudCover, ctx.gameTime);
    this._refresh(ctx);
  }

  releaseCloudLock() {
    this.manualCloudLock = false;
  }

  setWind(windPct, ctx) {
    const n = Number(windPct);
    if (!Number.isFinite(n)) return;
    this.windPct = clamp(n / 100, 0, 1);
    this.windLevel = windBand(this.windPct);
    this.manualWindLock = true;
    this._snapAxisTransition('windPct', this.windPct, ctx.gameTime);
    this._refresh(ctx);
  }

  releaseWindLock() {
    this.manualWindLock = false;
  }

  setLightning(active, ctx) {
    this.lightningIntensity = active ? 1 : 0;
    this.manualLightningLock = true;
    this._snapAxisTransition('lightningIntensity', this.lightningIntensity, ctx.gameTime);
    this._refresh(ctx);
  }

  releaseLightningLock() {
    this.manualLightningLock = false;
  }

  // No value to set here (see the _rollPhenomena comment) -- locking just
  // freezes whatever phenomenon is currently active (or none) in place.
  lockPhenomenon() {
    this.manualPhenomenonLock = true;
  }

  releasePhenomenonLock() {
    this.manualPhenomenonLock = false;
  }

  // A boolean only -- see the FORECAST_THRESHOLD_MS comment above. Safe
  // to call before any ctx has ever been seen (returns false rather than
  // NaN-comparing against null).
  forecastPending() {
    if (this._lastKnownGameTime === null) return false;
    const remaining = this.weatherChangesAtGameTime - this._lastKnownGameTime;
    return remaining >= 0 && remaining <= FORECAST_THRESHOLD_MS;
  }

  // init() already ran _initWeather() by the time this is called (see
  // GameEngine#registerModule), which rolled a fresh cycle and scheduled
  // weatherChangesAtGameTime/lastSnowUpdateGameTime off the restored
  // gameTime -- both fine to leave as freshly scheduled, since neither is
  // exposed state a client could notice "changed". Everything a GM could
  // actually observe (or had locked) is overwritten here instead.
  deserialize(data) {
    if (!data) return;
    if (Number.isFinite(data.temperatureC)) this.temperatureC = data.temperatureC;
    this.manualTemperatureLock = !!data.manualTemperatureLock;
    if (Number.isFinite(data.cloudCover)) this.cloudCover = data.cloudCover;
    this.manualCloudLock = !!data.manualCloudLock;
    if (Number.isFinite(data.windPct)) this.windPct = data.windPct;
    this.windLevel = windBand(this.windPct ?? 0);
    this.manualWindLock = !!data.manualWindLock;
    if (Number.isFinite(data.lightningIntensity)) this.lightningIntensity = data.lightningIntensity;
    this.lightningActive = this.lightningIntensity > LIGHTNING_ACTIVE_THRESHOLD;
    this.manualLightningLock = !!data.manualLightningLock;
    if (data.precipitation && typeof data.precipitation === 'object') this.precipitation = data.precipitation;
    if (data.activePhenomenonId === null || typeof data.activePhenomenonId === 'string') {
      this.activePhenomenonId = data.activePhenomenonId;
    }
    this.manualPhenomenonLock = !!data.manualPhenomenonLock;
    if (data.currentWeather) this.currentWeather = data.currentWeather;
    if (Number.isFinite(data.snowAccumulation)) this.snowAccumulation = data.snowAccumulation;
    // init() already ran _rollCycle() once (see the comment above) against
    // pre-restore seed values, which left stale from/to pairs in
    // _axisTransitions that have nothing to do with the values just
    // restored above. Clearing them makes _easedAxisValue fall back to the
    // (now-correct) raw values immediately, instead of easing toward
    // whatever the throwaway pre-restore roll happened to land on.
    this._axisTransitions = { temperatureC: null, cloudCover: null, windPct: null, lightningIntensity: null };
  }

  serialize() {
    const gameTime = this._lastKnownGameTime ?? 0;
    const displayValues = this._easedAxisValues(gameTime);
    const displayPrecipitation = derivePrecipitation(
      displayValues.cloudCover,
      displayValues.temperatureC,
      this._lastPrecipSeasonal
    );
    return {
      currentWeather: this.currentWeather,
      temperatureC: displayValues.temperatureC,
      manualTemperatureLock: this.manualTemperatureLock,
      cloudCover: displayValues.cloudCover,
      manualCloudLock: this.manualCloudLock,
      windLevel: windBand(displayValues.windPct),
      windPct: displayValues.windPct,
      manualWindLock: this.manualWindLock,
      precipitation: displayPrecipitation,
      lightningActive: this.lightningActive,
      lightningIntensity: displayValues.lightningIntensity,
      manualLightningLock: this.manualLightningLock,
      activePhenomenonId: this.activePhenomenonId,
      manualPhenomenonLock: this.manualPhenomenonLock,
      snowAccumulation: this.snowAccumulation,
      forecastPending: this.forecastPending()
    };
  }
}

module.exports = { WeatherModule };
