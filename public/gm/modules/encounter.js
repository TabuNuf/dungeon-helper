// EncounterUI — GM-only by design (see modules/encounterModule.js): a
// monster on the players' ambient display before it shows up in the
// fiction would give the game away, so there's no display counterpart.
(function () {
  const EncounterUI = {
    id: 'encounter',
    name: 'Encounters',
    send: null,
    threatSelect: null,
    listEl: null,
    addInput: null,

    mount(container) {
      const section = document.createElement('section');
      section.className = 'panel';
      section.id = 'encounter-panel';
      section.innerHTML = `
        <h2>Encounters</h2>
        <div class="row">
          <label>Threat level:
            <select id="threat-select">
              <option value="low">Low</option>
              <option value="normal">Normal</option>
              <option value="high">High</option>
            </select>
          </label>
        </div>
        <div class="row">
          <input id="encounter-add-input" type="text" placeholder="Add an encounter..." />
          <button id="encounter-add-btn">Add</button>
        </div>
        <ul id="encounter-list"></ul>
      `;
      container.appendChild(section);

      this.threatSelect = section.querySelector('#threat-select');
      this.listEl = section.querySelector('#encounter-list');
      this.addInput = section.querySelector('#encounter-add-input');

      this.threatSelect.addEventListener('change', () => {
        if (!this.send) return;
        this.send({ type: 'encounter.setThreatLevel', threatLevel: this.threatSelect.value });
      });

      section.querySelector('#encounter-add-btn').addEventListener('click', () => {
        if (!this.send || !this.addInput.value.trim()) return;
        this.send({ type: 'encounter.addEncounter', label: this.addInput.value.trim() });
        this.addInput.value = '';
      });

      this.root = section;
      return section;
    },

    renderGM(state, send) {
      this.send = send;
      const encounter = state.encounter;

      if (document.activeElement !== this.threatSelect) this.threatSelect.value = encounter.threatLevel;

      this.listEl.innerHTML = '';
      if (encounter.activeEncounters.length === 0) {
        const li = document.createElement('li');
        li.className = 'empty';
        li.textContent = 'Nothing active.';
        this.listEl.appendChild(li);
      } else {
        encounter.activeEncounters.forEach((e) => {
          const li = document.createElement('li');
          const label = document.createElement('span');
          if (e.activation === 'combat') {
            label.textContent = e.label;
          } else if (e.revealed) {
            label.textContent = `${e.typeLabel}: ${e.label}`;
          } else {
            label.textContent = e.typeLabel;
          }
          li.appendChild(label);

          if (!e.revealed) {
            const activateBtn = document.createElement('button');
            activateBtn.textContent = 'Activate';
            activateBtn.addEventListener('click', () => {
              if (this.send) this.send({ type: 'encounter.activateEncounter', id: e.id });
            });
            li.appendChild(activateBtn);
          }

          const resolveBtn = document.createElement('button');
          resolveBtn.textContent = 'Resolve';
          resolveBtn.addEventListener('click', () => {
            if (this.send) this.send({ type: 'encounter.resolveEncounter', id: e.id });
          });
          li.appendChild(resolveBtn);

          this.listEl.appendChild(li);
        });
      }
    },

    destroy() {
      if (this.root) this.root.remove();
      this.root = this.threatSelect = this.listEl = this.addInput = null;
      this.send = null;
    }
  };

  window.WT.registerGMModule(EncounterUI);
})();
