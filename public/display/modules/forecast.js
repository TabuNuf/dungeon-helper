// ForecastUI — the v1 forecast label from Specification/forecast.md: a
// small "forecast" tag in the lower-right corner that shows up when
// WeatherModule reports forecastPending(), and nothing more. The server
// only ever sends that one boolean, never the upcoming weather itself
// (see WeatherModule.forecastPending in modules/weatherModule.js), so
// there's nothing here that could leak what's coming next through dev
// tools. v2 (something visual brewing instead of a text label) is
// deferred, and per the spec is meant to be a second module reading the
// same field rather than a rewrite of this one.
(function () {
  const ForecastUI = {
    id: 'forecast',
    label: null,

    mount(container) {
      this.label = document.createElement('div');
      this.label.id = 'forecast-label';
      this.label.textContent = 'forecast';
      this.label.classList.add('hidden');
      container.appendChild(this.label);
      return this.label;
    },

    renderDisplay(state) {
      this.label.classList.toggle('hidden', !state.weather.forecastPending);
    },

    destroy() {
      if (this.label) this.label.remove();
      this.label = null;
    }
  };

  window.WT.registerDisplayModule(ForecastUI);
})();
