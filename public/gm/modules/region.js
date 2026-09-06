// RegionUI -- the region dropdown (moved here from WeatherUI), a link to
// the standalone region editor, and an expandable "Region settings"
// accordion for quick-tuning the *currently active* region's
// weather-affecting axes without leaving the GM screen. See
// public/shared/regionForm.js for the shared form this accordion and the
// standalone editor both build from, and
// Specification/regions-and-weather.md for the full design.
(function () {
  const RegionUI = {
    id: 'region',
    name: 'Region',
    send: null,
    root: null,
    regionSelect: null,
    detailsEl: null,
    formContainer: null,
    saveBtn: null,
    resetBtn: null,
    savedBadge: null,

    lastRegionId: null,
    lastLoadedRegionId: null,
    formHandle: null,
    activeCatalogEntry: null,
    activeBuiltIn: true,

    mount(container) {
      const section = document.createElement('section');
      section.className = 'panel';
      section.id = 'region-panel';
      section.innerHTML = `
        <h2>Region</h2>
        <div class="row">
          <label>Region:
            <select id="region-select"></select>
          </label>
        </div>
        <div class="row">
          <a id="region-editor-link" href="region-editor.html" target="_blank" rel="noopener">Open region editor →</a>
        </div>
        <details id="region-settings">
          <summary>Region settings</summary>
          <div class="details-body">
            <div id="region-form-container"></div>
            <div class="row">
              <button id="region-save-btn">Save region settings</button>
              <button id="region-reset-btn" class="danger-btn hidden">Reset to default</button>
              <span id="region-saved-badge" class="badge locked hidden">saved</span>
            </div>
          </div>
        </details>
      `;
      container.appendChild(section);

      this.regionSelect = section.querySelector('#region-select');
      this.detailsEl = section.querySelector('#region-settings');
      this.formContainer = section.querySelector('#region-form-container');
      this.saveBtn = section.querySelector('#region-save-btn');
      this.resetBtn = section.querySelector('#region-reset-btn');
      this.savedBadge = section.querySelector('#region-saved-badge');

      this.regionSelect.addEventListener('change', () => {
        if (!this.send) return;
        this.send({ type: 'region.setRegion', regionId: this.regionSelect.value });
      });

      this.saveBtn.addEventListener('click', () => {
        if (!this.send || !this.formHandle || !this.activeCatalogEntry) return;
        const region = Object.assign({}, this.activeCatalogEntry, this.formHandle.read());
        this.send({ type: 'region.saveRegion', regionId: this.lastLoadedRegionId, region });
        this.savedBadge.classList.remove('hidden');
        setTimeout(() => this.savedBadge.classList.add('hidden'), 1500);
      });

      this.resetBtn.addEventListener('click', () => {
        if (!this.send) return;
        this.send({ type: 'region.deleteRegion', regionId: this.lastLoadedRegionId });
      });

      this.root = section;
      return section;
    },

    rebuildRegionSelect(state) {
      this.regionSelect.innerHTML = '';
      state.documents.region.index.forEach((r) => {
        const opt = document.createElement('option');
        opt.value = r.id;
        opt.textContent = r.name + (r.builtIn ? '' : ' (custom)');
        this.regionSelect.appendChild(opt);
      });
      this.regionSelect.value = state.world.environment.region.regionId;
    },

    rebuildForm(state) {
      const regionId = state.world.environment.region.regionId;
      const entry = state.documents.region.records[regionId];
      if (!entry) return;

      this.formContainer.innerHTML = '';
      this.formHandle = window.WT.buildRegionAxesForm(this.formContainer, entry);
      this.activeCatalogEntry = entry;
      this.lastLoadedRegionId = regionId;

      const meta = state.documents.region.index.find((r) => r.id === regionId);
      this.activeBuiltIn = meta ? meta.builtIn : true;
      this.resetBtn.classList.toggle('hidden', !this.activeBuiltIn);
    },

    renderGM(state, send) {
      this.send = send;

      if (state.world.environment.region.regionId !== this.lastRegionId) {
        this.lastRegionId = state.world.environment.region.regionId;
        this.rebuildRegionSelect(state);
      }

      // The form is a local edit buffer, not a live mirror -- only rebuild
      // it when the region being edited changes, never on every broadcast
      // (an in-progress edit would otherwise be silently discarded).
      if (state.world.environment.region.regionId !== this.lastLoadedRegionId) {
        this.rebuildForm(state);
      }
    },

    destroy() {
      if (this.root) this.root.remove();
      this.root = this.regionSelect = this.detailsEl = this.formContainer = null;
      this.saveBtn = this.resetBtn = this.savedBadge = null;
      this.formHandle = this.activeCatalogEntry = null;
      this.lastRegionId = this.lastLoadedRegionId = null;
      this.send = null;
    }
  };

  window.WT.registerGMModule(RegionUI);
})();
