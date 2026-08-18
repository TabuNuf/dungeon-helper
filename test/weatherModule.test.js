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

// Weather-name synthesis is a pure function of the current axis values, so
// it's tested directly against a bare WeatherModule instance (mirroring how
// the old _reinterpret tests worked) rather than through the engine/WS
// plumbing.

test('synthesis: cloud tiers when there is no precipitation', () => {
  const wm = new WeatherModule();
  const region = regions['temperate-inland'];
  wm.precipitation = { rainFraction: 0, snowFraction: 0, intensity: 0 };
  wm.windLevel = 'calm';
  wm.lightningActive = false;

  wm.cloudCover = 0.05;
  assert.equal(wm._synthesizeWeather(region, null).id, 'clear');

  wm.cloudCover = 0.3;
  assert.equal(wm._synthesizeWeather(region, null).id, 'partly-cloudy');

  wm.cloudCover = 0.8;
  assert.equal(wm._synthesizeWeather(region, null).id, 'overcast');
});

test('precipitation intensity is exactly zero below the region\'s cloud threshold', () => {
  const wm = new WeatherModule();
  const region = regions['temperate-inland'];
  wm.cloudCover = region.precipitation.seasonal.Winter.cloudThreshold - 0.05;
  wm.temperatureC = 10;
  wm._computePrecipitation(region, 'Winter');
  assert.equal(wm.precipitation.intensity, 0);
});

test('precipitation propensity is set directly per season, independent of the other seasons', () => {
  const wm = new WeatherModule();
  const region = {
    precipitation: {
      seasonal: {
        Winter: { cloudThreshold: 0.3, propensity: 2 },
        Spring: { cloudThreshold: 0.3, propensity: 1 },
        Summer: { cloudThreshold: 0.3, propensity: 0.5 },
        Autumn: { cloudThreshold: 0.3, propensity: 1 }
      }
    }
  };
  wm.cloudCover = 0.9; // well above threshold, so intensity is driven purely by propensity
  wm.temperatureC = 10;

  wm._computePrecipitation(region, 'Summer');
  const summerIntensity = wm.precipitation.intensity;
  wm._computePrecipitation(region, 'Winter');
  const winterIntensity = wm.precipitation.intensity;

  assert.ok(winterIntensity > summerIntensity, "Winter's propensity (2) should rain harder than Summer's (0.5) at the same cloud cover");
});

test("wind's seasonal target is set explicitly, not derived as the midpoint of min/max", () => {
  const wm = new WeatherModule();
  const region = {
    wind: {
      seasonal: {
        // A deliberately skewed target -- nowhere near the (min+max)/2
        // midpoint of 0.6 -- to prove it's read directly, not computed.
        Winter: { min: 0.4, max: 0.8, target: 0.45 },
        Summer: { min: 0.1, max: 0.3, target: 0.2 }
      }
    }
  };
  assert.ok(Math.abs(wm._seasonWindTarget(region, 'Winter') - 0.45) < 1e-9);
  assert.ok(Math.abs(wm._seasonWindTarget(region, 'Summer') - 0.2) < 1e-9);
});

test("cloud's seasonal target is set explicitly, not derived as the midpoint of min/max", () => {
  const wm = new WeatherModule();
  const region = {
    cloud: {
      seasonal: {
        // Skewed toward the low end of a 0.2-0.6 range, not the 0.4 midpoint.
        Winter: { min: 0.2, max: 0.6, target: 0.25 },
        Summer: { min: 0, max: 0.2, target: 0.1 }
      }
    }
  };
  assert.ok(Math.abs(wm._seasonCloudTarget(region, 'Winter') - 0.25) < 1e-9);
  assert.ok(Math.abs(wm._seasonCloudTarget(region, 'Summer') - 0.1) < 1e-9);
});

