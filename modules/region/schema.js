// The region document's normalizer, handed to the engine's DocumentStore at
// init (`ctx.documents.registerKind('region', { normalize, seedDir })`). The
// store knows nothing about what a region is; this file is the entirety of
// what it knows, which is what keeps "add a weather axis" a data-file edit
// rather than an engine edit.
//
// It is a safety net for GM-authored regions (the standalone region editor
// and the GM screen's "Region settings" accordion — see
// Specification/regions-and-weather.md), not a sixth starter region of its
// own. DEFAULT_REGION_SHAPE is deliberately a deep clone of the shipped
// 'temperate-inland' document (genericized) rather than a separately
// hand-authored object, so there's one fewer place the region schema can
// drift out of sync the next time it changes.
//
// normalizeRegionRecord(id, input) runs on **every** load, not only on an
// incoming region.saveRegion payload. That is the whole migration story: a
// region authored six months ago, a partial one, or one edited by hand in a
// text editor all come back current with any newly-added field filled in
// from the default. What it does: it fills any *missing* key from
// the default and coerces every scalar leaf the weather engine dereferences
// unconditionally (modules/weather/policy.js reads
// region.wind.seasonal[season].min, region.lightning.seasonal[season]
// .propensity, region.phenomena.seasonal[season][i].chancePerCycle, region
// .cadence.seasonal[season].minDurationHours, etc. with no fallback of its
// own) through a Number.isFinite guard, since a present-but-empty number
// input is a more likely failure mode than an absent key. Array-shaped
// fields (phenomena's per-season list, wildlife) replace wholesale rather
// than merging index-by-index, so a shorter list from the GM doesn't get
// spliced with leftover default entries. This is a structural/type safety
// net, not semantic validation — its only job is guaranteeing the live
// engine can't be handed a region that crashes it.
const temperateInland = require('../../content/regions/temperate-inland.json');

const SEASONS = ['Winter', 'Spring', 'Summer', 'Autumn'];

function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

const DEFAULT_REGION_SHAPE = (() => {
  const base = deepClone(temperateInland);
  base.name = 'New Region';
  base.phenomena = { seasonal: { Winter: [], Spring: [], Summer: [], Autumn: [] } };
  base.wildlife = [];
  base.food.forageDifficulty = 2;
  base.food.staples = ['food'];
  base.food.seasonalAbundance = { Winter: 0.5, Spring: 0.5, Summer: 0.5, Autumn: 0.5 };
  return base;
})();

