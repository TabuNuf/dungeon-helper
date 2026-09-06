// The weather simulation itself, as pure functions of their arguments.
//
// This file exists because of what "a module is policy" has to mean in
// practice. Before world state, every one of these rules was a method that
// read and wrote instance fields, which made them testable only by
// constructing a module, hand-setting six fields, and calling a private
// method -- the test had to know the module's internal shape, so changing
// that shape broke the tests whether or not the rule had changed.
//
// Here the rules take values and return values. index.js is the part that
// knows where those values live; this part knows what they mean. The tests
// for anything in this file need no engine, no ctx and no module instance.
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
// lightning. At the target it is 50/50 either way by up to maxStep; the
// further an axis has drifted, the more both the odds and the step size
// bias back toward the target.
//
// `maxStep` is floored to avoid a division by zero (and the NaN poisoning
// that would follow) if a region config ever sets it to 0. `random` is an
// argument rather than Math.random so a campaign can be replayed -- see
// engine/random.js.
function stepMeanRevert(current, target, maxStep, reversionStrength, random) {
  const safeMaxStep = Math.max(maxStep, 0.01);
  const deviation = current - target;
  const stepsAway = Math.abs(deviation) / safeMaxStep;
  const towardChance = clamp(0.5 + reversionStrength * stepsAway, 0.5, 0.95);
  const effectiveMaxStep = safeMaxStep * clamp(1 - 0.15 * stepsAway, 0.35, 1);
  const movingToward = random() < towardChance;
  const direction =
    deviation === 0
      ? random() < 0.5
        ? 1
        : -1
      : movingToward
        ? -Math.sign(deviation)
        : Math.sign(deviation);
  return current + direction * random() * effectiveMaxStep;
}

// Precipitation is not its own walk: intensity comes from cloud cover
// against a region-tunable threshold/propensity (the "orographic" knob) and
// the rain/snow split comes from temperature through a real blend band, not
// a hard cutoff.
//
// Being pure is what lets it run twice per broadcast against two different
// sets of axis values -- once on ground truth, which snow accumulation
// depends on, and once on the eased display values the clients render.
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

