// RegionModule: which region is currently selected, and the policy for
// switching, editing and deleting one.
//
// It holds nothing. The *selection* is world state it owns
// (`environment.region.regionId`, see paths.js); the region *records* are
// authored documents held by the engine's DocumentStore, which this module
// registers a kind with at init and otherwise only reads through. That split
// is what the whole engine redesign is about, and region is the case that
// proves it: the same module wants both kinds of state, and neither one
// belongs to it.
//
// Region is a single global GM setting for the whole table: switching it is
// instant, the same way switching climate used to be. There's no
// travel/transition model to worry about here.
//
// Overrides are the document store's, not this module's:
// `content/regions/*.json` ships with the app and `user-content/regions/*.json`
// shadows a built-in of the same id. Deleting a GM's edit of a built-in
// reveals the shipped one again; deleting a from-scratch region removes it.
const { normalizeRegionRecord } = require('./schema');
const { REGION } = require('./paths');

const KIND = 'region';
const DEFAULT_REGION_ID = 'temperate-inland';

class RegionModule {
  id = 'region';

  init(ctx) {
    // The engine learns what a region is from exactly this line and the
    // normalizer it names. It stores, lists and validates by delegation and
    // knows nothing else about the shape.
    ctx.documents.registerKind(KIND, { normalize: normalizeRegionRecord, seedDir: 'regions' });

    ctx.world.own(REGION.regionId, DEFAULT_REGION_ID);
    ctx.world.own(REGION.regionName, null);

    // A restored selection can point at a region that has since been
    // deleted, or at a from-scratch one whose file is gone. The documents
    // are loaded by the time this runs, so it is checked here rather than
    // being left to fail later.
    if (!ctx.documents.has(KIND, ctx.world.get(REGION.regionId))) {
      ctx.world.set(REGION.regionId, DEFAULT_REGION_ID);
    }
    this._publishName(ctx);
  }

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

  _publishName(ctx) {
    const record = ctx.documents.get(KIND, ctx.world.get(REGION.regionId));
    ctx.world.set(REGION.regionName, record ? record.name : null);
  }

  setRegion(regionId, ctx) {
    if (!ctx.documents.has(KIND, regionId) || regionId === ctx.world.get(REGION.regionId)) return;
    ctx.world.set(REGION.regionId, regionId);
    this._publishName(ctx);
    // No identityChanged flag here -- this IS a real identity change, and
    // every existing region-changed listener's unconditional (full-reset)
    // behavior is exactly right for it. See saveRegion/deleteRegion below
    // for the one case that deliberately signals otherwise.
    ctx.emit('region-changed', { regionId });
  }

  // Creates a from-scratch region or edits an existing one, writing one JSON
  // file under the user content directory immediately. The normalizer guards
  // the live weather engine against a structurally incomplete or wrong-typed
  // payload -- it is not full semantic validation, just enough that a bad
  // save can't crash a running session.
  saveRegion(regionId, region, ctx) {
    const id = typeof regionId === 'string' ? regionId.trim() : '';
    if (!id || !region || typeof region !== 'object') return;
    if (!ctx.documents.save(KIND, id, region)) return;
    if (id === ctx.world.get(REGION.regionId)) {
      this._publishName(ctx);
      // Same region, its data just changed -- not a switch. modules/weather
      // treats identityChanged:false as "resync derived values, don't touch
      // locks or current axis values"; every other region-changed listener's
      // existing unconditional handler is harmless to re-run here too.
      ctx.emit('region-changed', { regionId: id, identityChanged: false });
    }
  }

  // Reverts a built-in id to its shipped document, or fully removes a
  // from-scratch one.
  deleteRegion(regionId, ctx) {
    const id = typeof regionId === 'string' ? regionId.trim() : '';
    if (!id || !ctx.documents.delete(KIND, id)) return;
    if (id !== ctx.world.get(REGION.regionId)) return;

    if (ctx.documents.has(KIND, id)) {
      // Built-in id, now reverted in place -- same identity, new data.
      this._publishName(ctx);
      ctx.emit('region-changed', { regionId: id, identityChanged: false });
    } else {
      // The active region no longer exists at all -- fall back. The next
      // lookup resolves through the same override-aware path as everything
      // else: if the GM has separately customized the default region, that's
      // what they land on, not the shipped file.
      ctx.world.set(REGION.regionId, DEFAULT_REGION_ID);
      this._publishName(ctx);
      ctx.emit('region-changed', { regionId: DEFAULT_REGION_ID });
    }
  }
}

module.exports = { RegionModule, REGION, DEFAULT_REGION_ID, KIND };
