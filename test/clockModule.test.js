const test = require('node:test');
const assert = require('node:assert/strict');
const { GameEngine } = require('../engine/gameEngine');
const { ClockModule } = require('../modules/time');
const { tempDocumentDirs } = require('./helpers/documents');

function buildEngine() {
  const engine = new GameEngine({ documentDirs: tempDocumentDirs() });
  engine.registerModule(new ClockModule());
  return engine;
}

test('clock-dayChanged fires once when a jump crosses a UTC day boundary', () => {
  const engine = buildEngine();
  const dayEvents = [];
  engine.events.on('clock-dayChanged', (p) => dayEvents.push(p));

  // Default start is 1372-08-10T08:00:00Z; jump forward 2 days.
  engine.handleMessage({ type: 'time.jumpMs', ms: 2 * 24 * 3600 * 1000 });

  assert.equal(dayEvents.length, 1);
});

test('clock-dayChanged does not fire when the jump stays within the same day', () => {
  const engine = buildEngine();
  const dayEvents = [];
  engine.events.on('clock-dayChanged', (p) => dayEvents.push(p));

  engine.handleMessage({ type: 'time.jumpMs', ms: 3600 * 1000 }); // +1 hour, same day

  assert.equal(dayEvents.length, 0);
});

test('clock-timeJumped still fires on every jump regardless of day boundary', () => {
  const engine = buildEngine();
  const timeEvents = [];
  engine.events.on('clock-timeJumped', (p) => timeEvents.push(p));

  engine.handleMessage({ type: 'time.jumpMs', ms: 3600 * 1000 });
  engine.handleMessage({ type: 'time.jumpMs', ms: 3600 * 1000 });

  assert.equal(timeEvents.length, 2);
});
