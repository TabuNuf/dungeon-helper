const test = require('node:test');
const assert = require('node:assert/strict');
const { GameEngine } = require('../engine/gameEngine');
const { ClockModule } = require('../modules/time');
const { SeasonModule } = require('../modules/season');
const { RegionModule } = require('../modules/region');
const { WeatherModule, CYCLE_KEY } = require('../modules/weather');
const { EncounterModule } = require('../modules/encounter');
const { SoundModule } = require('../modules/sound');
const { tempDocumentDirs } = require('./helpers/documents');

function buildEngine() {
  const engine = new GameEngine({ documentDirs: tempDocumentDirs() });
  engine.registerModule(new ClockModule());
  engine.registerModule(new SeasonModule());
  engine.registerModule(new RegionModule());
  engine.registerModule(new WeatherModule());
  engine.registerModule(new EncounterModule());
  engine.registerModule(new SoundModule());
  return engine;
}

const ambient = (engine) => engine.world.get('presentation.sound.ambientTrackId');
const oneShots = (engine) => engine.outbox.peek('presentation.sound.oneShots');

test('ambientTrackId is set at init as "<day|night>-<bucket>" from the starting day/night and weather', () => {
  const engine = buildEngine();
  assert.match(ambient(engine), /^(day|night)-(calm|rain|storm|snow)$/);
});

test("crossing into night flips the ambient track's day/night half, keeping the same weather bucket", () => {
  const engine = buildEngine();
  // Lock every axis so the 14-hour jump below can't cross the region's own
  // randomly-scheduled change and swap buckets out from under this test --
  // temperate-inland's change window (3-18h) easily overlaps that jump, so
  // this isn't optional, it's what makes the test deterministic. There's no
  // single "weather name" lock anymore, so all four axes need it. Locks
  // don't cover phenomena (fog/sandstorm) though -- those reroll on every
  // cycle regardless -- so the scheduled reroll itself also has to be pushed
  // safely past the jump, or a phenomenon could still flip the bucket even
  // with every axis locked.
  ['Temperature', 'Cloud', 'Wind', 'Lightning'].forEach((axis) => {
    engine.world.set('weather', `environment.weather.manual${axis}Lock`, true);
  });
  engine.world.set('engine', `schedule.${CYCLE_KEY}`, engine.gameTime + 15 * 3600 * 1000);
  const bucketBefore = ambient(engine).split('-').slice(1).join('-');

  engine.handleMessage({ type: 'time.jumpMs', ms: 14 * 3600 * 1000 }); // 08:00 -> 22:00, past Summer's 21:00 sunset

  assert.ok(ambient(engine).startsWith('night-'));
  assert.equal(ambient(engine).split('-').slice(1).join('-'), bucketBefore);
});

// One-shot stings go through the engine's outbox rather than world state:
// they are moments, not values, and replaying one after a restart would be
// wrong. See engine/outbox.js.

test('lightning striking (the false-to-true edge) queues a thunderclap one-shot', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'weather.setLightning', active: true });
  assert.ok(oneShots(engine).includes('thunderclap'));
});

test('re-forcing lightning on while it is already active does not re-queue a thunderclap', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'weather.setLightning', active: true });
  engine.outbox.clear(); // as a broadcast would
  engine.handleMessage({ type: 'weather.setLightning', active: true }); // already active
  assert.deepEqual(oneShots(engine), []);
});

test('a new encounter queues a howl one-shot', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'encounter.addEncounter', label: 'Something in the brush' });
  assert.ok(oneShots(engine).includes('howl'));
});

test('a sting is delivered exactly once: the broadcast drains it', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'encounter.addEncounter', label: 'A shape in the fog' });

  assert.deepEqual(engine.serialize().outbox.presentation.sound.oneShots, ['howl']);
  engine.outbox.clear(); // server.js does this immediately after broadcasting
  assert.deepEqual(engine.serialize().outbox, {});
});

test('a queued sting is never saved -- restoring one would replay a thunderclap from last week', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'sound.queueOneShot', soundId: 'thunderclap' });
  assert.equal('outbox' in engine.persistable(), false);
});

test('setAmbient overrides the computed track and sticks across a day/night flip', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'sound.setAmbient', trackId: 'ominous-drone' });
  assert.equal(ambient(engine), 'ominous-drone');

  engine.handleMessage({ type: 'time.jumpMs', ms: 14 * 3600 * 1000 });
  assert.equal(ambient(engine), 'ominous-drone', 'override should survive a day/night change');
});

test('a manual override survives a restart instead of resetting to automatic', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'sound.setAmbient', trackId: 'ominous-drone' });

  const restarted = new GameEngine({ documentDirs: tempDocumentDirs() });
  restarted.loadSnapshot(engine.persistable());
  [ClockModule, SeasonModule, RegionModule, WeatherModule, EncounterModule, SoundModule].forEach((M) => {
    restarted.registerModule(new M());
  });

  assert.equal(ambient(restarted), 'ominous-drone');
});

test('clearAmbientOverride puts the track back on autopilot', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'sound.setAmbient', trackId: 'ominous-drone' });
  engine.handleMessage({ type: 'sound.clearAmbientOverride' });
  assert.notEqual(ambient(engine), 'ominous-drone');
  assert.match(ambient(engine), /^(day|night)-(calm|rain|storm|snow)$/);
});

test('queueOneShot ignores an empty soundId', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'sound.queueOneShot', soundId: '' });
  assert.deepEqual(oneShots(engine), []);
  engine.handleMessage({ type: 'sound.queueOneShot', soundId: 'thunderclap' });
  assert.deepEqual(oneShots(engine), ['thunderclap']);
});

test('switching region recomputes ambient without crashing', () => {
  const engine = buildEngine();
  assert.doesNotThrow(() => engine.handleMessage({ type: 'region.setRegion', regionId: 'coastal' }));
  assert.match(ambient(engine), /^(day|night)-(calm|rain|storm|snow)$/);
});
