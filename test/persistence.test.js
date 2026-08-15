const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { loadSnapshot, saveSnapshot } = require('../engine/persistence');

function tempSavePath() {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wt-save-')), 'save-state.json');
}

test('loadSnapshot returns null when the file does not exist yet (first run)', () => {
  const savePath = tempSavePath(); // directory exists, file inside it does not
  assert.equal(loadSnapshot(savePath), null);
});

test('loadSnapshot returns null for a corrupt/unparseable file rather than throwing', () => {
  const savePath = tempSavePath();
  fs.writeFileSync(savePath, '{ not valid json');
  assert.equal(loadSnapshot(savePath), null);
});

test('saveSnapshot then loadSnapshot round-trips the exact object', () => {
  const savePath = tempSavePath();
  const snapshot = { time: { gameTime: 12345, running: true }, food: { foodUnits: 17 } };

  saveSnapshot(snapshot, savePath);
  const loaded = loadSnapshot(savePath);

  assert.deepEqual(loaded, snapshot);
});

test('saveSnapshot does not leave a stray .tmp file behind after a successful write', () => {
  const savePath = tempSavePath();
  saveSnapshot({ a: 1 }, savePath);
  assert.equal(fs.existsSync(`${savePath}.tmp`), false);
  assert.equal(fs.existsSync(savePath), true);
});

test('a second saveSnapshot overwrites the first cleanly', () => {
  const savePath = tempSavePath();
  saveSnapshot({ a: 1 }, savePath);
  saveSnapshot({ a: 2 }, savePath);
  assert.deepEqual(loadSnapshot(savePath), { a: 2 });
});
