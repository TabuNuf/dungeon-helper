const express = require('express');
const http = require('http');
const { WebSocketServer } = require('ws');
const path = require('path');
const { GameEngine } = require('./engine/gameEngine');
const { ClockModule } = require('./modules/clockModule');
const { SeasonModule } = require('./modules/seasonModule');
const { RegionModule } = require('./modules/regionModule');
const { WeatherModule } = require('./modules/weatherModule');
const { FoodModule } = require('./modules/foodModule');
const { EncounterModule } = require('./modules/encounterModule');
const { SoundModule } = require('./modules/soundModule');
const { GraphicsThemeModule } = require('./modules/graphicsThemeModule');

const PORT = process.env.PORT || 3000;

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

const engine = new GameEngine();
engine.registerModule(new ClockModule());
engine.registerModule(new SeasonModule());
engine.registerModule(new RegionModule());
engine.registerModule(new WeatherModule());
engine.registerModule(new FoodModule());
engine.registerModule(new EncounterModule());
engine.registerModule(new SoundModule());
engine.registerModule(new GraphicsThemeModule());

app.use('/gm', express.static(path.join(__dirname, 'public/gm')));
app.use('/display', express.static(path.join(__dirname, 'public/display')));
app.use('/shared', express.static(path.join(__dirname, 'public/shared')));
app.get('/', (req, res) => res.redirect('/gm'));

// The wire payload is now nested by module id (state.time, state.weather,
// ...) instead of flat. serverNow isn't module state, so it rides
// alongside `data` on the envelope rather than inside it.
function statePayload() {
  return { type: 'state', data: engine.serialize(), serverNow: Date.now() };
}

function broadcast() {
  const payload = JSON.stringify(statePayload());
  wss.clients.forEach((client) => {
    if (client.readyState === client.OPEN) client.send(payload);
  });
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

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Weather and Time server running.`);
  console.log(`GM control panel: http://localhost:${PORT}/gm`);
  console.log(`Tablet display:   http://localhost:${PORT}/display`);
  console.log(`On your local network, replace "localhost" with this computer's LAN IP.`);
});
