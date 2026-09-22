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

  // How grey the sky goes with cloud cover. `environment.weather.cloudCover`
  // is the same 0-1 axis WeatherFxUI builds the cloud field from, so the
  // sky greys and fills up together off one number instead of two
  // independent guesses at "cloudy".
  //
  // Nothing happens below OVERCAST_ONSET: a few fair-weather clouds in an
  // otherwise blue sky should leave the blue alone, and the engine calls
  // anything under 0.15 'clear'. From there the veil ramps to fully
  // opaque at cover 1, where it hides the gradient, the stars and the sun
  // outright -- a total overcast is a grey ceiling, not a dimmed sky.
  // The exponent above 1 holds the middle of the range back so 'overcast'
  // reads as overcast rather than as already-solid.
  const OVERCAST_ONSET = 0.12;
  const OVERCAST_EXP = 1.15;

  function overcastOpacity(cloudCover) {
    const cover = Math.max(0, Math.min(1, Number(cloudCover) || 0));
    const above = Math.max(0, (cover - OVERCAST_ONSET) / (1 - OVERCAST_ONSET));
    return Math.pow(above, OVERCAST_EXP);
  }

  const SkyUI = {
    id: 'sky',
    root: null,
    layerA: null,
    layerB: null,
    visibleLayer: null,
    currentPhase: null,
    stars: null,
    overcast: null,
    lastCoverBucket: null,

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

      // Above the sun and moon (z-index 1) and below the clouds (3), so a
      // thickening sky swallows the disc rather than leaving it hanging in
      // front of the overcast.
      this.overcast = document.createElement('div');
      this.overcast.id = 'overcast-veil';
      this.root.appendChild(this.overcast);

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

      // Bucketed to the nearest percent so a drifting cover axis doesn't
      // write a style every frame; the CSS transition does the smoothing
      // between buckets.
      const weather = state.world && state.world.environment && state.world.environment.weather;
      const cover = weather ? weather.cloudCover : 0;
      const bucket = Math.round(Math.max(0, Math.min(1, Number(cover) || 0)) * 100);
      if (bucket !== this.lastCoverBucket) {
        this.lastCoverBucket = bucket;
        this.overcast.style.opacity = String(overcastOpacity(cover));
      }
    },

    destroy() {
      if (this.root) this.root.remove();
      this.root = this.layerA = this.layerB = this.visibleLayer = this.stars = null;
      this.overcast = null;
      this.currentPhase = null;
      this.lastCoverBucket = null;
    }
  };

  window.WT.registerDisplayModule(SkyUI);
})();
