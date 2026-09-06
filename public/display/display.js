// The tablet display shell. Owns only what genuinely can't belong to one
// visual piece: the WebSocket connection, the requestAnimationFrame loop,
// and the loop over registered UI modules (see public/display/modules/*.js
// and Specification/ARCHITECTURE.md's UIModule contract).
//
// It reads no module's state slice and knows no module's id. The per-frame
// `info` object every module renders from — the interpolated game time and
// the describeGameTime() values derived from it — belongs to TimeInfoUI,
// which registers first and publishes it on window.WT.timeInfo. The shell
// just forwards whatever is there, so a frame that runs without TimeInfoUI
// hands every module a null `info` instead of throwing.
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

  // The other optional module hook, alongside setConnected: fired once per
  // state message rather than once per frame, for the modules that need to
  // know when a state arrived and not just what it says. TimeInfoUI uses it
  // to timestamp the interpolation base at the instant of receipt.
  function setState(state) {
    latestState = state;
    modules.forEach((mod) => {
      if (typeof mod.onState === 'function') mod.onState(state);
    });
  }

  function connect() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}`);

    ws.addEventListener('open', () => setConnected(true));

    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      if (msg.type === 'state') setState(msg.data);
    });

    ws.addEventListener('close', () => {
      setConnected(false);
      setTimeout(connect, 2000);
    });

    ws.addEventListener('error', () => ws.close());
  }

  function render() {
    if (!latestState) {
      requestAnimationFrame(render);
      return;
    }

    // window.WT.timeInfo is read fresh per module, not hoisted out of the
    // loop, because TimeInfoUI sets it during its own renderDisplay and is
    // registered first — so every module after it sees this frame's value.
    modules.forEach((mod) => mod.renderDisplay(latestState, window.WT.timeInfo, send));

    requestAnimationFrame(render);
  }

  // No initial setConnected() call: ConnectionStatusUI.mount() already
  // starts hidden, matching the old markup's default, and nothing should
  // show a "Reconnecting…" banner before the first connection attempt has
  // even had a chance to succeed.
  connect();
  requestAnimationFrame(render);
})();
