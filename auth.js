// Access control for running the app on a public server. See
// Specification/ARCHITECTURE.md, "Access control".
//
// Off unless GM_PASSWORD is set, so a local session works exactly as before:
// no login, every connection treated as the GM.
//
// When on:
//   - /gm needs a login (one password, GM_PASSWORD).
//   - /display needs a secret link, /display?key=<DISPLAY_KEY>, opened once
//     on the tablet; it swaps the key for a cookie and redirects to /display.
//   - The WebSocket upgrade needs one of those two cookies. A display
//     connection may only send the message types in DISPLAY_MESSAGES.
//
// Cookies carry no state of their own: each is an HMAC over the role and the
// current password or key, keyed by SESSION_SECRET. Nothing is stored server
// side, and changing GM_PASSWORD or DISPLAY_KEY invalidates every old cookie
// for that role.

const crypto = require('crypto');
const { formBody } = require('./lib/http');

const GM_COOKIE = 'wt_gm';
const DISPLAY_COOKIE = 'wt_display';
const GM_MAX_AGE_S = 30 * 24 * 60 * 60;
const DISPLAY_MAX_AGE_S = 365 * 24 * 60 * 60;
const FAILED_LOGIN_DELAY_MS = 1000;

// The only thing the player display ever sends: BattleUI's optional "Done"
// button (public/display/modules/battle.js). Everything else from a display
// connection is dropped.
const DISPLAY_MESSAGES = new Set(['battle.advanceTurn']);

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const name = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    try {
      out[name] = decodeURIComponent(value);
    } catch (e) {
      // Malformed encoding: ignore this cookie.
    }
  }
  return out;
}

function safeEqual(a, b) {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

function isHttps(req) {
  return req.secure || req.headers['x-forwarded-proto'] === 'https';
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
}

function page(title, body) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center;
         background: #14161c; color: #e6e6e6; font: 16px/1.5 system-ui, sans-serif; }
  main { width: min(320px, calc(100vw - 32px)); }
  h1 { font-size: 1.25rem; margin: 0 0 1rem; }
  input, button { width: 100%; box-sizing: border-box; font: inherit;
                  padding: 0.6rem; border-radius: 6px; border: 1px solid #3a3f4b; }
  input { background: #1e2129; color: inherit; margin-bottom: 0.75rem; }
  button { background: #3d6fd8; color: #fff; border: 0; cursor: pointer; }
  .error { color: #ff8a80; margin: 0 0 0.75rem; }
</style>
</head>
<body><main>${body}</main></body>
</html>`;
}

function loginPage(error) {
  return page('GM login', `
<h1>Weather &amp; Time</h1>
${error ? `<p class="error">${escapeHtml(error)}</p>` : ''}
<form method="post" action="/login">
  <input type="password" name="password" placeholder="GM password" autofocus required />
  <button type="submit">Log in</button>
</form>`);
}

const NO_ACCESS_PAGE = page('No access', `
<h1>No access</h1>
<p>Open the display link from the GM panel's Tablet Display tile.</p>`);

// env: usually process.env. Returns the access-control object server.js uses.
function createAuth(env) {
  const password = env.GM_PASSWORD || '';
  const enabled = password.length > 0;

  if (!enabled) {
    return {
      enabled: false,
      mount() {},
      roleFor() { return 'gm'; },
      verifyUpgrade() { return 'gm'; },
      allowMessage() { return true; },
      displayPath() { return '/display'; }
    };
  }

  const secret = env.SESSION_SECRET || '';
  const displayKey = env.DISPLAY_KEY || '';
  const missing = [];
  if (secret.length < 16) missing.push('SESSION_SECRET (16+ characters)');
  if (displayKey.length < 16) missing.push('DISPLAY_KEY (16+ characters)');
  if (missing.length) {
    throw new Error(`GM_PASSWORD is set, so login is on, but these are missing or too short: ${missing.join(', ')}`);
  }

  const sign = (role, value) =>
    crypto.createHmac('sha256', secret).update(`${role}\n${value}`).digest('base64url');
  const gmToken = sign('gm', password);
  const displayToken = sign('display', displayKey);

  function roleFor(req) {
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[GM_COOKIE] && safeEqual(cookies[GM_COOKIE], gmToken)) return 'gm';
    if (cookies[DISPLAY_COOKIE] && safeEqual(cookies[DISPLAY_COOKIE], displayToken)) return 'display';
    return null;
  }

  function setCookie(req, res, name, value, maxAge) {
    const parts = [`${name}=${value}`, 'Path=/', `Max-Age=${maxAge}`, 'HttpOnly', 'SameSite=Lax'];
    if (isHttps(req)) parts.push('Secure');
    res.append('Set-Cookie', parts.join('; '));
  }

  function mount(app) {
    app.get('/login', (req, res) => {
      if (roleFor(req) === 'gm') return res.redirect('/gm');
      res.type('html').send(loginPage());
    });

    app.post('/login', formBody(2048), (req, res) => {
      const given = (req.body && req.body.password) || '';
      if (safeEqual(given, password)) {
        setCookie(req, res, GM_COOKIE, gmToken, GM_MAX_AGE_S);
        return res.redirect(303, '/gm');
      }
      // A fixed pause on every failure slows down guessing without needing
      // any per-client bookkeeping.
      setTimeout(() => {
        res.status(401).type('html').send(loginPage('Wrong password.'));
      }, FAILED_LOGIN_DELAY_MS);
    });

    app.post('/logout', (req, res) => {
      res.append('Set-Cookie', `${GM_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`);
      res.redirect(303, '/login');
    });

    app.use('/gm', (req, res, next) => {
      if (roleFor(req) === 'gm') return next();
      res.redirect('/login');
    });

    app.use('/display', (req, res, next) => {
      if (typeof req.query.key === 'string') {
        if (safeEqual(req.query.key, displayKey)) {
          setCookie(req, res, DISPLAY_COOKIE, displayToken, DISPLAY_MAX_AGE_S);
          // Drop the key from the address bar so it isn't left on screen.
          return res.redirect('/display/');
        }
        return res.status(403).type('html').send(NO_ACCESS_PAGE);
      }
      if (roleFor(req)) return next();
      res.status(403).type('html').send(NO_ACCESS_PAGE);
    });

    app.use('/shared', (req, res, next) => {
      if (roleFor(req)) return next();
      res.status(403).end();
    });
  }

  // Called from the WebSocketServer's verifyClient. Returns the role, or null
  // to refuse the upgrade. The Origin check stops another website from
  // opening a socket with the visitor's cookies attached.
  function verifyUpgrade(req) {
    const origin = req.headers.origin;
    if (origin) {
      let host;
      try {
        host = new URL(origin).host;
      } catch (e) {
        return null;
      }
      if (host !== req.headers.host) return null;
    }
    return roleFor(req);
  }

  function allowMessage(role, msg) {
    if (role === 'gm') return true;
    if (role === 'display') return !!msg && DISPLAY_MESSAGES.has(msg.type);
    return false;
  }

  return {
    enabled: true,
    mount,
    roleFor,
    verifyUpgrade,
    allowMessage,
    displayPath() { return `/display?key=${encodeURIComponent(displayKey)}`; }
  };
}

module.exports = { createAuth, parseCookies, DISPLAY_MESSAGES };