test('rainFraction and snowFraction always sum to 1', () => {
  const wm = new WeatherModule();
  const region = regions['temperate-inland'];
  wm.cloudCover = 0.9;
  [-20, -1, 0, 1.5, 3, 10, 30].forEach((t) => {
    wm.temperatureC = t;
    wm._computePrecipitation(region);
    assert.ok(Math.abs(wm.precipitation.rainFraction + wm.precipitation.snowFraction - 1) < 1e-9);
  });
});

test('synthesis: rain vs snow vs mixed depends on temperature, with a real blend band', () => {
  const wm = new WeatherModule();
  const region = regions['temperate-inland'];
  wm.cloudCover = 0.9; // well above the region's precipitation.cloudThreshold
  wm.windLevel = 'calm';
  wm.lightningActive = false;

  wm.temperatureC = 10; // well above FREEZE_HIGH_C (3)
  wm._computePrecipitation(region);
  assert.equal(wm._synthesizeWeather(region, null).id, 'rain');

  wm.temperatureC = -10; // well below FREEZE_LOW_C (0)
  wm._computePrecipitation(region);
  assert.equal(wm._synthesizeWeather(region, null).id, 'snow');

  wm.temperatureC = 1.5; // exactly between FREEZE_LOW_C and FREEZE_HIGH_C
  wm._computePrecipitation(region);
  assert.equal(wm._synthesizeWeather(region, null).id, 'mixed');
});

test('synthesis: storm needs rain + strong-or-gale wind + active lightning; wind or lightning alone just makes windy rain', () => {
  const wm = new WeatherModule();
  const region = regions['temperate-inland'];
  wm.cloudCover = 0.9;
  wm.temperatureC = 10;
  wm._computePrecipitation(region);

  wm.windLevel = 'gale';
  wm.lightningActive = false;
  assert.equal(wm._synthesizeWeather(region, null).id, 'rain', 'windy rain without lightning stays rain');

  wm.lightningActive = true;
  assert.equal(wm._synthesizeWeather(region, null).id, 'storm');

  wm.windLevel = 'breezy';
  assert.equal(wm._synthesizeWeather(region, null).id, 'rain', 'lightning alone without strong wind stays rain');
});

test('synthesis: blizzard needs snow + strong-or-gale wind', () => {
  const wm = new WeatherModule();
  const region = regions['northern'];
  wm.cloudCover = 0.9;
  wm.temperatureC = -10;
  wm._computePrecipitation(region);

  wm.windLevel = 'calm';
  wm.lightningActive = false;
  assert.equal(wm._synthesizeWeather(region, null).id, 'snow');

  wm.windLevel = 'strong';
  assert.equal(wm._synthesizeWeather(region, null).id, 'blizzard');
});

test('synthesis: an active phenomenon takes priority over the precipitation/cloud synthesis', () => {
  const wm = new WeatherModule();
  const region = regions['coastal'];
  wm.cloudCover = 0.9;
  wm.temperatureC = 10;
  wm._computePrecipitation(region, 'Winter');
  wm.windLevel = 'gale';
  wm.lightningActive = true;

  const fogPhenomenon = region.phenomena.seasonal.Winter.find((p) => p.id === 'fog');
  const result = wm._synthesizeWeather(region, fogPhenomenon);
  assert.equal(result.id, 'fog');
  assert.equal(result.label, fogPhenomenon.label);
});

// Phenomena rolling: independent per-cycle chance, gated so a phenomenon
// can never silently win over a genuine storm/blizzard. Phenomena are a
// per-season list -- a phenomenon absent from a season's list can't roll.

test('a phenomenon with no requires rolls purely on that season\'s chancePerCycle', () => {
  const wm = new WeatherModule();
  const region = {
    phenomena: {
      seasonal: {
        Winter: [{ id: 'fog', label: 'Fog', icon: 'fog', chancePerCycle: 1 }],
        Summer: []
      }
    }
  };
  wm.precipitation = { rainFraction: 0, snowFraction: 0, intensity: 0 };
  wm.windLevel = 'calm';
  wm._rollPhenomena(region, 'Winter');
  assert.equal(wm.activePhenomenonId, 'fog');

  wm._rollPhenomena(region, 'Summer');
  assert.equal(wm.activePhenomenonId, null, "fog isn't in Summer's list, so it can't roll even with the same weather");
});

