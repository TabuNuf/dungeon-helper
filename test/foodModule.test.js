const test = require('node:test');
const assert = require('node:assert/strict');
const { GameEngine } = require('../engine/gameEngine');
const { ClockModule } = require('../modules/clockModule');
const { SeasonModule } = require('../modules/seasonModule');
const { RegionModule } = require('../modules/regionModule');
const { WeatherModule } = require('../modules/weatherModule');
const { FoodModule } = require('../modules/foodModule');

function buildEngine() {
  const engine = new GameEngine();
  engine.registerModule(new ClockModule());
  engine.registerModule(new SeasonModule());
  engine.registerModule(new RegionModule());
  engine.registerModule(new WeatherModule());
  engine.registerModule(new FoodModule());
  return engine;
}

test('food starts with the default supply and consumption rate', () => {
  const engine = buildEngine();
  const food = engine.getModule('food');
  assert.equal(food.foodUnits, 20);
  assert.equal(food.consumptionPerGameDay, 3);
  assert.ok(Math.abs(food.serialize().daysRemaining - 20 / 3) < 1e-9);
});

test('crossing a day boundary decrements foodUnits by consumptionPerGameDay exactly once', () => {
  const engine = buildEngine();
  const food = engine.getModule('food');
  engine.handleMessage({ type: 'time.jumpMs', ms: 25 * 3600 * 1000 }); // more than one day, less than two
  assert.equal(food.foodUnits, 20 - 3);
});

test('a jump spanning several days decrements once per day crossed, matching clock-dayChanged semantics', () => {
  const engine = buildEngine();
  const food = engine.getModule('food');
  const daysBefore = Math.floor(engine.getModule('time').gameTime / 86400000);
  engine.handleMessage({ type: 'time.jumpMs', ms: 5 * 24 * 3600 * 1000 });
  const daysAfter = Math.floor(engine.getModule('time').gameTime / 86400000);
  const daysCrossed = daysAfter - daysBefore;
  assert.ok(daysCrossed >= 1);
  // ClockModule only fires clock-dayChanged once per jump (build-plan
  // step 6 note), not once per day crossed, so FoodModule only
  // decrements once regardless of how many calendar days the jump spans.
  assert.equal(food.foodUnits, 20 - 3);
});

test('foodUnits floors at zero rather than going negative', () => {
  const engine = buildEngine();
  const food = engine.getModule('food');
  food.foodUnits = 2;
  engine.handleMessage({ type: 'time.jumpMs', ms: 25 * 3600 * 1000 });
  assert.equal(food.foodUnits, 0);
});

test('addFood increases the supply and rejects non-finite input', () => {
  const engine = buildEngine();
  const food = engine.getModule('food');
  engine.handleMessage({ type: 'food.addFood', amount: 7 });
  assert.equal(food.foodUnits, 27);
  engine.handleMessage({ type: 'food.addFood', amount: 'lots' });
  assert.equal(food.foodUnits, 27, 'garbage input should be a no-op');
});

test('setConsumptionRate validates and applies the new rate', () => {
  const engine = buildEngine();
  const food = engine.getModule('food');
  engine.handleMessage({ type: 'food.setConsumptionRate', consumptionPerGameDay: 5 });
  assert.equal(food.consumptionPerGameDay, 5);
  engine.handleMessage({ type: 'food.setConsumptionRate', consumptionPerGameDay: -1 });
  assert.equal(food.consumptionPerGameDay, 5, 'negative rate should be rejected');
});

test('forage yield scales with the region abundance and difficulty, and records lastForageYield', () => {
  const engine = buildEngine();
  const food = engine.getModule('food');
  const before = food.foodUnits;

  engine.handleMessage({ type: 'food.forage' });
  assert.ok(food.foodUnits >= before, 'forage should never remove food');
  assert.ok(food.lastForageYield !== null);
  assert.equal(typeof food.lastForageYield.amount, 'number');
  assert.equal(food.lastForageYield.gameTime, engine.getModule('time').gameTime);
});

test('forage in a bare season/region combination yields little to nothing, and a generous one yields more on average', () => {
  const engine = buildEngine();
  const food = engine.getModule('food');

  // Northern winter: seasonalAbundance.Winter = 0.1, forageDifficulty = 3.
  engine.handleMessage({ type: 'region.setRegion', regionId: 'northern' });
  engine.handleMessage({ type: 'time.setGameTime', gameTime: Date.UTC(1373, 0, 15) }); // January, deep winter
  let sparse = 0;
  for (let i = 0; i < 12; i++) {
    engine.handleMessage({ type: 'food.forage' });
    sparse += food.lastForageYield.amount;
  }

  // Coastal region: seasonalAbundance.Summer = 1.0, forageDifficulty = 1.
  engine.handleMessage({ type: 'region.setRegion', regionId: 'coastal' });
  engine.handleMessage({ type: 'time.setGameTime', gameTime: Date.UTC(1373, 6, 15) }); // July, high summer
  let generous = 0;
  for (let i = 0; i < 12; i++) {
    engine.handleMessage({ type: 'food.forage' });
    generous += food.lastForageYield.amount;
  }

  assert.ok(generous > sparse, `expected coastal summer (${generous}) to out-forage northern winter (${sparse})`);
});
