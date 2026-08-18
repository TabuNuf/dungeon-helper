// BattleUI — the GM's initiative tracker. Two lists in one panel: roster
// (persistent PCs, add-once) and the current battle's combatants (present
// roster members plus monsters added for this fight). The combatant list's
// row elements are cached by id and only rebuilt when the set of ids
// changes (add/remove), not on every render -- initiative inputs are
// otherwise clobbered mid-edit every second, the same problem
// FoodUI's `consumptionFocused` flag solves for its one persistent input,
// just applied per-row here since this list is dynamic.
(function () {
  const BattleUI = {
    id: 'battle',
    send: null,
    rosterListEl: null,
    rosterInput: null,
    combatantListEl: null,
    monsterInput: null,
    turnLabel: null,
    startBtn: null,
    stopBtn: null,
    nextTurnBtn: null,
    rerollAllBtn: null,
    showPlayerControlsCheckbox: null,
    conditionsListEl: null,
    _rosterRows: new Map(),
    _combatantRows: new Map(),
    _conditionRows: new Map(),

    mount(container) {
      const section = document.createElement('section');
      section.className = 'panel';
      section.id = 'battle-panel';
      section.innerHTML = `
        <h2>Battle</h2>
        <div class="row">
          <span class="row-label">Roster:</span>
          <input id="battle-roster-input" type="text" placeholder="PC name..." />
          <button id="battle-roster-add-btn">Add</button>
        </div>
        <ul id="battle-roster-list" class="battle-list"></ul>
        <hr class="section-divider" />
        <div class="row">
          <input id="battle-monster-input" type="text" placeholder="Monster name..." />
          <button id="battle-monster-add-btn">Add monster</button>
          <button id="battle-reroll-all-btn">Reroll all</button>
        </div>
        <ul id="battle-combatant-list" class="battle-list"></ul>
        <div class="row">
          <button id="battle-start-btn">Start Battle</button>
          <button id="battle-stop-btn" class="danger-btn">Stop Battle</button>
          <button id="battle-next-turn-btn">Next Turn</button>
          <span id="battle-turn-label" class="badge"></span>
        </div>
        <div class="row">
          <label><input id="battle-show-player-controls" type="checkbox" /> Show turn tracker on player display</label>
        </div>
        <hr class="section-divider" />
        <div class="row">
          <span class="row-label">Conditions:</span>
        </div>
        <ul id="battle-conditions-list" class="battle-list"></ul>
      `;
      container.appendChild(section);

      this.rosterInput = section.querySelector('#battle-roster-input');
      this.rosterListEl = section.querySelector('#battle-roster-list');
      this.monsterInput = section.querySelector('#battle-monster-input');
      this.combatantListEl = section.querySelector('#battle-combatant-list');
      this.turnLabel = section.querySelector('#battle-turn-label');
      this.startBtn = section.querySelector('#battle-start-btn');
      this.stopBtn = section.querySelector('#battle-stop-btn');
      this.nextTurnBtn = section.querySelector('#battle-next-turn-btn');
      this.rerollAllBtn = section.querySelector('#battle-reroll-all-btn');
      this.showPlayerControlsCheckbox = section.querySelector('#battle-show-player-controls');
      this.conditionsListEl = section.querySelector('#battle-conditions-list');

      section.querySelector('#battle-roster-add-btn').addEventListener('click', () => {
        if (!this.send || !this.rosterInput.value.trim()) return;
        this.send({ type: 'battle.addRosterMember', name: this.rosterInput.value.trim() });
        this.rosterInput.value = '';
      });

      section.querySelector('#battle-monster-add-btn').addEventListener('click', () => {
        if (!this.send || !this.monsterInput.value.trim()) return;
        this.send({ type: 'battle.addMonster', name: this.monsterInput.value.trim() });
        this.monsterInput.value = '';
      });

      this.rerollAllBtn.addEventListener('click', () => {
        if (this.send) this.send({ type: 'battle.rerollInitiative' });
      });

      this.startBtn.addEventListener('click', () => {
        if (this.send) this.send({ type: 'battle.startBattle' });
      });
      this.stopBtn.addEventListener('click', () => {
        if (this.send) this.send({ type: 'battle.stopBattle' });
      });
      this.nextTurnBtn.addEventListener('click', () => {
        if (this.send) this.send({ type: 'battle.advanceTurn' });
      });
      this.showPlayerControlsCheckbox.addEventListener('change', () => {
        if (this.send) {
          this.send({ type: 'battle.setShowPlayerControls', showPlayerControls: this.showPlayerControlsCheckbox.checked });
        }
      });

      this.root = section;
      return section;
    },

    renderGM(state, send) {
      this.send = send;
      const battle = state.battle;

      this.startBtn.classList.toggle('hidden', battle.active);
      this.stopBtn.classList.toggle('hidden', !battle.active);
      this.nextTurnBtn.classList.toggle('hidden', !battle.active);
      if (document.activeElement !== this.showPlayerControlsCheckbox) {
        this.showPlayerControlsCheckbox.checked = battle.showPlayerControls;
      }

      if (battle.active) {
        const current = battle.combatants.find((c) => c.id === battle.currentTurnId);
        this.turnLabel.textContent = `Round ${battle.round} — ${current ? current.name : '—'}`;
      } else {
        this.turnLabel.textContent = '';
      }

      this._renderRoster(battle);
      this._renderCombatants(battle);
      this._renderConditions(battle);
    },

    // Best guess is recomputed by the server on every startBattle -- this
    // just reflects battle.conditions and lets the GM toggle any of them.
    // The list itself never changes shape at runtime, but it's still built
    // from state (not hardcoded here) since the label/rule text -- and
    // eventually the set of conditions -- lives server-side; see
    // Specification/battle-tracker.md.
    _renderConditions(battle) {
      const conditions = battle.conditions || [];
      const currentIds = conditions.map((c) => c.id);
      const existingIds = Array.from(this._conditionRows.keys());
      const changed = currentIds.length !== existingIds.length || currentIds.some((id, i) => id !== existingIds[i]);

      if (changed) {
        this.conditionsListEl.innerHTML = '';
        this._conditionRows = new Map();
        conditions.forEach((c) => {
          const li = document.createElement('li');
          const label = document.createElement('label');
          const checkbox = document.createElement('input');
          checkbox.type = 'checkbox';
          label.appendChild(checkbox);
          label.appendChild(document.createTextNode(' ' + c.label));
          const icon = document.createElement('span');
          icon.className = 'info-icon';
          icon.textContent = 'i';
          icon.tabIndex = 0;
          icon.dataset.tooltip = c.rule;
          icon.setAttribute('role', 'note');
          icon.setAttribute('aria-label', c.rule);
          label.appendChild(icon);
          checkbox.addEventListener('change', () => {
            if (this.send) this.send({ type: 'battle.setConditionChecked', id: c.id, checked: checkbox.checked });
          });
          li.appendChild(label);
          this.conditionsListEl.appendChild(li);
          this._conditionRows.set(c.id, checkbox);
        });
      }

      conditions.forEach((c) => {
        const checkbox = this._conditionRows.get(c.id);
        if (checkbox && document.activeElement !== checkbox) checkbox.checked = c.checked;
      });
    },

    _renderRoster(battle) {
      const currentIds = battle.roster.map((p) => p.id);
      const existingIds = Array.from(this._rosterRows.keys());
      const changed = currentIds.length !== existingIds.length || currentIds.some((id, i) => id !== existingIds[i]);

      if (changed) {
        this.rosterListEl.innerHTML = '';
        this._rosterRows = new Map();
        battle.roster.forEach((p) => {
          const li = document.createElement('li');
          const nameSpan = document.createElement('span');
          nameSpan.className = 'name';
          const presentCheckbox = document.createElement('input');
          presentCheckbox.type = 'checkbox';
          const presentLabel = document.createElement('label');
          presentLabel.appendChild(presentCheckbox);
          presentLabel.appendChild(document.createTextNode(' In battle'));
          const removeBtn = document.createElement('button');
          removeBtn.textContent = 'Remove';
          removeBtn.addEventListener('click', () => {
            if (this.send) this.send({ type: 'battle.removeRosterMember', id: p.id });
          });
          presentCheckbox.addEventListener('change', () => {
            if (this.send) this.send({ type: 'battle.setRosterPresent', id: p.id, present: presentCheckbox.checked });
          });
          li.appendChild(nameSpan);
          li.appendChild(presentLabel);
          li.appendChild(removeBtn);
          this.rosterListEl.appendChild(li);
          this._rosterRows.set(p.id, { nameSpan, presentCheckbox });
        });
      }

      battle.roster.forEach((p) => {
        const row = this._rosterRows.get(p.id);
        if (!row) return;
        row.nameSpan.textContent = p.name;
        if (document.activeElement !== row.presentCheckbox) {
          row.presentCheckbox.checked = battle.combatants.some((c) => c.rosterId === p.id);
        }
      });
    },

    _renderCombatants(battle) {
      const currentIds = battle.combatants.map((c) => c.id);
      const existingIds = Array.from(this._combatantRows.keys());
      const changed = currentIds.length !== existingIds.length || currentIds.some((id, i) => id !== existingIds[i]);

      if (changed) {
        this.combatantListEl.innerHTML = '';
        this._combatantRows = new Map();
        battle.combatants.forEach((c) => {
          const li = document.createElement('li');
          const nameSpan = document.createElement('span');
          nameSpan.className = 'name';
          const sourceBadge = document.createElement('span');
          sourceBadge.className = 'badge';
          const initiativeInput = document.createElement('input');
          initiativeInput.type = 'number';
          initiativeInput.placeholder = 'init';
          const secondActionCheckbox = document.createElement('input');
          secondActionCheckbox.type = 'checkbox';
          const secondActionLabel = document.createElement('label');
          secondActionLabel.appendChild(secondActionCheckbox);
          secondActionLabel.appendChild(document.createTextNode(' 2nd action'));
          const rerollBtn = document.createElement('button');
          rerollBtn.textContent = 'Reroll';
          rerollBtn.addEventListener('click', () => {
            if (this.send) this.send({ type: 'battle.rerollInitiative', id: c.id });
          });

          initiativeInput.addEventListener('change', () => {
            if (!this.send || initiativeInput.value === '') return;
            this.send({ type: 'battle.setInitiative', id: c.id, initiative: Number(initiativeInput.value) });
          });
          secondActionCheckbox.addEventListener('change', () => {
            if (this.send) this.send({ type: 'battle.setSecondAction', id: c.id, hasSecondAction: secondActionCheckbox.checked });
          });

          li.appendChild(nameSpan);
          li.appendChild(sourceBadge);
          li.appendChild(initiativeInput);
          li.appendChild(secondActionLabel);
          li.appendChild(rerollBtn);

          if (c.source === 'monster') {
            const removeBtn = document.createElement('button');
            removeBtn.textContent = 'Remove';
            removeBtn.addEventListener('click', () => {
              if (this.send) this.send({ type: 'battle.removeCombatant', id: c.id });
            });
            li.appendChild(removeBtn);
          }

          this.combatantListEl.appendChild(li);
          this._combatantRows.set(c.id, { li, nameSpan, sourceBadge, initiativeInput, secondActionCheckbox });
        });
      }

      battle.combatants.forEach((c) => {
        const row = this._combatantRows.get(c.id);
        if (!row) return;
        row.nameSpan.textContent = c.name;
        row.sourceBadge.textContent = c.source === 'pc' ? 'PC' : 'Monster';
        if (document.activeElement !== row.initiativeInput) row.initiativeInput.value = c.initiative ?? '';
        if (document.activeElement !== row.secondActionCheckbox) row.secondActionCheckbox.checked = c.hasSecondAction;
        row.li.classList.toggle('current-turn', battle.active && battle.currentTurnId === c.id);
      });
    },

    destroy() {
      if (this.root) this.root.remove();
      this.root = this.rosterListEl = this.rosterInput = null;
      this.combatantListEl = this.monsterInput = null;
      this.turnLabel = this.startBtn = this.stopBtn = this.nextTurnBtn = null;
      this.rerollAllBtn = this.showPlayerControlsCheckbox = null;
      this.conditionsListEl = null;
      this._rosterRows = new Map();
      this._combatantRows = new Map();
      this._conditionRows = new Map();
      this.send = null;
    }
  };

  window.WT.registerGMModule(BattleUI);
})();