test('sandstorm requires gale wind and low precipitation intensity', () => {
  const wm = new WeatherModule();
  const region = {
    phenomena: {
      seasonal: {
        Summer: [
          {
            id: 'sandstorm',
            label: 'Sandstorm',
            icon: 'sandstorm',
            chancePerCycle: 1,
            requires: { windAtLeast: 'gale', maxPrecipIntensity: 0.1 }
          }
        ]
      }
    }
  };

  wm.precipitation = { rainFraction: 0, snowFraction: 0, intensity: 0 };
  wm.windLevel = 'breezy';
  wm._rollPhenomena(region, 'Summer');
  assert.equal(wm.activePhenomenonId, null, 'sandstorm needs gale, not just breezy');

  wm.windLevel = 'gale';
  wm._rollPhenomena(region, 'Summer');
  assert.equal(wm.activePhenomenonId, 'sandstorm');

  wm.precipitation = { rainFraction: 0.5, snowFraction: 0.5, intensity: 0.5 };
  wm._rollPhenomena(region, 'Summer');
  assert.equal(wm.activePhenomenonId, null, 'sandstorm is gated off during heavy precipitation');
});

// Snow accumulation: driven by the continuous snowFraction*intensity
// product instead of a discrete state-id lookup. Builds while cold, melts
// above freezing, and per the GM's "simulate exactly" choice, a multi-day
// jump is NOT capped or clamped to some maximum depth.

test('snow accumulation builds at the expected rate for full snow fraction and intensity', () => {
  const wm = new WeatherModule();
  wm.temperatureC = -5;
  wm.precipitation = { rainFraction: 0, snowFraction: 1, intensity: 1 };
  wm.snowAccumulation = 0;
  wm.lastSnowUpdateGameTime = 0;

  wm._updateSnowAccumulation(10 * 3600 * 1000);

  // 1.2 cm/hour at full intensity -> 10 hours -> 12cm
  assert.ok(Math.abs(wm.snowAccumulation - 12) < 1e-9, `expected ~12cm, got ${wm.snowAccumulation}`);
});

test('snow accumulation scales down with partial snow fraction and intensity', () => {
  const wm = new WeatherModule();
  wm.temperatureC = -8;
  wm.precipitation = { rainFraction: 0, snowFraction: 0.5, intensity: 0.5 };
  wm.snowAccumulation = 0;
  wm.lastSnowUpdateGameTime = 0;

  wm._updateSnowAccumulation(5 * 3600 * 1000);

  // 1.2 * 0.5 * 0.5 = 0.3 cm/hour -> 5 hours -> 1.5cm
  assert.ok(Math.abs(wm.snowAccumulation - 1.5) < 1e-9, `expected ~1.5cm, got ${wm.snowAccumulation}`);
});

test('snow accumulation melts once the temperature is above freezing', () => {
  const wm = new WeatherModule();
  wm.temperatureC = 4;
  wm.precipitation = { rainFraction: 1, snowFraction: 0, intensity: 1 };
  wm.snowAccumulation = 10;
  wm.lastSnowUpdateGameTime = 0;

  wm._updateSnowAccumulation(2 * 3600 * 1000);

  // melt rate is 0.25 cm/hour/degree -> 4 degrees * 2 hours * 0.25 = 2cm melted
  assert.ok(Math.abs(wm.snowAccumulation - 8) < 1e-9, `expected ~8cm, got ${wm.snowAccumulation}`);
});

test('snow accumulation floors at zero rather than going negative', () => {
  const wm = new WeatherModule();
  wm.temperatureC = 15;
  wm.precipitation = { rainFraction: 0, snowFraction: 0, intensity: 0 };
  wm.snowAccumulation = 1;
  wm.lastSnowUpdateGameTime = 0;

  // A huge melt window that would otherwise drive it deep negative.
  wm._updateSnowAccumulation(100 * 3600 * 1000);

  assert.equal(wm.snowAccumulation, 0);
});

