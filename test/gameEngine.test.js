const test = require('node:test');
const assert = require('node:assert/strict');
const { GameEngine } = require('../engine/gameEngine');
const { ClockModule } = require('../modules/clockModule');
const { SeasonModule } = require('../modules/seasonModule');
const { RegionModule } = require('../modules/regionModule');
const { WeatherModule } = require('../modules/weatherModule');
const { FoodModule } = require('../modules/foodModule');
const { EncounterModule } = require('../modules/encounterModule');
const { SoundModule } = require('../modules/soundModule');
const { GraphicsThemeModule } = require('../modules/graphicsThemeModule');

// Mirrors server.js's registration order, which is a dependency order, not
// an arbitrary one -- see the "Persisting state across restarts" section of
// Specification/ARCHITECTURE.md.
function buildEngine(snapshot) {
  const engine = new GameEngine();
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

test('a fresh engine with no snapshot behaves exactly as before (every module on its own defaults)', () => {
  const engine = buildEngine(null);
  assert.equal(engine.getModule('region').regionId, 'temperate-inland');
  assert.equal(engine.getModule('food').foodUnits, 20);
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
  const weatherModule = original.getModule('weather');
  weatherModule.weatherChangesAtGameTime = original.getModule('time').gameTime - 1;
  original.handleMessage({ type: 'time.jumpMs', ms: 1 });
  original.handleMessage({ type: 'food.addFood', amount: 7 });
  original.handleMessage({ type: 'encounter.addEncounter', label: 'a wandering merchant' });
  original.handleMessage({ type: 'encounter.setThreatLevel', threatLevel: 'high' });
  original.handleMessage({ type: 'sound.setAmbient', trackId: 'night-storm' });
  original.handleMessage({ type: 'theme.setTheme', themeId: 'gothic' });

  const snapshot = original.serialize();
  const restored = buildEngine(snapshot);

  assert.equal(restored.getModule('region').regionId, 'coastal');
  assert.equal(restored.getModule('time').gameTime, original.getModule('time').gameTime);

  // A saved region override (not just which region is active) must
  // survive the round-trip -- this is what would have caught a
  // serialize() that only emitted the derived catalog, not the raw
  // regionOverrides deserialize() actually restores from.
  assert.equal(restored.getModule('region').regionOverrides['frozen-wastes'].name, 'The Frozen Wastes');
  assert.equal(restored.getModule('region')._regionRecord('frozen-wastes').name, 'The Frozen Wastes');

  const weather = restored.getModule('weather');
  // High cloud cover + a warm temperature + gale wind + forced lightning
  // synthesizes to 'storm' -- see modules/weatherModule.js's synthesis
  // priority order.
  assert.equal(weather.currentWeather.id, 'storm');
  assert.ok(Math.abs(weather.cloudCover - 0.9) < 1e-9);
  assert.equal(weather.manualCloudLock, true);
  assert.equal(weather.temperatureC, 12);
  assert.equal(weather.manualTemperatureLock, true);
  assert.ok(Math.abs(weather.windPct - 0.8) < 1e-9);
  assert.equal(weather.windLevel, 'gale');
  assert.equal(weather.manualWindLock, true);
  assert.equal(weather.lightningActive, true);
  assert.equal(weather.manualLightningLock, true);

  // Default 20 units, minus one day-boundary decrement (clock-dayChanged
  // fires once regardless of how many days a single jump spans) of 3,
  // plus the 7 added afterward: 20 - 3 + 7 = 24.
  assert.equal(restored.getModule('food').foodUnits, 24);

  const encounter = restored.getModule('encounter');
  assert.equal(encounter.threatLevel, 'high');
  // Not asserting an exact count: the 5-day time.jumpMs above can itself
  // trigger a random wildlife roll before setThreatLevel/addEncounter run,
  // so only the explicitly-added encounter is guaranteed to be present.
  assert.ok(
    encounter.activeEncounters.some((e) => e.label === 'a wandering merchant'),
    `expected the manually-added encounter to survive restore, got ${JSON.stringify(encounter.activeEncounters)}`
  );

  const sound = restored.getModule('sound');
  assert.equal(sound.ambientTrackId, 'night-storm');

  assert.equal(restored.getModule('theme').activeThemeId, 'gothic');
  assert.equal(restored.getModule('theme').followRegion, false);
});

test('restored SeasonModule recomputes correctly from the restored ClockModule without its own deserialize', () => {
  const original = buildEngine(null);
  // Jump to a date that lands in a different season than the default start.
  original.handleMessage({ type: 'time.setGameTime', gameTime: new Date('1373-01-15T12:00:00Z').getTime() });

  const snapshot = original.serialize();
  const restored = buildEngine(snapshot);

  assert.equal(restored.getModule('season').season, original.getModule('season').season);
  assert.equal(restored.getModule('season').season, 'Winter');
});

test('restoring encounters avoids reusing an id already present in the restored list', () => {
  const original = buildEngine(null);
  original.handleMessage({ type: 'encounter.addEncounter', label: 'wolves' });
  original.handleMessage({ type: 'encounter.addEncounter', label: 'bandits' });

  const snapshot = original.serialize();
  const restored = buildEngine(snapshot);
  const encounter = restored.getModule('encounter');

  encounter.addEncounter('a new one', restored._buildContext());
  const ids = encounter.activeEncounters.map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length, `expected unique ids, got ${ids}`);
});

test('a manual sound ambient override survives a restart instead of resetting to automatic', () => {
  const original = buildEngine(null);
  original.handleMessage({ type: 'sound.setAmbient', trackId: 'night-storm' });

  const snapshot = original.serialize();
  const restored = buildEngine(snapshot);

  assert.equal(restored.getModule('sound').ambientTrackId, 'night-storm');
  assert.equal(restored.getModule('sound')._manualAmbientOverride, 'night-storm');
});

test('a queued one-shot sound is not replayed after a restart', () => {
  const original = buildEngine(null);
  original.handleMessage({ type: 'sound.queueOneShot', soundId: 'howl' });

  const snapshot = original.serialize(); // drains the queue, as every serialize() call does
  const restored = buildEngine(snapshot);

  assert.deepEqual(restored.getModule('sound').oneShotQueue, []);
});
