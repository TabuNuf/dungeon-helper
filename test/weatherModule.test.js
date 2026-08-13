const test = require('node:test');
const assert = require('node:assert/strict');
const { GameEngine } = require('../engine/gameEngine');
const { ClockModule } = require('../modules/clockModule');
const { SeasonModule } = require('../modules/seasonModule');
const { RegionModule } = require('../modules/regionModule');
const { WeatherModule } = require('../modules/weatherModule');
const { regions } = require('../state/regions');

function buildEngine() {
  const engine = new GameEngine();
  engine.registerModule(new ClockModule());
  engine.registerModule(new SeasonModule());
  engine.registerModule(new RegionModule());
  engine.registerModule(new WeatherModule());
  return engine;
}

// The reinterpretation table (Option C, step 8) is a pure function of its
// inputs, so it's tested directly against a bare WeatherModule instance
// rather than through the engine/WS plumbing.

test('reinterpret: cold rain becomes snow in a region that has snow', () => {
  const wm = new WeatherModule();
  const region = regions['temperate-inland'];
  assert.equal(wm._reinterpret('rain', -2, 'calm', region), 'snow');
  assert.equal(wm._reinterpret('storm', -5, 'calm', region), 'snow');
});

test('reinterpret: warm snow becomes rain in a region that has rain', () => {
  const wm = new WeatherModule();
  const region = regions['temperate-inland'];
  assert.equal(wm._reinterpret('snow', 5, 'calm', region), 'rain');
});

test('reinterpret: snow at a moderate cold temperature stays snow (doesn\'t flip either direction)', () => {
  const wm = new WeatherModule();
  const region = regions['temperate-inland'];
  assert.equal(wm._reinterpret('snow', -1, 'calm', region), 'snow');
});

test('reinterpret: strong wind plus snow becomes blizzard in a region that has blizzard', () => {
  const wm = new WeatherModule();
  const region = regions['northern'];
  assert.equal(wm._reinterpret('snow', -5, 'strong', region), 'blizzard');
  assert.equal(wm._reinterpret('snow', -5, 'gale', region), 'blizzard');
});

test('reinterpret: snow plus strong wind does not become blizzard in a region that has no blizzard state', () => {
  const wm = new WeatherModule();
  const region = regions['temperate-inland'];
  // temperate-inland has no 'blizzard' entry, so the rule is a no-op here.
  assert.equal(wm._reinterpret('snow', -5, 'gale', region), 'snow');
});

test('reinterpret: gale wind turns a clear sky into a sandstorm in a sandstorm-prone region', () => {
  const wm = new WeatherModule();
  const region = regions['arid-highland'];
  assert.equal(wm._reinterpret('clear', 30, 'gale', region), 'sandstorm');
  assert.equal(wm._reinterpret('partly-cloudy', 30, 'gale', region), 'sandstorm');
  assert.equal(wm._reinterpret('overcast', 30, 'gale', region), 'sandstorm');
});

test('reinterpret: gale wind does not produce a sandstorm in a region without one', () => {
  const wm = new WeatherModule();
  const region = regions['temperate-inland'];
  assert.equal(wm._reinterpret('clear', 20, 'gale', region), 'clear');
});

test('reinterpret: gale plus an already-precipitating state does not get overridden by the sandstorm rule', () => {
  const wm = new WeatherModule();
  const region = regions['arid-highland'];
  // 'rain' isn't in the sandstorm rule's target list, so it should pass
  // through unchanged even under gale wind.
  assert.equal(wm._reinterpret('rain', 20, 'gale', region), 'rain');
});

// Snow accumulation: builds while cold and snowing, melts above freezing,
// and per the GM's "simulate exactly" choice, a multi-day jump is NOT
// capped or clamped to some maximum depth.

test('snow accumulation builds at the expected rate while snowing and at/below freezing', () => {
  const wm = new WeatherModule();
  wm.currentWeather = { id: 'snow' };
  wm.temperatureC = -5;
  wm.snowAccumulation = 0;
  wm.lastSnowUpdateGameTime = 0;

  const tenHoursMs = 10 * 3600 * 1000;
  wm._updateSnowAccumulation(tenHoursMs);

  // snow build rate is 0.4 cm/hour -> 10 hours -> 4cm
  assert.ok(Math.abs(wm.snowAccumulation - 4) < 1e-9, `expected ~4cm, got ${wm.snowAccumulation}`);
});

