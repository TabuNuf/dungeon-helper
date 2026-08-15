// HorizonUI — a static silhouette along the bottom of the scene, purely so
// the sun and moon (CelestialUI) have something to visibly pass behind
// before they leave the screen. Without this, "sunset" was just the disc
// sliding off the bottom edge of an otherwise empty sky -- see TODO.md
// item 1. No state drives this; the shape and height never change.
(function () {
  const HorizonUI = {
    id: 'horizon',
    el: null,

    mount(container) {
      this.el = document.createElement('div');
      this.el.id = 'horizon-line';
      container.appendChild(this.el);
      return this.el;
    },

    renderDisplay() {},

    destroy() {
      if (this.el) this.el.remove();
      this.el = null;
    }
  };

  window.WT.registerDisplayModule(HorizonUI);
})();
