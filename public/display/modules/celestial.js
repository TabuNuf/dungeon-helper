// CelestialUI — the sun/moon disc, its arc position, and how much it dims
// when the sky is obscured by weather.
(function () {
  const OBSCURED = ['overcast', 'storm', 'fog', 'sandstorm', 'blizzard'];

  const CelestialUI = {
    id: 'celestial',
    el: null,

    mount(container) {
      this.el = document.createElement('div');
      this.el.id = 'celestial';
      container.appendChild(this.el);
      return this.el;
    },

    renderDisplay(state, info) {
      const progress = info.isDaytime ? info.dayProgress : info.nightProgress;
      const xPct = 8 + progress * 84;
      const yPct = 68 - Math.sin(progress * Math.PI) * 50;
      this.el.style.left = `${xPct}%`;
      this.el.style.top = `${yPct}%`;
      this.el.className = info.isDaytime ? 'sun' : 'moon';

      const obscured = OBSCURED.includes(state.weather.currentWeather.id);
      this.el.style.opacity = obscured ? '0.2' : '1';
    },

    destroy() {
      if (this.el) this.el.remove();
      this.el = null;
    }
  };

  window.WT.registerDisplayModule(CelestialUI);
})();
