// A minimal WebSocket server (RFC 6455) on Node's built-in `http` and
// `crypto`, replacing the `ws` package. It covers what this app needs: text
// messages both ways, ping/pong, fragmented messages, the close handshake,
// and a size cap on incoming messages. No extensions (no compression), no
// subprotocols, server side only.
//
// The surface mirrors the parts of `ws` that server.js used:
//   const wss = new WebSocketServer({ server, verifyClient });
//   wss.on('connection', (ws, req) => { ws.on('message', (text) => ...) });
//   wss.clients, ws.send(text), ws.readyState === ws.OPEN, ws.close()

const crypto = require('crypto');
const { EventEmitter } = require('events');

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const DEFAULT_MAX_PAYLOAD = 1024 * 1024;

const OP_CONTINUATION = 0x0;
const OP_TEXT = 0x1;
const OP_BINARY = 0x2;
const OP_CLOSE = 0x8;
const OP_PING = 0x9;
const OP_PONG = 0xa;

const CONNECTING = 0;
const OPEN = 1;
const CLOSING = 2;
const CLOSED = 3;

function encodeFrame(opcode, payload) {
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  header[0] = 0x80 | opcode; // FIN set: this server never fragments.
  return Buffer.concat([header, payload]);
}

class WebSocketConnection extends EventEmitter {
  constructor(socket, maxPayload) {
    super();
    this.socket = socket;
    this.maxPayload = maxPayload;
    this.readyState = OPEN;
    this.buffer = Buffer.alloc(0);
    this.fragments = null; // { opcode, parts: [], size } while a message is split
    socket.setNoDelay(true);
    socket.on('data', (chunk) => this._onData(chunk));
    socket.on('close', () => this._finish());
    socket.on('error', () => this._finish());
  }

  send(text) {
    if (this.readyState !== OPEN) return;
    this.socket.write(encodeFrame(OP_TEXT, Buffer.from(String(text), 'utf8')));
  }

  close(code = 1000) {
    if (this.readyState !== OPEN) return;
    this.readyState = CLOSING;
    const payload = Buffer.alloc(2);
    payload.writeUInt16BE(code, 0);
    this.socket.write(encodeFrame(OP_CLOSE, payload));
    // Give the client a moment to answer, then drop the connection anyway.
    setTimeout(() => this.socket.destroy(), 2000).unref();
  }

  _fail(code) {
    this.close(code);
    this.socket.end();
  }

  _finish() {
    if (this.readyState === CLOSED) return;
    this.readyState = CLOSED;
    this.emit('close');
  }

  _onData(chunk) {
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
    while (this.readyState === OPEN || this.readyState === CLOSING) {
      const frame = this._readFrame();
      if (frame === null) return; // need more bytes
      if (frame === false) return; // connection failed
      this._onFrame(frame);
    }
  }

  // Returns a frame, null if the buffer doesn't hold a whole one yet, or
  // false after failing the connection on a protocol error.
  _readFrame() {
    const buf = this.buffer;
    if (buf.length < 2) return null;
    const fin = (buf[0] & 0x80) !== 0;
    const rsv = buf[0] & 0x70;
    const opcode = buf[0] & 0x0f;
    const masked = (buf[1] & 0x80) !== 0;
    let len = buf[1] & 0x7f;
    let offset = 2;

    // Clients must mask every frame, and with no extensions negotiated the
    // reserved bits must be zero.
    if (!masked || rsv) {
      this._fail(1002);
      return false;
    }
    if (len === 126) {
      if (buf.length < 4) return null;
      len = buf.readUInt16BE(2);
      offset = 4;
    } else if (len === 127) {
      if (buf.length < 10) return null;
      const big = buf.readBigUInt64BE(2);
      if (big > BigInt(this.maxPayload)) {
        this._fail(1009);
        return false;
      }
      len = Number(big);
      offset = 10;
    }
    if (len > this.maxPayload) {
      this._fail(1009);
      return false;
    }
    if (buf.length < offset + 4 + len) return null;

    const mask = buf.subarray(offset, offset + 4);
    const payload = Buffer.from(buf.subarray(offset + 4, offset + 4 + len));
    for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
    this.buffer = buf.subarray(offset + 4 + len);
    return { fin, opcode, payload };
  }

