const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { resolveDataDir, migrateLegacyData } = require('../engine/dataDir');

function tempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('WT_DATA_DIR overrides the data folder on every platform', () => {
  assert.equal(resolveDataDir({ WT_DATA_DIR: '/srv/wt' }, 'darwin', '/Users/x'), path.resolve('/srv/wt'));
  assert.equal(resolveDataDir({ WT_DATA_DIR: '/srv/wt' }, 'linux', '/home/x'), path.resolve('/srv/wt'));
});

test('on a Mac the data folder is in Application Support', () => {
  assert.equal(
    resolveDataDir({}, 'darwin', '/Users/x'),
    path.join('/Users/x', 'Library', 'Application Support', 'Weather And Time')
  );
});

test('elsewhere it follows XDG_DATA_HOME, falling back to ~/.local/share', () => {
  assert.equal(resolveDataDir({ XDG_DATA_HOME: '/d' }, 'linux', '/home/x'), path.join('/d', 'weather-and-time'));
  assert.equal(resolveDataDir({}, 'linux', '/home/x'), path.join('/home/x', '.local', 'share', 'weather-and-time'));
});

test('migration moves the old save file and user-content into the data folder', () => {
  const code = tempDir('wt-code-');
  const data = path.join(tempDir('wt-data-'), 'Weather And Time');
  fs.writeFileSync(path.join(code, 'save-state.json'), '{"a":1}');
  fs.mkdirSync(path.join(code, 'user-content', 'regions'), { recursive: true });
  fs.writeFileSync(path.join(code, 'user-content', 'regions', 'r.json'), '{}');

  const report = migrateLegacyData(code, data);

  assert.deepEqual(report, { moved: ['save-state.json', 'user-content'], leftBehind: [] });
  assert.equal(fs.readFileSync(path.join(data, 'save-state.json'), 'utf8'), '{"a":1}');
  assert.ok(fs.existsSync(path.join(data, 'user-content', 'regions', 'r.json')));
  assert.equal(fs.existsSync(path.join(code, 'save-state.json')), false);
  assert.equal(fs.existsSync(path.join(code, 'user-content')), false);
});

test('migration never overwrites what the data folder already has', () => {
  const code = tempDir('wt-code-');
  const data = tempDir('wt-data-');
  fs.writeFileSync(path.join(code, 'save-state.json'), 'old');
  fs.writeFileSync(path.join(data, 'save-state.json'), 'new');

  const report = migrateLegacyData(code, data);

  assert.deepEqual(report.moved, []);
  assert.deepEqual(report.leftBehind, [path.join(code, 'save-state.json')]);
  assert.equal(fs.readFileSync(path.join(data, 'save-state.json'), 'utf8'), 'new');
  assert.equal(fs.readFileSync(path.join(code, 'save-state.json'), 'utf8'), 'old');
});

test('migration with nothing to move does nothing', () => {
  const code = tempDir('wt-code-');
  const data = path.join(tempDir('wt-data-'), 'never-created');
  assert.deepEqual(migrateLegacyData(code, data), { moved: [], leftBehind: [] });
  assert.equal(fs.existsSync(data), false);
});
