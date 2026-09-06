const express = require('express');
const http = require('http');
const { WebSocketServer } = require('ws');
const path = require('path');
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

const PORT = process.env.PORT || 3000;

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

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


app.use('/gm', express.static(path.join(__dirname, 'public/gm')));
app.use('/display', express.static(path.join(__dirname, 'public/display')));
app.use('/shared', express.static(path.join(__dirname, 'public/shared')));
app.get('/', (req, res) => res.redirect('/gm'));

// Backlog editor at /gm/todos.html -- a local dev tool over the files in
// todos/, not part of the game engine or the module system. See
// tools/todosApi.js.
mountTodosApi(app);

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

wss.on('connection', (ws) => {
  // Send current state immediately to the newly connected client.
  ws.send(JSON.stringify(statePayload()));

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch (e) {
      return;
    }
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
  console.log(`Weather and Time server running.`);
  console.log(`GM control panel: http://localhost:${PORT}/gm`);
  console.log(`Tablet display:   http://localhost:${PORT}/display`);
  console.log(`Backlog editor:   http://localhost:${PORT}/gm/todos.html`);
  console.log(`On your local network, replace "localhost" with this computer's LAN IP.`);
});
