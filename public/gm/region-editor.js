// Standalone region editor: full CRUD on any region (create from scratch
// or clone an existing one as a starting point, deeply edit weather axes
// plus wildlife/food/theme, delete). Its own small WebSocket client, the
// same hand-rolled connect/reconnect shape public/gm/gm.js and
// public/display/display.js each already use independently -- no shared
// shell exists in this codebase to extend. See
// Specification/regions-and-weather.md for the full design and
// public/shared/regionForm.js for the weather-axis section this page
// shares with the GM screen's compact "Region settings" accordion.
(function () {
  const SEASONS = ['Winter', 'Spring', 'Summer', 'Autumn'];

  // A client-side starting point for "Blank" -- the server is the real
  // source of truth for defaults (modules/region/schema.js's
  // normalizeRegionRecord fills/coerces whatever this omits or gets wrong
  // on save), this just needs to render a sane-looking empty form.
  const BLANK_REGION = {
    name: '',
    themeId: 'temperate-inland',
    cadence: {
      seasonal: {
        Winter: { minDurationHours: 3, maxDurationHours: 18 },
        Spring: { minDurationHours: 3, maxDurationHours: 18 },
        Summer: { minDurationHours: 3, maxDurationHours: 18 },
        Autumn: { minDurationHours: 3, maxDurationHours: 18 }
      }
    },
    temperature: {
      seasonal: {
        Winter: { min: 0, max: 10, target: 5, maxStepC: 2, reversionStrength: 0.15 },
        Spring: { min: 8, max: 18, target: 13, maxStepC: 2, reversionStrength: 0.15 },
        Summer: { min: 16, max: 28, target: 22, maxStepC: 2, reversionStrength: 0.15 },
        Autumn: { min: 8, max: 18, target: 13, maxStepC: 2, reversionStrength: 0.15 }
      }
    },
    cloud: {
      seasonal: {
        Winter: { min: 0.28, max: 0.52, target: 0.4, maxStep: 0.12, reversionStrength: 0.15 },
        Spring: { min: 0.28, max: 0.52, target: 0.4, maxStep: 0.12, reversionStrength: 0.15 },
        Summer: { min: 0.28, max: 0.52, target: 0.4, maxStep: 0.12, reversionStrength: 0.15 },
        Autumn: { min: 0.28, max: 0.52, target: 0.4, maxStep: 0.12, reversionStrength: 0.15 }
      }
    },
    precipitation: {
      seasonal: {
        Winter: { cloudThreshold: 0.35, propensity: 1 },
        Spring: { cloudThreshold: 0.35, propensity: 1 },
        Summer: { cloudThreshold: 0.35, propensity: 1 },
        Autumn: { cloudThreshold: 0.35, propensity: 1 }
      }
    },
    wind: {
      seasonal: {
        Winter: { min: 0.27, max: 0.57, target: 0.42, maxStep: 0.15, reversionStrength: 0.15 },
        Spring: { min: 0.27, max: 0.57, target: 0.42, maxStep: 0.15, reversionStrength: 0.15 },
        Summer: { min: 0.27, max: 0.57, target: 0.42, maxStep: 0.15, reversionStrength: 0.15 },
        Autumn: { min: 0.27, max: 0.57, target: 0.42, maxStep: 0.15, reversionStrength: 0.15 }
      }
    },
    lightning: {
      seasonal: {
        Winter: { cloudThreshold: 0.75, propensity: 0.4 },
        Spring: { cloudThreshold: 0.75, propensity: 0.4 },
        Summer: { cloudThreshold: 0.75, propensity: 0.4 },
        Autumn: { cloudThreshold: 0.75, propensity: 0.4 }
      }
    },
    phenomena: { seasonal: { Winter: [], Spring: [], Summer: [], Autumn: [] } },
    labels: {
      clear: 'Clear', 'partly-cloudy': 'Partly cloudy', overcast: 'Overcast',
      rain: 'Rain', snow: 'Snow', mixed: 'Sleet', storm: 'Storm', blizzard: 'Blizzard'
    },
    wildlife: [],
    food: { forageDifficulty: 2, staples: [], seasonalAbundance: { Winter: 0.5, Spring: 0.5, Summer: 0.5, Autumn: 0.5 } }
  };

  const root = document.getElementById('editor-root');
  root.innerHTML = `
    <section id="region-list-panel">
      <h2>Regions</h2>
      <div id="region-list"></div>
      <button id="new-region-btn">+ New region</button>
      <div id="new-region-chooser" class="hidden">
        <div class="row">
          <label>Start from:
            <select id="template-select">
              <option value="">Blank</option>
            </select>
          </label>
        </div>
        <div class="row">
          <button id="new-region-confirm-btn">Create</button>
          <button id="new-region-cancel-btn">Cancel</button>
        </div>
      </div>
    </section>
    <section id="editor-form-panel">
      <h2 id="editor-title">Select a region</h2>
      <div id="editor-form-body" class="hidden">
        <div class="row">
          <span class="row-label">ID:</span>
          <input id="region-id-input" type="text" placeholder="lowercase-with-hyphens" />
        </div>
        <div class="row">
          <span class="row-label">Name:</span>
          <input id="region-name-input" type="text" />
        </div>
        <div class="row">
          <span class="row-label">Visuals:</span>
          <select id="region-theme-select"></select>
        </div>
        <p class="region-form-reference">What the tablet draws for this region:
        its landscape and the colour grade over the whole scene. The display
        follows this whenever the GM screen's Theme tile is set to follow the
        region, which is the default.</p>

        <div id="axes-form-container"></div>

        <fieldset class="region-form-fieldset">
          <legend>Wildlife</legend>
          <p class="region-form-reference">What the encounter roll draws from in this region.</p>
          <div id="wildlife-rows"></div>
          <button id="wildlife-add-btn">+ Add wildlife</button>
        </fieldset>

        <fieldset class="region-form-fieldset">
          <legend>Food</legend>
          <div class="row">
            <span class="row-label">Forage difficulty:</span>
            <input id="forage-difficulty-input" type="number" step="1" style="width:4.5rem" />
          </div>
          <div class="row">
            <span class="row-label">Staples (comma-separated):</span>
            <input id="staples-input" type="text" style="width:20rem" />
          </div>
          <div class="row">
            <span class="row-label">Seasonal abundance (%):</span>
          </div>
          <div id="abundance-rows"></div>
        </fieldset>

        <div class="row">
          <button id="region-save-btn">Save region</button>
          <button id="region-delete-btn" class="danger-btn hidden">Delete region</button>
          <span id="editor-status"></span>
        </div>
      </div>
    </section>
  `;

  const regionListEl = document.getElementById('region-list');
  const newRegionBtn = document.getElementById('new-region-btn');
  const chooserEl = document.getElementById('new-region-chooser');
  const templateSelect = document.getElementById('template-select');
  const newRegionConfirmBtn = document.getElementById('new-region-confirm-btn');
  const newRegionCancelBtn = document.getElementById('new-region-cancel-btn');

  const editorTitle = document.getElementById('editor-title');
  const formBody = document.getElementById('editor-form-body');
  const idInput = document.getElementById('region-id-input');
  const nameInput = document.getElementById('region-name-input');
  // Populated from the shared catalogue (public/shared/themes.js), the same
  // one the GM panel's Theme tile reads. This was a free-text "Theme ID"
  // box, which meant the only way to change a region's visuals was to
  // already know the exact id string -- so in practice it could not be
  // found at all.
  const themeSelect = window.WT.fillThemeSelect(document.getElementById('region-theme-select'));
  const axesContainer = document.getElementById('axes-form-container');
  const wildlifeRowsEl = document.getElementById('wildlife-rows');
  const wildlifeAddBtn = document.getElementById('wildlife-add-btn');
  const forageDifficultyInput = document.getElementById('forage-difficulty-input');
  const staplesInput = document.getElementById('staples-input');
  const abundanceRowsEl = document.getElementById('abundance-rows');
  const saveBtn = document.getElementById('region-save-btn');
  const deleteBtn = document.getElementById('region-delete-btn');
  const statusEl = document.getElementById('editor-status');

  let ws = null;
  let latestState = null;
  let selectedRegionId = null;
  let isNew = false;
  let formHandle = null;
  let wildlifeRowRefs = [];
  let abundanceInputs = {};

  function send(msg) {
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  }

  function connect() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}`);
    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      if (msg.type === 'state') {
        latestState = msg.data;
        render();
      }
    });
    ws.addEventListener('close', () => setTimeout(connect, 2000));
    ws.addEventListener('error', () => ws.close());
  }

  function addWildlifeRow(entry) {
    const row = document.createElement('div');
    row.className = 'wildlife-row';

    const idField = document.createElement('input');
    idField.type = 'text';
    idField.placeholder = 'id';
    idField.value = entry ? entry.id : '';

    const labelField = document.createElement('input');
    labelField.type = 'text';
    labelField.placeholder = 'label';
    labelField.value = entry ? entry.label : '';

    const weightField = document.createElement('input');
    weightField.type = 'number';
    weightField.step = '1';
    weightField.value = entry ? entry.weight : 5;

    const seasonsWrap = document.createElement('span');
    seasonsWrap.className = 'season-checks';
    const seasonChecks = {};
    SEASONS.forEach((season) => {
      const label = document.createElement('label');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = entry ? entry.seasons.includes(season) : true;
      seasonChecks[season] = cb;
      label.appendChild(cb);
      label.appendChild(document.createTextNode(season.slice(0, 3)));
      seasonsWrap.appendChild(label);
    });

    const todSelect = document.createElement('select');
    ['any', 'day', 'night'].forEach((v) => {
      const opt = document.createElement('option');
      opt.value = v;
      opt.textContent = v;
      todSelect.appendChild(opt);
    });
    todSelect.value = entry ? entry.timeOfDay : 'any';

    const removeBtn = document.createElement('button');
    removeBtn.textContent = 'Remove';
    removeBtn.addEventListener('click', () => {
      row.remove();
      wildlifeRowRefs = wildlifeRowRefs.filter((r) => r.row !== row);
    });

    row.appendChild(idField);
    row.appendChild(labelField);
    row.appendChild(weightField);
    row.appendChild(seasonsWrap);
    row.appendChild(todSelect);
    row.appendChild(removeBtn);
    wildlifeRowsEl.appendChild(row);
    wildlifeRowRefs.push({ row, idField, labelField, weightField, seasonChecks, todSelect });
  }

  function readWildlife() {
    return wildlifeRowRefs
      .filter((r) => r.idField.value.trim())
      .map((r) => ({
        id: r.idField.value.trim(),
        label: r.labelField.value.trim() || r.idField.value.trim(),
        weight: Number(r.weightField.value) || 1,
        seasons: SEASONS.filter((s) => r.seasonChecks[s].checked),
        timeOfDay: r.todSelect.value
      }));
  }

  function loadRegionIntoForm(regionId, sourceRecord, newIsNew) {
    selectedRegionId = regionId;
    isNew = newIsNew;

    idInput.value = regionId || '';
    idInput.disabled = !isNew;
    nameInput.value = sourceRecord.name || '';
    // A record can name a theme this build doesn't have (hand-edited, or
    // saved by a later version). Assigning it to a <select> with no such
    // option silently selects nothing, so it falls back visibly instead.
    const recordTheme = sourceRecord.themeId || window.WT.DEFAULT_THEME_ID;
    themeSelect.value = window.WT.themeFor(recordTheme) ? recordTheme : window.WT.DEFAULT_THEME_ID;

    axesContainer.innerHTML = '';
    formHandle = window.WT.buildRegionAxesForm(axesContainer, sourceRecord);

    wildlifeRowsEl.innerHTML = '';
    wildlifeRowRefs = [];
    (sourceRecord.wildlife || []).forEach((w) => addWildlifeRow(w));

    forageDifficultyInput.value = sourceRecord.food ? sourceRecord.food.forageDifficulty : 2;
    staplesInput.value = sourceRecord.food ? sourceRecord.food.staples.join(', ') : '';

    abundanceRowsEl.innerHTML = '';
    abundanceInputs = {};
    SEASONS.forEach((season) => {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'number';
      input.step = '1';
      input.style.width = '4.5rem';
      input.value = sourceRecord.food ? Math.round(sourceRecord.food.seasonalAbundance[season] * 100) : 50;
      abundanceInputs[season] = input;
      label.appendChild(document.createTextNode(season + ': '));
      label.appendChild(input);
      abundanceRowsEl.appendChild(label);
    });

    editorTitle.textContent = isNew ? 'New region' : sourceRecord.name;
    formBody.classList.remove('hidden');
    deleteBtn.classList.toggle('hidden', isNew);
    statusEl.textContent = '';
  }

  function renderRegionList() {
    regionListEl.innerHTML = '';
    latestState.documents.region.index.forEach((r) => {
      const btn = document.createElement('button');
      btn.textContent = r.name + (r.builtIn ? '' : ' (custom)');
      btn.classList.toggle('active', r.id === selectedRegionId && !isNew);
      btn.addEventListener('click', () => {
        chooserEl.classList.add('hidden');
        loadRegionIntoForm(r.id, latestState.documents.region.records[r.id], false);
      });
      regionListEl.appendChild(btn);
    });
  }

  function render() {
    if (!latestState) return;
    renderRegionList();
    if (selectedRegionId === null && !isNew) {
      const activeId = latestState.world.environment.region.regionId;
      loadRegionIntoForm(activeId, latestState.documents.region.records[activeId], false);
    }
  }

  newRegionBtn.addEventListener('click', () => {
    chooserEl.classList.toggle('hidden');
    templateSelect.innerHTML = '<option value="">Blank</option>';
    if (latestState) {
      Object.values(latestState.documents.region.records).forEach((r) => {
        const opt = document.createElement('option');
        opt.value = r.id;
        opt.textContent = 'Start from: ' + r.name;
        templateSelect.appendChild(opt);
      });
    }
  });

  newRegionCancelBtn.addEventListener('click', () => {
    chooserEl.classList.add('hidden');
  });

  newRegionConfirmBtn.addEventListener('click', () => {
    const templateId = templateSelect.value;
    const source =
      templateId && latestState && latestState.documents.region.records[templateId]
        ? latestState.documents.region.records[templateId]
        : BLANK_REGION;
    loadRegionIntoForm('', source, true);
    chooserEl.classList.add('hidden');
  });

  wildlifeAddBtn.addEventListener('click', () => addWildlifeRow(null));

  saveBtn.addEventListener('click', () => {
    const id = idInput.value.trim();
    if (!id) {
      statusEl.textContent = 'ID is required.';
      return;
    }
    if (!/^[a-z0-9-]+$/.test(id)) {
      statusEl.textContent = 'ID must be lowercase letters, numbers, and hyphens only.';
      return;
    }
    if (isNew && latestState && latestState.documents.region.records[id]) {
      statusEl.textContent = 'That ID already exists -- pick a different one.';
      return;
    }

    const name = nameInput.value.trim() || id;
    const themeId = themeSelect.value || window.WT.DEFAULT_THEME_ID;
    const axes = formHandle.read();

    const region = Object.assign({ id, name, themeId }, axes, {
      wildlife: readWildlife(),
      food: {
        forageDifficulty: Number(forageDifficultyInput.value) || 1,
        staples: staplesInput.value.split(',').map((s) => s.trim()).filter(Boolean),
        seasonalAbundance: Object.fromEntries(
          SEASONS.map((season) => [season, (Number(abundanceInputs[season].value) || 0) / 100])
        )
      }
    });

    send({ type: 'region.saveRegion', regionId: id, region });
    statusEl.textContent = 'Saved.';
    isNew = false;
    idInput.disabled = true;
    deleteBtn.classList.remove('hidden');
    selectedRegionId = id;
  });

  deleteBtn.addEventListener('click', () => {
    if (!selectedRegionId || isNew) return;
    if (!window.confirm(`Delete region "${selectedRegionId}"? This cannot be undone.`)) return;
    send({ type: 'region.deleteRegion', regionId: selectedRegionId });
    formBody.classList.add('hidden');
    editorTitle.textContent = 'Select a region';
    selectedRegionId = null;
    isNew = false;
  });

  connect();
})();
