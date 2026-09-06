const test = require('node:test');
const assert = require('node:assert/strict');
const { GameEngine } = require('../engine/gameEngine');
const { ClockModule } = require('../modules/time');
const { SeasonModule } = require('../modules/season');
const { RegionModule } = require('../modules/region');
const { WeatherModule } = require('../modules/weather');
const { FoodModule } = require('../modules/food');
const { EncounterModule } = require('../modules/encounter');
const { SoundModule } = require('../modules/sound');
const { GraphicsThemeModule } = require('../modules/theme');
const { tempDocumentDirs } = require('./helpers/documents');

// Mirrors server.js's registration order, which is a dependency order, not
// an arbitrary one -- see the "Persisting state across restarts" section of
// Specification/ARCHITECTURE.md.
function buildEngine(snapshot, documentDirs = tempDocumentDirs()) {
  const engine = new GameEngine({ documentDirs });
  if (snapshot) engine.loadSnapshot(snapshot);
  engine.registerModule(new ClockModule());
  engine.registerModule(new SeasonModule());
  engine.registerModule(new RegionModule());
  engine.registerModule(new WeatherModule());
  engine.registerModule(new FoodModule());
  engine.registerModule(new EncounterModule());
  engine.registerModule(new SoundModule());
  engine.registerModule(new GraphicsThemeModule());
  return engine;
}

const active = (engine) => engine.world.get('battle.encounter.active');

test('a fresh engine with no snapshot behaves exactly as before (every module on its own defaults)', () => {
  const engine = buildEngine(null);
  assert.equal(engine.world.get('environment.region.regionId'), 'temperate-inland');
  assert.equal(engine.world.get('party.foodUnits'), 20);
});

test('serialize -> loadSnapshot -> registerModule round-trips every module\'s observable state', () => {
  const original = buildEngine(null);

  // Push every module into a non-default, easily distinguishable state.
  original.handleMessage({ type: 'region.setRegion', regionId: 'coastal' });
  original.handleMessage({
    type: 'region.saveRegion',
    regionId: 'frozen-wastes',
    region: { name: 'The Frozen Wastes' }
  });
  original.handleMessage({ type: 'time.jumpMs', ms: 5 * 24 * 3600 * 1000 }); // 5 days
  original.handleMessage({ type: 'weather.setCloudCover', cloudPct: 90 });
  original.handleMessage({ type: 'weather.setTemperature', temperatureC: 12 });
  original.handleMessage({ type: 'weather.setWind', windPct: 80 });
  original.handleMessage({ type: 'weather.setLightning', active: true });
  // Manually setting an axis only recomputes derived values (_refresh),
  // it deliberately does not re-roll phenomena (that's a once-per-cycle
  // event, not something a single control tweak should retrigger) -- so a
  // phenomenon (e.g. coastal's fog) rolled active earlier during the
  // random 5-day jump above could still be sitting active and would win
  // display priority over the storm synthesis below. Force one more
  // scheduled cycle now that everything is locked at storm-appropriate
  // values, so phenomena gating re-evaluates against them (fog's
  // maxPrecipIntensity gate excludes it at this intensity) and the test
  // isn't flaky on a leftover phenomenon from the jump.
  original.world.set('engine', 'schedule.weather.cycle', original.gameTime - 1);
  original.tick();
  original.handleMessage({ type: 'food.addFood', amount: 7 });
  original.handleMessage({ type: 'encounter.addEncounter', label: 'a wandering merchant' });
  original.handleMessage({ type: 'encounter.setThreatLevel', threatLevel: 'high' });
  original.handleMessage({ type: 'sound.setAmbient', trackId: 'night-storm' });
  original.handleMessage({ type: 'theme.setTheme', themeId: 'gothic' });

  const snapshot = original.persistable();
  // The same document directory, because a restart is the same machine.
  // Documents are files and never appear in the snapshot at all -- the
  // assertion below is that they come back from disk regardless.
  const restored = buildEngine(snapshot, original.documents.userContentDir
    ? { userContentDir: original.documents.userContentDir }
    : undefined);

  assert.equal(restored.world.get('environment.region.regionId'), 'coastal');
  assert.equal(restored.gameTime, original.gameTime);

  // The authored region survives, without having ridden along in the save.
  assert.equal('documents' in snapshot, false);
  assert.equal(restored.documents.get('region', 'frozen-wastes').name, 'The Frozen Wastes');

  const weather = (key) => restored.world.get(`environment.weather.${key}`);
  // High cloud cover + a warm temperature + gale wind + forced lightning
  // synthesizes to 'storm' -- see modules/weather/policy.js's synthesis
  // priority order.
  assert.equal(weather('currentWeather').id, 'storm');
  assert.ok(Math.abs(weather('cloudCover') - 0.9) < 1e-9);
  assert.equal(weather('manualCloudLock'), true);
  assert.equal(weather('temperatureC'), 12);
  assert.equal(weather('manualTemperatureLock'), true);
  assert.ok(Math.abs(weather('windPct') - 0.8) < 1e-9);
  assert.equal(weather('windLevel'), 'gale');
  assert.equal(weather('manualWindLock'), true);
  assert.equal(weather('lightningActive'), true);
  assert.equal(weather('manualLightningLock'), true);

  // Default 20 units, minus one day-boundary decrement (clock-dayChanged
  // fires once regardless of how many days a single jump spans) of 3,
  // plus the 7 added afterward: 20 - 3 + 7 = 24.
  assert.equal(restored.world.get('party.foodUnits'), 24);

  assert.equal(restored.world.get('battle.encounter.threatLevel'), 'high');
  // Not asserting an exact count: the 5-day time.jumpMs above can itself
  // trigger a random wildlife roll before setThreatLevel/addEncounter run,
  // so only the explicitly-added encounter is guaranteed to be present.
  assert.ok(
    active(restored).some((e) => e.label === 'a wandering merchant'),
    `expected the manually-added encounter to survive restore, got ${JSON.stringify(active(restored))}`
  );

  assert.equal(restored.world.get('presentation.sound.ambientTrackId'), 'night-storm');

  assert.equal(restored.world.get('presentation.theme.activeThemeId'), 'gothic');
  assert.equal(restored.world.get('presentation.theme.followRegion'), false);
});

