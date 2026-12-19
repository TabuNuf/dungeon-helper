# Going online: fix list

Started 2026-08-13. Dungeon Helper currently runs local-only (LAN), with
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

**Done 2026-11-15** (`auth.js`, `verifyClient` in `server.js`), together
with 2, 2b and 3. Details in `Specification/ARCHITECTURE.md`, "Access
control".

## 2. Add a password gate

Decide whether just `/gm` needs a login, or `/display` too. Simplest:
HTTP Basic Auth via `express-basic-auth`, username/password from
environment variables. Nicer: a small login form + session cookie via
`express-session`, which also gives you something to check in step 1.

**Decided 2026-11-15:** `/gm` gets a login form with a session cookie.
`/display` gets no login, but a secret link instead
(`/display?key=...`, key from an environment variable), so a tablet can
be set up once without typing a password. Opening the link sets a
cookie, and the WebSocket upgrade accepts either the GM session or that
display cookie. Display connections must stay limited: `display.js`
does send messages (e.g. `battle.advanceTurn` from
`public/display/modules/battle.js`), so the server needs an allowlist of
the message types a display connection may send, and drops the rest.
Changing the key in the environment invalidates every old link.
Done: built without `express-session`, using HMAC-signed cookies from
Node's `crypto`, so no new dependency.

## 2b. Keep the backlog editor off the public server

`tools/todosApi.js` is mounted on every server and lets a browser edit
files under `todos/`. Mount it only when running locally (e.g. behind an
environment flag), or at minimum behind the GM login.

Done: not mounted while login is on, and since 2026-12-18 removed altogether
(the backlog moved to the Doit board).

## 3. Move secrets to environment variables

Once step 2 exists there's a username/password (and possibly a session
secret) that must not be hardcoded in `server.js` or committed to git.
Read them from `process.env` and set them on whichever host you pick.

Done: `GM_PASSWORD`, `SESSION_SECRET`, `DISPLAY_KEY`. Setting
`GM_PASSWORD` turns login on; the server refuses to start if the other
two are missing or under 16 characters.

## 4. Pick a host and write its deploy config

Needs a host that keeps a Node process running continuously (not
serverless/functions) since state lives in memory and WebSocket
connections stay open. Fly.io or Railway are the least fiddly; a small
VPS (Hetzner/DigitalOcean) gives more control but means managing TLS and
process supervision yourself. Write the Dockerfile or Procfile the
chosen host expects.

**Decided 2026-11-15:** no third-party dependencies, which rules out
both npm packages and hosting platforms like Fly.io or Railway. Express
and ws are replaced by `lib/http.js` and `lib/websocket.js` (Node
built-ins only), so the server needs nothing but Node 18.11+. Simply.com
web hosting (the "web space" / Basic Suite products) can't run it: their
FAQ says Node there is for building static sites and can't run apps that
listen on a port. The route left is a small VPS running Node, with a
domain pointed at it, which makes item 5 required.

## 5. Add process supervision (self-hosted only)

If you go the VPS route: pm2 or a systemd service so the server restarts
itself after a crash or reboot. Not needed on a managed PaaS.

## 6. Decide what happens to state on restart

Done: `engine/persistence.js` saves to `save-state.json` every 30
seconds and on shutdown, and reloads it on startup. What remains for
hosting: `save-state.json` and `user-content/` are written to local
disk, so the host needs a persistent volume mounted for them, or every
deploy wipes the saved game and uploads.

Since 2026-11-19 both live in a data folder outside the code folder
(`engine/dataDir.js`; `~/.local/share/dungeon-helper/` by default on
Linux). On the VPS, set `WT_DATA_DIR` to a folder outside the deployed
code, so redeploying the code can't remove it.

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
