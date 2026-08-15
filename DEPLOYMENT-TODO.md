# Going online: fix list

Started 2026-08-13. Weather & Time currently runs local-only (LAN), with
no authentication anywhere. This list is the path to running it on a
permanent server with a login, broken into pieces you can fix one at a
time. Roughly ordered: do them top to bottom, but 1 and 2 are the ones
that actually matter before this ever goes on the open internet.

## 1. Gate the WebSocket connection, not just the page

Adding a password to the `/gm` page alone doesn't protect the game state.
The browser loads `/gm/index.html` over HTTP and separately opens a raw
WebSocket to the server (`new WebSocket(...)` in `gm.js` and
`display.js`); `wss.on('connection', ...)` in `server.js` accepts any
connection with no credential check. Anyone who knows (or guesses) the
server's address could open a WebSocket directly, skip the login page
entirely, and start sending `engine.handleMessage()` events to drive the
clock and weather.

Fix: check credentials during the WebSocket upgrade (read a cookie or
token set at login) before accepting the connection, not just on the
static routes.

## 2. Add a password gate

Decide whether just `/gm` needs a login, or `/display` too. Simplest:
HTTP Basic Auth via `express-basic-auth`, username/password from
environment variables. Nicer: a small login form + session cookie via
`express-session`, which also gives you something to check in step 1.

## 3. Move secrets to environment variables

Once step 2 exists there's a username/password (and possibly a session
secret) that must not be hardcoded in `server.js` or committed to git.
Read them from `process.env` and set them on whichever host you pick.

## 4. Pick a host and write its deploy config

Needs a host that keeps a Node process running continuously (not
serverless/functions) since state lives in memory and WebSocket
connections stay open. Fly.io or Railway are the least fiddly; a small
VPS (Hetzner/DigitalOcean) gives more control but means managing TLS and
process supervision yourself. Write the Dockerfile or Procfile the
chosen host expects.

## 5. Add process supervision (self-hosted only)

If you go the VPS route: pm2 or a systemd service so the server restarts
itself after a crash or reboot. Not needed on a managed PaaS.

## 6. Decide what happens to state on restart

Clock and weather live only in memory right now and reset to defaults on
every deploy or crash. Either accept that, or add something that
periodically saves state to disk/a small database and reloads it on
startup.

## 7. Point a domain at it (optional)

TLS comes free from Fly.io/Railway; self-hosted needs Let's Encrypt via
Caddy or certbot+nginx.

## 8. Basic abuse protection once it's public

Nothing validates incoming WebSocket messages before they reach
`engine.handleMessage()`. Once the server is reachable by anyone, add
basic shape/rate checks so a stray or malicious client can't spam it.

---

Check items off as you go. If you want help with any one of these, just
point at the numbered item and I'll pick it up from here.
