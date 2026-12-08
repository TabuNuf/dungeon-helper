// Node built-ins only: no npm packages at runtime. lib/http.js and
// lib/websocket.js stand in for Express and ws.
const http = require('http');
const os = require('os');
const path = require('path');
const { DATA_DIR, OLD_DATA_DIR, migrateLegacyData } = require('./engine/dataDir');
const { createApp, serveStatic } = require('./lib/http');
const { WebSocketServer } = require('./lib/websocket');
const { GameEngine } = require('./engine/gameEngine');
const { loadSnapshot, saveSnapshot } = require('./engine/persistence');
const { ClockModule } = require('./modules/time');
const { SeasonModule } = require('./modules/season');
const { MoonModule } = require('./modules/moon');
const { RegionModule } = require('./modules/region');
const { WeatherModule } = require('./modules/weather');
const { FoodModule } = require('./modules/food');
const { EncounterModule } = require('./modules/encounter');
const { CharacterModule } = require('./modules/characters');
const { BattleModule } = require('./modules/battle');
const { TreasureModule } = require('./modules/treasure');
const { SoundModule } = require('./modules/sound');
const { GraphicsThemeModule } = require('./modules/theme');
const { mountTodosApi } = require('./tools/todosApi');
const { createAuth } = require('./auth');

const PORT = process.env.PORT || 3000;

// Login is off unless GM_PASSWORD is set; see auth.js.
const auth = createAuth(process.env);

const app = createApp();
const server = http.createServer(app);
const wss = new WebSocketServer({
  server,
  verifyClient: ({ req }, done) => {
    const role = auth.verifyUpgrade(req);
    if (!role) return done(false, 401, 'Unauthorized');
    req.wtRole = role;
    done(true);
  }
});

// Before anything reads them: an install from before the data folder existed
// still has save-state.json and user-content/ next to this file. Move them
// once. The same goes for the data folder under the app's old name (Weather
// And Time). See engine/dataDir.js.
for (const from of [__dirname, OLD_DATA_DIR].filter(Boolean)) {
  const migration = migrateLegacyData(from);
  for (const name of migration.moved) console.log(`Moved ${name} from ${from} into ${DATA_DIR}`);
  for (const p of migration.leftBehind) {
    console.warn(`Not moved, the data folder already has its own copy: ${p}`);
  }
}

const engine = new GameEngine();
// Restore whatever was saved last time (see engine/persistence.js), if
// anything -- registerModule() below applies each module's slice of it
// right after that module's own init(), so restored values are in place
// before any later-registered module reads them.
engine.loadSnapshot(loadSnapshot());
engine.registerModule(new ClockModule());
engine.registerModule(new SeasonModule());
engine.registerModule(new MoonModule());
engine.registerModule(new RegionModule());
engine.registerModule(new WeatherModule());
engine.registerModule(new FoodModule());
engine.registerModule(new EncounterModule());
engine.registerModule(new CharacterModule());
engine.registerModule(new BattleModule());
engine.registerModule(new TreasureModule());
engine.registerModule(new SoundModule());
engine.registerModule(new GraphicsThemeModule());
// Every world-state path a module said it reads must have an owner. A
// mismatch is a crash here, at startup, rather than an undefined that
// surfaces three sessions later -- see engine/worldState.js.
engine.verifyDeclarations();


// Must come before the static routes: it puts the login check in front of
// /gm, /display and /shared.
auth.mount(app);

// This machine's addresses on the local network, so the GM panel opened as
// localhost can still show the tablet an address it can reach. IPv4 only:
// that is what a person types into a tablet.
function lanOrigins() {
  const out = [];
  for (const addrs of Object.values(os.networkInterfaces())) {
    for (const a of addrs || []) {
      if (a.family === 'IPv4' && !a.internal) out.push(`http://${a.address}:${PORT}`);
    }
  }
  return out;
}

// The address the GM panel's Tablet Display tile offers to copy. With login
// on it carries the display key, so it's only served behind the GM login.
app.get('/gm/display-link.json', (req, res) => {
  res.json({ path: auth.displayPath(), lanOrigins: lanOrigins() });
});

app.use('/gm', serveStatic(path.join(__dirname, 'public/gm')));
app.use('/display', serveStatic(path.join(__dirname, 'public/display')));
app.use('/shared', serveStatic(path.join(__dirname, 'public/shared')));
app.get('/', (req, res) => res.redirect('/gm'));

// Backlog editor at /gm/todos.html -- a local dev tool over the files in
// todos/, not part of the game engine or the module system. See
// tools/todosApi.js. It writes files on the server, so it's left off
// whenever login is on (i.e. when the app is hosted).
if (!auth.enabled) mountTodosApi(app);

// The wire payload carries `world` -- every migrated module's state,
// namespaced by domain (state.world.environment.weather.temperatureC) --
// alongside the remaining unmigrated modules' own slices, still keyed by
// module id. serverNow isn't module state, so it rides alongside `data` on
// the envelope rather than inside it.
function statePayload() {
  return { type: 'state', data: engine.serialize(), serverNow: Date.now() };
}

function broadcast() {
  const payload = JSON.stringify(statePayload());
  wss.clients.forEach((client) => {
    if (client.readyState === client.OPEN) client.send(payload);
  });
  // One-shot notifications are delivered exactly once, to whoever was
  // connected at this moment. Drained here rather than inside serialize()
  // so that the save interval, which also serializes, cannot swallow one.
  engine.outbox.clear();
}

wss.on('connection', (ws, req) => {
  // 'gm' or 'display', decided by verifyClient above. With login off it's
  // always 'gm'.
  const role = req.wtRole;

  // Send current state immediately to the newly connected client.
  ws.send(JSON.stringify(statePayload()));

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch (e) {
      return;
    }
    if (!auth.allowMessage(role, msg)) return;
    // msg.type is namespaced 'moduleId.action' (e.g. 'time.setSpeed',
    // 'region.setRegion'); the engine routes it to the right module.
    engine.handleMessage(msg);
    broadcast();
  });
});

// Advance the simulation once a second and push updates to every connected
// client (GM panel and any number of tablet displays).
setInterval(() => {
  engine.tick();
  broadcast();
}, 1000);

const SAVE_INTERVAL_MS = 30 * 1000;
setInterval(() => saveSnapshot(engine.persistable()), SAVE_INTERVAL_MS);

// Covers the common "stop the server with Ctrl+C" case with an up-to-date
// save, so only an ungraceful crash (not caught here) can lose up to
// SAVE_INTERVAL_MS worth of state.
function saveAndExit() {
  saveSnapshot(engine.persistable());
  process.exit(0);
}
process.on('SIGINT', saveAndExit);
process.on('SIGTERM', saveAndExit);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Storm Haven server running.`);
  console.log(`GM control panel: http://localhost:${PORT}/gm`);
  console.log(`Data folder:      ${DATA_DIR}`);
  if (auth.enabled) {
    console.log('Login is on. The display link with its key is in the GM panel\'s Tablet Display tile.');
  } else {
    const lan = lanOrigins();
    console.log(`Tablet display:   ${lan.length ? `${lan[0]}/display` : `http://localhost:${PORT}/display`}`);
    console.log(`Backlog editor:   http://localhost:${PORT}/gm/todos.html`);
  }
});
