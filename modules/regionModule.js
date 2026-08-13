// RegionModule holds only which region is currently selected and the
// accessors for reading it — it deliberately simulates nothing of its
// own. WeatherModule (and later FoodModule, EncounterModule,
// GraphicsThemeModule) read through ctx.getModule('region') rather than
// storing their own copy of region data, which is what keeps "add a
// region" from meaning "edit four files."
//
// Region is a single global GM setting for the whole table (open question
// 4, answered): switching it is instant, the same way switching climate
// used to be. There's no travel/transition model to worry about here.
const { regions } = require('../state/regions');

const DEFAULT_REGION_ID = 'temperate-inland';

class RegionModule {
  id = 'region';

  constructor() {
    this.regionId = DEFAULT_REGION_ID;
  }

  init(ctx) {}
  tick(ctx) {}

  handleMessage(action, payload, ctx) {
    switch (action) {
      case 'setRegion':
        this.setRegion(payload.regionId, ctx);
        return true;
      default:
        return false;
    }
  }

  // The full region record — weatherStates, seasonalTemperature,
  // windProfile, rainfall, wildlife, food, themeId. Other modules read
  // whichever slice they care about off this.
  region() {
    return regions[this.regionId];
  }

  setRegion(regionId, ctx) {
    if (!regions[regionId] || regionId === this.regionId) return;
    this.regionId = regionId;
    ctx.emit('region-changed', { regionId });
  }

  serialize() {
    const r = this.region();
    return {
      regionId: this.regionId,
      regionName: r.name,
      availableRegions: Object.values(regions).map((x) => ({ id: x.id, name: x.name })),
      // The current region's weather-option menu lives here, not on
      // WeatherModule: it's "what's possible in this place," which is
      // region data, not the currently-rolled result. WeatherModule
      // only reports what actually got picked.
      weatherOptions: r.weatherStates.map((s) => ({ id: s.id, label: s.label, icon: s.icon }))
    };
  }
}

module.exports = { RegionModule };
