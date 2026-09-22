const test = require('node:test');
const assert = require('node:assert/strict');
const { GameEngine } = require('../engine/gameEngine');
const { ClockModule } = require('../modules/time');
const { SeasonModule } = require('../modules/season');
const { RegionModule } = require('../modules/region');
const { WeatherModule, CYCLE_KEY } = require('../modules/weather');
const P = require('../modules/weather/policy');
const { regions } = require('../content/regions');
const { tempDocumentDirs } = require('./helpers/documents');

function buildEngine() {
  const engine = new GameEngine({ documentDirs: tempDocumentDirs() });
  engine.registerModule(new ClockModule());
  engine.registerModule(new SeasonModule());
  engine.registerModule(new RegionModule());
  engine.registerModule(new WeatherModule());
  return engine;
}

// What the clients read, and what the save file holds.
function w(engine, key) {
  return engine.world.get(`environment.weather.${key}`);
}

// The simulation's own value, before the display easing is applied.
function truth(engine, key) {
  return engine.world.get(`environment.weather.truth.${key}`);
}

// Drives one cadence cycle: backdate the scheduler's deadline and tick, the
// same route the running server takes. Nothing here reaches into the
// module -- the deadline is ordinary world state at schedule.weather.cycle.
function forceCycle(engine) {
  engine.world.set('engine', `schedule.${CYCLE_KEY}`, engine.gameTime - 1);
  engine.tick();
}

// A random source that always returns the same value, for the policy
// functions that take one. 0 always passes a `random() < chance` gate;
// 0.99 fails every chance below it.
const always = () => 0;
const never = () => 0.99;

// ---------------------------------------------------------------------------
// Policy. These are pure functions of their arguments (modules/weather/
// policy.js), so they need no engine, no ctx and no module instance -- which
// is the point of having split them out of the module at all.
// ---------------------------------------------------------------------------

test('synthesis: cloud tiers when there is no precipitation', () => {
  const region = regions['temperate-inland'];
  const base = {
    precipitation: { rainFraction: 0, snowFraction: 0, intensity: 0 },
    windPct: 0.1,
    lightningActive: false
  };

  assert.equal(P.synthesizeWeather(region, null, { ...base, cloudCover: 0.05 }).id, 'clear');
  assert.equal(P.synthesizeWeather(region, null, { ...base, cloudCover: 0.3 }).id, 'partly-cloudy');
  assert.equal(P.synthesizeWeather(region, null, { ...base, cloudCover: 0.8 }).id, 'overcast');
});

test("precipitation intensity is exactly zero below the region's cloud threshold", () => {
  const region = regions['temperate-inland'];
  const seasonal = P.precipitationSeasonal(region, 'Winter');
  const precipitation = P.derivePrecipitation(seasonal.cloudThreshold - 0.05, 10, seasonal);
  assert.equal(precipitation.intensity, 0);
});

test('precipitation propensity is set directly per season, independent of the other seasons', () => {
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
  // Cloud cover well above threshold, so intensity is driven purely by
  // propensity.
  const summer = P.derivePrecipitation(0.9, 10, P.precipitationSeasonal(region, 'Summer')).intensity;
  const winter = P.derivePrecipitation(0.9, 10, P.precipitationSeasonal(region, 'Winter')).intensity;

  assert.ok(winter > summer, "Winter's propensity (2) should rain harder than Summer's (0.5) at the same cloud cover");
});

test("wind's seasonal target is set explicitly, not derived as the midpoint of min/max", () => {
  const region = {
    wind: {
      seasonal: {
        // A deliberately skewed target -- nowhere near the (min+max)/2
        // midpoint of 0.6 -- to prove it's read directly, not computed.
        Winter: { min: 0.4, max: 0.8, target: 0.45 }
      }
    }
  };
  assert.equal(P.seasonWindTarget(region, 'Winter'), 0.45);
});

test("cloud's seasonal target is set explicitly, not derived as the midpoint of min/max", () => {
  const region = { cloud: { seasonal: { Winter: { min: 0.2, max: 0.9, target: 0.3 } } } };
  assert.equal(P.seasonCloudTarget(region, 'Winter'), 0.3);
});