test('a multi-day cold-snap jump is simulated exactly, not capped, and can produce a large depth', () => {
  const wm = new WeatherModule();
  wm.temperatureC = -10;
  wm.precipitation = { rainFraction: 0, snowFraction: 1, intensity: 1 };
  wm.snowAccumulation = 0;
  wm.lastSnowUpdateGameTime = 0;

  const threeDaysMs = 3 * 24 * 3600 * 1000;
  wm._updateSnowAccumulation(threeDaysMs);

  // 1.2 cm/hour * 72 hours = 86.4cm, deliberately uncapped.
  assert.ok(Math.abs(wm.snowAccumulation - 86.4) < 1e-9, `expected ~86.4cm, got ${wm.snowAccumulation}`);
});

test('snow accumulation update is a no-op for a zero or backwards time delta', () => {
  const wm = new WeatherModule();
  wm.temperatureC = -5;
  wm.precipitation = { rainFraction: 0, snowFraction: 1, intensity: 1 };
  wm.snowAccumulation = 3;
  wm.lastSnowUpdateGameTime = 1000;

  wm._updateSnowAccumulation(1000); // zero elapsed
  assert.equal(wm.snowAccumulation, 3);

  wm._updateSnowAccumulation(500); // backwards
  assert.equal(wm.snowAccumulation, 3);
});

// Independent per-axis locking: four locks (temperature, cloud, wind,
// lightning), each set/released via its own message, none of which should
// step any other axis as a side effect. Exercised through the engine so
// the message-handling wiring is covered too, not just the setters.

test('locking temperature keeps it fixed across an engine-driven reroll', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'weather.setTemperature', temperatureC: -1 });

  const weather = engine.getModule('weather');
  assert.equal(weather.temperatureC, -1);
  assert.equal(weather.manualTemperatureLock, true);

  weather.weatherChangesAtGameTime = engine.getModule('time').gameTime - 1;
  engine.handleMessage({ type: 'time.jumpMs', ms: 1 });

  assert.equal(weather.temperatureC, -1, 'locked temperature should survive a reroll');
  assert.equal(weather.manualTemperatureLock, true);
});

test('releasing the temperature lock lets it roll again on the next cycle', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'weather.setTemperature', temperatureC: -40 }); // implausible for the region
  engine.handleMessage({ type: 'weather.releaseTemperatureLock' });

  const weather = engine.getModule('weather');
  assert.equal(weather.manualTemperatureLock, false);

  weather.weatherChangesAtGameTime = engine.getModule('time').gameTime - 1;
  engine.handleMessage({ type: 'time.jumpMs', ms: 1 });

  assert.notEqual(weather.temperatureC, -40, 'unlocked temperature should have rerolled away from the implausible manual value');
});

test('setCloudCover locks cloud cover and immediately refreshes the synthesized name', () => {
  const engine = buildEngine();
  const weather = engine.getModule('weather');
  engine.handleMessage({ type: 'weather.setTemperature', temperatureC: 10 });
  engine.handleMessage({ type: 'weather.setCloudCover', cloudPct: 90 });

  assert.ok(Math.abs(weather.cloudCover - 0.9) < 1e-9);
  assert.equal(weather.manualCloudLock, true);
  assert.ok(weather.precipitation.intensity > 0, 'high cloud cover should immediately produce nonzero precipitation intensity');
});

test('setWind stores a percentage clamped to [0,1] and derives the band label, ignoring non-numeric payloads', () => {
  const engine = buildEngine();
  const weather = engine.getModule('weather');

  engine.handleMessage({ type: 'weather.setWind', windPct: 'not-a-number' });
  assert.equal(weather.manualWindLock, false, 'a non-numeric payload is ignored');

  engine.handleMessage({ type: 'weather.setWind', windPct: 90 });
  assert.ok(Math.abs(weather.windPct - 0.9) < 1e-9);
  assert.equal(weather.windLevel, 'gale');
  assert.equal(weather.manualWindLock, true);

  engine.handleMessage({ type: 'weather.setWind', windPct: 150 });
  assert.equal(weather.windPct, 1, 'a value above 100 clamps to 1');
});

