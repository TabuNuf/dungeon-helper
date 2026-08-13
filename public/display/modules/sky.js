// SkyUI — the #sky gradient and the #stars layer. Everything about "what
// color is the background right now" lives here; step 5 adds the
// crossfade on top of this same module.
//
// UIModule contract (see Specification/ARCHITECTURE.md and build-plan.md
// step 3): mount(container) builds this module's own DOM, appends it into
// container, and returns its root node. renderDisplay(state, info) is
// called once per animation frame with the latest server state and the
// info object display.js already computed via WT.describeGameTime, so no
// module has to recompute it. destroy() undoes mount().
(function () {
  const SkyUI = {
    id: 'sky',
    root: null,
    sky: null,
    stars: null,

    mount(container) {
      this.root = document.createElement('div');
      this.sky = document.createElement('div');
      this.sky.id = 'sky';
      this.stars = document.createElement('div');
      this.stars.id = 'stars';
      this.root.appendChild(this.sky);
      this.root.appendChild(this.stars);
      container.appendChild(this.root);
      return this.root;
    },

    renderDisplay(state, info) {
      let phase = 'sky-night';
      if (info.isDaytime) {
        if (info.dayProgress < 0.12) phase = 'sky-dawn';
        else if (info.dayProgress > 0.88) phase = 'sky-dusk';
        else phase = 'sky-day';
      }
      if (!this.sky.classList.contains(phase)) {
        this.sky.className = phase;
      }
      this.stars.classList.toggle('visible', !info.isDaytime);
    },

    destroy() {
      if (this.root) this.root.remove();
      this.root = this.sky = this.stars = null;
    }
  };

  window.WT.registerDisplayModule(SkyUI);
})();
