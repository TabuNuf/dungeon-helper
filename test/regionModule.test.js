const test = require('node:test');
const assert = require('node:assert/strict');
const { GameEngine } = require('../engine/gameEngine');
const { ClockModule } = require('../modules/time');
const { SeasonModule } = require('../modules/season');
const { RegionModule } = require('../modules/region');
const { WeatherModule } = require('../modules/weather');
const { regions } = require('../content/regions');
const { normalizeRegionRecord, DEFAULT_REGION_SHAPE } = require('../modules/region/schema');
const { tempDocumentDirs } = require('./helpers/documents');

// Every engine here gets its own throwaway user-content directory, so a
// test that authors a region writes to the OS temp dir rather than into the
// repo. The shipped documents under content/ are read normally.
function buildEngine(snapshot) {
  const engine = new GameEngine({ documentDirs: tempDocumentDirs() });
  if (snapshot) engine.loadSnapshot(snapshot);
  engine.registerModule(new RegionModule());
  return engine;
}

function doc(engine, id) {
  return engine.documents.get('region', id);
}

test('saveRegion creates a from-scratch override and fires region-changed with identityChanged:false only when it is the active region', () => {
  const engine = buildEngine();
  let events = [];
  engine.events.on('region-changed', (payload) => events.push(payload));

  // Not the active region -- no event.
  engine.handleMessage({ type: 'region.saveRegion', regionId: 'frozen-wastes', region: { name: 'The Frozen Wastes' } });
  assert.ok(doc(engine, 'frozen-wastes'));
  assert.equal(doc(engine, 'frozen-wastes').name, 'The Frozen Wastes');
  assert.equal(events.length, 0);

  // The active region -- fires with identityChanged:false.
  events = [];
  engine.handleMessage({ type: 'region.saveRegion', regionId: engine.world.get('environment.region.regionId'), region: { name: 'Retuned' } });
  assert.equal(events.length, 1);
  assert.deepEqual(events[0], { regionId: engine.world.get('environment.region.regionId'), identityChanged: false });
});

test('saveRegion overwrites an existing document in place', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'region.saveRegion', regionId: 'frozen-wastes', region: { name: 'First' } });
  engine.handleMessage({ type: 'region.saveRegion', regionId: 'frozen-wastes', region: { name: 'Second' } });
  assert.equal(doc(engine, 'frozen-wastes').name, 'Second');
});

test('a saved region is one JSON file on disk, immediately -- not something the save interval catches up on', () => {
  const fs = require('fs');
  const path = require('path');
  const dirs = tempDocumentDirs();
  const engine = new GameEngine({ documentDirs: dirs });
  engine.registerModule(new RegionModule());

  engine.handleMessage({ type: 'region.saveRegion', regionId: 'frozen-wastes', region: { name: 'The Frozen Wastes' } });

  const file = path.join(dirs.userContentDir, 'regions', 'frozen-wastes.json');
  const written = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(written.name, 'The Frozen Wastes');
  assert.equal(written.id, 'frozen-wastes', 'the id is in the file, so the document stands alone');
  assert.ok(Number.isFinite(written.temperature.seasonal.Winter.min), 'and it is normalized, not the raw payload');
});

test('an authored region is loaded back from disk by a fresh engine, with no save-state involved', () => {
  const dirs = tempDocumentDirs();
  const first = new GameEngine({ documentDirs: dirs });
  first.registerModule(new RegionModule());
  first.handleMessage({ type: 'region.saveRegion', regionId: 'frozen-wastes', region: { name: 'The Frozen Wastes' } });

  // No loadSnapshot: documents are their own files and do not travel in the
  // save. This is the whole point of splitting them out.
  const second = new GameEngine({ documentDirs: dirs });
  second.registerModule(new RegionModule());

  assert.equal(second.documents.get('region', 'frozen-wastes').name, 'The Frozen Wastes');
});

test('an edited built-in shadows the shipped one, and deleting the edit reveals it again', () => {
  const engine = buildEngine();
  const shipped = regions['coastal'].name;

  engine.handleMessage({ type: 'region.saveRegion', regionId: 'coastal', region: { name: 'Edited Coast' } });
  assert.equal(doc(engine, 'coastal').name, 'Edited Coast');
  assert.equal(engine.documents.list('region').find((r) => r.id === 'coastal').builtIn, true);

  engine.handleMessage({ type: 'region.deleteRegion', regionId: 'coastal' });
  assert.equal(doc(engine, 'coastal').name, shipped);
});

