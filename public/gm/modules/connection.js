// ConnectionUI — the header connection badge and the "Tablet Display" URL
// panel. Like its display-side counterpart, the badge doesn't reflect
// server state (there's no such thing as "connection state" in
// engine.serialize()); it reacts to the WebSocket itself, so gm.js
// feature-detects setConnected(bool) and calls it from the socket's
// open/close handlers instead of routing it through renderGM.
//
// The badge mounts into the page's #header-badge-slot, a small fixed
// anchor point in the shell markup, rather than into the panel grid — the
// one place this module reaches outside the container it's given.
(function () {
  const ConnectionUI = {
    id: 'connection',
    name: 'Tablet Display',
    badge: null,

    mount(container) {
      this.badge = document.createElement('div');
      this.badge.id = 'conn-badge';
      this.badge.className = 'badge offline';
      this.badge.textContent = 'connecting…';
      const slot = document.getElementById('header-badge-slot');
      if (slot) slot.appendChild(this.badge);

      const section = document.createElement('section');
      section.className = 'panel';
      section.id = 'display-panel';
      section.innerHTML = `
        <h2>Tablet Display</h2>
        <p>Open this address in the tablet's browser, on the same network:</p>
        <div class="row">
          <input type="text" id="display-url" readonly />
          <button id="copy-url-btn">Copy</button>
        </div>
      `;
      container.appendChild(section);

      const displayUrl = section.querySelector('#display-url');
      const copyUrlBtn = section.querySelector('#copy-url-btn');
      displayUrl.value = `${location.protocol}//${location.host}/display`;
      copyUrlBtn.addEventListener('click', () => {
        displayUrl.select();
        navigator.clipboard?.writeText(displayUrl.value).catch(() => {});
      });

      this.root = section;
      return section;
    },

    renderGM(state, send) {},

    setConnected(connected) {
      this.badge.textContent = connected ? 'connected' : 'reconnecting…';
      this.badge.className = connected ? 'badge online' : 'badge offline';
    },

    destroy() {
      if (this.badge) this.badge.remove();
      if (this.root) this.root.remove();
      this.badge = this.root = null;
    }
  };

  window.WT.registerGMModule(ConnectionUI);
})();