function precipitationSeasonal(region, season) {
  return (
    (region.precipitation && region.precipitation.seasonal && region.precipitation.seasonal[season]) || {
      cloudThreshold: 0.35,
      propensity: 1
    }
  );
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

function labeled(region, id) {
  const label = (region.labels && region.labels[id]) || DEFAULT_LABELS[id] || id;
  return { id, label, icon: GLOBAL_ICONS[id] || id };
}

// `target` is set explicitly per season rather than derived as (min+max)/2
// -- a GM can give a season a skewed "typical" value (e.g. rarely plunging
// far below its usual range but never spiking above it) instead of being
// forced into a symmetric one.
function seasonTemperatureTarget(region, season) {
  const range = region.temperature.seasonal[season] || { min: 10, max: 20, target: 15 };
  return range.target;
}

// Cloud and wind are each a fully seasonal walk too -- same {min, max,
// target} shape as temperature, just clamped to the 0-1 fraction both are
// already stored as (temperature has no such natural bound, hence its own
// wider sanity clamp in stepTemperature below).
function seasonCloudTarget(region, season) {
  const range = region.cloud.seasonal[season] || { min: 0.2, max: 0.5, target: 0.35 };
  return clamp(range.target, 0, 1);
}

function seasonWindTarget(region, season) {
  const range = region.wind.seasonal[season] || { min: 0.2, max: 0.5, target: 0.35 };
  return clamp(range.target, 0, 1);
}

function stepTemperature(current, region, season, random) {
  const range = region.temperature.seasonal[season] || { min: 10, max: 20, maxStepC: 2, reversionStrength: 0.15 };
  const next = stepMeanRevert(current, seasonTemperatureTarget(region, season), range.maxStepC, range.reversionStrength, random);
  return clamp(next, range.min - 20, range.max + 20);
}

function stepCloud(current, region, season, random) {
  const range = region.cloud.seasonal[season] || { min: 0.2, max: 0.5, maxStep: 0.12, reversionStrength: 0.15 };
  return clamp(stepMeanRevert(current, seasonCloudTarget(region, season), range.maxStep, range.reversionStrength, random), 0, 1);
}

function stepWind(current, region, season, random) {
  const range = region.wind.seasonal[season] || { min: 0.2, max: 0.5, maxStep: 0.15, reversionStrength: 0.15 };
  return clamp(stepMeanRevert(current, seasonWindTarget(region, season), range.maxStep, range.reversionStrength, random), 0, 1);
}

// Lightning is a fourth walk, mean-reverting toward a target that itself
// moves with cloud cover.
function stepLightning(current, cloudCover, region, season, random) {
  const seasonal = (region.lightning && region.lightning.seasonal && region.lightning.seasonal[season]) || {
    cloudThreshold: 0.75,
    propensity: 0.4
  };
  const target =
    clamp((cloudCover - seasonal.cloudThreshold) / Math.max(1 - seasonal.cloudThreshold, 0.01), 0, 1) *
    seasonal.propensity;
  return clamp(stepMeanRevert(current, target, LIGHTNING_MAX_STEP, LIGHTNING_REVERSION_STRENGTH, random), 0, 1);
}

function isLightningActive(lightningIntensity) {
  return lightningIntensity > LIGHTNING_ACTIVE_THRESHOLD;
}

// Independent per-cycle rolls, gated so a phenomenon can never silently win
// the display slot over a genuine storm/blizzard (both require
// precipitation intensity to be light or absent first). Phenomena are a
// per-season *list* -- one absent from this season's list simply can't roll
// this cycle, rather than needing its own on/off flag.
//
// Returns the winning phenomenon id, or null.
function rollPhenomenonId(region, season, { windPct, precipitationIntensity }, random) {
  const list = (region.phenomena && region.phenomena.seasonal && region.phenomena.seasonal[season]) || [];
  const band = windBand(windPct);
  for (const phenomenon of list) {
    const requires = phenomenon.requires;
    if (requires) {
      if (requires.windAtLeast && !windAtLeast(band, requires.windAtLeast)) continue;
      if (typeof requires.maxPrecipIntensity === 'number' && precipitationIntensity > requires.maxPrecipIntensity) {
        continue;
      }
    }
    if (random() < (phenomenon.chancePerCycle || 0)) return phenomenon.id;
  }
  return null;
}

// The lock gate, kept here rather than in index.js so that "locking freezes
// whatever is currently active, including nothing" is a rule you can read
// and test in one place. Returns what activePhenomenonId should become.
function nextPhenomenonId(currentId, locked, region, season, conditions, random) {
  if (locked) return currentId;
  return rollPhenomenonId(region, season, conditions, random);
}

function phenomenonRecord(region, season, id) {
  if (!id) return null;
  const list = (region.phenomena && region.phenomena.seasonal && region.phenomena.seasonal[season]) || [];
  return list.find((p) => p.id === id) || null;
}

// Priority: active phenomenon > precipitation-derived (blizzard/storm need
// strong-or-gale wind on top of snow/rain dominance; storm additionally
// needs active lightning; a near-even rain/snow split synthesizes as
// 'mixed' instead of favoring whichever fraction is barely ahead) > cloud
// tiers as the no-precipitation fallback.
//
// "Storm" and "blizzard" are not rollable states -- they are what this
// synthesizes to, which is why there is no separate weather name to lock.
function synthesizeWeather(region, activePhenomenon, { precipitation, windPct, cloudCover, lightningActive }) {
  if (activePhenomenon) {
    return { id: activePhenomenon.id, label: activePhenomenon.label, icon: activePhenomenon.icon };
  }
  const { rainFraction, snowFraction, intensity } = precipitation;
  const band = windBand(windPct);
  const windy = band === 'strong' || band === 'gale';
  if (intensity > 0) {
    if (Math.abs(rainFraction - snowFraction) < 0.2) return labeled(region, 'mixed');
    if (snowFraction > rainFraction) return labeled(region, windy ? 'blizzard' : 'snow');
    return labeled(region, windy && lightningActive ? 'storm' : 'rain');
  }
  if (cloudCover < CLOUD_CLEAR_MAX) return labeled(region, 'clear');
  if (cloudCover < CLOUD_PARTLY_CLOUDY_MAX) return labeled(region, 'partly-cloudy');
  return labeled(region, 'overcast');
}

// Driven by the continuous snow fraction/intensity product rather than a
// discrete state id. Elapsed hours are measured since the last check (not
// since weather last changed), so a big jump is simulated across its whole
// span using whatever axis values were in effect at the end of it,
// uncapped -- a GM skipping a week of blizzard gets a week's worth of snow.
//
// Returns the new depth. A zero or backwards delta is a no-op.
function stepSnowAccumulation(current, { temperatureC, precipitation }, elapsedHours) {
  if (!(elapsedHours > 0)) return current;
  if (temperatureC !== null && temperatureC > FREEZE_LOW_C) {
    return Math.max(0, current - SNOW_MELT_RATE_CM_PER_HOUR_PER_DEGREE * temperatureC * elapsedHours);
  }
  const buildRate = SNOW_BUILD_RATE_CM_PER_HOUR_AT_FULL * precipitation.snowFraction * precipitation.intensity;
  return Math.max(0, current + buildRate * elapsedHours);
}

module.exports = {
  FREEZE_LOW_C,
  FREEZE_HIGH_C,
  LIGHTNING_ACTIVE_THRESHOLD,
  clamp,
  stepMeanRevert,
  derivePrecipitation,
  precipitationSeasonal,
  windBand,
  windAtLeast,
  seasonTemperatureTarget,
  seasonCloudTarget,
  seasonWindTarget,
  stepTemperature,
  stepCloud,
  stepWind,
  stepLightning,
  isLightningActive,
  rollPhenomenonId,
  nextPhenomenonId,
  phenomenonRecord,
  synthesizeWeather,
  stepSnowAccumulation
};
