const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const { createApp } = require('../lib/http');
const { createAuth, parseCookies } = require('../auth');

const ENV = {
  GM_PASSWORD: 'correct horse',
  SESSION_SECRET: 'x'.repeat(32),
  DISPLAY_KEY: 'k'.repeat(24)
};

function fakeReq(headers) {
  return { headers };
}

test('login is off without GM_PASSWORD: everyone is the GM', () => {
  const auth = createAuth({});
  assert.strictEqual(auth.enabled, false);
  assert.strictEqual(auth.verifyUpgrade(fakeReq({})), 'gm');
  assert.strictEqual(auth.allowMessage('gm', { type: 'time.setSpeed' }), true);
  assert.strictEqual(auth.displayPath(), '/display');
});

test('GM_PASSWORD without the other two refuses to start', () => {
  assert.throws(() => createAuth({ GM_PASSWORD: 'pw' }), /SESSION_SECRET.*DISPLAY_KEY/);
  assert.throws(() => createAuth({ ...ENV, DISPLAY_KEY: 'short' }), /DISPLAY_KEY/);
});

test('display connections may only send the allowlisted message', () => {
  const auth = createAuth(ENV);
  assert.strictEqual(auth.allowMessage('display', { type: 'battle.advanceTurn' }), true);
  assert.strictEqual(auth.allowMessage('display', { type: 'time.setSpeed' }), false);
  assert.strictEqual(auth.allowMessage('display', null), false);
  assert.strictEqual(auth.allowMessage('gm', { type: 'time.setSpeed' }), true);
  assert.strictEqual(auth.allowMessage(null, { type: 'battle.advanceTurn' }), false);
});

test('parseCookies reads a Cookie header and skips junk', () => {
  assert.deepStrictEqual(parseCookies('a=1; b=two%20words; junk; c=%E0'), { a: '1', b: 'two words' });
  assert.deepStrictEqual(parseCookies(undefined), {});
});

// The rest drive a real Express app over HTTP, the way a browser would.
async function withServer(auth, fn) {
  const app = createApp();
  auth.mount(app);
  app.get('/gm/', (req, res) => res.send('gm page'));
  app.get('/display/', (req, res) => res.send('display page'));
  app.get('/shared/x.js', (req, res) => res.send('shared'));
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    server.close();
  }
}

function cookieFrom(res) {
  const header = res.headers.get('set-cookie') || '';
  return header.split(';')[0];
}

test('the GM page redirects to login until the right password is given', async () => {
  const auth = createAuth(ENV);
  await withServer(auth, async (base) => {
    let res = await fetch(`${base}/gm/`, { redirect: 'manual' });
    assert.strictEqual(res.status, 302);
    assert.strictEqual(res.headers.get('location'), '/login');

    res = await fetch(`${base}/login`, {
      method: 'POST',
      body: new URLSearchParams({ password: 'wrong' }),
      redirect: 'manual'
    });
    assert.strictEqual(res.status, 401);
    assert.strictEqual(res.headers.get('set-cookie'), null);

    res = await fetch(`${base}/login`, {
      method: 'POST',
      body: new URLSearchParams({ password: ENV.GM_PASSWORD }),
      redirect: 'manual'
    });
    assert.strictEqual(res.status, 303);
    const cookie = cookieFrom(res);
    assert.match(cookie, /^wt_gm=/);

    res = await fetch(`${base}/gm/`, { headers: { cookie }, redirect: 'manual' });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(await res.text(), 'gm page');

    // The same cookie also opens a socket, as the GM.
    assert.strictEqual(auth.verifyUpgrade(fakeReq({ cookie })), 'gm');
  });
});

test('the display needs the secret link once, then the cookie', async () => {
  const auth = createAuth(ENV);
  await withServer(auth, async (base) => {
    let res = await fetch(`${base}/display/`, { redirect: 'manual' });
    assert.strictEqual(res.status, 403);

    res = await fetch(`${base}/display?key=wrong`, { redirect: 'manual' });
    assert.strictEqual(res.status, 403);

    res = await fetch(`${base}${auth.displayPath()}`, { redirect: 'manual' });
    assert.strictEqual(res.status, 302);
    assert.strictEqual(res.headers.get('location'), '/display/');
    const cookie = cookieFrom(res);
    assert.match(cookie, /^wt_display=/);

    res = await fetch(`${base}/display/`, { headers: { cookie } });
    assert.strictEqual(await res.text(), 'display page');
    res = await fetch(`${base}/shared/x.js`, { headers: { cookie } });
    assert.strictEqual(res.status, 200);

    // A display cookie is not a GM login.
    res = await fetch(`${base}/gm/`, { headers: { cookie }, redirect: 'manual' });
    assert.strictEqual(res.status, 302);
    assert.strictEqual(auth.verifyUpgrade(fakeReq({ cookie })), 'display');
  });
});

test('changing the display key invalidates old display cookies', async () => {
  const oldAuth = createAuth(ENV);
  await withServer(oldAuth, async (base) => {
    const res = await fetch(`${base}${oldAuth.displayPath()}`, { redirect: 'manual' });
    const cookie = cookieFrom(res);
    const newAuth = createAuth({ ...ENV, DISPLAY_KEY: 'n'.repeat(24) });
    assert.strictEqual(newAuth.verifyUpgrade(fakeReq({ cookie })), null);
  });
});

test('the socket refuses no cookie, forged cookies and foreign origins', () => {
  const auth = createAuth(ENV);
  assert.strictEqual(auth.verifyUpgrade(fakeReq({ host: 'a.test' })), null);
  assert.strictEqual(auth.verifyUpgrade(fakeReq({ cookie: 'wt_gm=forged' })), null);

  const gm = createAuth(ENV);
  // Get a valid token the way the server would hand it out.
  const token = require('crypto').createHmac('sha256', ENV.SESSION_SECRET)
    .update(`gm\n${ENV.GM_PASSWORD}`).digest('base64url');
  const cookie = `wt_gm=${token}`;
  assert.strictEqual(gm.verifyUpgrade(fakeReq({ cookie, host: 'a.test', origin: 'https://a.test' })), 'gm');
  assert.strictEqual(gm.verifyUpgrade(fakeReq({ cookie, host: 'a.test', origin: 'https://evil.test' })), null);
  assert.strictEqual(gm.verifyUpgrade(fakeReq({ cookie, host: 'a.test', origin: 'not a url' })), null);
});