test('rainFraction and snowFraction always sum to 1', () => {
  const seasonal = P.precipitationSeasonal(regions['temperate-inland'], 'Winter');
  [-20, -1, 0, 1.5, 3, 10, 30].forEach((t) => {
    const p = P.derivePrecipitation(0.9, t, seasonal);
    assert.ok(Math.abs(p.rainFraction + p.snowFraction - 1) < 1e-9);
  });
});

test('synthesis: rain vs snow vs mixed depends on temperature, with a real blend band', () => {
  const region = regions['temperate-inland'];
  const seasonal = P.precipitationSeasonal(region, 'Winter');
  // Cloud cover well above the region's precipitation.cloudThreshold.
  const at = (temperatureC) =>
    P.synthesizeWeather(region, null, {
      precipitation: P.derivePrecipitation(0.9, temperatureC, seasonal),
      windPct: 0.1,
      cloudCover: 0.9,
      lightningActive: false
    }).id;

  assert.equal(at(10), 'rain', 'well above FREEZE_HIGH_C (3)');
  assert.equal(at(-10), 'snow', 'well below FREEZE_LOW_C (0)');
  assert.equal(at(1.5), 'mixed', 'exactly between FREEZE_LOW_C and FREEZE_HIGH_C');
});

test('synthesis: storm needs rain + strong-or-gale wind + active lightning; wind or lightning alone just makes windy rain', () => {
  const region = regions['temperate-inland'];
  const precipitation = P.derivePrecipitation(0.9, 10, P.precipitationSeasonal(region, 'Winter'));
  const at = (windPct, lightningActive) =>
    P.synthesizeWeather(region, null, { precipitation, windPct, cloudCover: 0.9, lightningActive }).id;

  assert.equal(at(0.9, false), 'rain', 'windy rain without lightning stays rain');
  assert.equal(at(0.9, true), 'storm');
  assert.equal(at(0.3, true), 'rain', 'lightning alone without strong wind stays rain');
});

test('synthesis: blizzard needs snow + strong-or-gale wind', () => {
  const region = regions['northern'];
  const precipitation = P.derivePrecipitation(0.9, -10, P.precipitationSeasonal(region, 'Winter'));
  const at = (windPct) =>
    P.synthesizeWeather(region, null, { precipitation, windPct, cloudCover: 0.9, lightningActive: false }).id;

  assert.equal(at(0.1), 'snow');
  assert.equal(at(0.6), 'blizzard');
});

test('synthesis: an active phenomenon takes priority over the precipitation/cloud synthesis', () => {
  const region = regions['coastal'];
  const fog = region.phenomena.seasonal.Winter.find((p) => p.id === 'fog');
  const result = P.synthesizeWeather(region, fog, {
    precipitation: P.derivePrecipitation(0.9, 10, P.precipitationSeasonal(region, 'Winter')),
    windPct: 0.9,
    cloudCover: 0.9,
    lightningActive: true
  });

  assert.equal(result.id, 'fog');
  assert.equal(result.label, fog.label);
});

// Phenomena rolling: independent per-cycle chance, gated so a phenomenon
// can never silently win over a genuine storm/blizzard. Phenomena are a
// per-season list -- a phenomenon absent from a season's list can't roll.

test("a phenomenon with no requires rolls purely on that season's chancePerCycle", () => {
  const region = {
    phenomena: {
      seasonal: {
        Winter: [{ id: 'fog', label: 'Fog', icon: 'fog', chancePerCycle: 1 }],
        Summer: []
      }
    }
  };
  const calm = { windPct: 0.1, precipitationIntensity: 0 };

  assert.equal(P.rollPhenomenonId(region, 'Winter', calm, always), 'fog');
  assert.equal(
    P.rollPhenomenonId(region, 'Summer', calm, always),
    null,
    "fog isn't in Summer's list, so it can't roll even with the same weather"
  );
});

