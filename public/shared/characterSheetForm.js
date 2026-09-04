// Shared per-character sheet form, used by the GM panel's Characters tile
// (public/gm/modules/characters.js) to edit a character's manually-entered
// D&D 5e stats. Same "build a form into a container, get back a read()
// handle" contract as public/shared/regionForm.js's buildRegionAxesForm,
// built fresh once per character card (there's no single "currently
// selected" item the way region settings has one active region) rather
// than rebuilt on every state broadcast -- see characters.js for why
// that's safe here.
//
// Ability score modifiers and skill/save bonuses are computed here, live,
// from the score/proficiency-bonus/checkbox inputs -- never stored. Only
// the ability score itself, proficiency flags, proficiencyBonus,
// initiative bonus, armor class, and HP are real fields the GM types in;
// everything else on screen is a read-only derived pill kept in sync via
// recomputeAll(). See Specification/characters.md.
(function () {
  const ABILITIES = [
    ['str', 'STR'],
    ['dex', 'DEX'],
    ['con', 'CON'],
    ['int', 'INT'],
    ['wis', 'WIS'],
    ['cha', 'CHA']
  ];

  // [id, label, governing ability] -- standard 5e skill-to-ability map.
  const SKILLS = [
    ['acrobatics', 'Acrobatics', 'dex'],
    ['animalHandling', 'Animal Handling', 'wis'],
    ['arcana', 'Arcana', 'int'],
    ['athletics', 'Athletics', 'str'],
    ['deception', 'Deception', 'cha'],
    ['history', 'History', 'int'],
    ['insight', 'Insight', 'wis'],
    ['intimidation', 'Intimidation', 'cha'],
    ['investigation', 'Investigation', 'int'],
    ['medicine', 'Medicine', 'wis'],
    ['nature', 'Nature', 'int'],
    ['perception', 'Perception', 'wis'],
    ['performance', 'Performance', 'cha'],
    ['persuasion', 'Persuasion', 'cha'],
    ['religion', 'Religion', 'int'],
    ['sleightOfHand', 'Sleight of Hand', 'dex'],
    ['stealth', 'Stealth', 'dex'],
    ['survival', 'Survival', 'wis']
  ];

  function abilityMod(score) {
    const n = Number(score);
    return Math.floor(((Number.isFinite(n) ? n : 10) - 10) / 2);
  }

  function formatMod(n) {
    return (n >= 0 ? '+' : '') + n;
  }

  function numberInput(value) {
    const input = document.createElement('input');
    input.type = 'number';
    input.step = '1';
    input.value = value;
    return input;
  }

  function readNum(input, fallback) {
    const n = Number(input.value);
    return Number.isFinite(n) ? n : fallback;
  }

  function pill(className) {
    const span = document.createElement('span');
    span.className = className;
    return span;
  }

  function sectionHeading(text) {
    const h = document.createElement('div');
    h.className = 'section-heading';
    h.textContent = text;
    return h;
  }

  function statTile(modifierClass, labelText, inputEls) {
    const tile = document.createElement('div');
    tile.className = 'stat-tile ' + modifierClass;
    const label = document.createElement('div');
    label.className = 'stat-tile-label';
    label.textContent = labelText;
    tile.appendChild(label);
    inputEls.forEach((el) => tile.appendChild(el));
    return tile;
  }

  function buildCharacterSheetForm(container, sheet) {
    const refs = { abilities: {}, modPills: {}, skillChecks: {}, skillPills: {}, saveChecks: {}, savePills: {} };

    // -- Top stat strip: Initiative / AC / HP / Proficiency Bonus --------
    const statRow = document.createElement('div');
    statRow.className = 'stat-tile-row';
    const initiativeInput = numberInput(sheet.initiativeBonus ?? 0);
    const armorClassInput = numberInput(sheet.armorClass ?? 10);
    const hpCurrentInput = numberInput(sheet.hp.current ?? 0);
    const hpMaxInput = numberInput(sheet.hp.max ?? 0);
    const hpWrap = document.createElement('div');
    hpWrap.className = 'stat-tile-hp-inputs';
    hpWrap.appendChild(hpCurrentInput);
    hpWrap.appendChild(document.createTextNode('/'));
    hpWrap.appendChild(hpMaxInput);
    const proficiencyBonusInput = numberInput(sheet.proficiencyBonus ?? 2);
    statRow.appendChild(statTile('stat-tile--initiative', 'Initiative', [initiativeInput]));
    statRow.appendChild(statTile('stat-tile--ac', 'Armor Class', [armorClassInput]));
    statRow.appendChild(statTile('stat-tile--hp', 'HP', [hpWrap]));
    statRow.appendChild(statTile('stat-tile--prof', 'Proficiency', [proficiencyBonusInput]));
    container.appendChild(statRow);

    // -- Ability Scores: 6-box grid, score input + computed modifier -----
    container.appendChild(sectionHeading('Ability Scores'));
    const abilityGrid = document.createElement('div');
    abilityGrid.className = 'ability-grid';
    ABILITIES.forEach(([id, label]) => {
      const box = document.createElement('div');
      box.className = 'ability-box';
      const labelEl = document.createElement('div');
      labelEl.className = 'ability-box-label';
      labelEl.textContent = label;
      const scoreInput = numberInput(sheet.abilities[id]?.score ?? 10);
      const modPill = pill('ability-mod-pill');
      box.appendChild(labelEl);
      box.appendChild(scoreInput);
      box.appendChild(document.createElement('br'));
      box.appendChild(modPill);
      abilityGrid.appendChild(box);
      refs.abilities[id] = scoreInput;
      refs.modPills[id] = modPill;
      scoreInput.addEventListener('input', recomputeAll);
    });
    container.appendChild(abilityGrid);

    // -- Skills: checkbox + name + governing ability + computed bonus ----
    container.appendChild(sectionHeading('Skills'));
    const skillGrid = document.createElement('div');
    skillGrid.className = 'sheet-check-grid';
    SKILLS.forEach(([id, label, abilityId]) => {
      const row = document.createElement('div');
      row.className = 'sheet-check-row';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = !!sheet.skills[id]?.proficient;
      const nameEl = document.createElement('span');
      nameEl.className = 'skill-name';
      nameEl.textContent = label;
      const abilityTag = document.createElement('span');
      abilityTag.className = 'skill-ability-tag';
      abilityTag.textContent = abilityId.toUpperCase();
      const bonusPill = pill('bonus-pill');
      row.appendChild(checkbox);
      row.appendChild(nameEl);
      row.appendChild(abilityTag);
      row.appendChild(bonusPill);
      skillGrid.appendChild(row);
      refs.skillChecks[id] = checkbox;
      refs.skillPills[id] = bonusPill;
      checkbox.addEventListener('change', recomputeAll);
    });
    container.appendChild(skillGrid);

    // -- Saving Throws: checkbox + ability + computed bonus --------------
    container.appendChild(sectionHeading('Saving Throws'));
    const saveGrid = document.createElement('div');
    saveGrid.className = 'sheet-check-grid';
    ABILITIES.forEach(([id, label]) => {
      const row = document.createElement('div');
      row.className = 'sheet-check-row';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = !!sheet.saves[id]?.proficient;
      const nameEl = document.createElement('span');
      nameEl.className = 'skill-name';
      nameEl.textContent = label + ' save';
      const bonusPill = pill('bonus-pill');
      row.appendChild(checkbox);
      row.appendChild(nameEl);
      row.appendChild(bonusPill);
      saveGrid.appendChild(row);
      refs.saveChecks[id] = checkbox;
      refs.savePills[id] = bonusPill;
      checkbox.addEventListener('change', recomputeAll);
    });
    container.appendChild(saveGrid);

    proficiencyBonusInput.addEventListener('input', recomputeAll);

    function recomputeAll() {
      const profBonus = readNum(proficiencyBonusInput, 0);
      ABILITIES.forEach(([id]) => {
        const mod = abilityMod(refs.abilities[id].value);
        refs.modPills[id].textContent = formatMod(mod);
      });
      SKILLS.forEach(([id, , abilityId]) => {
        const mod = abilityMod(refs.abilities[abilityId].value);
        const total = mod + (refs.skillChecks[id].checked ? profBonus : 0);
        refs.skillPills[id].textContent = formatMod(total);
      });
      ABILITIES.forEach(([id]) => {
        const mod = abilityMod(refs.abilities[id].value);
        const total = mod + (refs.saveChecks[id].checked ? profBonus : 0);
        refs.savePills[id].textContent = formatMod(total);
      });
    }
    recomputeAll();

    return {
      read() {
        const abilities = {};
        ABILITIES.forEach(([id]) => {
          abilities[id] = { score: readNum(refs.abilities[id], 10) };
        });
        const skills = {};
        SKILLS.forEach(([id]) => {
          skills[id] = { proficient: !!refs.skillChecks[id].checked };
        });
        const saves = {};
        ABILITIES.forEach(([id]) => {
          saves[id] = { proficient: !!refs.saveChecks[id].checked };
        });
        return {
          abilities,
          proficiencyBonus: readNum(proficiencyBonusInput, 2),
          skills,
          saves,
          initiativeBonus: readNum(initiativeInput, 0),
          armorClass: readNum(armorClassInput, 10),
          hp: { current: readNum(hpCurrentInput, 0), max: readNum(hpMaxInput, 0) }
        };
      }
    };
  }

  window.WT = window.WT || {};
  window.WT.buildCharacterSheetForm = buildCharacterSheetForm;
})();
