// A safety net for GM-authored regions (the standalone region editor and
// the GM screen's "Region settings" accordion — see
// Specification/regions-and-weather.md), not a sixth starter region of its
// own. DEFAULT_REGION_SHAPE is deliberately a deep clone of
// state/regions.js's 'temperate-inland' (genericized) rather than a
// separately hand-authored object, so there's one fewer place the region
// schema can drift out of sync the next time it changes.
//
// normalizeRegionRecord(id, input) runs every incoming region.saveRegion
// payload through this before it's stored: it fills any *missing* key from
// the default and coerces every scalar leaf the weather engine dereferences
// unconditionally (modules/weatherModule.js reads region.wind.target,
// region.cloud.seasonBias[season], etc. with no fallback of its own) through
// a Number.isFinite guard, since a present-but-empty number input is a more
// likely failure mode than an absent key. Array-shaped fields (phenomena,
// wildlife) replace wholesale rather than merging index-by-index, so a
// shorter list from the GM doesn't get spliced with leftover default
// entries. This is a structural/type safety net, not semantic validation —
// its only job is guaranteeing the live engine can't be handed a region
// that crashes it.
const { regions } = require('./regions');

const SEASONS = ['Winter', 'Spring', 'Summer', 'Autumn'];

function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

const DEFAULT_REGION_SHAPE = (() => {
  const base = deepClone(regions['temperate-inland']);
  base.name = 'New Region';
  base.phenomena = [];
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

function normalizePhenomena(input, fallback) {
  if (!Array.isArray(input)) return deepClone(fallback);
  return input
    .filter((p) => p && typeof p.id === 'string' && p.id.trim())
    .map((p) => {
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
    });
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

  const srcTemp = src.temperature || {};
  const srcTempSeasonal = srcTemp.seasonal || {};
  const temperatureSeasonal = {};
  SEASONS.forEach((season) => {
    const baseRange = base.temperature.seasonal[season];
    const srcRange = srcTempSeasonal[season] || {};
    temperatureSeasonal[season] = {
      min: num(srcRange.min, baseRange.min),
      max: num(srcRange.max, baseRange.max)
    };
  });

  const srcCloud = src.cloud || {};
  const srcCloudBias = srcCloud.seasonBias || {};
  const cloudSeasonBias = {};
  SEASONS.forEach((season) => {
    cloudSeasonBias[season] = num(srcCloudBias[season], base.cloud.seasonBias[season]);
  });

  const srcPrecip = src.precipitation || {};
  const srcWind = src.wind || {};
  const srcLightning = src.lightning || {};

  return {
    id,
    name: typeof src.name === 'string' && src.name.trim() ? src.name.trim() : base.name,
    themeId: typeof src.themeId === 'string' && src.themeId.trim() ? src.themeId.trim() : base.themeId,

    minDurationHours: num(src.minDurationHours, base.minDurationHours),
    maxDurationHours: num(src.maxDurationHours, base.maxDurationHours),

    temperature: {
      seasonal: temperatureSeasonal,
      maxStepC: num(srcTemp.maxStepC, base.temperature.maxStepC),
      reversionStrength: num(srcTemp.reversionStrength, base.temperature.reversionStrength)
    },

    cloud: {
      target: num(srcCloud.target, base.cloud.target),
      seasonBias: cloudSeasonBias,
      maxStep: num(srcCloud.maxStep, base.cloud.maxStep),
      reversionStrength: num(srcCloud.reversionStrength, base.cloud.reversionStrength)
    },

    precipitation: {
      cloudThreshold: num(srcPrecip.cloudThreshold, base.precipitation.cloudThreshold),
      propensity: num(srcPrecip.propensity, base.precipitation.propensity)
    },

    wind: {
      target: num(srcWind.target, base.wind.target),
      maxStep: num(srcWind.maxStep, base.wind.maxStep),
      reversionStrength: num(srcWind.reversionStrength, base.wind.reversionStrength)
    },

    lightning: {
      cloudThreshold: num(srcLightning.cloudThreshold, base.lightning.cloudThreshold),
      propensity: num(srcLightning.propensity, base.lightning.propensity)
    },

    phenomena: normalizePhenomena(src.phenomena, base.phenomena),
    labels: { ...base.labels, ...(src.labels && typeof src.labels === 'object' ? src.labels : {}) },

    wildlife: normalizeWildlife(src.wildlife, base.wildlife),
    food: normalizeFood(src.food, base.food)
  };
}

module.exports = { DEFAULT_REGION_SHAPE, normalizeRegionRecord };