  _onFrame({ fin, opcode, payload }) {
    switch (opcode) {
      case OP_PING:
        if (this.readyState === OPEN) this.socket.write(encodeFrame(OP_PONG, payload));
        return;
      case OP_PONG:
        return;
      case OP_CLOSE: {
        if (this.readyState === OPEN) {
          // Echo the client's status code back, as the protocol asks.
          this.readyState = CLOSING;
          this.socket.write(encodeFrame(OP_CLOSE, payload.subarray(0, 2)));
        }
        this.socket.end();
        return;
      }
      case OP_TEXT:
      case OP_BINARY:
        if (this.fragments) return this._fail(1002);
        if (fin) return this._deliver(opcode, payload);
        this.fragments = { opcode, parts: [payload], size: payload.length };
        return;
      case OP_CONTINUATION: {
        if (!this.fragments) return this._fail(1002);
        this.fragments.size += payload.length;
        if (this.fragments.size > this.maxPayload) return this._fail(1009);
        this.fragments.parts.push(payload);
        if (!fin) return;
        const { opcode: first, parts } = this.fragments;
        this.fragments = null;
        return this._deliver(first, Buffer.concat(parts));
      }
      default:
        return this._fail(1002);
    }
  }

  _deliver(opcode, payload) {
    // The app only speaks JSON text; binary messages are ignored.
    if (opcode !== OP_TEXT) return;
    this.emit('message', payload.toString('utf8'));
  }
}
WebSocketConnection.prototype.CONNECTING = CONNECTING;
WebSocketConnection.prototype.OPEN = OPEN;
WebSocketConnection.prototype.CLOSING = CLOSING;
WebSocketConnection.prototype.CLOSED = CLOSED;

class WebSocketServer extends EventEmitter {
  // verifyClient({ req }, done): call done(true) to accept, or
  // done(false, status, message) to refuse with that HTTP status.
  constructor({ server, verifyClient, maxPayload = DEFAULT_MAX_PAYLOAD }) {
    super();
    this.clients = new Set();
    this.maxPayload = maxPayload;
    this.verifyClient = verifyClient || ((info, done) => done(true));
    server.on('upgrade', (req, socket, head) => this._onUpgrade(req, socket, head));
  }

  _onUpgrade(req, socket, head) {
    const refuse = (status, message) => {
      socket.end(
        `HTTP/1.1 ${status} ${message}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`
      );
    };
    socket.on('error', () => socket.destroy());

    const key = req.headers['sec-websocket-key'];
    const isWebSocket = req.method === 'GET' &&
      String(req.headers.upgrade).toLowerCase() === 'websocket' &&
      req.headers['sec-websocket-version'] === '13' &&
      typeof key === 'string' &&
      Buffer.from(key, 'base64').length === 16;
    if (!isWebSocket) return refuse(400, 'Bad Request');

    this.verifyClient({ req }, (ok, status = 401, message = 'Unauthorized') => {
      if (!ok) return refuse(status, message);
      const accept = crypto.createHash('sha1').update(key + GUID).digest('base64');
      socket.write(
        'HTTP/1.1 101 Switching Protocols\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
      );
      const ws = new WebSocketConnection(socket, this.maxPayload);
      this.clients.add(ws);
      ws.on('close', () => this.clients.delete(ws));
      this.emit('connection', ws, req);
      // Bytes that arrived with the upgrade request belong to the first
      // frame. Processed after 'connection' so the app's listeners see them.
      if (head && head.length) ws._onData(head);
    });
  }
}

module.exports = { WebSocketServer, OPEN, CLOSED };
