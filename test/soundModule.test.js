const test = require('node:test');
const assert = require('node:assert/strict');
const { GameEngine } = require('../engine/gameEngine');
const { ClockModule } = require('../modules/clockModule');
const { SeasonModule } = require('../modules/seasonModule');
const { RegionModule } = require('../modules/regionModule');
const { WeatherModule } = require('../modules/weatherModule');
const { EncounterModule } = require('../modules/encounterModule');
const { SoundModule } = require('../modules/soundModule');

function buildEngine() {
  const engine = new GameEngine();
  engine.registerModule(new ClockModule());
  engine.registerModule(new SeasonModule());
  engine.registerModule(new RegionModule());
  engine.registerModule(new WeatherModule());
  engine.registerModule(new EncounterModule());
  engine.registerModule(new SoundModule());
  return engine;
}

test('ambientTrackId is set at init as "<day|night>-<bucket>" from the starting day/night and weather', () => {
  const engine = buildEngine();
  const sound = engine.getModule('sound');
  assert.match(sound.ambientTrackId, /^(day|night)-(calm|rain|storm|snow)$/);
});

test('crossing into night flips the ambient track\'s day/night half, keeping the same weather bucket', () => {
  const engine = buildEngine();
  const sound = engine.getModule('sound');
  const weather = engine.getModule('weather');
  // Lock the weather name so the 14-hour jump below can't cross its own
  // randomly-scheduled change and swap buckets out from under this test
  // -- temperate-inland's change window (3-18h) easily overlaps that
  // jump, so this isn't optional, it's what makes the test deterministic.
  weather.manualWeatherLock = true;
  const bucketBefore = sound.ambientTrackId.split('-').slice(1).join('-');

  engine.handleMessage({ type: 'time.jumpMs', ms: 14 * 3600 * 1000 }); // 08:00 -> 22:00, past Summer's 21:00 sunset

  assert.ok(sound.ambientTrackId.startsWith('night-'));
  assert.equal(sound.ambientTrackId.split('-').slice(1).join('-'), bucketBefore);
});

test('weather actually changing to storm queues a thunderclap one-shot', () => {
  const engine = buildEngine();
  const sound = engine.getModule('sound');
  engine.handleMessage({ type: 'weather.setWeather', weatherId: 'storm' });
  assert.ok(sound.oneShotQueue.includes('thunderclap'));
});

test('re-locking the same weather id again does not re-queue a thunderclap', () => {
  const engine = buildEngine();
  const sound = engine.getModule('sound');
  engine.handleMessage({ type: 'weather.setWeather', weatherId: 'storm' });
  sound.serialize(); // drain
  engine.handleMessage({ type: 'weather.setWeather', weatherId: 'storm' }); // same id again
  assert.deepEqual(sound.oneShotQueue, []);
});

test('a new encounter queues a howl one-shot', () => {
  const engine = buildEngine();
  const sound = engine.getModule('sound');
  engine.handleMessage({ type: 'encounter.addEncounter', label: 'Something in the brush' });
  assert.ok(sound.oneShotQueue.includes('howl'));
});

test('serialize() drains the one-shot queue -- a second call returns an empty queue', () => {
  const engine = buildEngine();
  const sound = engine.getModule('sound');
  engine.handleMessage({ type: 'encounter.addEncounter', label: 'A shape in the fog' });

  const first = sound.serialize();
  assert.deepEqual(first.oneShotQueue, ['howl']);

  const second = sound.serialize();
  assert.deepEqual(second.oneShotQueue, []);
});

test('setAmbient overrides the computed track and sticks across a day/night flip', () => {
  const engine = buildEngine();
  const sound = engine.getModule('sound');
  engine.handleMessage({ type: 'sound.setAmbient', trackId: 'ominous-drone' });
  assert.equal(sound.ambientTrackId, 'ominous-drone');

  engine.handleMessage({ type: 'time.jumpMs', ms: 14 * 3600 * 1000 });
  assert.equal(sound.ambientTrackId, 'ominous-drone', 'override should survive a day/night change');
});

test('clearAmbientOverride puts the track back on autopilot', () => {
  const engine = buildEngine();
  const sound = engine.getModule('sound');
  engine.handleMessage({ type: 'sound.setAmbient', trackId: 'ominous-drone' });
  engine.handleMessage({ type: 'sound.clearAmbientOverride' });
  assert.notEqual(sound.ambientTrackId, 'ominous-drone');
  assert.match(sound.ambientTrackId, /^(day|night)-(calm|rain|storm|snow)$/);
});

test('queueOneShot ignores an empty soundId', () => {
  const engine = buildEngine();
  const sound = engine.getModule('sound');
  engine.handleMessage({ type: 'sound.queueOneShot', soundId: '' });
  assert.deepEqual(sound.oneShotQueue, []);
  engine.handleMessage({ type: 'sound.queueOneShot', soundId: 'thunderclap' });
  assert.deepEqual(sound.oneShotQueue, ['thunderclap']);
});

test('switching region recomputes ambient without crashing even for a region with no matching weather id in the bucket table', () => {
  const engine = buildEngine();
  assert.doesNotThrow(() => engine.handleMessage({ type: 'region.setRegion', regionId: 'coastal' }));
  const sound = engine.getModule('sound');
  assert.match(sound.ambientTrackId, /^(day|night)-(calm|rain|storm|snow)$/);
});