test('sandstorm requires gale wind and low precipitation intensity', () => {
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

  assert.equal(
    P.rollPhenomenonId(region, 'Summer', { windPct: 0.3, precipitationIntensity: 0 }, always),
    null,
    'sandstorm needs gale, not just breezy'
  );
  assert.equal(P.rollPhenomenonId(region, 'Summer', { windPct: 0.9, precipitationIntensity: 0 }, always), 'sandstorm');
  assert.equal(
    P.rollPhenomenonId(region, 'Summer', { windPct: 0.9, precipitationIntensity: 0.5 }, always),
    null,
    'sandstorm is gated off during heavy precipitation'
  );
});

// Locking freezes whatever phenomenon is currently active, including
// "none" -- there is no axis value to pin the way there is for the other
// four locks, so the rule is expressed as "keep the current id."

test('a locked phenomenon survives a cycle that would otherwise roll it away', () => {
  const region = { phenomena: { seasonal: { Winter: [] } } };
  const calm = { windPct: 0.1, precipitationIntensity: 0 };

  assert.equal(P.nextPhenomenonId('fog', true, region, 'Winter', calm, always), 'fog');
  assert.equal(P.nextPhenomenonId('fog', false, region, 'Winter', calm, always), null, 'unlocked, it rolls normally again');
});

test('locking "no phenomenon active" keeps it that way even at chancePerCycle 1', () => {
  const region = { phenomena: { seasonal: { Winter: [{ id: 'fog', label: 'Fog', icon: 'fog', chancePerCycle: 1 }] } } };
  const calm = { windPct: 0.1, precipitationIntensity: 0 };

  assert.equal(P.nextPhenomenonId(null, true, region, 'Winter', calm, always), null);
  assert.equal(P.nextPhenomenonId(null, false, region, 'Winter', calm, always), 'fog');
});

test('a phenomenon whose chance does not come up simply does not roll', () => {
  const region = { phenomena: { seasonal: { Winter: [{ id: 'fog', chancePerCycle: 0.5 }] } } };
  assert.equal(P.rollPhenomenonId(region, 'Winter', { windPct: 0.1, precipitationIntensity: 0 }, never), null);
});

// Snow accumulation: driven by the continuous snowFraction*intensity
// product instead of a discrete state-id lookup. Builds while cold, melts
// above freezing, and per the GM's "simulate exactly" choice, a multi-day
// jump is NOT capped or clamped to some maximum depth.

test('snow accumulation builds at the expected rate for full snow fraction and intensity', () => {
  const depth = P.stepSnowAccumulation(
    0,
    { temperatureC: -5, precipitation: { rainFraction: 0, snowFraction: 1, intensity: 1 } },
    10
  );
  // 1.2 cm/hour at full intensity -> 10 hours -> 12cm
  assert.ok(Math.abs(depth - 12) < 1e-9, `expected ~12cm, got ${depth}`);
});

test('snow accumulation scales down with partial snow fraction and intensity', () => {
  const depth = P.stepSnowAccumulation(
    0,
    { temperatureC: -8, precipitation: { rainFraction: 0, snowFraction: 0.5, intensity: 0.5 } },
    5
  );
  // 1.2 * 0.5 * 0.5 = 0.3 cm/hour -> 5 hours -> 1.5cm
  assert.ok(Math.abs(depth - 1.5) < 1e-9, `expected ~1.5cm, got ${depth}`);
});

test('snow accumulation melts once the temperature is above freezing', () => {
  const depth = P.stepSnowAccumulation(
    10,
    { temperatureC: 4, precipitation: { rainFraction: 1, snowFraction: 0, intensity: 1 } },
    2
  );
  // melt rate is 0.25 cm/hour/degree -> 4 degrees * 2 hours * 0.25 = 2cm melted
  assert.ok(Math.abs(depth - 8) < 1e-9, `expected ~8cm, got ${depth}`);
});

test('snow accumulation floors at zero rather than going negative', () => {
  // A huge melt window that would otherwise drive it deep negative.
  const depth = P.stepSnowAccumulation(
    1,
    { temperatureC: 15, precipitation: { rainFraction: 0, snowFraction: 0, intensity: 0 } },
    100
  );
  assert.equal(depth, 0);
});

