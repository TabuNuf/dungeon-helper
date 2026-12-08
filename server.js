// Node built-ins only: no npm packages at runtime. lib/http.js and
// lib/websocket.js stand in for Express and ws.
const http = require('http');
const os = require('os');
const path = require('path');
const { DATA_DIR, OLD_DATA_DIRS, migrateLegacyData } = require('./engine/dataDir');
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

// Starts the whole server: migrates old data, builds the engine, serves the
// pages and the WebSocket, and starts the tick and save timers. Used by
// `node server.js` (bottom of this file) and by the desktop app
// (desktop/main.js), which runs it inside Electron's main process.
//
// Resolves once listening, with `stop()`, which saves and closes everything
// without exiting the process -- the caller decides that. Rejects if the port
// can't be opened (EADDRINUSE when another server already has it).
//
// Options:
//   port     default PORT from the environment, else 3000
//   env      where auth reads GM_PASSWORD etc., default process.env
//   backlog  mount the backlog editor (tools/todosApi.js), default true. The
//            packaged app turns it off: it has no todos/ folder to edit.
//   log      something with log() and warn(), default console
//   migrate  move old save files into the data folder first, default true.
//            Tests turn it off so they can never move real files.
function startServer({ port = Number(process.env.PORT) || 3000, env = process.env, backlog = true, log = console, migrate = true } = {}) {
  // Login is off unless GM_PASSWORD is set; see auth.js.
  const auth = createAuth(env);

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

  // Before anything reads them: an install from before the data folder
  // existed still has save-state.json and user-content/ next to this file.
  // Move them once. The same goes for the data folders under the app's old
  // names (Storm Haven, then Weather And Time). See engine/dataDir.js.
  for (const from of migrate ? [__dirname, ...OLD_DATA_DIRS] : []) {
    const migration = migrateLegacyData(from);
    for (const name of migration.moved) log.log(`Moved ${name} from ${from} into ${DATA_DIR}`);
    for (const p of migration.leftBehind) {
      log.warn(`Not moved, the data folder already has its own copy: ${p}`);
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

  // This machine's addresses on the local network, so the GM panel opened
  // as localhost can still show the tablet an address it can reach. IPv4
  // only: that is what a person types into a tablet.
  function lanOrigins() {
    const out = [];
    for (const addrs of Object.values(os.networkInterfaces())) {
      for (const a of addrs || []) {
        if (a.family === 'IPv4' && !a.internal) out.push(`http://${a.address}:${port}`);
      }
    }
    return out;
  }

  // The address the GM panel's Tablet Display tile offers to copy. With
  // login on it carries the display key, so it's only served behind the GM
  // login.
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
  // whenever login is on (i.e. when the app is hosted), and in the packaged
  // desktop app.
  const backlogOn = backlog && !auth.enabled;
  if (backlogOn) mountTodosApi(app);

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

  let tickTimer = null;
  let saveTimer = null;
  let stopped = false;

  // Saves, then closes every connection and the listener. Only an
  // ungraceful crash (not covered by any caller of this) can lose up to
  // SAVE_INTERVAL_MS worth of state.
  function stop() {
    if (stopped) return Promise.resolve();
    stopped = true;
    clearInterval(tickTimer);
    clearInterval(saveTimer);
    saveSnapshot(engine.persistable());
    wss.clients.forEach((client) => client.close(1001));
    return new Promise((resolve) => {
      server.close(() => resolve());
      if (server.closeAllConnections) server.closeAllConnections();
    });
  }

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '0.0.0.0', () => {
      server.off('error', reject);
      port = server.address().port; // the real one, when asked for port 0

      // Advance the simulation once a second and push updates to every
      // connected client (GM panel and any number of tablet displays).
      tickTimer = setInterval(() => {
        engine.tick();
        broadcast();
      }, 1000);
      saveTimer = setInterval(() => saveSnapshot(engine.persistable()), SAVE_INTERVAL_MS);

      const gmUrl = `http://localhost:${port}/gm`;
      log.log('Dungeon Helper server running.');
      log.log(`GM control panel: ${gmUrl}`);
      log.log(`Data folder:      ${DATA_DIR}`);
      if (auth.enabled) {
        log.log('Login is on. The display link with its key is in the GM panel\'s Tablet Display tile.');
      } else {
        const lan = lanOrigins();
        log.log(`Tablet display:   ${lan.length ? `${lan[0]}/display` : `http://localhost:${port}/display`}`);
        if (backlogOn) log.log(`Backlog editor:   http://localhost:${port}/gm/todos.html`);
      }
      resolve({ port, gmUrl, lanOrigins, stop });
    });
  });
}

const SAVE_INTERVAL_MS = 30 * 1000;

module.exports = { startServer };

// `node server.js` / `npm start`: run until Ctrl+C or SIGTERM, saving on the
// way out.
if (require.main === module) {
  startServer().then(
    ({ stop }) => {
      const saveAndExit = () => stop().then(() => process.exit(0));
      process.on('SIGINT', saveAndExit);
      process.on('SIGTERM', saveAndExit);
    },
    (err) => {
      console.error(err.code === 'EADDRINUSE'
        ? `Port ${err.port} is already in use. Is another copy of the server running?`
        : err);
      process.exit(1);
    }
  );
}
