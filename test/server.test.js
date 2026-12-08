// startServer() as the desktop app uses it: start, answer, stop and save,
// without exiting the process. The data folder is a temp folder, set before
// anything reads it, and migration is off so no real file can move.
const fs = require('fs');
const os = require('os');
const path = require('path');
process.env.WT_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wt-server-'));

const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer } = require('../server');

const quiet = { log() {}, warn() {} };

test('starts on a free port, serves the GM page, and stop() saves and closes', async () => {
  const srv = await startServer({ port: 0, env: {}, backlog: false, log: quiet, migrate: false });
  assert.ok(srv.port > 0);
  assert.equal(srv.gmUrl, `http://localhost:${srv.port}/gm`);

  const res = await fetch(`http://localhost:${srv.port}/gm/`);
  assert.equal(res.status, 200);
  const link = await (await fetch(`http://localhost:${srv.port}/gm/display-link.json`)).json();
  assert.equal(link.path, '/display');
  for (const o of link.lanOrigins) assert.match(o, new RegExp(`^http://[\\d.]+:${srv.port}$`));

  await srv.stop();
  assert.ok(fs.existsSync(path.join(process.env.WT_DATA_DIR, 'save-state.json')), 'stop() saved');
  await assert.rejects(fetch(`http://localhost:${srv.port}/gm/`), 'stopped server no longer answers');
  await srv.stop(); // a second stop is harmless
});

test('rejects with EADDRINUSE when the port is taken', async () => {
  const first = await startServer({ port: 0, env: {}, backlog: false, log: quiet, migrate: false });
  await assert.rejects(
    startServer({ port: first.port, env: {}, backlog: false, log: quiet, migrate: false }),
    { code: 'EADDRINUSE' }
  );
  await first.stop();
});

test('the backlog editor is off when asked', async () => {
  const srv = await startServer({ port: 0, env: {}, backlog: false, log: quiet, migrate: false });
  const res = await fetch(`http://localhost:${srv.port}/api/todos`);
  assert.notEqual(res.status, 200);
  await srv.stop();
});