test('a multi-day cold-snap jump is simulated exactly, not capped, and can produce a large depth', () => {
  const depth = P.stepSnowAccumulation(
    0,
    { temperatureC: -10, precipitation: { rainFraction: 0, snowFraction: 1, intensity: 1 } },
    72
  );
  // 1.2 cm/hour * 72 hours = 86.4cm, deliberately uncapped.
  assert.ok(Math.abs(depth - 86.4) < 1e-9, `expected ~86.4cm, got ${depth}`);
});

test('snow accumulation update is a no-op for a zero or backwards time delta', () => {
  const conditions = { temperatureC: -5, precipitation: { rainFraction: 0, snowFraction: 1, intensity: 1 } };
  assert.equal(P.stepSnowAccumulation(3, conditions, 0), 3);
  assert.equal(P.stepSnowAccumulation(3, conditions, -0.5), 3);
});

// ---------------------------------------------------------------------------
// The module. Everything below goes through the engine and reads world
// state, because that is what the clients and the save file see.
// ---------------------------------------------------------------------------

test('a snow-accumulation step lands in world state when the clock moves', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'weather.setTemperature', temperatureC: -5 });
  engine.handleMessage({ type: 'weather.setCloudCover', cloudPct: 100 });
  const before = w(engine, 'snowAccumulation');

  engine.handleMessage({ type: 'time.jumpMs', ms: 10 * 3600 * 1000 });

  assert.ok(w(engine, 'snowAccumulation') > before, 'ten cold, fully clouded hours should have built some snow');
});

// Independent per-axis locking: four locks (temperature, cloud, wind,
// lightning), each set/released via its own message, none of which should
// step any other axis as a side effect. Exercised through the engine so
// the message-handling wiring is covered too, not just the setters.

test('locking temperature keeps it fixed across an engine-driven reroll', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'weather.setTemperature', temperatureC: -1 });

  assert.equal(w(engine, 'temperatureC'), -1);
  assert.equal(w(engine, 'manualTemperatureLock'), true);

  forceCycle(engine);

  assert.equal(truth(engine, 'temperatureC'), -1, 'locked temperature should survive a reroll');
  assert.equal(w(engine, 'manualTemperatureLock'), true);
});

test('releasing the temperature lock lets it roll again on the next cycle', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'weather.setTemperature', temperatureC: -40 }); // implausible for the region
  engine.handleMessage({ type: 'weather.releaseTemperatureLock' });

  assert.equal(w(engine, 'manualTemperatureLock'), false);

  forceCycle(engine);

  assert.notEqual(
    truth(engine, 'temperatureC'),
    -40,
    'unlocked temperature should have rerolled away from the implausible manual value'
  );
});

test('setCloudCover locks cloud cover and immediately refreshes the synthesized name', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'weather.setTemperature', temperatureC: 10 });
  engine.handleMessage({ type: 'weather.setCloudCover', cloudPct: 90 });

  assert.ok(Math.abs(w(engine, 'cloudCover') - 0.9) < 1e-9);
  assert.equal(w(engine, 'manualCloudLock'), true);
  assert.ok(
    w(engine, 'precipitation').intensity > 0,
    'high cloud cover should immediately produce nonzero precipitation intensity'
  );
});

test('setWind stores a percentage clamped to [0,1] and derives the band label, ignoring non-numeric payloads', () => {
  const engine = buildEngine();

  engine.handleMessage({ type: 'weather.setWind', windPct: 'not-a-number' });
  assert.equal(w(engine, 'manualWindLock'), false, 'a non-numeric payload is ignored');

  engine.handleMessage({ type: 'weather.setWind', windPct: 90 });
  assert.ok(Math.abs(w(engine, 'windPct') - 0.9) < 1e-9);
  assert.equal(w(engine, 'windLevel'), 'gale');
  assert.equal(w(engine, 'manualWindLock'), true);

  engine.handleMessage({ type: 'weather.setWind', windPct: 150 });
  assert.equal(w(engine, 'windPct'), 1, 'a value above 100 clamps to 1');
});

