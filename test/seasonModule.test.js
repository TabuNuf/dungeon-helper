const test = require('node:test');
const assert = require('node:assert/strict');
const { GameEngine } = require('../engine/gameEngine');
const { ClockModule } = require('../modules/clockModule');
const { SeasonModule } = require('../modules/seasonModule');

function buildEngine() {
  const engine = new GameEngine();
  engine.registerModule(new ClockModule());
  engine.registerModule(new SeasonModule());
  return engine;
}

test('season starts correct for the default (August) start date', () => {
  const engine = buildEngine();
  const season = engine.getModule('season');
  assert.equal(season.season, 'Summer');
  assert.deepEqual(season.daylightWindow, { sunrise: 5.5, sunset: 21 });
});

test('jumping across a season boundary emits exactly one season-changed', () => {
  const engine = buildEngine();
  const seenEvents = [];
  engine.events.on('season-changed', (payload) => seenEvents.push(payload));

  // Start (Aug) is Summer; jump to a December date, well into Winter.
  engine.handleMessage({
    type: 'time.setGameTime',
    gameTime: Date.parse('1372-12-25T12:00:00Z')
  });

  assert.equal(seenEvents.length, 1);
  assert.equal(seenEvents[0].season, 'Winter');
  assert.equal(engine.getModule('season').season, 'Winter');
  assert.deepEqual(engine.getModule('season').daylightWindow, { sunrise: 7.5, sunset: 17 });
});

test('a jump that stays within the same season emits nothing', () => {
  const engine = buildEngine();
  const seenEvents = [];
  engine.events.on('season-changed', (payload) => seenEvents.push(payload));

  // Still August -> still Summer.
  engine.handleMessage({
    type: 'time.jumpMs',
    ms: 5 * 24 * 3600 * 1000
  });

  assert.equal(seenEvents.length, 0);
  assert.equal(engine.getModule('season').season, 'Summer');
});

test('a jump that skips straight over an intermediate season still fires once, for the final season', () => {
  const engine = buildEngine();
  const seenEvents = [];
  engine.events.on('season-changed', (payload) => seenEvents.push(payload));

  // Summer (Aug) straight to Winter (Jan next year), skipping Autumn
  // entirely in one jump.
  engine.handleMessage({
    type: 'time.setGameTime',
    gameTime: Date.parse('1373-01-15T12:00:00Z')
  });

  assert.equal(seenEvents.length, 1);
  assert.equal(seenEvents[0].season, 'Winter');
});
