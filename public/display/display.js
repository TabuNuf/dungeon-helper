// The tablet display shell. Owns only what genuinely can't belong to one
// visual piece: the WebSocket connection, the game-time interpolation
// between server updates, the requestAnimationFrame loop, and the loop
// over registered UI modules (see public/display/modules/*.js and
// Specification/ARCHITECTURE.md's UIModule contract).
//
// describeGameTime() is computed once per frame here, not per module, and
// passed into renderDisplay(state, info) so modules don't each redo it.
(function () {
  const scene = document.getElementById('scene');

  // Static scene chrome that isn't owned by any one feature and never
  // changes based on state or being torn out of the module list.
  const vignette = document.createElement('div');
  vignette.id = 'vignette';
  scene.appendChild(vignette);

  const modules = window.WT.displayModules;
  modules.forEach((mod) => mod.mount(scene));

  // Fullscreen, YouTube-style: double-click anywhere on the scene toggles
  // it. Owned by the shell (DisplayShell), not by any content module,
  // since it's about the viewport itself rather than anything drawn in
  // it. The fullscreenchange listener keeps things honest if the user
  // leaves fullscreen with the keyboard/gesture instead of a second
  // double-click.
  scene.addEventListener('dblclick', () => {
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else if (scene.requestFullscreen) {
      scene.requestFullscreen().catch(() => {});
    }
  });
  document.addEventListener('fullscreenchange', () => {
    scene.classList.toggle('is-fullscreen', !!document.fullscreenElement);
  });

  let ws = null;
  let latestState = null;
  let baseGameTime = 0;
  let baseReceivedAt = 0;

  // The one exception to "the display is read-only": BattleUI's optional
  // on-screen "Done" button, gated by battle.showPlayerControls, sends
  // battle.advanceTurn the same way the GM panel's Next Turn button does.
  function send(msg) {
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  }

  function setConnected(connected) {
    modules.forEach((mod) => {
      if (typeof mod.setConnected === 'function') mod.setConnected(connected);
    });
  }

  function connect() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}`);

    ws.addEventListener('open', () => setConnected(true));

    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      if (msg.type === 'state') {
        latestState = msg.data;
        baseGameTime = msg.data.world.environment.time.gameTime;
        baseReceivedAt = performance.now();
      }
    });

    ws.addEventListener('close', () => {
      setConnected(false);
      setTimeout(connect, 2000);
    });

    ws.addEventListener('error', () => ws.close());
  }

  function currentGameTime() {
    if (!latestState) return Date.now();
    if (!latestState.world.environment.time.running || latestState.world.environment.time.speedMultiplier === 0) return baseGameTime;
    const elapsedReal = performance.now() - baseReceivedAt;
    return baseGameTime + elapsedReal * latestState.world.environment.time.speedMultiplier;
  }

  function render() {
    if (!latestState) {
      requestAnimationFrame(render);
      return;
    }

    const gameTime = currentGameTime();
    const info = window.WT.describeGameTime(
      gameTime, latestState.world.environment.season.daylightWindow, latestState.world.environment.time, latestState.world.environment.moon.window
    );

    modules.forEach((mod) => mod.renderDisplay(latestState, info, send));

    requestAnimationFrame(render);
  }

  // No initial setConnected() call: ConnectionStatusUI.mount() already
  // starts hidden, matching the old markup's default, and nothing should
  // show a "Reconnecting…" banner before the first connection attempt has
  // even had a chance to succeed.
  connect();
  requestAnimationFrame(render);
})();