test('setLightning forces lightningActive and locks it until released', () => {
  const engine = buildEngine();
  const weather = engine.getModule('weather');

  engine.handleMessage({ type: 'weather.setLightning', active: true });
  assert.equal(weather.lightningActive, true);
  assert.equal(weather.lightningIntensity, 1);
  assert.equal(weather.manualLightningLock, true);

  engine.handleMessage({ type: 'weather.releaseLightningLock' });
  assert.equal(weather.manualLightningLock, false);
});

test('weather-lightningStruck fires only on the false-to-true edge, not every cycle it stays active', () => {
  const engine = buildEngine();
  let strikes = 0;
  engine.events.on('weather-lightningStruck', () => {
    strikes++;
  });

  engine.handleMessage({ type: 'weather.setLightning', active: true });
  assert.equal(strikes, 1);

  engine.handleMessage({ type: 'weather.setLightning', active: true });
  assert.equal(strikes, 1, 're-forcing the same active value should not count as a fresh strike');

  engine.handleMessage({ type: 'weather.setLightning', active: false });
  engine.handleMessage({ type: 'weather.setLightning', active: true });
  assert.equal(strikes, 2);
});

test('unlocked temperature stays within the sanity-clamped range and trends toward the seasonal target over many rolls', () => {
  const engine = buildEngine();
  const weather = engine.getModule('weather');
  const region = regions['temperate-inland'];
  const season = engine.getModule('season').season;
  const range = region.temperature.seasonal[season];
  const target = range.target;

  const samples = [];
  for (let i = 0; i < 200; i++) {
    weather.weatherChangesAtGameTime = engine.getModule('time').gameTime - 1;
    engine.handleMessage({ type: 'time.jumpMs', ms: 1 });
    samples.push(weather.temperatureC);
    assert.ok(
      weather.temperatureC >= range.min - 20 && weather.temperatureC <= range.max + 20,
      `rolled ${weather.temperatureC}, expected within sanity range [${range.min - 20}, ${range.max + 20}]`
    );
  }

  const average = samples.reduce((sum, v) => sum + v, 0) / samples.length;
  assert.ok(
    Math.abs(average - target) < range.max - range.min,
    `average temperature ${average} should trend near the seasonal target ${target}`
  );
});

// forecastPending (build-plan step 10): a boolean only, never the
// upcoming weather itself. Mechanism unchanged by the axis redesign --
// still paced by the region's minDurationHours/maxDurationHours cadence.

test('forecastPending is false right after mount, well before the first scheduled change', () => {
  const engine = buildEngine();
  const weather = engine.getModule('weather');
  assert.equal(weather.forecastPending(), false);
});

test('forecastPending becomes true once the scheduled change is inside the threshold', () => {
  const engine = buildEngine();
  const weather = engine.getModule('weather');
  const time = engine.getModule('time');

  weather.weatherChangesAtGameTime = time.gameTime + 30 * 60 * 1000;
  assert.equal(weather.forecastPending(), true);

  engine.handleMessage({ type: 'time.jumpMs', ms: 1 });
  assert.equal(weather.forecastPending(), true);
});

test('forecastPending is false again once the change threshold has passed (and the cycle already rerolled)', () => {
  const engine = buildEngine();
  const weather = engine.getModule('weather');
  const time = engine.getModule('time');

  weather.weatherChangesAtGameTime = time.gameTime - 1;
  engine.handleMessage({ type: 'time.jumpMs', ms: 1 });

  assert.equal(weather.forecastPending(), false);
});

test("forecastPending never appears alongside a raw schedule or a next-weather preview in serialize()", () => {
  const engine = buildEngine();
  const weather = engine.getModule('weather');
  const serialized = weather.serialize();
  assert.equal(typeof serialized.forecastPending, 'boolean');
  assert.equal('weatherChangesAtGameTime' in serialized, false);
  assert.equal('nextWeather' in serialized, false);
});

