// GroundSnowUI — a single full-width snow layer pinned along the bottom of
// the whole scene, tracking WeatherModule's `snowAccumulation` (cm). Split
// out of SeasonalTreeUI, which used to render this as a small pile inside
// its own bottom-right box: that undersold a real blizzard, since "how
// much snow has fallen" is scene-wide state, not something that belongs
// scoped to one piece of scenery. The tree keeps its branch snow (still
// driven by the same number) but no longer owns any ground pile.
//
// Same cm-to-vmin scale and cap the tree's old pile used, kept identical
// on purpose so this reads the same way that one did — see
// Specification/seasonal-tree.md for the accumulation-to-depth rationale.
// It's a starting guess, not measured physics; retune alongside
// SNOW_BUILD_RATE_CM_PER_HOUR in modules/weatherModule.js once there's been
// an actual winter run at the table.
(function () {
  const PILE_VMIN_PER_CM = 0.6;
  const PILE_MAX_VMIN = 26;

  const GroundSnowUI = {
    id: 'groundSnow',
    root: null,

    mount(container) {
      this.root = document.createElement('div');
      this.root.id = 'ground-snow-layer';
      container.appendChild(this.root);
      return this.root;
    },

    renderDisplay(state) {
      const accumulation = state.world.environment.weather.snowAccumulation ?? 0;
      const heightVmin = Math.min(PILE_MAX_VMIN, Math.max(0, accumulation) * PILE_VMIN_PER_CM);
      this.root.style.height = `${heightVmin}vmin`;
    },

    destroy() {
      if (this.root) this.root.remove();
      this.root = null;
    }
  };

  window.WT.registerDisplayModule(GroundSnowUI);
})();