test('setLightning forces lightningActive and locks it until released', () => {
  const engine = buildEngine();

  engine.handleMessage({ type: 'weather.setLightning', active: true });
  assert.equal(w(engine, 'lightningActive'), true);
  assert.equal(w(engine, 'lightningIntensity'), 1);
  assert.equal(w(engine, 'manualLightningLock'), true);

  engine.handleMessage({ type: 'weather.releaseLightningLock' });
  assert.equal(w(engine, 'manualLightningLock'), false);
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
  const region = regions['temperate-inland'];
  const season = engine.world.get('environment.season.season');
  const range = region.temperature.seasonal[season];

  const samples = [];
  for (let i = 0; i < 200; i++) {
    forceCycle(engine);
    const value = truth(engine, 'temperatureC');
    samples.push(value);
    assert.ok(
      value >= range.min - 20 && value <= range.max + 20,
      `rolled ${value}, expected within sanity range [${range.min - 20}, ${range.max + 20}]`
    );
  }

  const average = samples.reduce((sum, v) => sum + v, 0) / samples.length;
  assert.ok(
    Math.abs(average - range.target) < range.max - range.min,
    `average temperature ${average} should trend near the seasonal target ${range.target}`
  );
});

// forecastPending: a boolean only, never the upcoming weather itself, and
// never the raw deadline. Still paced by the region's
// minDurationHours/maxDurationHours cadence -- which now lives in the
// engine's scheduler rather than in this module.

test('forecastPending is false right after mount, well before the first scheduled change', () => {
  const engine = buildEngine();
  assert.equal(w(engine, 'forecastPending'), false);
});

test('forecastPending becomes true once the scheduled change is inside the threshold', () => {
  const engine = buildEngine();

  engine.world.set('engine', `schedule.${CYCLE_KEY}`, engine.gameTime + 30 * 60 * 1000);
  engine.handleMessage({ type: 'time.jumpMs', ms: 1 });

  assert.equal(w(engine, 'forecastPending'), true);
});

test('forecastPending is false again once the change threshold has passed and the cycle has rerolled', () => {
  const engine = buildEngine();

  forceCycle(engine);

  assert.equal(w(engine, 'forecastPending'), false);
});

test('the broadcast carries forecastPending but never a raw schedule or a next-weather preview', () => {
  const engine = buildEngine();
  const weather = engine.serialize().world.environment.weather;

  assert.equal(typeof weather.forecastPending, 'boolean');
  assert.equal('weatherChangesAtGameTime' in weather, false);
  assert.equal('nextWeather' in weather, false);
});

test('the cadence deadline is ordinary world state, so it survives a restart', () => {
  const engine = buildEngine();
  const due = engine.world.get(`schedule.${CYCLE_KEY}`);
  assert.ok(Number.isFinite(due) && due > engine.gameTime);

  const restarted = new GameEngine({ documentDirs: tempDocumentDirs() });
  restarted.loadSnapshot(engine.serialize());
  restarted.registerModule(new ClockModule());
  restarted.registerModule(new SeasonModule());
  restarted.registerModule(new RegionModule());
  restarted.registerModule(new WeatherModule());

  assert.equal(
    restarted.world.get(`schedule.${CYCLE_KEY}`),
    due,
    'the scheduler should adopt the saved deadline rather than rolling a fresh one'
  );
});

// The cadence bounds are per region *and* per season, but Scheduler#in
// stores them at registration time -- so registering once in init() froze
// the cycle at whatever region and season the engine booted with, and a
// region capped at 14 hours went on producing 18-hour gaps. The weather
// module re-registers the key whenever either changes.

const HOURS = 3600 * 1000;
const EPSILON_HOURS = 1e-6;

function pendingGapHours(engine) {
  return (engine.world.get(`schedule.${CYCLE_KEY}`) - engine.gameTime) / HOURS;
}

function editedRegion(id, edit) {
  const region = JSON.parse(JSON.stringify(regions[id]));
  edit(region);
  return region;
}

test('switching region rerolls a pending deadline the new cadence could not have produced', () => {
  const engine = buildEngine(); // temperate-inland, 3-18h
  // Plausible for the region the engine booted with, impossible under
  // tropical-basin's 14-hour cap.
  engine.world.set('engine', `schedule.${CYCLE_KEY}`, engine.gameTime + 17 * HOURS);

  engine.handleMessage({ type: 'region.setRegion', regionId: 'tropical-basin' });

  const gap = pendingGapHours(engine);
  assert.ok(gap <= 14 + EPSILON_HOURS, `pending deadline ${gap}h is beyond tropical-basin's 14-hour maximum`);
});

