const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { createApp, serveStatic, jsonBody } = require('../lib/http');

function makeSite() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wt-http-'));
  fs.writeFileSync(path.join(dir, 'index.html'), '<h1>home</h1>');
  fs.mkdirSync(path.join(dir, 'sub'));
  fs.writeFileSync(path.join(dir, 'sub', 'index.html'), 'sub home');
  fs.writeFileSync(path.join(dir, 'app.js'), 'console.log(1)');
  fs.writeFileSync(path.join(dir, 'clip.mp3'), Buffer.from('0123456789'));
  fs.writeFileSync(path.join(dir, '.secret'), 'nope');
  fs.writeFileSync(path.join(os.tmpdir(), 'wt-outside.txt'), 'outside');
  return dir;
}

async function withApp(setup, fn) {
  const app = createApp();
  setup(app);
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    await fn(`http://127.0.0.1:${port}`, port);
  } finally {
    server.close();
  }
}

// fetch() normalises "../" out of URLs, so traversal attempts go over a raw
// request instead.
function rawGet(port, rawPath) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: rawPath }, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => resolve({ status: res.statusCode, body }));
    }).on('error', reject);
  });
}

test('static files: index, trailing-slash redirect, types, 404', async () => {
  const dir = makeSite();
  await withApp((app) => app.use('/site', serveStatic(dir)), async (base) => {
    let res = await fetch(`${base}/site`, { redirect: 'manual' });
    assert.strictEqual(res.status, 301);
    assert.strictEqual(res.headers.get('location'), '/site/');

    res = await fetch(`${base}/site/?key=1`, { redirect: 'manual' });
    assert.strictEqual(await res.text(), '<h1>home</h1>');
    assert.match(res.headers.get('content-type'), /text\/html/);

    res = await fetch(`${base}/site/sub`, { redirect: 'manual' });
    assert.strictEqual(res.headers.get('location'), '/site/sub/');

    res = await fetch(`${base}/site/app.js`);
    assert.match(res.headers.get('content-type'), /text\/javascript/);

    res = await fetch(`${base}/site/missing.js`);
    assert.strictEqual(res.status, 404);

    res = await fetch(`${base}/elsewhere`);
    assert.strictEqual(res.status, 404);
  });
});

test('static files: no dotfiles, no escaping the folder', async () => {
  const dir = makeSite();
  await withApp((app) => app.use('/site', serveStatic(dir)), async (base, port) => {
    assert.strictEqual((await fetch(`${base}/site/.secret`)).status, 404);
    for (const p of ['/site/../wt-outside.txt', '/site/..%2fwt-outside.txt', '/site/%2e%2e/wt-outside.txt']) {
      const res = await rawGet(port, p);
      assert.notStrictEqual(res.body, 'outside', p);
    }
    assert.strictEqual((await rawGet(port, '/site/%E0')).status, 400);
  });
});

test('static files: byte ranges, HEAD and 304', async () => {
  const dir = makeSite();
  await withApp((app) => app.use('/site', serveStatic(dir)), async (base) => {
    let res = await fetch(`${base}/site/clip.mp3`, { headers: { range: 'bytes=2-5' } });
    assert.strictEqual(res.status, 206);
    assert.strictEqual(res.headers.get('content-range'), 'bytes 2-5/10');
    assert.strictEqual(await res.text(), '2345');

    res = await fetch(`${base}/site/clip.mp3`, { headers: { range: 'bytes=-3' } });
    assert.strictEqual(await res.text(), '789');

    res = await fetch(`${base}/site/clip.mp3`, { headers: { range: 'bytes=50-' } });
    assert.strictEqual(res.status, 416);

    res = await fetch(`${base}/site/clip.mp3`, { method: 'HEAD' });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.headers.get('content-length'), '10');
    assert.strictEqual(res.headers.get('content-type'), 'audio/mpeg');

    const lastModified = res.headers.get('last-modified');
    res = await fetch(`${base}/site/clip.mp3`, { headers: { 'if-modified-since': lastModified } });
    assert.strictEqual(res.status, 304);
  });
});

test('routes, JSON bodies, size limit and thrown errors', async () => {
  await withApp((app) => {
    app.get('/hello', (req, res) => res.json({ q: req.query.name }));
    app.put('/echo', jsonBody(100), (req, res) => res.json(req.body));
    app.get('/boom', () => {
      throw new Error('boom');
    });
  }, async (base) => {
    let res = await fetch(`${base}/hello?name=ada`);
    assert.deepStrictEqual(await res.json(), { q: 'ada' });

    res = await fetch(`${base}/echo`, { method: 'PUT', body: '{"a":1}' });
    assert.deepStrictEqual(await res.json(), { a: 1 });

    res = await fetch(`${base}/echo`, { method: 'PUT', body: '{bad' });
    assert.strictEqual(res.status, 400);

    res = await fetch(`${base}/echo`, { method: 'PUT', body: JSON.stringify({ a: 'x'.repeat(500) }) })
      .catch(() => ({ status: 413 }));
    assert.strictEqual(res.status, 413);

    res = await fetch(`${base}/hello`, { method: 'POST' });
    assert.strictEqual(res.status, 404);

    const origError = console.error;
    console.error = () => {};
    try {
      res = await fetch(`${base}/boom`);
    } finally {
      console.error = origError;
    }
    assert.strictEqual(res.status, 500);
  });
});
