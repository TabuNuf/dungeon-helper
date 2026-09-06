// ThemeUI — the payoff module for step 14: it reskins the whole scene
// from one data attribute, and none of SkyUI, SeasonalTreeUI, or
// WeatherFxUI have to know a theme system exists (see style.css's
// `#scene[data-theme="..."]` rules). It doesn't create a node of its
// own the way other modules do; it sets/clears a data attribute on the
// container it's handed (which is #scene itself, per display.js), and
// destroy() clears that attribute rather than removing an element.
(function () {
  const ThemeUI = {
    id: 'theme',
    scene: null,

    mount(container) {
      this.scene = container;
      return container;
    },

    renderDisplay(state) {
      const theme = state.world.presentation.theme;
      if (!theme.activeThemeId) return;
      this.scene.dataset.theme = theme.activeThemeId;
    },

    destroy() {
      if (this.scene) delete this.scene.dataset.theme;
      this.scene = null;
    }
  };

  window.WT.registerDisplayModule(ThemeUI);
})();