test('normalizeRegionRecord fills a structurally-complete record from a badly partial payload', () => {
  const record = normalizeRegionRecord('sparse', {
    name: 'Sparse',
    wind: { seasonal: { Winter: { min: '' } } }
  });
  assert.equal(record.id, 'sparse');
  assert.equal(record.name, 'Sparse');
  // Every leaf the engine dereferences unconditionally must exist and be finite.
  ['Winter', 'Spring', 'Summer', 'Autumn'].forEach((season) => {
    assert.ok(Number.isFinite(record.temperature.seasonal[season].min));
    assert.ok(Number.isFinite(record.temperature.seasonal[season].max));
    assert.ok(Number.isFinite(record.temperature.seasonal[season].target));
    assert.ok(Number.isFinite(record.temperature.seasonal[season].maxStepC));
    assert.ok(Number.isFinite(record.temperature.seasonal[season].reversionStrength));
    assert.ok(Number.isFinite(record.cloud.seasonal[season].min));
    assert.ok(Number.isFinite(record.cloud.seasonal[season].max));
    assert.ok(Number.isFinite(record.cloud.seasonal[season].target));
    assert.ok(Number.isFinite(record.cloud.seasonal[season].maxStep));
    assert.ok(Number.isFinite(record.cloud.seasonal[season].reversionStrength));
    assert.ok(Number.isFinite(record.wind.seasonal[season].min));
    assert.ok(Number.isFinite(record.wind.seasonal[season].max));
    assert.ok(Number.isFinite(record.wind.seasonal[season].target));
    assert.ok(Number.isFinite(record.wind.seasonal[season].maxStep));
    assert.ok(Number.isFinite(record.wind.seasonal[season].reversionStrength));
    assert.ok(Number.isFinite(record.precipitation.seasonal[season].cloudThreshold));
    assert.ok(Number.isFinite(record.precipitation.seasonal[season].propensity));
    assert.ok(Number.isFinite(record.lightning.seasonal[season].cloudThreshold));
    assert.ok(Number.isFinite(record.lightning.seasonal[season].propensity));
    assert.ok(Number.isFinite(record.cadence.seasonal[season].minDurationHours));
    assert.ok(Number.isFinite(record.cadence.seasonal[season].maxDurationHours));
    assert.ok(Array.isArray(record.phenomena.seasonal[season]));
  });
  assert.ok(
    Number.isFinite(record.wind.seasonal.Winter.min),
    'an empty-string field should fall back, not propagate as NaN'
  );
  assert.ok(Array.isArray(record.wildlife));
  assert.equal(typeof record.food.forageDifficulty, 'number');
});

test("normalizeRegionRecord keeps an explicit, skewed target instead of forcing it back to (min+max)/2", () => {
  const record = normalizeRegionRecord('skewed', {
    temperature: { seasonal: { Winter: { min: -30, max: 10, target: 8 } } }
  });
  // 8 is nowhere near the -10 midpoint of [-30, 10] -- proves target is
  // read directly, not recomputed from the range.
  assert.equal(record.temperature.seasonal.Winter.target, 8);
});

test('normalizeRegionRecord falls back to the default shape\'s own target when the payload omits it, same as every other field', () => {
  const record = normalizeRegionRecord('no-target', {
    temperature: { seasonal: { Winter: { min: -30, max: 10 } } }
  });
  // Not a recomputed (min+max)/2 of the *payload's* range (-10) -- target
  // falls back the same way min/max/maxStepC/reversionStrength do, to
  // DEFAULT_REGION_SHAPE's own Winter target (temperate-inland's, 3.5).
  assert.equal(record.temperature.seasonal.Winter.target, DEFAULT_REGION_SHAPE.temperature.seasonal.Winter.target);
});

test('normalizeRegionRecord replaces a season\'s phenomena list wholesale rather than merging it', () => {
  const record = normalizeRegionRecord('short-list', {
    phenomena: { seasonal: { Winter: [{ id: 'fog', label: 'Mist', icon: 'fog', chancePerCycle: 0.5 }] } }
  });
  assert.equal(record.phenomena.seasonal.Winter.length, 1);
  assert.equal(record.phenomena.seasonal.Winter[0].id, 'fog');
  assert.equal(record.phenomena.seasonal.Winter[0].chancePerCycle, 0.5);
  // A season absent from the payload falls back to the default shape's list
  // for that season (empty, for a from-scratch region), not last season's list.
  assert.deepEqual(record.phenomena.seasonal.Spring, []);
});

test('normalizeRegionRecord keeps each season\'s phenomenon list fully independent', () => {
  const record = normalizeRegionRecord('seasonal-fog', {
    phenomena: {
      seasonal: {
        Winter: [{ id: 'fog', label: 'Mist', icon: 'fog', chancePerCycle: 0.2 }],
        Summer: []
      }
    }
  });
  assert.equal(record.phenomena.seasonal.Winter[0].chancePerCycle, 0.2);
  assert.deepEqual(record.phenomena.seasonal.Summer, []);
  // Seasons missing from the payload fall back to the default (empty), not
  // to some other season's list.
  assert.deepEqual(record.phenomena.seasonal.Spring, []);
  assert.deepEqual(record.phenomena.seasonal.Autumn, []);
});

