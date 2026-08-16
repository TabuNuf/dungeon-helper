const test = require('node:test');
const assert = require('node:assert/strict');
const { GameEngine } = require('../engine/gameEngine');
const { ClockModule } = require('../modules/clockModule');
const { SeasonModule } = require('../modules/seasonModule');
const { RegionModule } = require('../modules/regionModule');
const { WeatherModule } = require('../modules/weatherModule');
const { regions } = require('../state/regions');
const { normalizeRegionRecord, DEFAULT_REGION_SHAPE } = require('../state/regionDefaults');

function buildEngine(snapshot) {
  const engine = new GameEngine();
  if (snapshot) engine.loadSnapshot(snapshot);
  engine.registerModule(new RegionModule());
  return engine;
}

test('saveRegion creates a from-scratch override and fires region-changed with identityChanged:false only when it is the active region', () => {
  const engine = buildEngine();
  let events = [];
  engine.events.on('region-changed', (payload) => events.push(payload));

  // Not the active region -- no event.
  engine.handleMessage({ type: 'region.saveRegion', regionId: 'frozen-wastes', region: { name: 'The Frozen Wastes' } });
  const region = engine.getModule('region');
  assert.ok(region.regionOverrides['frozen-wastes']);
  assert.equal(region.regionOverrides['frozen-wastes'].name, 'The Frozen Wastes');
  assert.equal(events.length, 0);

  // The active region -- fires with identityChanged:false.
  events = [];
  engine.handleMessage({ type: 'region.saveRegion', regionId: region.regionId, region: { name: 'Retuned' } });
  assert.equal(events.length, 1);
  assert.deepEqual(events[0], { regionId: region.regionId, identityChanged: false });
});

test('saveRegion overwrites an existing override in place', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'region.saveRegion', regionId: 'frozen-wastes', region: { name: 'First' } });
  engine.handleMessage({ type: 'region.saveRegion', regionId: 'frozen-wastes', region: { name: 'Second' } });
  const region = engine.getModule('region');
  assert.equal(region.regionOverrides['frozen-wastes'].name, 'Second');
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
  const engine = new GameEngine();
  engine.registerModule(new ClockModule());
  engine.registerModule(new SeasonModule());
  engine.registerModule(new RegionModule());
  engine.registerModule(new WeatherModule());

  engine.handleMessage({
    type: 'region.saveRegion',
    regionId: 'temperate-inland',
    region: { temperature: { seasonal: { Winter: { maxStepC: 'oops' } } }, wind: {}, cloud: {} }
  });

  const weather = engine.getModule('weather');
  assert.doesNotThrow(() => {
    weather.weatherChangesAtGameTime = engine.getModule('time').gameTime - 1;
    engine.handleMessage({ type: 'time.jumpMs', ms: 1 });
  });
  const serialized = weather.serialize();
  assert.ok(Number.isFinite(serialized.temperatureC));
  assert.ok(Number.isFinite(serialized.cloudCover));
});

test('deleteRegion reverts a built-in id to its shipped default in place', () => {
  const engine = buildEngine();
  const region = engine.getModule('region');
  const originalName = regions['coastal'].name;
  engine.handleMessage({ type: 'region.saveRegion', regionId: 'coastal', region: { name: 'Edited Coast' } });
  assert.equal(region._regionRecord('coastal').name, 'Edited Coast');

  engine.handleMessage({ type: 'region.deleteRegion', regionId: 'coastal' });
  assert.equal(region._regionRecord('coastal').name, originalName);
  assert.equal(region.regionOverrides['coastal'], undefined);
});

test('deleteRegion fully removes a from-scratch custom id', () => {
  const engine = buildEngine();
  const region = engine.getModule('region');
  engine.handleMessage({ type: 'region.saveRegion', regionId: 'frozen-wastes', region: { name: 'The Frozen Wastes' } });
  assert.ok(region._allRegionIds().includes('frozen-wastes'));

  engine.handleMessage({ type: 'region.deleteRegion', regionId: 'frozen-wastes' });
  assert.ok(!region._allRegionIds().includes('frozen-wastes'));
});

test('deleting a regionId that was never overridden is a harmless no-op', () => {
  const engine = buildEngine();
  const region = engine.getModule('region');
  assert.doesNotThrow(() => engine.handleMessage({ type: 'region.deleteRegion', regionId: 'coastal' }));
  assert.equal(region.regionId, 'temperate-inland');
});

test('deleting the active custom region falls back to DEFAULT_REGION_ID, resolving through any override on it', () => {
  const engine = buildEngine();
  const region = engine.getModule('region');

  // Customize the default region itself before switching away to a custom one.
  engine.handleMessage({ type: 'region.saveRegion', regionId: 'temperate-inland', region: { name: 'My Homeland' } });
  engine.handleMessage({ type: 'region.saveRegion', regionId: 'frozen-wastes', region: { name: 'The Frozen Wastes' } });
  engine.handleMessage({ type: 'region.setRegion', regionId: 'frozen-wastes' });
  assert.equal(region.regionId, 'frozen-wastes');

  engine.handleMessage({ type: 'region.deleteRegion', regionId: 'frozen-wastes' });
  assert.equal(region.regionId, 'temperate-inland');
  // The fallback resolves through the override-aware accessor -- the GM's
  // customized default region, not the raw static file.
  assert.equal(region.region().name, 'My Homeland');
});

test('serialize/deserialize round-trip regionOverrides through a fresh engine', () => {
  const original = buildEngine();
  original.handleMessage({ type: 'region.saveRegion', regionId: 'frozen-wastes', region: { name: 'The Frozen Wastes' } });
  original.handleMessage({ type: 'region.saveRegion', regionId: 'coastal', region: { name: 'Edited Coast' } });

  const snapshot = original.serialize();
  const restored = buildEngine(snapshot);
  const region = restored.getModule('region');

  assert.equal(region.regionOverrides['frozen-wastes'].name, 'The Frozen Wastes');
  assert.equal(region._regionRecord('coastal').name, 'Edited Coast');
});

test('serialize() exposes catalog and builtIn flags for every region', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'region.saveRegion', regionId: 'frozen-wastes', region: { name: 'The Frozen Wastes' } });

  const serialized = engine.getModule('region').serialize();
  assert.ok(serialized.catalog['coastal']);
  assert.ok(serialized.catalog['frozen-wastes']);
  const coastalMeta = serialized.availableRegions.find((r) => r.id === 'coastal');
  const customMeta = serialized.availableRegions.find((r) => r.id === 'frozen-wastes');
  assert.equal(coastalMeta.builtIn, true);
  assert.equal(customMeta.builtIn, false);
});
