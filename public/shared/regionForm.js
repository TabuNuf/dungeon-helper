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
//
// Layout: one collapsible <details> per season (collapsed by default --
// with five categories each, all four open at once is a lot of scrolling
// for a GM who's only tuning one), holding every category that has a
// seasonal component -- Weather cadence, Temperature, Cloud cover, Wind,
// Precipitation, Lightning, and Phenomena are ALL fully seasonal now, each
// its own nested <details> (open by default -- the season-level collapse
// already does the decluttering; category collapse is a within-season
// tidying convenience, so it starts open rather than requiring two clicks
// to see anything). Each season's categories collapse independently of the
// others -- collapsing "Temperature" in Winter has no effect on Spring's.
// Only Weather names (the flavor text per synthesized weather id) has no
// seasonal component at all, and stays its own collapsed <details> after
// the four seasons.
//
// Every field whose unit or mechanic isn't self-evident from its label gets
// a small (i) info-icon next to it -- see infoIcon()/fieldRowInfo() -- with
// a hover/focus tooltip explaining what the number actually controls.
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

  // A small "(i)" icon that shows an explanatory tooltip on hover or
  // keyboard focus. Pure CSS (see .info-icon in public/gm/style.css) --
  // no JS positioning, so it can't drift out of sync with layout changes.
  function infoIcon(tooltipText) {
    const icon = document.createElement('span');
    icon.className = 'info-icon';
    icon.textContent = 'i';
    icon.tabIndex = 0;
    icon.dataset.tooltip = tooltipText;
    icon.setAttribute('role', 'note');
    icon.setAttribute('aria-label', tooltipText);
    return icon;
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

  // Same as fieldRow, but with an info-icon (see above) appended right after
  // the label so the tooltip reads as "explaining this row's label."
  function fieldRowInfo(labelText, tooltipText, ...inputsAndText) {
    const row = fieldRow(labelText, ...inputsAndText);
    row.querySelector('.row-label').appendChild(infoIcon(tooltipText));
    return row;
  }

  // A collapsible <details>/<summary> block. `open` controls its initial
  // state; `modifierClass` distinguishes a season-level block from a
  // category-level one for styling (see public/gm/style.css).
  function detailsBlock(summaryText, modifierClass, open) {
    const details = document.createElement('details');
    details.className = 'region-form-details ' + modifierClass;
    if (open) details.open = true;
    const summary = document.createElement('summary');
    summary.textContent = summaryText;
    details.appendChild(summary);
    const body = document.createElement('div');
    body.className = 'details-body';
    details.appendChild(body);
    return { details, body };
  }

  function referenceText(text) {
    const p = document.createElement('p');
    p.className = 'region-form-reference';
    p.textContent = text;
    return p;
  }

  function buildRegionAxesForm(container, region) {
    const refs = {};
    refs.cadenceSeasonal = {};
    refs.tempSeasonal = {};
    refs.cloudSeasonal = {};
    refs.windSeasonal = {};
    refs.precipSeasonal = {};
    refs.lightningSeasonal = {};
    refs.fogSeasonal = {};
    refs.sandstormSeasonal = {};

    SEASONS.forEach((season) => {
      const seasonBlock = detailsBlock(season, 'region-form-details--season', false);

      const cadence = region.cadence.seasonal[season];
      const cadenceCat = detailsBlock('Weather cadence', 'region-form-details--category', true);
      const cadenceMin = numberInput(cadence.minDurationHours, '0.5');
      const cadenceMax = numberInput(cadence.maxDurationHours, '0.5');
      refs.cadenceSeasonal[season] = { min: cadenceMin, max: cadenceMax };
      cadenceCat.body.appendChild(
        fieldRowInfo(
          'Min hours between steps:',
          "How often, in in-game hours, this season's weather re-rolls. Each cycle picks a random wait between the min and max hours.",
          cadenceMin
        )
      );
      cadenceCat.body.appendChild(fieldRowInfo('Max hours between steps:', 'The upper end of that same random wait.', cadenceMax));
      seasonBlock.body.appendChild(cadenceCat.details);

      const tRange = region.temperature.seasonal[season];
      const tempCat = detailsBlock('Temperature', 'region-form-details--category', true);
      const tMin = numberInput(tRange.min, '0.5');
      const tMax = numberInput(tRange.max, '0.5');
      const tTarget = numberInput(tRange.target, '0.5');
      const tMaxStep = numberInput(tRange.maxStepC, '0.1');
      const tReversion = pctInput(tRange.reversionStrength);
      refs.tempSeasonal[season] = { min: tMin, max: tMax, target: tTarget, maxStep: tMaxStep, reversion: tReversion };
      tempCat.body.appendChild(
        fieldRowInfo(
          'Range:',
          "The coldest and warmest this season can get -- also loosely bounds how far the walk can wander (~20°C beyond either edge) before being pulled back. Set Target below for the value it's actually pulled toward day to day.",
          tMin,
          ' to ',
          tMax,
          ' °C'
        )
      );
      tempCat.body.appendChild(
        fieldRowInfo(
          'Target:',
          "The typical temperature this season -- what the walk is pulled toward. Doesn't have to be the midpoint of the range above: e.g. keep this near the warm end while still allowing rare dips all the way to the cold extreme.",
          tTarget,
          ' °C'
        )
      );
      tempCat.body.appendChild(
        fieldRowInfo('Max step (°C):', 'The biggest change in temperature possible in a single weather update.', tMaxStep)
      );
      tempCat.body.appendChild(
        fieldRowInfo(
          'Reversion strength (%):',
          'How hard temperature snaps back toward its target once it has drifted away. Higher = stays closer to the average; lower = wanders more freely.',
          tReversion
        )
      );
      seasonBlock.body.appendChild(tempCat.details);

      const cRange = region.cloud.seasonal[season];
      const cloudCat = detailsBlock('Cloud cover', 'region-form-details--category', true);
      const cMin = pctInput(cRange.min);
      const cMax = pctInput(cRange.max);
      const cTarget = pctInput(cRange.target);
      const cMaxStep = pctInput(cRange.maxStep);
      const cReversion = pctInput(cRange.reversionStrength);
      refs.cloudSeasonal[season] = { min: cMin, max: cMax, target: cTarget, maxStep: cMaxStep, reversion: cReversion };
      cloudCat.body.appendChild(
        fieldRowInfo(
          'Range (%):',
          'How much of the sky can be covered this season: 0% is clear, 100% is fully overcast. Set Target below for the value cloud cover is actually pulled toward.',
          cMin,
          ' to ',
          cMax
        )
      );
      cloudCat.body.appendChild(
        fieldRowInfo(
          'Target (%):',
          "The typical cloud cover this season -- what the walk is pulled toward. Doesn't have to be the midpoint of the range above.",
          cTarget
        )
      );
      cloudCat.body.appendChild(
        fieldRowInfo('Max step (%):', 'The biggest change in cloud cover possible in a single weather update.', cMaxStep)
      );
      cloudCat.body.appendChild(
        fieldRowInfo(
          'Reversion strength (%):',
          'How hard cloud cover snaps back toward its target once it has drifted away.',
          cReversion
        )
      );
      seasonBlock.body.appendChild(cloudCat.details);

      const wRange = region.wind.seasonal[season];
      const windCat = detailsBlock('Wind', 'region-form-details--category', true);
      const wMin = pctInput(wRange.min);
      const wMax = pctInput(wRange.max);
      const wTarget = pctInput(wRange.target);
      const wMaxStep = pctInput(wRange.maxStep);
      const wReversion = pctInput(wRange.reversionStrength);
      refs.windSeasonal[season] = { min: wMin, max: wMax, target: wTarget, maxStep: wMaxStep, reversion: wReversion };
      windCat.body.appendChild(
        fieldRowInfo(
          'Range (%):',
          'Wind strength this season, shown to players banded as calm (below 25%), breezy (25-50%), strong (50-75%), or gale (75%+). Set Target below for the value wind is actually pulled toward.',
          wMin,
          ' to ',
          wMax
        )
      );
      windCat.body.appendChild(
        fieldRowInfo(
          'Target (%):',
          "The typical wind strength this season -- what the walk is pulled toward. Doesn't have to be the midpoint of the range above.",
          wTarget
        )
      );
      windCat.body.appendChild(
        fieldRowInfo('Max step (%):', 'The biggest change in wind strength possible in a single weather update.', wMaxStep)
      );
      windCat.body.appendChild(
        fieldRowInfo(
          'Reversion strength (%):',
          'How hard wind snaps back toward its target once it has drifted away.',
          wReversion
        )
      );
      seasonBlock.body.appendChild(windCat.details);

      const pRange = region.precipitation.seasonal[season];
      const precipCat = detailsBlock('Precipitation', 'region-form-details--category', true);
      const pThreshold = pctInput(pRange.cloudThreshold);
      const pPropensity = numberInput(pRange.propensity, '0.05');
      refs.precipSeasonal[season] = { cloudThreshold: pThreshold, propensity: pPropensity };
      precipCat.body.appendChild(
        fieldRowInfo(
          'Cloud threshold (%):',
          "Cloud cover has to reach this percentage before it rains or snows at all this season. Lower = rains more readily; higher = needs heavier cloud first.",
          pThreshold
        )
      );
      precipCat.body.appendChild(
        fieldRowInfo(
          'Propensity (×):',
          'How hard it rains or snows once cloud cover is above the threshold. 1 is normal; raise it for a wetter season like a monsoon, lower it for a drier one. Can exceed 1.',
          pPropensity
        )
      );
      seasonBlock.body.appendChild(precipCat.details);

      const lRange = region.lightning.seasonal[season];
      const lightningCat = detailsBlock('Lightning', 'region-form-details--category', true);
      const lThreshold = pctInput(lRange.cloudThreshold);
      const lPropensity = numberInput(lRange.propensity, '0.05');
      refs.lightningSeasonal[season] = { cloudThreshold: lThreshold, propensity: lPropensity };
      lightningCat.body.appendChild(
        fieldRowInfo(
          'Cloud threshold (%):',
          "Cloud cover has to reach this percentage before lightning can strike at all this season, independent of whether it's raining.",
          lThreshold
        )
      );
      lightningCat.body.appendChild(
        fieldRowInfo(
          'Propensity (×):',
          'How likely lightning is once cloud cover is above the threshold. Can exceed 1 for a storm-prone season.',
          lPropensity
        )
      );
      seasonBlock.body.appendChild(lightningCat.details);

      const phenomenaList = (region.phenomena.seasonal && region.phenomena.seasonal[season]) || [];
      const fog = phenomenaList.find((p) => p.id === 'fog');
      const sandstorm = phenomenaList.find((p) => p.id === 'sandstorm');
      const phenomenaCat = detailsBlock('Phenomena', 'region-form-details--category', true);
      phenomenaCat.body.appendChild(
        referenceText(
          "Fog and sandstorm are separate, gated events for this season -- they only compete for the display name when precipitation is light or absent."
        )
      );

      const fogEnabled = document.createElement('input');
      fogEnabled.type = 'checkbox';
      fogEnabled.checked = !!fog;
      const fogLabel = document.createElement('label');
      fogLabel.appendChild(fogEnabled);
      fogLabel.appendChild(document.createTextNode(' Fog'));
      phenomenaCat.body.appendChild(fieldRow('', fogLabel));
      const fogChance = pctInput(fog ? fog.chancePerCycle : 0.06);
      phenomenaCat.body.appendChild(
        fieldRowInfo(
          'Chance per cycle (%):',
          "The chance fog rolls at the start of a weather cycle this season. 0 means it can't happen.",
          fogChance
        )
      );
      refs.fogSeasonal[season] = {
        enabled: fogEnabled,
        chance: fogChance,
        label: (fog && fog.label) || 'Fog',
        icon: (fog && fog.icon) || 'fog'
      };

      const sandstormEnabled = document.createElement('input');
      sandstormEnabled.type = 'checkbox';
      sandstormEnabled.checked = !!sandstorm;
      const sandstormLabel = document.createElement('label');
      sandstormLabel.appendChild(sandstormEnabled);
      sandstormLabel.appendChild(document.createTextNode(' Sandstorm'));
      phenomenaCat.body.appendChild(fieldRow('', sandstormLabel));
      const sandstormChance = pctInput(sandstorm ? sandstorm.chancePerCycle : 0.15);
      phenomenaCat.body.appendChild(
        fieldRowInfo(
          'Chance per cycle (%):',
          "The chance sandstorm rolls at the start of a weather cycle this season. 0 means it can't happen.",
          sandstormChance
        )
      );
      const sandstormWindAtLeast = document.createElement('select');
      WIND_BANDS.forEach((band) => {
        const opt = document.createElement('option');
        opt.value = band;
        opt.textContent = band;
        sandstormWindAtLeast.appendChild(opt);
      });
      sandstormWindAtLeast.value = (sandstorm && sandstorm.requires && sandstorm.requires.windAtLeast) || 'gale';
      const sandstormMaxPrecip = pctInput((sandstorm && sandstorm.requires && sandstorm.requires.maxPrecipIntensity) || 0.1);
      phenomenaCat.body.appendChild(
        fieldRowInfo(
          'Requires wind ≥:',
          'Sandstorm only rolls this season when wind is at or above this band.',
          sandstormWindAtLeast,
          ' max precip intensity (%): ',
          sandstormMaxPrecip
        )
      );
      refs.sandstormSeasonal[season] = {
        enabled: sandstormEnabled,
        chance: sandstormChance,
        windAtLeast: sandstormWindAtLeast,
        maxPrecip: sandstormMaxPrecip,
        label: (sandstorm && sandstorm.label) || 'Sandstorm',
        icon: (sandstorm && sandstorm.icon) || 'sandstorm'
      };

      seasonBlock.body.appendChild(phenomenaCat.details);

      container.appendChild(seasonBlock.details);
    });

    const labelsBlock = detailsBlock('Weather names', 'region-form-details--global', false);
    labelsBlock.body.appendChild(referenceText('The flavor text shown for each synthesized weather name in this region.'));
    refs.labels = {};
    LABEL_IDS.forEach((labelId) => {
      const input = document.createElement('input');
      input.type = 'text';
      input.value = (region.labels && region.labels[labelId]) || '';
      refs.labels[labelId] = input;
      labelsBlock.body.appendChild(fieldRow(`${labelId}:`, input));
    });
    container.appendChild(labelsBlock.details);

    return {
      read() {
        const cadenceSeasonal = {};
        const temperatureSeasonal = {};
        const cloudSeasonal = {};
        const windSeasonal = {};
        const precipitationSeasonal = {};
        const lightningSeasonal = {};
        const phenomenaSeasonal = {};
        SEASONS.forEach((season) => {
          cadenceSeasonal[season] = {
            minDurationHours: readNum(refs.cadenceSeasonal[season].min),
            maxDurationHours: readNum(refs.cadenceSeasonal[season].max)
          };
          temperatureSeasonal[season] = {
            min: readNum(refs.tempSeasonal[season].min),
            max: readNum(refs.tempSeasonal[season].max),
            target: readNum(refs.tempSeasonal[season].target),
            maxStepC: readNum(refs.tempSeasonal[season].maxStep),
            reversionStrength: readPct(refs.tempSeasonal[season].reversion)
          };
          cloudSeasonal[season] = {
            min: readPct(refs.cloudSeasonal[season].min),
            max: readPct(refs.cloudSeasonal[season].max),
            target: readPct(refs.cloudSeasonal[season].target),
            maxStep: readPct(refs.cloudSeasonal[season].maxStep),
            reversionStrength: readPct(refs.cloudSeasonal[season].reversion)
          };
          windSeasonal[season] = {
            min: readPct(refs.windSeasonal[season].min),
            max: readPct(refs.windSeasonal[season].max),
            target: readPct(refs.windSeasonal[season].target),
            maxStep: readPct(refs.windSeasonal[season].maxStep),
            reversionStrength: readPct(refs.windSeasonal[season].reversion)
          };
          precipitationSeasonal[season] = {
            cloudThreshold: readPct(refs.precipSeasonal[season].cloudThreshold),
            propensity: readNum(refs.precipSeasonal[season].propensity)
          };
          lightningSeasonal[season] = {
            cloudThreshold: readPct(refs.lightningSeasonal[season].cloudThreshold),
            propensity: readNum(refs.lightningSeasonal[season].propensity)
          };

          const seasonPhenomena = [];
          const fogRefs = refs.fogSeasonal[season];
          if (fogRefs.enabled.checked) {
            seasonPhenomena.push({
              id: 'fog',
              label: fogRefs.label,
              icon: fogRefs.icon,
              chancePerCycle: readPct(fogRefs.chance),
              requires: { maxPrecipIntensity: 0.2 }
            });
          }
          const sandstormRefs = refs.sandstormSeasonal[season];
          if (sandstormRefs.enabled.checked) {
            seasonPhenomena.push({
              id: 'sandstorm',
              label: sandstormRefs.label,
              icon: sandstormRefs.icon,
              chancePerCycle: readPct(sandstormRefs.chance),
              requires: {
                windAtLeast: sandstormRefs.windAtLeast.value,
                maxPrecipIntensity: readPct(sandstormRefs.maxPrecip)
              }
            });
          }
          phenomenaSeasonal[season] = seasonPhenomena;
        });

        const labels = {};
        LABEL_IDS.forEach((labelId) => {
          labels[labelId] = refs.labels[labelId].value;
        });

        return {
          cadence: { seasonal: cadenceSeasonal },
          temperature: { seasonal: temperatureSeasonal },
          cloud: { seasonal: cloudSeasonal },
          precipitation: { seasonal: precipitationSeasonal },
          wind: { seasonal: windSeasonal },
          lightning: { seasonal: lightningSeasonal },
          phenomena: { seasonal: phenomenaSeasonal },
          labels
        };
      }
    };
  }

  window.WT = window.WT || {};
  window.WT.buildRegionAxesForm = buildRegionAxesForm;
})();
