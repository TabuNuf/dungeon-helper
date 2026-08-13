// ConnectionStatusUI — the "Reconnecting…" banner. Unlike every other
// display module this doesn't react to server state at all; it reacts to
// the WebSocket connection itself. display.js feature-detects a
// setConnected(bool) method and calls it from the socket's open/close
// handlers, so this is the one module that opts into that extra hook.
//
// One deliberate fix while extracting this: in the pre-refactor markup
// #connection-status was a DOM child of #hud, so its `top`/`right`
// positioning was relative to the HUD's own (short, bottom-anchored) box
// rather than the full screen — the banner would have appeared just above
// the clock instead of in the top-right corner the CSS values clearly
// intend. It's mounted as its own top-level element here instead, which
// is the only behavior change in this step and is rarely visible anyway
// (it's hidden except during a real disconnect).
(function () {
  const ConnectionStatusUI = {
    id: 'connectionStatus',
    el: null,

    mount(container) {
      this.el = document.createElement('div');
      this.el.id = 'connection-status';
      this.el.className = 'hidden';
      this.el.textContent = 'Reconnecting…';
      container.appendChild(this.el);
      return this.el;
    },

    renderDisplay(state, info) {},

    setConnected(connected) {
      this.el.classList.toggle('hidden', connected);
    },

    destroy() {
      if (this.el) this.el.remove();
      this.el = null;
    }
  };

  window.WT.registerDisplayModule(ConnectionStatusUI);
})();
