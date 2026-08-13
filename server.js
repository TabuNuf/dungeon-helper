const express = require('express');
const http = require('http');
const { WebSocketServer } = require('ws');
const path = require('path');
const { GameState } = require('./state/gameState');

const PORT = process.env.PORT || 3000;

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

const state = new GameState();

app.use('/gm', express.static(path.join(__dirname, 'public/gm')));
app.use('/display', express.static(path.join(__dirname, 'public/display')));
app.use('/shared', express.static(path.join(__dirname, 'public/shared')));
app.get('/', (req, res) => res.redirect('/gm'));

function broadcast() {
  const payload = JSON.stringify({ type: 'state', data: state.serialize() });
  wss.clients.forEach((client) => {
    if (client.readyState === client.OPEN) client.send(payload);
  });
}

wss.on('connection', (ws) => {
  // Send current state immediately to the newly connected client.
  ws.send(JSON.stringify({ type: 'state', data: state.serialize() }));

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch (e) {
      return;
    }

    switch (msg.type) {
      case 'setClimate':
        state.setClimate(msg.climateId);
        break;
      case 'setWeather':
        state.setWeather(msg.weatherId, true);
        break;
      case 'releaseWeatherLock':
        state.releaseWeatherLock();
        break;
      case 'setSpeed':
        state.setSpeed(msg.speedMultiplier);
        break;
      case 'setRunning':
        state.setRunning(msg.running);
        break;
      case 'jumpMs':
        state.jumpMs(msg.ms);
        break;
      case 'setGameTime':
        state.setGameTime(msg.gameTime);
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
  state.tick();
  broadcast();
}, 1000);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Weather and Time server running.`);
  console.log(`GM control panel: http://localhost:${PORT}/gm`);
  console.log(`Tablet display:   http://localhost:${PORT}/display`);
  console.log(`On your local network, replace "localhost" with this computer's LAN IP.`);
});
