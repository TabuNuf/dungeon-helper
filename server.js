const express = require('express');
const http = require('http');
const { WebSocketServer } = require('ws');
const path = require('path');
const { GameEngine } = require('./engine/gameEngine');
const { ClockModule } = require('./modules/clockModule');
const { WeatherModule } = require('./modules/weatherModule');

const PORT = process.env.PORT || 3000;

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

const engine = new GameEngine();
engine.registerModule(new ClockModule());
engine.registerModule(new WeatherModule());

app.use('/gm', express.static(path.join(__dirname, 'public/gm')));
app.use('/display', express.static(path.join(__dirname, 'public/display')));
app.use('/shared', express.static(path.join(__dirname, 'public/shared')));
app.get('/', (req, res) => res.redirect('/gm'));

// Temporary scaffolding, deleted in step 2 once the client reads the
// engine's nested { time, weather } shape directly. Reassembles the old
// flat payload so public/ doesn't have to change yet.
function legacySerialize(engine) {
  const state = engine.serialize();
  const time = state.time;
  const weather = state.weather;
  return {
    climateId: weather.climateId,
    climateName: weather.climateName,
    availableClimates: weather.availableClimates,
    weatherOptions: weather.weatherOptions,
    currentWeather: weather.currentWeather,
    manualWeatherLock: weather.manualWeatherLock,
    speedMultiplier: time.speedMultiplier,
    running: time.running,
    gameTime: time.gameTime,
    serverNow: Date.now()
  };
}

function broadcast() {
  const payload = JSON.stringify({ type: 'state', data: legacySerialize(engine) });
  wss.clients.forEach((client) => {
    if (client.readyState === client.OPEN) client.send(payload);
  });
}

wss.on('connection', (ws) => {
  // Send current state immediately to the newly connected client.
  ws.send(JSON.stringify({ type: 'state', data: legacySerialize(engine) }));

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch (e) {
      return;
    }

    // Temporary scaffolding, deleted in step 2: translates the old flat
    // message types the client still sends into the engine's namespaced
    // 'module.action' form.
    switch (msg.type) {
      case 'setClimate':
        engine.handleMessage({ type: 'weather.setClimate', climateId: msg.climateId });
        break;
      case 'setWeather':
        engine.handleMessage({ type: 'weather.setWeather', weatherId: msg.weatherId });
        break;
      case 'releaseWeatherLock':
        engine.handleMessage({ type: 'weather.releaseWeatherLock' });
        break;
      case 'setSpeed':
        engine.handleMessage({ type: 'time.setSpeed', speedMultiplier: msg.speedMultiplier });
        break;
      case 'setRunning':
        engine.handleMessage({ type: 'time.setRunning', running: msg.running });
        break;
      case 'jumpMs':
        engine.handleMessage({ type: 'time.jumpMs', ms: msg.ms });
        break;
      case 'setGameTime':
        engine.handleMessage({ type: 'time.setGameTime', gameTime: msg.gameTime });
        break;
      default:
        return;
    }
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
