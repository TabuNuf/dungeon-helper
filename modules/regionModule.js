// RegionModule holds which region is currently selected, an in-memory
// overlay of GM-authored edits/creations on top of the static region
// table, and the accessors for reading either. WeatherModule (and
// FoodModule, EncounterModule, GraphicsThemeModule) read through
// ctx.getModule('region') rather than storing their own copy of region
// data, which is what keeps "add a region" from meaning "edit four
// files."
//
// Region is a single global GM setting for the whole table (open question
// 4, answered): switching it is instant, the same way switching climate
// used to be. There's no travel/transition model to worry about here.
//
// Overrides (added for the GM screen rearrangement / region editor, see
// Specification/regions-and-weather.md): `state/regions.js` stays the
// static seed data, untouched. `regionOverrides` shadows it per-id — a
// built-in id with an override reads as the edited version; a from-scratch
// custom id (no static entry at all) exists purely as an override. This
// overlay round-trips through the exact same save-state.json mechanism
// every other module's state already does: serialize() emits the raw
// overrides map (not just a derived view of it), deserialize() restores it
// before validating regionId against it.
const { regions } = require('../state/regions');
const { normalizeRegionRecord } = require('../state/regionDefaults');

const DEFAULT_REGION_ID = 'temperate-inland';

class RegionModule {
  id = 'region';

  constructor() {
    this.regionId = DEFAULT_REGION_ID;
    this.regionOverrides = {};
  }

  init(ctx) {}
  tick(ctx) {}

  handleMessage(action, payload, ctx) {
    switch (action) {
      case 'setRegion':
        this.setRegion(payload.regionId, ctx);
        return true;
      case 'saveRegion':
        this.saveRegion(payload.regionId, payload.region, ctx);
        return true;
      case 'deleteRegion':
        this.deleteRegion(payload.regionId, ctx);
        return true;
      default:
        return false;
    }
  }

  _allRegionIds() {
    return Array.from(new Set([...Object.keys(regions), ...Object.keys(this.regionOverrides)]));
  }

  // An override (edited or wholly custom) always wins over the static
  // shipped default for the same id.
  _regionRecord(id) {
    return this.regionOverrides[id] || regions[id];
  }

  // The full region record — temperature/cloud/precipitation/wind/
  // lightning/phenomena/labels (see modules/weatherModule.js), wildlife,
  // food, themeId. Other modules read whichever slice they care about off
  // this.
  region() {
    return this._regionRecord(this.regionId);
  }

  setRegion(regionId, ctx) {
    if (!this._regionRecord(regionId) || regionId === this.regionId) return;
    this.regionId = regionId;
    // No identityChanged flag here -- this IS a real identity change, and
    // every existing region-changed listener's unconditional (full-reset)
    // behavior is exactly right for it. See saveRegion/deleteRegion below
    // for the one case that deliberately signals otherwise.
    ctx.emit('region-changed', { regionId });
  }

  // Creates a from-scratch region or overwrites an existing override.
  // normalizeRegionRecord guards the live weather engine against a
  // structurally incomplete or wrong-typed payload -- it is not full
  // semantic validation, just enough that a bad save can't crash a running
  // session.
  saveRegion(regionId, region, ctx) {
    const id = typeof regionId === 'string' ? regionId.trim() : '';
    if (!id || !region || typeof region !== 'object') return;
    this.regionOverrides[id] = normalizeRegionRecord(id, region);
    if (id === this.regionId) {
      // Same region, its data just changed -- not a switch. WeatherModule
      // treats identityChanged:false as "resync derived values, don't
      // touch locks or current axis values"; every other region-changed
      // listener's existing unconditional handler is harmless to re-run
      // here too.
      ctx.emit('region-changed', { regionId: id, identityChanged: false });
    }
  }

  // Reverts a built-in id to its shipped default (still present in
  // state/regions.js) or fully removes a from-scratch custom id.
  deleteRegion(regionId, ctx) {
    const id = typeof regionId === 'string' ? regionId.trim() : '';
    if (!id || !this.regionOverrides[id]) return;
    delete this.regionOverrides[id];
    if (id !== this.regionId) return;

    if (this._regionRecord(id)) {
      // Built-in id, now reverted in place -- same identity, new data.
      ctx.emit('region-changed', { regionId: id, identityChanged: false });
    } else {
      // The active region no longer exists at all -- fall back. Plain id
      // reassignment, so the next region() read resolves through the same
      // override-aware _regionRecord() as everything else: if the GM has
      // separately customized the default region, that's what they land
      // on, not the raw static file.
      this.regionId = DEFAULT_REGION_ID;
      ctx.emit('region-changed', { regionId: DEFAULT_REGION_ID });
    }
  }

  // No event emitted here (unlike setRegion) -- this runs during startup
  // restore, before any other module has registered, so there's nothing
  // downstream yet to react to a region-changed it would otherwise miss.
  deserialize(data) {
    if (!data) return;
    if (data.regionOverrides && typeof data.regionOverrides === 'object') {
      this.regionOverrides = data.regionOverrides;
    }
    if (data.regionId && this._regionRecord(data.regionId)) this.regionId = data.regionId;
  }

  serialize() {
    const ids = this._allRegionIds();
    const catalog = {};
    const availableRegions = [];
    ids.forEach((regionId) => {
      const record = this._regionRecord(regionId);
      catalog[regionId] = record;
      availableRegions.push({ id: regionId, name: record.name, builtIn: regionId in regions });
    });
    return {
      regionId: this.regionId,
      regionName: this.region().name,
      availableRegions,
      catalog,
      // Raw, unmerged -- this is what deserialize() restores. catalog
      // above is a derived broadcast convenience for clients to list/load/
      // edit any region without separately reconstructing the merge.
      regionOverrides: this.regionOverrides
    };
  }
}

module.exports = { RegionModule };