test('every cycle after a region switch is paced by the new region, not the boot-time one', () => {
  const engine = buildEngine();

  engine.handleMessage({ type: 'region.setRegion', regionId: 'tropical-basin' });

  for (let i = 0; i < 40; i += 1) {
    forceCycle(engine);
    const gap = pendingGapHours(engine);
    assert.ok(
      gap >= 3 - EPSILON_HOURS && gap <= 14 + EPSILON_HOURS,
      `cycle ${i} scheduled ${gap}h out, outside tropical-basin's 3-14h`
    );
  }
});

test("crossing a season boundary picks up that season's cadence within the same region", () => {
  const engine = buildEngine();
  const region = editedRegion('temperate-inland', (r) => {
    r.cadence.seasonal.Summer = { minDurationHours: 3, maxDurationHours: 4 };
    r.cadence.seasonal.Autumn = { minDurationHours: 30, maxDurationHours: 31 };
  });
  engine.handleMessage({ type: 'region.saveRegion', regionId: 'temperate-inland', region });

  engine.handleMessage({ type: 'time.setGameTime', gameTime: Date.UTC(2026, 6, 1, 12) }); // Summer
  forceCycle(engine);
  const summerGap = pendingGapHours(engine);
  assert.ok(summerGap >= 3 - EPSILON_HOURS && summerGap <= 4 + EPSILON_HOURS, `Summer cycle ${summerGap}h outside 3-4h`);

  engine.handleMessage({ type: 'time.setGameTime', gameTime: Date.UTC(2026, 9, 1, 12) }); // Autumn
  forceCycle(engine);
  const autumnGap = pendingGapHours(engine);
  assert.ok(
    autumnGap >= 30 - EPSILON_HOURS && autumnGap <= 31 + EPSILON_HOURS,
    `Autumn cycle ${autumnGap}h outside 30-31h`
  );
});

test("editing the active region's cadence takes effect without a region switch", () => {
  const engine = buildEngine();
  const region = editedRegion('temperate-inland', (r) => {
    for (const season of ['Winter', 'Spring', 'Summer', 'Autumn']) {
      r.cadence.seasonal[season] = { minDurationHours: 1, maxDurationHours: 2 };
    }
  });

  engine.handleMessage({ type: 'region.saveRegion', regionId: 'temperate-inland', region });

  forceCycle(engine);
  const gap = pendingGapHours(engine);
  assert.ok(gap >= 1 - EPSILON_HOURS && gap <= 2 + EPSILON_HOURS, `cycle scheduled ${gap}h out, outside the edited 1-2h`);
});

test('switching region resets all five manual locks', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'weather.setTemperature', temperatureC: -20 });
  engine.handleMessage({ type: 'weather.setCloudCover', cloudPct: 80 });
  engine.handleMessage({ type: 'weather.setWind', windPct: 90 });
  engine.handleMessage({ type: 'weather.setLightning', active: true });
  engine.handleMessage({ type: 'weather.lockPhenomenon' });

  const locks = ['manualTemperatureLock', 'manualCloudLock', 'manualWindLock', 'manualLightningLock', 'manualPhenomenonLock'];
  locks.forEach((lock) => assert.equal(w(engine, lock), true, `${lock} should be set`));

  engine.handleMessage({ type: 'region.setRegion', regionId: 'coastal' });

  locks.forEach((lock) => assert.equal(w(engine, lock), false, `${lock} should have been cleared`));
});

test('the weather.lockPhenomenon/releasePhenomenonLock messages round-trip through the engine', () => {
  const engine = buildEngine();

  engine.handleMessage({ type: 'weather.lockPhenomenon' });
  assert.equal(w(engine, 'manualPhenomenonLock'), true);

  engine.handleMessage({ type: 'weather.releasePhenomenonLock' });
  assert.equal(w(engine, 'manualPhenomenonLock'), false);
});

