// NightTintUI — a single translucent navy overlay across the whole scene,
// giving trees/horizon/ground-snow (and everything else painted before it)
// a dim, bluish cast at night instead of full daylight coloring, the way
// SkyUI's own gradient already reads as night but nothing else in the
// scene did (see todos/done-2026-08-16-night-tint-for-scene-objects.md).
//
// A flat rgba layer, not a `filter`: layering a second filter onto
// ThemeUI's own `#scene[data-theme]` filter would just overwrite it (CSS
// `filter` doesn't compose across separate rules on the same element),
// while an overlay composes with everything under it for free, the same
// way #fog-layer and #vignette already do. Opacity is recomputed every
// frame straight off `info.dayProgress` (continuous, not the four
// discrete phases SkyUI crossfades between), so it ramps smoothly through
// dawn/dusk with no separate crossfade machinery needed — unlike a
// gradient, a flat color's opacity animates on its own.
(function () {
  const DAWN_END = 0.12; // matches SkyUI's own dawn/day boundary
  const DUSK_START = 0.88; // matches SkyUI's own day/dusk boundary

  function nightTintOpacity(isDaytime, dayProgress) {
    if (!isDaytime) return 1;
    if (dayProgress < DAWN_END) return 1 - dayProgress / DAWN_END;
    if (dayProgress > DUSK_START) return (dayProgress - DUSK_START) / (1 - DUSK_START);
    return 0;
  }

  const NightTintUI = {
    id: 'nightTint',
    el: null,

    mount(container) {
      this.el = document.createElement('div');
      this.el.id = 'night-tint';
      container.appendChild(this.el);
      return this.el;
    },

    renderDisplay(state, info) {
      // No TimeInfoUI registered, no clock to render from: skip the frame
      // rather than throw (Specification/module-boundaries.md, client rule).
      if (!info) return;

      this.el.style.opacity = String(nightTintOpacity(info.isDaytime, info.dayProgress));
    },

    destroy() {
      if (this.el) this.el.remove();
      this.el = null;
    }
  };

  window.WT.registerDisplayModule(NightTintUI);
})();
