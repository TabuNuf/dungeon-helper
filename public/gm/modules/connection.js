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
    addr: null,

    mount(container) {
      // The tablet address, in the header so it's on screen whichever page
      // the GM is on (the tile below lives on Setup). It shows the address
      // without the display key; clicking copies the full link.
      this.addr = document.createElement('button');
      this.addr.type = 'button';
      this.addr.id = 'tablet-addr';
      this.addr.title = 'Address to open on the tablet. Click to copy.';

      this.badge = document.createElement('div');
      this.badge.id = 'conn-badge';
      this.badge.className = 'badge offline';
      this.badge.textContent = 'connecting…';
      const slot = document.getElementById('header-badge-slot');
      if (slot) slot.append(this.addr, this.badge);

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
      const addr = this.addr;
      const setUrl = (url) => {
        displayUrl.value = url;
        // Shown short: no scheme, no ?key=..., which is long and secret.
        addr.textContent = `Tablet: ${url.replace(/^https?:\/\//, '').replace(/\?.*$/, '')}`;
      };
      setUrl(`${location.protocol}//${location.host}/display`);
      // When the server has login on, the real link carries the display
      // key, which only the server knows; see auth.js. When this page was
      // opened as localhost (the desktop launcher does that), localhost is
      // useless to the tablet, so the server's LAN address is used instead.
      const onThisMachine = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
      fetch('/gm/display-link.json')
        .then((res) => (res.ok ? res.json() : null))
        .then((link) => {
          if (!link || !link.path) return;
          const lan = Array.isArray(link.lanOrigins) ? link.lanOrigins : [];
          const origin = onThisMachine && lan.length ? lan[0] : `${location.protocol}//${location.host}`;
          setUrl(`${origin}${link.path}`);
        })
        .catch(() => {});
      copyUrlBtn.addEventListener('click', () => {
        displayUrl.select();
        navigator.clipboard?.writeText(displayUrl.value).catch(() => {});
      });
      addr.addEventListener('click', () => {
        const label = addr.textContent;
        navigator.clipboard?.writeText(displayUrl.value)
          .then(() => {
            addr.textContent = 'Copied';
            setTimeout(() => { if (addr.textContent === 'Copied') addr.textContent = label; }, 1200);
          })
          .catch(() => {});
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
      if (this.addr) this.addr.remove();
      if (this.badge) this.badge.remove();
      if (this.root) this.root.remove();
      this.addr = this.badge = this.root = null;
    }
  };

  window.WT.registerGMModule(ConnectionUI);
})();
