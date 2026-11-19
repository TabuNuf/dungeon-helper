// A minimal web framework on Node's built-in `http`, covering exactly what
// this app used Express for and nothing more: prefix middleware, GET/POST/PUT
// routes, small request bodies, JSON and HTML responses, redirects, and
// static files (including byte ranges, which Safari needs to play audio).
//
// The handler signature mirrors Express, (req, res, next), so route code
// reads the same. See Specification/ARCHITECTURE.md, "No third-party
// packages".

const fs = require('fs');
const path = require('path');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
};

const TYPE_SHORTHAND = {
  html: MIME['.html'],
  json: MIME['.json'],
  text: MIME['.txt']
};

// --- response helpers, attached to every ServerResponse -------------------

function decorate(req, res) {
  const url = new URL(req.url, 'http://local');
  req.path = url.pathname;
  req.query = Object.fromEntries(url.searchParams);

  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.type = (t) => {
    res.setHeader('Content-Type', TYPE_SHORTHAND[t] || t);
    return res;
  };
  res.append = (name, value) => {
    const prev = res.getHeader(name);
    if (prev === undefined) res.setHeader(name, value);
    else res.setHeader(name, [].concat(prev, value));
    return res;
  };
  res.send = (body) => {
    if (!res.getHeader('Content-Type')) res.type('html');
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body));
    res.setHeader('Content-Length', buf.length);
    res.end(req.method === 'HEAD' ? undefined : buf);
    return res;
  };
  res.json = (value) => {
    res.type('json');
    return res.send(JSON.stringify(value));
  };
  res.redirect = (codeOrUrl, maybeUrl) => {
    const code = maybeUrl === undefined ? 302 : codeOrUrl;
    const location = maybeUrl === undefined ? codeOrUrl : maybeUrl;
    res.statusCode = code;
    res.setHeader('Location', location);
    res.setHeader('Content-Length', 0);
    res.end();
    return res;
  };
}

// --- request bodies -------------------------------------------------------

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        const err = new Error('Request body too large');
        err.status = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

// Middleware: parses a JSON body into req.body. 400 on bad JSON.
function jsonBody(limit) {
  return (req, res, next) => {
    readBody(req, limit).then((text) => {
      try {
        req.body = text ? JSON.parse(text) : {};
      } catch (e) {
        return res.status(400).json({ error: 'Body is not valid JSON.' });
      }
      next();
    }, next);
  };
}

// Middleware: parses an HTML form post into req.body.
function formBody(limit) {
  return (req, res, next) => {
    readBody(req, limit).then((text) => {
      req.body = Object.fromEntries(new URLSearchParams(text));
      next();
    }, next);
  };
}

// --- static files ---------------------------------------------------------

function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header || '');
  if (!m || (m[1] === '' && m[2] === '')) return null;
  let start;
  let end;
  if (m[1] === '') {
    // "bytes=-500": the last 500 bytes.
    start = Math.max(0, size - Number(m[2]));
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (start > end || start >= size) return 'unsatisfiable';
  return { start, end };
}

// Middleware for app.use(prefix, serveStatic(dir)). Serves files under `dir`
// at the path left after the prefix; a directory serves its index.html, and a
// directory requested without its trailing slash is redirected to it, so
// relative links inside the page resolve. Dotfiles are never served.
function serveStatic(dir) {
  const root = path.resolve(dir);
  return (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();

    let rel;
    try {
      rel = decodeURIComponent(req.subPath || '/');
    } catch (e) {
      return res.status(400).send('Bad request');
    }
    if (rel.includes('\0')) return res.status(400).send('Bad request');
    if (rel.split('/').some((seg) => seg.startsWith('.'))) return next();

    let filePath = path.join(root, rel);
    if (filePath !== root && !filePath.startsWith(root + path.sep)) return next();

    fs.stat(filePath, (err, stat) => {
      if (err) return next();
      if (stat.isDirectory()) {
        if (!req.path.endsWith('/')) {
          const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
          return res.redirect(301, `${req.path}/${qs}`);
        }
        filePath = path.join(filePath, 'index.html');
        return fs.stat(filePath, (err2, stat2) => {
          if (err2 || !stat2.isFile()) return next();
          sendFile(req, res, filePath, stat2);
        });
      }
      if (!stat.isFile()) return next();
      sendFile(req, res, filePath, stat);
    });
  };
}

function sendFile(req, res, filePath, stat) {
  const type = MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
  const lastModified = stat.mtime.toUTCString();
  res.setHeader('Content-Type', type);
  res.setHeader('Last-Modified', lastModified);
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  const since = req.headers['if-modified-since'];
  if (since && Date.parse(since) >= Math.floor(stat.mtimeMs / 1000) * 1000) {
    res.statusCode = 304;
    return res.end();
  }

  let start = 0;
  let end = stat.size - 1;
  const range = req.headers.range ? parseRange(req.headers.range, stat.size) : null;
  if (range === 'unsatisfiable') {
    res.statusCode = 416;
    res.setHeader('Content-Range', `bytes */${stat.size}`);
    return res.end();
  }
  if (range) {
    ({ start, end } = range);
    res.statusCode = 206;
    res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
  }
  res.setHeader('Content-Length', stat.size === 0 ? 0 : end - start + 1);
  if (req.method === 'HEAD' || stat.size === 0) return res.end();

  const stream = fs.createReadStream(filePath, { start, end });
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}

// --- the app --------------------------------------------------------------

function prefixMatch(prefix, p) {
  if (prefix === '/') return '/' + p.replace(/^\/+/, '');
  if (p === prefix) return '';
  if (p.startsWith(prefix + '/')) return p.slice(prefix.length);
  return null;
}

function createApp() {
  const layers = [];

  function add(method, route, handlers) {
    for (const fn of handlers) layers.push({ method, route, fn });
  }

  function handle(req, res) {
    try {
      decorate(req, res);
    } catch (e) {
      res.statusCode = 400;
      return res.end('Bad request');
    }
    let i = 0;
    const next = (err) => {
      if (err) {
        if (res.headersSent) return res.destroy();
        const status = err.status || 500;
        if (status === 500) console.error(err);
        return res.status(status).type('text').send(status === 500 ? 'Server error' : err.message);
      }
      while (i < layers.length) {
        const layer = layers[i++];
        let sub;
        if (layer.method === 'USE') {
          sub = prefixMatch(layer.route, req.path);
          if (sub === null) continue;
        } else {
          const methodOk = layer.method === req.method ||
            (layer.method === 'GET' && req.method === 'HEAD');
          if (!methodOk || layer.route !== req.path) continue;
          sub = req.path;
        }
        req.subPath = sub;
        try {
          const out = layer.fn(req, res, next);
          if (out && typeof out.catch === 'function') out.catch(next);
        } catch (e) {
          next(e);
        }
        return;
      }
      res.status(404).type('text').send('Not found');
    };
    next();
  }

  handle.use = (route, ...handlers) => {
    if (typeof route === 'function') return add('USE', '/', [route, ...handlers]);
    add('USE', route, handlers);
  };
  handle.get = (route, ...handlers) => add('GET', route, handlers);
  handle.post = (route, ...handlers) => add('POST', route, handlers);
  handle.put = (route, ...handlers) => add('PUT', route, handlers);

  return handle;
}

module.exports = { createApp, serveStatic, jsonBody, formBody };
