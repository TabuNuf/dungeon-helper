// The GM panel shell. Owns only the WebSocket connection and the loop
// over registered UI modules (see public/gm/modules/*.js). Everything
// else — the clock controls, the weather controls, the connection badge
// and display-url box — is a module now.
//
// Every module mounts and stays mounted for the whole session. Which of
// them are visible is a separate concern owned by pages.js, which tags
// each mounted panel by module id and drives it from a saved page.
(function () {
  const main = document.getElementById('gm-panels');
  const modules = window.WT.gmModules;
  modules.forEach((mod) => {
    mod.mount(main);
    Array.from(main.children).forEach((el) => {
      if (!el.dataset.moduleId) el.dataset.moduleId = mod.id;
    });
  });

  window.WT.GMPages.init(main, modules);

  let ws = null;
  let latestState = null;

  function send(msg) {
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  }

  function setConnected(connected) {
    modules.forEach((mod) => {
      if (typeof mod.setConnected === 'function') mod.setConnected(connected);
    });
  }

  function render() {
    if (!latestState) return;
    modules.forEach((mod) => mod.renderGM(latestState, send));
  }

  function connect() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}`);

    ws.addEventListener('open', () => setConnected(true));

    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      if (msg.type === 'state') {
        latestState = msg.data;
        render();
      }
    });

    ws.addEventListener('close', () => {
      setConnected(false);
      setTimeout(connect, 2000);
    });

    ws.addEventListener('error', () => ws.close());
  }

  connect();
})();