test('a weather cycle against a malformed saved region does not throw or produce NaN', () => {
  const engine = new GameEngine({ documentDirs: tempDocumentDirs() });
  engine.registerModule(new ClockModule());
  engine.registerModule(new SeasonModule());
  engine.registerModule(new RegionModule());
  engine.registerModule(new WeatherModule());

  engine.handleMessage({
    type: 'region.saveRegion',
    regionId: 'temperate-inland',
    region: { temperature: { seasonal: { Winter: { maxStepC: 'oops' } } }, wind: {}, cloud: {} }
  });

  assert.doesNotThrow(() => {
    engine.world.set('engine', 'schedule.weather.cycle', engine.gameTime - 1);
    engine.tick();
  });
  assert.ok(Number.isFinite(engine.world.get('environment.weather.temperatureC')));
  assert.ok(Number.isFinite(engine.world.get('environment.weather.cloudCover')));
});

test('deleteRegion reverts a built-in id to its shipped default in place', () => {
  const engine = buildEngine();
  const originalName = regions['coastal'].name;
  engine.handleMessage({ type: 'region.saveRegion', regionId: 'coastal', region: { name: 'Edited Coast' } });
  assert.equal(doc(engine, 'coastal').name, 'Edited Coast');

  engine.handleMessage({ type: 'region.deleteRegion', regionId: 'coastal' });
  assert.equal(doc(engine, 'coastal').name, originalName);
});

test('deleteRegion fully removes a from-scratch custom id', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'region.saveRegion', regionId: 'frozen-wastes', region: { name: 'The Frozen Wastes' } });
  const ids = () => engine.documents.list('region').map((r) => r.id);
  assert.ok(ids().includes('frozen-wastes'));

  engine.handleMessage({ type: 'region.deleteRegion', regionId: 'frozen-wastes' });
  assert.ok(!ids().includes('frozen-wastes'));
});

test('deleting a regionId that was never overridden is a harmless no-op', () => {
  const engine = buildEngine();
  assert.doesNotThrow(() => engine.handleMessage({ type: 'region.deleteRegion', regionId: 'coastal' }));
  assert.equal(engine.world.get('environment.region.regionId'), 'temperate-inland');
});

test('deleting the active custom region falls back to DEFAULT_REGION_ID, resolving through any override on it', () => {
  const engine = buildEngine();

  // Customize the default region itself before switching away to a custom one.
  engine.handleMessage({ type: 'region.saveRegion', regionId: 'temperate-inland', region: { name: 'My Homeland' } });
  engine.handleMessage({ type: 'region.saveRegion', regionId: 'frozen-wastes', region: { name: 'The Frozen Wastes' } });
  engine.handleMessage({ type: 'region.setRegion', regionId: 'frozen-wastes' });
  assert.equal(engine.world.get('environment.region.regionId'), 'frozen-wastes');

  engine.handleMessage({ type: 'region.deleteRegion', regionId: 'frozen-wastes' });
  assert.equal(engine.world.get('environment.region.regionId'), 'temperate-inland');
  // The fallback resolves through the override-aware accessor -- the GM's
  // customized default region, not the raw static file.
  assert.equal(doc(engine, engine.world.get('environment.region.regionId')).name, 'My Homeland');
});

test('authored regions survive a restart without appearing in the save at all', () => {
  const dirs = tempDocumentDirs();
  const original = new GameEngine({ documentDirs: dirs });
  original.registerModule(new RegionModule());
  original.handleMessage({ type: 'region.saveRegion', regionId: 'frozen-wastes', region: { name: 'The Frozen Wastes' } });
  original.handleMessage({ type: 'region.saveRegion', regionId: 'coastal', region: { name: 'Edited Coast' } });

  const saved = original.persistable();
  assert.equal('documents' in saved, false, 'documents are files, not save-state');
  assert.equal('region' in saved, false, 'and the region module has no slice left to save');

  const restored = new GameEngine({ documentDirs: dirs });
  restored.loadSnapshot(saved);
  restored.registerModule(new RegionModule());

  assert.equal(restored.documents.get('region', 'frozen-wastes').name, 'The Frozen Wastes');
  assert.equal(restored.documents.get('region', 'coastal').name, 'Edited Coast');
});

test('the broadcast carries every region document plus an index with builtIn flags', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'region.saveRegion', regionId: 'frozen-wastes', region: { name: 'The Frozen Wastes' } });

  const { records, index } = engine.serialize().documents.region;
  assert.ok(records['coastal']);
  assert.ok(records['frozen-wastes']);
  assert.equal(index.find((r) => r.id === 'coastal').builtIn, true);
  assert.equal(index.find((r) => r.id === 'frozen-wastes').builtIn, false);
});