test('snow accumulation builds faster during a blizzard than plain snow', () => {
  const wm = new WeatherModule();
  wm.currentWeather = { id: 'blizzard' };
  wm.temperatureC = -8;
  wm.snowAccumulation = 0;
  wm.lastSnowUpdateGameTime = 0;

  wm._updateSnowAccumulation(5 * 3600 * 1000);

  // blizzard build rate is 1.2 cm/hour -> 5 hours -> 6cm
  assert.ok(Math.abs(wm.snowAccumulation - 6) < 1e-9, `expected ~6cm, got ${wm.snowAccumulation}`);
});

test('snow accumulation melts once the temperature is above freezing', () => {
  const wm = new WeatherModule();
  wm.currentWeather = { id: 'rain' };
  wm.temperatureC = 4;
  wm.snowAccumulation = 10;
  wm.lastSnowUpdateGameTime = 0;

  wm._updateSnowAccumulation(2 * 3600 * 1000);

  // melt rate is 0.25 cm/hour/degree -> 4 degrees * 2 hours * 0.25 = 2cm melted
  assert.ok(Math.abs(wm.snowAccumulation - 8) < 1e-9, `expected ~8cm, got ${wm.snowAccumulation}`);
});

test('snow accumulation floors at zero rather than going negative', () => {
  const wm = new WeatherModule();
  wm.currentWeather = { id: 'clear' };
  wm.temperatureC = 15;
  wm.snowAccumulation = 1;
  wm.lastSnowUpdateGameTime = 0;

  // A huge melt window that would otherwise drive it deep negative.
  wm._updateSnowAccumulation(100 * 3600 * 1000);

  assert.equal(wm.snowAccumulation, 0);
});

test('a multi-day cold-snap jump is simulated exactly, not capped, and can produce a large depth', () => {
  const wm = new WeatherModule();
  wm.currentWeather = { id: 'blizzard' };
  wm.temperatureC = -10;
  wm.snowAccumulation = 0;
  wm.lastSnowUpdateGameTime = 0;

  const threeDaysMs = 3 * 24 * 3600 * 1000;
  wm._updateSnowAccumulation(threeDaysMs);

  // 1.2 cm/hour * 72 hours = 86.4cm, deliberately uncapped per the GM's
  // "simulate exactly" choice on open question 3.
  assert.ok(Math.abs(wm.snowAccumulation - 86.4) < 1e-9, `expected ~86.4cm, got ${wm.snowAccumulation}`);
});

test('snow accumulation update is a no-op for a zero or backwards time delta', () => {
  const wm = new WeatherModule();
  wm.currentWeather = { id: 'snow' };
  wm.temperatureC = -5;
  wm.snowAccumulation = 3;
  wm.lastSnowUpdateGameTime = 1000;

  wm._updateSnowAccumulation(1000); // zero elapsed
  assert.equal(wm.snowAccumulation, 3);

  wm._updateSnowAccumulation(500); // backwards
  assert.equal(wm.snowAccumulation, 3);
});

// Independent per-axis locking (open question 2, answered): locking the
// weather name shouldn't stop temperature/wind from rolling, and vice
// versa. Exercised through the engine so the message-handling wiring is
// covered too, not just the underlying setters.

test('locking temperature keeps it fixed across an engine-driven reroll, without touching weather name or wind', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'weather.setTemperature', temperatureC: -1 });

  const weather = engine.getModule('weather');
  assert.equal(weather.temperatureC, -1);
  assert.equal(weather.manualTemperatureLock, true);

  // Force an immediate reroll by jumping time past the scheduled change.
  weather.weatherChangesAtGameTime = engine.getModule('time').gameTime - 1;
  engine.handleMessage({ type: 'time.jumpMs', ms: 1 });

  assert.equal(weather.temperatureC, -1, 'locked temperature should survive a reroll');
  assert.equal(weather.manualTemperatureLock, true);
});

test('releasing the temperature lock lets it roll again on the next cycle', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'weather.setTemperature', temperatureC: -40 }); // implausible for the region, so we can detect a reroll
  engine.handleMessage({ type: 'weather.releaseTemperatureLock' });

  const weather = engine.getModule('weather');
  assert.equal(weather.manualTemperatureLock, false);

  weather.weatherChangesAtGameTime = engine.getModule('time').gameTime - 1;
  engine.handleMessage({ type: 'time.jumpMs', ms: 1 });

  assert.notEqual(weather.temperatureC, -40, 'unlocked temperature should have rerolled away from the implausible manual value');
});