// Broadcast axes ease between checkins instead of snapping. Ground truth
// (environment.weather.truth.*) still jumps atomically when a cycle rolls;
// the published value (environment.weather.*) is eased toward it, quantized
// to 15-in-game-minute steps of the ramp's span, landing on target exactly
// at the ramp's end.

test("the eased value holds, steps every 15 in-game minutes, and lands exactly on target at the ramp's end", () => {
  const engine = buildEngine();
  const weather = engine.getModule('weather');
  const ctx = { world: engine.world.forModule('weather') };
  weather._axisTransitions.temperatureC = { from: 15, to: 25, start: 0, end: 4 * 3600 * 1000 };

  const at = (gameTime) => weather._easedAxisValue(ctx, 'temperatureC', gameTime);

  assert.equal(at(0), 15, 'no time elapsed yet');
  assert.equal(at(10 * 60 * 1000), 15, 'under one 15-minute step, still holding');
  assert.ok(
    Math.abs(at(20 * 60 * 1000) - 15.625) < 1e-9,
    'one 15-minute step elapsed (quantized from 20 down to 15) out of the 240-minute span'
  );
  assert.equal(at(4 * 3600 * 1000), 25, 'exactly at end, lands on target');
  assert.equal(at(5 * 3600 * 1000), 25, 'past end, clamped to target');
});

test('the eased value falls back to ground truth when no ramp has been recorded yet', () => {
  const engine = buildEngine();
  const weather = engine.getModule('weather');
  const ctx = { world: engine.world.forModule('weather') };
  weather._axisTransitions.temperatureC = null;
  engine.world.set('weather', 'environment.weather.truth.temperatureC', 7);

  assert.equal(weather._easedAxisValue(ctx, 'temperatureC', 12345), 7);
});

test('a cadence reroll eases the published temperature from its old value toward the new one, not snapping', () => {
  const engine = buildEngine();
  const before = w(engine, 'temperatureC');

  forceCycle(engine);

  assert.ok(
    Math.abs(w(engine, 'temperatureC') - before) < 1e-9,
    'published value should not have jumped yet -- no in-game time has passed since the roll'
  );
  assert.notEqual(
    truth(engine, 'temperatureC'),
    w(engine, 'temperatureC'),
    'ground truth should already hold the rolled value, ahead of the still-easing published one'
  );
});

test('a manual override reads back immediately, with no easing lag', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'weather.setTemperature', temperatureC: -3 });

  assert.ok(Math.abs(w(engine, 'temperatureC') - -3) < 1e-9);
});

test('switching region does not leave a stale ramp -- the published values match ground truth immediately', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'region.setRegion', regionId: 'coastal' });

  ['temperatureC', 'cloudCover', 'windPct'].forEach((key) => {
    assert.ok(Math.abs(w(engine, key) - truth(engine, key)) < 1e-9, `${key} should not be mid-ramp after a switch`);
  });
});

test("editing the active region's data (region.saveRegion, identityChanged:false) leaves locks and current axis values untouched -- contrasted with the reset above", () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'weather.setTemperature', temperatureC: -20 });
  engine.handleMessage({ type: 'weather.setWind', windPct: 90 });

  const region = engine.getModule('region');
  const regionId = engine.world.get('environment.region.regionId');
  const before = { temperatureC: truth(engine, 'temperatureC'), windPct: truth(engine, 'windPct') };

  // A same-region save (a tweak to some other field, e.g. its name) should
  // NOT be treated like a region switch.
  engine.handleMessage({
    type: 'region.saveRegion',
    regionId,
    region: Object.assign({}, engine.documents.get('region', regionId), { name: 'Retuned Interior' })
  });

  assert.equal(w(engine, 'manualTemperatureLock'), true, 'a data-only edit must not clear locks');
  assert.equal(w(engine, 'manualWindLock'), true);
  assert.equal(truth(engine, 'temperatureC'), before.temperatureC, 'locked temperature must survive a data-only edit');
  assert.equal(truth(engine, 'windPct'), before.windPct, 'locked wind must survive a data-only edit');
});
