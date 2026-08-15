// Shared weather-affecting region-settings form, used by both the GM
// screen's compact "Region settings" accordion (public/gm/modules/region.js,
// scoped to the currently-active region) and the standalone region editor
// (public/gm/region-editor.js, full CRUD). Populated once per region
// selection, not re-rendered on every broadcast -- this is a local edit
// buffer for a region's static configuration, not a live mirror of
// server-stepped values the way the individual weather-panel controls are.
// id/name/theme/wildlife/food are deliberately NOT part of this module --
// they only ever need editing on the standalone page. See
// Specification/regions-and-weather.md for the full design.
(function () {
  const SEASONS = ['Winter', 'Spring', 'Summer', 'Autumn'];
  const LABEL_IDS = ['clear', 'partly-cloudy', 'overcast', 'rain', 'snow', 'mixed', 'storm', 'blizzard'];
  const WIND_BANDS = ['calm', 'breezy', 'strong', 'gale'];

  function numberInput(value, step) {
    const input = document.createElement('input');
    input.type = 'number';
    input.step = step || '1';
    input.value = value;
    return input;
  }

  // Fraction (0-1) fields are shown/edited as a percentage for GM
  // friendliness, matching the existing cloud/wind controls in
  // public/gm/modules/weather.js.
  function pctInput(fraction, step) {
    return numberInput(Math.round(fraction * 1000) / 10, step || '1');
  }

  function readPct(input) {
    const n = Number(input.value);
    return Number.isFinite(n) ? n / 100 : 0;
  }

  function readNum(input) {
    const n = Number(input.value);
    return Number.isFinite(n) ? n : 0;
  }

  function fieldRow(labelText, ...inputsAndText) {
    const row = document.createElement('div');
    row.className = 'row';
    const label = document.createElement('span');
    label.className = 'row-label';
    label.textContent = labelText;
    row.appendChild(label);
    inputsAndText.forEach((piece) => {
      row.appendChild(typeof piece === 'string' ? document.createTextNode(piece) : piece);
    });
    return row;
  }

  function fieldset(legendText, referenceText) {
    const set = document.createElement('fieldset');
    set.className = 'region-form-fieldset';
    const legend = document.createElement('legend');
    legend.textContent = legendText;
    set.appendChild(legend);
    if (referenceText) {
      const ref = document.createElement('p');
      ref.className = 'region-form-reference';
      ref.textContent = referenceText;
      set.appendChild(ref);
    }
    return set;
  }

  function buildRegionAxesForm(container, region) {
    const refs = {};

    const durationSet = fieldset(
      'Weather cadence',
      "How often (in-game hours) this region's axes step to a new value."
    );
    refs.minDuration = numberInput(region.minDurationHours, '0.5');
    refs.maxDuration = numberInput(region.maxDurationHours, '0.5');
    durationSet.appendChild(fieldRow('Min hours between steps:', refs.minDuration));
    durationSet.appendChild(fieldRow('Max hours between steps:', refs.maxDuration));
    container.appendChild(durationSet);

    const tempSet = fieldset(
      'Temperature',
      "Each season's min/max sets the target the walk drifts toward (its midpoint). Max step is the biggest change in one step; reversion is how hard it pulls back once displaced."
    );
    refs.tempSeasonal = {};
    SEASONS.forEach((season) => {
      const range = region.temperature.seasonal[season];
      const minInput = numberInput(range.min, '0.5');
      const maxInput = numberInput(range.max, '0.5');
      refs.tempSeasonal[season] = { min: minInput, max: maxInput };
      tempSet.appendChild(fieldRow(`${season}:`, minInput, ' to ', maxInput, ' °C'));
    });
    refs.tempMaxStep = numberInput(region.temperature.maxStepC, '0.1');
    refs.tempReversion = pctInput(region.temperature.reversionStrength);
    tempSet.appendChild(fieldRow('Max step (°C):', refs.tempMaxStep));
    tempSet.appendChild(fieldRow('Reversion strength (%):', refs.tempReversion));
    container.appendChild(tempSet);

    const cloudSet = fieldset(
      'Cloud cover',
      "Cloud cover drifts toward target × that season's bias multiplier."
    );
    refs.cloudTarget = pctInput(region.cloud.target);
    cloudSet.appendChild(fieldRow('Target (%):', refs.cloudTarget));
    refs.cloudBias = {};
    SEASONS.forEach((season) => {
      const input = numberInput(region.cloud.seasonBias[season], '0.1');
      refs.cloudBias[season] = input;
      cloudSet.appendChild(fieldRow(`${season} bias (×):`, input));
    });
    refs.cloudMaxStep = pctInput(region.cloud.maxStep);
    refs.cloudReversion = pctInput(region.cloud.reversionStrength);
    cloudSet.appendChild(fieldRow('Max step (%):', refs.cloudMaxStep));
    cloudSet.appendChild(fieldRow('Reversion strength (%):', refs.cloudReversion));
    container.appendChild(cloudSet);

    const precipSet = fieldset(
      'Precipitation',
      'No precipitation at all below the cloud threshold -- lower means this region rains more readily. Propensity scales how hard it rains above that (can exceed 1).'
    );
    refs.precipThreshold = pctInput(region.precipitation.cloudThreshold);
    refs.precipPropensity = numberInput(region.precipitation.propensity, '0.05');
    precipSet.appendChild(fieldRow('Cloud threshold (%):', refs.precipThreshold));
    precipSet.appendChild(fieldRow('Propensity (×):', refs.precipPropensity));
    container.appendChild(precipSet);

    const windSet = fieldset('Wind', 'Same drift/reversion behavior as temperature and cloud cover.');
    refs.windTarget = pctInput(region.wind.target);
    refs.windMaxStep = pctInput(region.wind.maxStep);
    refs.windReversion = pctInput(region.wind.reversionStrength);
    windSet.appendChild(fieldRow('Target (%):', refs.windTarget));
    windSet.appendChild(fieldRow('Max step (%):', refs.windMaxStep));
    windSet.appendChild(fieldRow('Reversion strength (%):', refs.windReversion));
    container.appendChild(windSet);

    const lightningSet = fieldset(
      'Lightning',
      'Only sparks once cloud cover crosses this threshold -- independent of rain. Propensity scales how likely (can exceed 1).'
    );
    refs.lightningThreshold = pctInput(region.lightning.cloudThreshold);
    refs.lightningPropensity = numberInput(region.lightning.propensity, '0.05');
    lightningSet.appendChild(fieldRow('Cloud threshold (%):', refs.lightningThreshold));
    lightningSet.appendChild(fieldRow('Propensity (×):', refs.lightningPropensity));
    container.appendChild(lightningSet);

    const phenomenaSet = fieldset(
      'Phenomena',
      "Fog and sandstorm are separate, gated events -- they only compete for the display name when precipitation is light or absent."
    );
    const fog = (region.phenomena || []).find((p) => p.id === 'fog');
    const sandstorm = (region.phenomena || []).find((p) => p.id === 'sandstorm');

    refs.fogEnabled = document.createElement('input');
    refs.fogEnabled.type = 'checkbox';
    refs.fogEnabled.checked = !!fog;
    const fogLabel = document.createElement('label');
    fogLabel.appendChild(refs.fogEnabled);
    fogLabel.appendChild(document.createTextNode(' Fog'));
    refs.fogChance = pctInput(fog ? fog.chancePerCycle : 0.06);
    phenomenaSet.appendChild(fieldRow('', fogLabel, ' chance per step (%): ', refs.fogChance));

    refs.sandstormEnabled = document.createElement('input');
    refs.sandstormEnabled.type = 'checkbox';
    refs.sandstormEnabled.checked = !!sandstorm;
    const sandstormLabel = document.createElement('label');
    sandstormLabel.appendChild(refs.sandstormEnabled);
    sandstormLabel.appendChild(document.createTextNode(' Sandstorm'));
    refs.sandstormChance = pctInput(sandstorm ? sandstorm.chancePerCycle : 0.15);
    phenomenaSet.appendChild(fieldRow('', sandstormLabel, ' chance per step (%): ', refs.sandstormChance));

    refs.sandstormWindAtLeast = document.createElement('select');
    WIND_BANDS.forEach((band) => {
      const opt = document.createElement('option');
      opt.value = band;
      opt.textContent = band;
      refs.sandstormWindAtLeast.appendChild(opt);
    });
    refs.sandstormWindAtLeast.value = (sandstorm && sandstorm.requires && sandstorm.requires.windAtLeast) || 'gale';
    refs.sandstormMaxPrecip = pctInput((sandstorm && sandstorm.requires && sandstorm.requires.maxPrecipIntensity) || 0.1);
    phenomenaSet.appendChild(
      fieldRow(
        'Sandstorm requires wind ≥:',
        refs.sandstormWindAtLeast,
        ' max precip intensity (%): ',
        refs.sandstormMaxPrecip
      )
    );
    container.appendChild(phenomenaSet);

    const labelsSet = fieldset('Weather names', 'The flavor text shown for each synthesized weather name in this region.');
    refs.labels = {};
    LABEL_IDS.forEach((labelId) => {
      const input = document.createElement('input');
      input.type = 'text';
      input.value = (region.labels && region.labels[labelId]) || '';
      refs.labels[labelId] = input;
      labelsSet.appendChild(fieldRow(`${labelId}:`, input));
    });
    container.appendChild(labelsSet);

    return {
      read() {
        const temperatureSeasonal = {};
        SEASONS.forEach((season) => {
          temperatureSeasonal[season] = {
            min: readNum(refs.tempSeasonal[season].min),
            max: readNum(refs.tempSeasonal[season].max)
          };
        });
        const cloudSeasonBias = {};
        SEASONS.forEach((season) => {
          cloudSeasonBias[season] = readNum(refs.cloudBias[season]);
        });

        const phenomena = [];
        if (refs.fogEnabled.checked) {
          phenomena.push({
            id: 'fog',
            label: (fog && fog.label) || 'Fog',
            icon: (fog && fog.icon) || 'fog',
            chancePerCycle: readPct(refs.fogChance),
            requires: { maxPrecipIntensity: 0.2 }
          });
        }
        if (refs.sandstormEnabled.checked) {
          phenomena.push({
            id: 'sandstorm',
            label: (sandstorm && sandstorm.label) || 'Sandstorm',
            icon: (sandstorm && sandstorm.icon) || 'sandstorm',
            chancePerCycle: readPct(refs.sandstormChance),
            requires: {
              windAtLeast: refs.sandstormWindAtLeast.value,
              maxPrecipIntensity: readPct(refs.sandstormMaxPrecip)
            }
          });
        }

        const labels = {};
        LABEL_IDS.forEach((labelId) => {
          labels[labelId] = refs.labels[labelId].value;
        });

        return {
          minDurationHours: readNum(refs.minDuration),
          maxDurationHours: readNum(refs.maxDuration),
          temperature: {
            seasonal: temperatureSeasonal,
            maxStepC: readNum(refs.tempMaxStep),
            reversionStrength: readPct(refs.tempReversion)
          },
          cloud: {
            target: readPct(refs.cloudTarget),
            seasonBias: cloudSeasonBias,
            maxStep: readPct(refs.cloudMaxStep),
            reversionStrength: readPct(refs.cloudReversion)
          },
          precipitation: {
            cloudThreshold: readPct(refs.precipThreshold),
            propensity: readNum(refs.precipPropensity)
          },
          wind: {
            target: readPct(refs.windTarget),
            maxStep: readPct(refs.windMaxStep),
            reversionStrength: readPct(refs.windReversion)
          },
          lightning: {
            cloudThreshold: readPct(refs.lightningThreshold),
            propensity: readNum(refs.lightningPropensity)
          },
          phenomena,
          labels
        };
      }
    };
  }

  window.WT = window.WT || {};
  window.WT.buildRegionAxesForm = buildRegionAxesForm;
})();