test('switching region resets all five manual locks', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'weather.setTemperature', temperatureC: -20 });
  engine.handleMessage({ type: 'weather.setCloudCover', cloudPct: 80 });
  engine.handleMessage({ type: 'weather.setWind', windPct: 90 });
  engine.handleMessage({ type: 'weather.setLightning', active: true });
  engine.handleMessage({ type: 'weather.lockPhenomenon' });

  const weather = engine.getModule('weather');
  assert.equal(weather.manualTemperatureLock, true);
  assert.equal(weather.manualCloudLock, true);
  assert.equal(weather.manualWindLock, true);
  assert.equal(weather.manualLightningLock, true);
  assert.equal(weather.manualPhenomenonLock, true);

  engine.handleMessage({ type: 'region.setRegion', regionId: 'coastal' });

  assert.equal(weather.manualTemperatureLock, false);
  assert.equal(weather.manualCloudLock, false);
  assert.equal(weather.manualWindLock, false);
  assert.equal(weather.manualLightningLock, false);
  assert.equal(weather.manualPhenomenonLock, false);
});

// TODO.md item 8: locking all four axis controls previously still let
// fog/sandstorm reroll and flip the displayed weather out from under a GM
// mid-scene, with no control to stop it. lockPhenomenon is the fifth lock
// that closes that gap by freezing whatever activePhenomenonId is current.

test('lockPhenomenon freezes the current phenomenon so it survives a cycle that would otherwise reroll it away', () => {
  const wm = new WeatherModule();
  const region = {
    phenomena: {
      seasonal: {
        Winter: [{ id: 'fog', label: 'Fog', icon: 'fog', chancePerCycle: 1 }]
      }
    }
  };
  wm.precipitation = { rainFraction: 0, snowFraction: 0, intensity: 0 };
  wm.windLevel = 'calm';

  wm._rollPhenomena(region, 'Winter');
  assert.equal(wm.activePhenomenonId, 'fog');

  wm.lockPhenomenon();
  region.phenomena.seasonal.Winter = [];
  wm._rollPhenomena(region, 'Winter');
  assert.equal(wm.activePhenomenonId, 'fog', 'locked phenomenon should not be cleared even though it is no longer in the list');

  wm.releasePhenomenonLock();
  wm._rollPhenomena(region, 'Winter');
  assert.equal(wm.activePhenomenonId, null, 'once released, the next cycle rolls normally again');
});

test('lockPhenomenon can also freeze "no phenomenon active" in place', () => {
  const wm = new WeatherModule();
  const region = {
    phenomena: {
      seasonal: {
        Winter: [{ id: 'fog', label: 'Fog', icon: 'fog', chancePerCycle: 1 }]
      }
    }
  };
  wm.precipitation = { rainFraction: 0, snowFraction: 0, intensity: 0 };
  wm.windLevel = 'calm';
  wm.activePhenomenonId = null;

  wm.lockPhenomenon();
  wm._rollPhenomena(region, 'Winter');
  assert.equal(wm.activePhenomenonId, null, 'locking "none" should prevent fog from rolling in even at chancePerCycle 1');
});

test('the weather.lockPhenomenon/releasePhenomenonLock messages round-trip through the engine', () => {
  const engine = buildEngine();
  const weather = engine.getModule('weather');

  engine.handleMessage({ type: 'weather.lockPhenomenon' });
  assert.equal(weather.manualPhenomenonLock, true);

  engine.handleMessage({ type: 'weather.releasePhenomenonLock' });
  assert.equal(weather.manualPhenomenonLock, false);
});

// Broadcast axes ease between checkins instead of snapping
// (`todos/done-2026-08-17-gradual-weather-transitions.md`): ground truth
// (wm.temperatureC etc.) still jumps atomically when a cycle rolls, but
// serialize() exposes a value eased toward it, quantized to 15-in-game-
// minute steps of the ramp's span, landing on target exactly at `end`.

