// SkyUI — the sky gradient and the #stars layer.
//
// The gradient crossfades between phases using two stacked layers rather
// than transitioning a single element's background: CSS can't interpolate
// between two different gradient images, so a transition declared on one
// element's `background` never actually plays (see
// Specification/display-shell.md). One layer stays visible at a time; the
// other gets the incoming phase class while still hidden, then the two
// swap opacity over several seconds so the change reads as a slow, natural
// drift rather than a snap.
(function () {
  const PHASES = ['sky-night', 'sky-dawn', 'sky-day', 'sky-dusk'];

  const SkyUI = {
    id: 'sky',
    root: null,
    layerA: null,
    layerB: null,
    visibleLayer: null,
    currentPhase: null,
    stars: null,

    mount(container) {
      this.root = document.createElement('div');

      this.layerA = document.createElement('div');
      this.layerA.className = 'sky-layer visible';
      this.layerB = document.createElement('div');
      this.layerB.className = 'sky-layer';
      this.root.appendChild(this.layerA);
      this.root.appendChild(this.layerB);
      this.visibleLayer = this.layerA;
      this.currentPhase = null;

      this.stars = document.createElement('div');
      this.stars.id = 'stars';
      this.root.appendChild(this.stars);

      container.appendChild(this.root);
      return this.root;
    },

    crossfadeTo(phase) {
      if (phase === this.currentPhase) return;
      this.currentPhase = phase;

      const incoming = this.visibleLayer === this.layerA ? this.layerB : this.layerA;
      const outgoing = this.visibleLayer;

      PHASES.forEach((p) => incoming.classList.remove(p));
      incoming.classList.add(phase);
      incoming.classList.add('visible');
      outgoing.classList.remove('visible');

      this.visibleLayer = incoming;
    },

    renderDisplay(state, info) {
      // No TimeInfoUI registered, no clock to render from: skip the frame
      // rather than throw (Specification/module-boundaries.md, client rule).
      if (!info) return;

      let phase = 'sky-night';
      if (info.isDaytime) {
        if (info.dayProgress < 0.12) phase = 'sky-dawn';
        else if (info.dayProgress > 0.88) phase = 'sky-dusk';
        else phase = 'sky-day';
      }
      this.crossfadeTo(phase);
      this.stars.classList.toggle('visible', !info.isDaytime);
    },

    destroy() {
      if (this.root) this.root.remove();
      this.root = this.layerA = this.layerB = this.visibleLayer = this.stars = null;
      this.currentPhase = null;
    }
  };

  window.WT.registerDisplayModule(SkyUI);
})();