test('restored SeasonModule recomputes correctly from the restored ClockModule without its own deserialize', () => {
  const original = buildEngine(null);
  // Jump to a date that lands in a different season than the default start.
  original.handleMessage({ type: 'time.setGameTime', gameTime: new Date('1373-01-15T12:00:00Z').getTime() });

  const snapshot = original.serialize();
  const restored = buildEngine(snapshot);

  assert.equal(restored.world.get('environment.season.season'), original.world.get('environment.season.season'));
  assert.equal(restored.world.get('environment.season.season'), 'Winter');
});

test('restoring encounters avoids reusing an id already present in the restored list', () => {
  const original = buildEngine(null);
  original.handleMessage({ type: 'encounter.addEncounter', label: 'wolves' });
  original.handleMessage({ type: 'encounter.addEncounter', label: 'bandits' });

  const snapshot = original.persistable();
  const restored = buildEngine(snapshot);

  restored.handleMessage({ type: 'encounter.addEncounter', label: 'a new one' });
  const ids = active(restored).map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length, `expected unique ids, got ${ids}`);
});

test('a manual sound ambient override survives a restart instead of resetting to automatic', () => {
  const original = buildEngine(null);
  original.handleMessage({ type: 'sound.setAmbient', trackId: 'night-storm' });

  const snapshot = original.serialize();
  const restored = buildEngine(snapshot);

  assert.equal(restored.world.get('presentation.sound.ambientTrackId'), 'night-storm');
  assert.equal(restored.world.get('presentation.sound.manualOverride'), 'night-storm');
});

test('a queued one-shot sound cannot be replayed after a restart, because it is never saved', () => {
  const original = buildEngine(null);
  original.handleMessage({ type: 'sound.queueOneShot', soundId: 'howl' });

  const snapshot = original.persistable();
  assert.equal('outbox' in snapshot, false, 'stings are moments, not state');

  const restored = buildEngine(snapshot);
  assert.deepEqual(restored.outbox.peek('presentation.sound.oneShots'), []);
});