test('_easedAxisValue holds, steps every 15 in-game minutes, and lands exactly on target at the ramp\'s end', () => {
  const wm = new WeatherModule();
  wm._axisTransitions.temperatureC = { from: 15, to: 25, start: 0, end: 4 * 3600 * 1000 };

  assert.equal(wm._easedAxisValue('temperatureC', 0), 15, 'no time elapsed yet');
  assert.equal(wm._easedAxisValue('temperatureC', 10 * 60 * 1000), 15, 'under one 15-minute step, still holding');
  assert.ok(
    Math.abs(wm._easedAxisValue('temperatureC', 20 * 60 * 1000) - 15.625) < 1e-9,
    'one 15-minute step elapsed (quantized from 20 down to 15) out of the 240-minute span'
  );
  assert.equal(wm._easedAxisValue('temperatureC', 4 * 3600 * 1000), 25, 'exactly at end, lands on target');
  assert.equal(wm._easedAxisValue('temperatureC', 5 * 3600 * 1000), 25, 'past end, clamped to target');
});

test('_easedAxisValue falls back to the raw ground-truth value when no transition has been recorded yet', () => {
  const wm = new WeatherModule();
  wm.temperatureC = 7;
  assert.equal(wm._easedAxisValue('temperatureC', 12345), 7);
});

test('a cadence reroll eases the displayed temperature from its old value toward the new one, not snapping', () => {
  const engine = buildEngine();
  const weather = engine.getModule('weather');
  const before = weather.serialize().temperatureC;

  weather.weatherChangesAtGameTime = engine.getModule('time').gameTime - 1;
  engine.handleMessage({ type: 'time.jumpMs', ms: 1 });

  const displayedRightAfterRoll = weather.serialize().temperatureC;
  assert.ok(
    Math.abs(displayedRightAfterRoll - before) < 1e-9,
    'displayed value should not have jumped yet -- no in-game time has passed since the roll'
  );
  assert.notEqual(
    weather.temperatureC,
    displayedRightAfterRoll,
    'ground truth should already hold the rolled value, ahead of the still-easing display value'
  );
});

test('a manual override reads back immediately in serialize(), with no easing lag', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'weather.setTemperature', temperatureC: -3 });

  const weather = engine.getModule('weather');
  assert.ok(Math.abs(weather.serialize().temperatureC - -3) < 1e-9);
});

test('switching region does not leave a stale ramp -- serialize() matches ground truth immediately', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'region.setRegion', regionId: 'coastal' });

  const weather = engine.getModule('weather');
  const serialized = weather.serialize();
  assert.ok(Math.abs(serialized.temperatureC - weather.temperatureC) < 1e-9);
  assert.ok(Math.abs(serialized.cloudCover - weather.cloudCover) < 1e-9);
  assert.ok(Math.abs(serialized.windPct - weather.windPct) < 1e-9);
});

test('editing the active region\'s data (region.saveRegion, identityChanged:false) leaves locks and current axis values untouched -- contrasted with the reset above', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'weather.setTemperature', temperatureC: -20 });
  engine.handleMessage({ type: 'weather.setWind', windPct: 90 });

  const weather = engine.getModule('weather');
  const region = engine.getModule('region');
  const before = { temperatureC: weather.temperatureC, windPct: weather.windPct };

  // A same-region save (a tweak to some other field, e.g. its name) should
  // NOT be treated like a region switch.
  engine.handleMessage({
    type: 'region.saveRegion',
    regionId: region.regionId,
    region: Object.assign({}, region.region(), { name: 'Retuned Interior' })
  });

  assert.equal(weather.manualTemperatureLock, true, 'a data-only edit must not clear locks');
  assert.equal(weather.manualWindLock, true);
  assert.equal(weather.temperatureC, before.temperatureC, 'locked temperature must survive a data-only edit');
  assert.equal(weather.windPct, before.windPct, 'locked wind must survive a data-only edit');
});