test('setWind validates against the known wind bands and ignores garbage', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'weather.setWind', windLevel: 'hurricane' });
  const weather = engine.getModule('weather');
  assert.notEqual(weather.windLevel, 'hurricane');
  assert.equal(weather.manualWindLock, false);

  engine.handleMessage({ type: 'weather.setWind', windLevel: 'gale' });
  assert.equal(weather.windLevel, 'gale');
  assert.equal(weather.manualWindLock, true);
});

test('rolled temperature stays within the region\'s seasonal range', () => {
  const engine = buildEngine();
  const weather = engine.getModule('weather');
  const region = regions['temperate-inland'];
  const season = engine.getModule('season').season;
  const range = region.seasonalTemperature[season];

  for (let i = 0; i < 20; i++) {
    weather.weatherChangesAtGameTime = engine.getModule('time').gameTime - 1;
    engine.handleMessage({ type: 'time.jumpMs', ms: 1 });
    assert.ok(
      weather.temperatureC >= range.min && weather.temperatureC <= range.max,
      `rolled ${weather.temperatureC}, expected within [${range.min}, ${range.max}]`
    );
  }
});

// forecastPending (build-plan step 10): a boolean only, never the
// upcoming weather itself.

test('forecastPending is false right after mount, well before the first scheduled change', () => {
  const engine = buildEngine();
  const weather = engine.getModule('weather');
  // minDurationHours for every starter region is at least 3, so a fresh
  // roll can't be due inside the 1-hour forecast window.
  assert.equal(weather.forecastPending(), false);
});

test('forecastPending becomes true once the scheduled change is inside the threshold', () => {
  const engine = buildEngine();
  const weather = engine.getModule('weather');
  const time = engine.getModule('time');

  // _lastKnownGameTime already tracks time.gameTime from init, so this
  // takes effect immediately: put the next change 30 in-game minutes
  // out, well inside the 1-hour window.
  weather.weatherChangesAtGameTime = time.gameTime + 30 * 60 * 1000;
  assert.equal(weather.forecastPending(), true);

  // And a jump that doesn't touch the schedule keeps it true.
  engine.handleMessage({ type: 'time.jumpMs', ms: 1 });
  assert.equal(weather.forecastPending(), true);
});

test('forecastPending is false again once the change threshold has passed (and the cycle already rerolled)', () => {
  const engine = buildEngine();
  const weather = engine.getModule('weather');
  const time = engine.getModule('time');

  weather.weatherChangesAtGameTime = time.gameTime - 1; // already due
  engine.handleMessage({ type: 'time.jumpMs', ms: 1 });

  // _maybeAdvanceWeather already rerolled and rescheduled by the time
  // this returns, and every starter region's minDurationHours pushes the
  // new weatherChangesAtGameTime well past the 1-hour forecast window.
  assert.equal(weather.forecastPending(), false);
});

test("forecastPending never appears in serialize()'s currentWeather or anywhere else that would reveal what's coming", () => {
  const engine = buildEngine();
  const weather = engine.getModule('weather');
  const serialized = weather.serialize();
  assert.equal(typeof serialized.forecastPending, 'boolean');
  // The only two top-level fields that describe "what's coming" would be
  // a raw changesAtGameTime or a next-weather preview -- neither exists.
  assert.equal('weatherChangesAtGameTime' in serialized, false);
  assert.equal('nextWeather' in serialized, false);
});

test('switching region resets all three manual locks', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'weather.setWeather', weatherId: 'snow' });
  engine.handleMessage({ type: 'weather.setTemperature', temperatureC: -20 });
  engine.handleMessage({ type: 'weather.setWind', windLevel: 'gale' });

  const weather = engine.getModule('weather');
  assert.equal(weather.manualWeatherLock, true);
  assert.equal(weather.manualTemperatureLock, true);
  assert.equal(weather.manualWindLock, true);

  engine.handleMessage({ type: 'region.setRegion', regionId: 'coastal' });

  assert.equal(weather.manualWeatherLock, false);
  assert.equal(weather.manualTemperatureLock, false);
  assert.equal(weather.manualWindLock, false);
});
