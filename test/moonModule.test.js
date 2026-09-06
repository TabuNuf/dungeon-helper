const test = require('node:test');
const assert = require('node:assert/strict');
const { GameEngine } = require('../engine/gameEngine');
const { ClockModule } = require('../modules/time');
const { MoonModule } = require('../modules/moon');
const { tempDocumentDirs } = require('./helpers/documents');

function buildEngine() {
  const engine = new GameEngine({ documentDirs: tempDocumentDirs() });
  engine.registerModule(new ClockModule());
  engine.registerModule(new MoonModule());
  return engine;
}

test('phase starts correct for the default start date and names it Waning Gibbous', () => {
  const engine = buildEngine();
  assert.ok(Math.abs(engine.world.get('environment.moon.phase') - 0.6384) < 0.001);
  assert.equal(engine.world.get('environment.moon.phaseName'), 'Waning Gibbous');
});

test('window is always exactly a 12-hour span, wrapping past midnight when needed', () => {
  const engine = buildEngine();
  for (let days = 0; days < MoonModule.CYCLE_DAYS; days += 1) {
    engine.handleMessage({ type: 'time.jumpMs', ms: 24 * 3600 * 1000 });
    const { riseHour, setHour } = engine.world.get('environment.moon.window');
    const span = ((setHour - riseHour) + 24) % 24;
    assert.ok(Math.abs(span - 12) < 1e-9, `day ${days}: span was ${span}`);
  }
});

test('phase returns to the same value after exactly one lunar cycle', () => {
  const engine = buildEngine();
  const before = engine.world.get('environment.moon.phase');
  engine.handleMessage({ type: 'time.jumpMs', ms: MoonModule.CYCLE_DAYS * 24 * 3600 * 1000 });
  const after = engine.world.get('environment.moon.phase');
  assert.ok(Math.abs(before - after) < 1e-9);
});

test('reaches New Moon and Full Moon within one cycle, independent of the sun/season window', () => {
  const engine = buildEngine();
  const namesSeen = new Set();
  for (let days = 0; days < MoonModule.CYCLE_DAYS; days += 1) {
    engine.handleMessage({ type: 'time.jumpMs', ms: 24 * 3600 * 1000 });
    namesSeen.add(engine.world.get('environment.moon.phaseName'));
  }
  assert.ok(namesSeen.has('New Moon'));
  assert.ok(namesSeen.has('Full Moon'));
});

test('new moon rises near hour 0 (with the sun) and full moon rises near hour 12 (at sunset)', () => {
  const engine = buildEngine();
  let sawNewMoonNearMidnight = false;
  let sawFullMoonNearNoon = false;
  for (let days = 0; days < MoonModule.CYCLE_DAYS; days += 1) {
    engine.handleMessage({ type: 'time.jumpMs', ms: 24 * 3600 * 1000 });
    const phaseName = engine.world.get('environment.moon.phaseName');
    const window = engine.world.get('environment.moon.window');
    if (phaseName === 'New Moon' && window.riseHour < 1) sawNewMoonNearMidnight = true;
    if (phaseName === 'Full Moon' && Math.abs(window.riseHour - 12) < 1) sawFullMoonNearNoon = true;
  }
  assert.ok(sawNewMoonNearMidnight);
  assert.ok(sawFullMoonNearNoon);
});

test('the broadcast exposes phase, phaseName, and window under environment.moon', () => {
  const engine = buildEngine();
  const moon = engine.serialize().world.environment.moon;
  assert.ok(Number.isFinite(moon.phase));
  assert.equal(typeof moon.phaseName, 'string');
  assert.ok(Number.isFinite(moon.window.riseHour));
  assert.ok(Number.isFinite(moon.window.setHour));
});

test('phase is stable across a restart (no deserialize needed -- purely derived from gameTime)', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'time.jumpMs', ms: 5 * 24 * 3600 * 1000 });
  const before = engine.world.get('environment.moon.phase');

  const restarted = new GameEngine({ documentDirs: tempDocumentDirs() });
  restarted.loadSnapshot(engine.serialize());
  restarted.registerModule(new ClockModule());
  restarted.registerModule(new MoonModule());

  assert.ok(Math.abs(restarted.world.get('environment.moon.phase') - before) < 1e-9);
});
