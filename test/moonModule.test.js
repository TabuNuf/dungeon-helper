const test = require('node:test');
const assert = require('node:assert/strict');
const { GameEngine } = require('../engine/gameEngine');
const { ClockModule } = require('../modules/clockModule');
const { MoonModule } = require('../modules/moonModule');

function buildEngine() {
  const engine = new GameEngine();
  engine.registerModule(new ClockModule());
  engine.registerModule(new MoonModule());
  return engine;
}

test('phase starts correct for the default start date and names it Waning Gibbous', () => {
  const engine = buildEngine();
  const moon = engine.getModule('moon');
  assert.ok(Math.abs(moon.phase - 0.6384) < 0.001);
  assert.equal(moon.phaseName, 'Waning Gibbous');
});

test('window is always exactly a 12-hour span, wrapping past midnight when needed', () => {
  const engine = buildEngine();
  for (let days = 0; days < MoonModule.CYCLE_DAYS; days += 1) {
    engine.handleMessage({ type: 'time.jumpMs', ms: 24 * 3600 * 1000 });
    const { riseHour, setHour } = engine.getModule('moon').window;
    const span = ((setHour - riseHour) + 24) % 24;
    assert.ok(Math.abs(span - 12) < 1e-9, `day ${days}: span was ${span}`);
  }
});

test('phase returns to the same value after exactly one lunar cycle', () => {
  const engine = buildEngine();
  const before = engine.getModule('moon').phase;
  engine.handleMessage({ type: 'time.jumpMs', ms: MoonModule.CYCLE_DAYS * 24 * 3600 * 1000 });
  const after = engine.getModule('moon').phase;
  assert.ok(Math.abs(before - after) < 1e-9);
});

test('reaches New Moon and Full Moon within one cycle, independent of the sun/season window', () => {
  const engine = buildEngine();
  const namesSeen = new Set();
  for (let days = 0; days < MoonModule.CYCLE_DAYS; days += 1) {
    engine.handleMessage({ type: 'time.jumpMs', ms: 24 * 3600 * 1000 });
    namesSeen.add(engine.getModule('moon').phaseName);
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
    const moon = engine.getModule('moon');
    if (moon.phaseName === 'New Moon' && moon.window.riseHour < 1) sawNewMoonNearMidnight = true;
    if (moon.phaseName === 'Full Moon' && Math.abs(moon.window.riseHour - 12) < 1) sawFullMoonNearNoon = true;
  }
  assert.ok(sawNewMoonNearMidnight);
  assert.ok(sawFullMoonNearNoon);
});

test('serialize() exposes phase, phaseName, and window', () => {
  const engine = buildEngine();
  const snapshot = engine.serialize();
  assert.ok(Number.isFinite(snapshot.moon.phase));
  assert.equal(typeof snapshot.moon.phaseName, 'string');
  assert.ok(Number.isFinite(snapshot.moon.window.riseHour));
  assert.ok(Number.isFinite(snapshot.moon.window.setHour));
});

test('phase is stable across a restart (no deserialize needed -- purely derived from gameTime)', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'time.jumpMs', ms: 5 * 24 * 3600 * 1000 });
  const before = engine.getModule('moon').phase;

  const restarted = new GameEngine();
  restarted.registerModule(new ClockModule());
  restarted.getModule('time').deserialize(engine.getModule('time').serialize());
  restarted.registerModule(new MoonModule());

  assert.ok(Math.abs(restarted.getModule('moon').phase - before) < 1e-9);
});
