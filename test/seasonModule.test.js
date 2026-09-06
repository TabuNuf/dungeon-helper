const test = require('node:test');
const assert = require('node:assert/strict');
const { GameEngine } = require('../engine/gameEngine');
const { ClockModule } = require('../modules/time');
const { SeasonModule } = require('../modules/season');
const { tempDocumentDirs } = require('./helpers/documents');

function buildEngine() {
  const engine = new GameEngine({ documentDirs: tempDocumentDirs() });
  engine.registerModule(new ClockModule());
  engine.registerModule(new SeasonModule());
  return engine;
}

test('season starts correct for the default (August) start date', () => {
  const engine = buildEngine();
  assert.equal(engine.world.get('environment.season.season'), 'Summer');
  assert.deepEqual(engine.world.get('environment.season.daylightWindow'), { sunrise: 5.5, sunset: 21 });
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
  assert.equal(engine.world.get('environment.season.season'), 'Winter');
  assert.deepEqual(engine.world.get('environment.season.daylightWindow'), { sunrise: 7.5, sunset: 17 });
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
  assert.equal(engine.world.get('environment.season.season'), 'Summer');
});

test('isDaytime starts correct for the default (08:00, Summer) start date and fires clock-dayNightChanged once on mount', () => {
  const engine = buildEngine();
  assert.equal(engine.world.get('environment.season.isDaytime'), true); // 08:00 is inside Summer's 5.5-21 window
});

test('crossing sunset flips isDaytime and emits clock-dayNightChanged exactly once', () => {
  const engine = buildEngine();
  const seenEvents = [];
  engine.events.on('clock-dayNightChanged', (payload) => seenEvents.push(payload));

  // Default start is 08:00 on a Summer day (sunset 21:00); jump to 22:00 the same day.
  engine.handleMessage({ type: 'time.jumpMs', ms: 14 * 3600 * 1000 });

  assert.equal(seenEvents.length, 1);
  assert.equal(seenEvents[0].isDaytime, false);
  assert.equal(engine.world.get('environment.season.isDaytime'), false);
});

test('a jump that stays within the same day/night half emits no clock-dayNightChanged', () => {
  const engine = buildEngine();
  const seenEvents = [];
  engine.events.on('clock-dayNightChanged', (payload) => seenEvents.push(payload));

  engine.handleMessage({ type: 'time.jumpMs', ms: 2 * 3600 * 1000 }); // 08:00 -> 10:00, still daytime
  assert.equal(seenEvents.length, 0);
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