function num(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeOnePhenomenon(p) {
  const out = {
    id: p.id.trim(),
    label: typeof p.label === 'string' && p.label.trim() ? p.label.trim() : p.id.trim(),
    icon: typeof p.icon === 'string' && p.icon.trim() ? p.icon.trim() : p.id.trim(),
    chancePerCycle: Math.max(0, Math.min(1, num(p.chancePerCycle, 0)))
  };
  if (p.requires && typeof p.requires === 'object') {
    const requires = {};
    if (typeof p.requires.windAtLeast === 'string') requires.windAtLeast = p.requires.windAtLeast;
    if (Number.isFinite(Number(p.requires.maxPrecipIntensity))) {
      requires.maxPrecipIntensity = Math.max(0, Math.min(1, Number(p.requires.maxPrecipIntensity)));
    }
    if (Object.keys(requires).length) out.requires = requires;
  }
  return out;
}

// Phenomena are a per-season *list* -- each season independently decides
// which phenomena can occur then, each with its own chancePerCycle and its
// own `requires` gate (a phenomenon absent from a season's list simply
// can't happen that season). A season's list replaces wholesale rather than
// merging, same reasoning as wildlife below.
function normalizeSeasonalPhenomena(input, base) {
  const srcSeasonal = (input && input.seasonal) || {};
  const seasonal = {};
  SEASONS.forEach((season) => {
    const srcList = srcSeasonal[season];
    seasonal[season] = Array.isArray(srcList)
      ? srcList.filter((p) => p && typeof p.id === 'string' && p.id.trim()).map(normalizeOnePhenomenon)
      : deepClone(base.seasonal[season] || []);
  });
  return { seasonal };
}

function normalizeWildlife(input, fallback) {
  if (!Array.isArray(input)) return deepClone(fallback);
  return input
    .filter((w) => w && typeof w.id === 'string' && w.id.trim())
    .map((w) => ({
      id: w.id.trim(),
      label: typeof w.label === 'string' && w.label.trim() ? w.label.trim() : w.id.trim(),
      weight: Math.max(0, num(w.weight, 1)),
      seasons: Array.isArray(w.seasons) ? w.seasons.filter((s) => SEASONS.includes(s)) : [...SEASONS],
      timeOfDay: ['day', 'night', 'any'].includes(w.timeOfDay) ? w.timeOfDay : 'any'
    }));
}

// Shared by temperature/cloud/wind: each is a per-season mean-reverting walk
// with its own {min, max, target, <stepKey>, reversionStrength} -- min/max
// bound the range (and, for temperature only, also loosely bound the
// engine's sanity clamp) while `target` is the walk's own explicit pull
// point, set independently rather than derived as (min+max)/2, so a season
// can have a skewed "typical" value instead of a forced-symmetric one.
// stepKey is 'maxStepC' for temperature and 'maxStep' for cloud/wind, since
// that's the property name the engine already reads off each axis. If
// `target` is missing from both the payload and the default (a very stale
// save from before this field existed), the midpoint is still the sanest
// fallback -- just no longer the only option.
function normalizeSeasonalWalk(input, base, stepKey) {
  const srcSeasonal = (input && input.seasonal) || {};
  const seasonal = {};
  SEASONS.forEach((season) => {
    const baseRange = base.seasonal[season];
    const srcRange = srcSeasonal[season] || {};
    const min = num(srcRange.min, baseRange.min);
    const max = num(srcRange.max, baseRange.max);
    seasonal[season] = {
      min,
      max,
      target: num(srcRange.target, num(baseRange.target, (min + max) / 2)),
      [stepKey]: num(srcRange[stepKey], baseRange[stepKey]),
      reversionStrength: num(srcRange.reversionStrength, baseRange.reversionStrength)
    };
  });
  return { seasonal };
}

// Shared by precipitation and lightning: neither is a walk (both are
// derived fresh from cloud cover every cycle), so each's seasonal block is
// just the two thresholds that derivation reads -- no step/reversion
// dynamics. keyA/keyB are 'cloudThreshold'/'propensity' for both, kept as
// parameters only so one function serves both callers.
function normalizeSeasonalThresholdPropensity(input, base, keyA, keyB) {
  const srcSeasonal = (input && input.seasonal) || {};
  const seasonal = {};
  SEASONS.forEach((season) => {
    const baseSeason = base.seasonal[season];
    const srcSeason = srcSeasonal[season] || {};
    seasonal[season] = {
      [keyA]: num(srcSeason[keyA], baseSeason[keyA]),
      [keyB]: num(srcSeason[keyB], baseSeason[keyB])
    };
  });
  return { seasonal };
}

// How long this season's weather tends to hold before stepping again.
function normalizeCadence(input, base) {
  const srcSeasonal = (input && input.seasonal) || {};
  const seasonal = {};
  SEASONS.forEach((season) => {
    const baseSeason = base.seasonal[season];
    const srcSeason = srcSeasonal[season] || {};
    seasonal[season] = {
      minDurationHours: num(srcSeason.minDurationHours, baseSeason.minDurationHours),
      maxDurationHours: num(srcSeason.maxDurationHours, baseSeason.maxDurationHours)
    };
  });
  return { seasonal };
}

function normalizeFood(input, fallback) {
  const src = input && typeof input === 'object' ? input : {};
  const srcAbundance = src.seasonalAbundance && typeof src.seasonalAbundance === 'object' ? src.seasonalAbundance : {};
  const seasonalAbundance = {};
  SEASONS.forEach((season) => {
    seasonalAbundance[season] = Math.max(0, num(srcAbundance[season], fallback.seasonalAbundance[season]));
  });
  return {
    forageDifficulty: num(src.forageDifficulty, fallback.forageDifficulty),
    staples:
      Array.isArray(src.staples) && src.staples.every((s) => typeof s === 'string')
        ? src.staples.map((s) => s.trim()).filter(Boolean)
        : deepClone(fallback.staples),
    seasonalAbundance
  };
}

function normalizeRegionRecord(id, input) {
  const base = DEFAULT_REGION_SHAPE;
  const src = input && typeof input === 'object' ? input : {};

  return {
    id,
    name: typeof src.name === 'string' && src.name.trim() ? src.name.trim() : base.name,
    themeId: typeof src.themeId === 'string' && src.themeId.trim() ? src.themeId.trim() : base.themeId,

    cadence: normalizeCadence(src.cadence, base.cadence),

    temperature: normalizeSeasonalWalk(src.temperature, base.temperature, 'maxStepC'),
    cloud: normalizeSeasonalWalk(src.cloud, base.cloud, 'maxStep'),
    wind: normalizeSeasonalWalk(src.wind, base.wind, 'maxStep'),
    precipitation: normalizeSeasonalThresholdPropensity(src.precipitation, base.precipitation, 'cloudThreshold', 'propensity'),
    lightning: normalizeSeasonalThresholdPropensity(src.lightning, base.lightning, 'cloudThreshold', 'propensity'),

    phenomena: normalizeSeasonalPhenomena(src.phenomena, base.phenomena),
    labels: { ...base.labels, ...(src.labels && typeof src.labels === 'object' ? src.labels : {}) },

    wildlife: normalizeWildlife(src.wildlife, base.wildlife),
    food: normalizeFood(src.food, base.food)
  };
}

module.exports = { DEFAULT_REGION_SHAPE, normalizeRegionRecord };
