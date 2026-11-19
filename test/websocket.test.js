const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const net = require('net');
const crypto = require('crypto');
const { WebSocketServer } = require('../lib/websocket');

// The client side uses the WebSocket built into Node 22+, an independent
// implementation of the protocol, so these tests check lib/websocket.js
// against something other than itself.
const hasClient = typeof WebSocket === 'function';

async function withServer(opts, fn) {
  const server = http.createServer((req, res) => res.end('plain http'));
  const wss = new WebSocketServer({ server, ...opts });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    await fn(wss, port);
  } finally {
    wss.clients.forEach((c) => c.socket.destroy());
    server.close();
  }
}

function openClient(port) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    ws.addEventListener('open', () => resolve(ws));
    ws.addEventListener('error', () => reject(new Error('client error')));
  });
}

const nextMessage = (ws) => new Promise((r) => ws.addEventListener('message', (e) => r(e.data), { once: true }));
const closed = (ws) => new Promise((r) => ws.addEventListener('close', (e) => r(e), { once: true }));

test('echoes text both ways, small and large', { skip: !hasClient }, async () => {
  await withServer({}, async (wss, port) => {
    wss.on('connection', (ws, req) => {
      assert.ok(req.headers.host);
      ws.on('message', (text) => ws.send(`echo:${text}`));
    });
    const client = await openClient(port);
    client.send('hi');
    assert.strictEqual(await nextMessage(client), 'echo:hi');

    // 126..65535 bytes uses the 16-bit length; above that, the 64-bit one.
    for (const size of [200, 70000]) {
      const big = 'x'.repeat(size);
      client.send(big);
      assert.strictEqual(await nextMessage(client), `echo:${big}`);
    }

    client.send('æøå ☀');
    assert.strictEqual(await nextMessage(client), 'echo:æøå ☀');

    assert.strictEqual(wss.clients.size, 1);
    const [conn] = wss.clients;
    assert.strictEqual(conn.readyState, conn.OPEN);

    client.close();
    await closed(client);
    await new Promise((r) => setTimeout(r, 50));
    assert.strictEqual(wss.clients.size, 0);
  });
});

test('verifyClient can refuse the upgrade', { skip: !hasClient }, async () => {
  await withServer({ verifyClient: (info, done) => done(false, 401, 'Unauthorized') }, async (wss, port) => {
    await assert.rejects(openClient(port));
    assert.strictEqual(wss.clients.size, 0);
  });
});

test('a message over maxPayload closes the connection with 1009', { skip: !hasClient }, async () => {
  await withServer({ maxPayload: 1000 }, async (wss, port) => {
    const got = [];
    wss.on('connection', (ws) => ws.on('message', (t) => got.push(t)));
    const client = await openClient(port);
    client.send('y'.repeat(2000));
    const ev = await closed(client);
    assert.strictEqual(ev.code, 1009);
    assert.deepStrictEqual(got, []);
  });
});

test('server close() reaches the client', { skip: !hasClient }, async () => {
  await withServer({}, async (wss, port) => {
    wss.on('connection', (ws) => setTimeout(() => ws.close(1000), 10));
    const client = await openClient(port);
    const ev = await closed(client);
    assert.strictEqual(ev.code, 1000);
  });
});

// Raw-socket tests, for frames a browser never sends.

function rawHandshake(port) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(port, '127.0.0.1');
    const key = crypto.randomBytes(16).toString('base64');
    let buf = Buffer.alloc(0);
    sock.on('error', reject);
    sock.on('data', function onData(chunk) {
      buf = Buffer.concat([buf, chunk]);
      const end = buf.indexOf('\r\n\r\n');
      if (end < 0) return;
      sock.off('data', onData);
      const head = buf.subarray(0, end).toString();
      const expected = crypto.createHash('sha1')
        .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
      resolve({ sock, head, accepted: head.includes(expected), rest: buf.subarray(end + 4) });
    });
    sock.write(
      'GET / HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
      `Sec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`
    );
  });
}

function maskedFrame(opcode, text, fin = true) {
  const payload = Buffer.from(text);
  const mask = crypto.randomBytes(4);
  const masked = Buffer.from(payload.map((b, i) => b ^ mask[i & 3]));
  return Buffer.concat([Buffer.from([(fin ? 0x80 : 0) | opcode, 0x80 | payload.length]), mask, masked]);
}

test('handshake returns the right accept key; fragments are joined; ping gets pong', async () => {
  await withServer({}, async (wss, port) => {
    const got = [];
    wss.on('connection', (ws) => ws.on('message', (t) => got.push(t)));
    const { sock, head, accepted } = await rawHandshake(port);
    assert.match(head, /^HTTP\/1.1 101/);
    assert.ok(accepted);

    const pong = new Promise((r) => sock.once('data', r));
    sock.write(maskedFrame(0x9, 'png'));
    const frame = await pong;
    assert.strictEqual(frame[0], 0x8a);
    assert.strictEqual(frame.subarray(2).toString(), 'png');

    sock.write(maskedFrame(0x1, 'hel', false));
    sock.write(maskedFrame(0x0, 'lo', true));
    await new Promise((r) => setTimeout(r, 50));
    assert.deepStrictEqual(got, ['hello']);
    sock.destroy();
  });
});

test('an unmasked client frame fails the connection', async () => {
  await withServer({}, async (wss, port) => {
    const got = [];
    wss.on('connection', (ws) => ws.on('message', (t) => got.push(t)));
    const { sock } = await rawHandshake(port);
    const ended = new Promise((r) => sock.on('close', r));
    sock.write(Buffer.from([0x81, 0x02, 0x68, 0x69]));
    await ended;
    assert.deepStrictEqual(got, []);
  });
});

test('a non-WebSocket upgrade is refused with 400', async () => {
  await withServer({}, async (wss, port) => {
    const sock = net.connect(port, '127.0.0.1');
    const reply = new Promise((r) => sock.once('data', (d) => r(d.toString())));
    sock.write('GET / HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n');
    assert.match(await reply, /^HTTP\/1.1 400/);
    sock.destroy();
  });
});
