// CharacterUI — the party roster's own tile. Each character gets a card:
// name + Remove up top, then an always-visible stat strip (Initiative/AC/
// HP/Proficiency Bonus -- the numbers a GM glances at constantly), then a
// collapsed-by-default "Full sheet" accordion holding ability scores and
// the skill/save proficiency checklist (public/shared/characterSheetForm.js
// builds it) -- collapsed so several characters don't turn this panel into
// an endless scroll. The form is built once per character, at card-creation
// time, not rebuilt on every renderGM broadcast: nothing else in the app
// mutates a character's sheet except this card's own Save button, so
// there's no live state to reconcile against (same reasoning BattleUI's
// combatant rows already use).
(function () {
  const CharacterUI = {
    id: 'characters',
    name: 'Characters',
    send: null,
    nameInput: null,
    listEl: null,
    _rows: new Map(),

    mount(container) {
      const section = document.createElement('section');
      section.className = 'panel';
      section.id = 'characters-panel';
      section.innerHTML = `
        <h2>Characters</h2>
        <div class="row">
          <input id="character-name-input" type="text" placeholder="PC name..." />
          <button id="character-add-btn">Add</button>
        </div>
        <div id="character-list"></div>
      `;
      container.appendChild(section);

      this.nameInput = section.querySelector('#character-name-input');
      this.listEl = section.querySelector('#character-list');

      section.querySelector('#character-add-btn').addEventListener('click', () => {
        if (!this.send || !this.nameInput.value.trim()) return;
        this.send({ type: 'characters.addCharacter', name: this.nameInput.value.trim() });
        this.nameInput.value = '';
      });

      this.root = section;
      return section;
    },

    renderGM(state, send) {
      this.send = send;
      const characters = state.documents.character.index.map((e) => state.documents.character.records[e.id]);
      const currentIds = characters.map((c) => c.id);
      const existingIds = Array.from(this._rows.keys());
      const changed = currentIds.length !== existingIds.length || currentIds.some((id, i) => id !== existingIds[i]);

      if (changed) {
        this.listEl.innerHTML = '';
        this._rows = new Map();
        characters.forEach((c) => {
          const card = document.createElement('div');
          card.className = 'character-card';

          const header = document.createElement('div');
          header.className = 'character-card-header';
          const nameEl = document.createElement('span');
          nameEl.className = 'character-card-name';
          nameEl.textContent = c.name;
          const removeBtn = document.createElement('button');
          removeBtn.className = 'danger-btn';
          removeBtn.textContent = 'Remove';
          removeBtn.addEventListener('click', () => {
            if (this.send) this.send({ type: 'characters.removeCharacter', id: c.id });
          });
          header.appendChild(nameEl);
          header.appendChild(removeBtn);
          card.appendChild(header);

          const details = document.createElement('details');
          const summary = document.createElement('summary');
          summary.textContent = 'Full sheet';
          details.appendChild(summary);
          const body = document.createElement('div');
          body.className = 'details-body';
          const formHandle = window.WT.buildCharacterSheetForm(body, c.sheet);
          const saveRow = document.createElement('div');
          saveRow.className = 'row';
          const saveBtn = document.createElement('button');
          saveBtn.textContent = 'Save sheet';
          const savedBadge = document.createElement('span');
          savedBadge.className = 'badge locked hidden';
          savedBadge.textContent = 'saved';
          saveBtn.addEventListener('click', () => {
            if (!this.send) return;
            this.send({ type: 'characters.updateCharacterSheet', id: c.id, sheet: formHandle.read() });
            savedBadge.classList.remove('hidden');
            setTimeout(() => savedBadge.classList.add('hidden'), 1500);
          });
          saveRow.appendChild(saveBtn);
          saveRow.appendChild(savedBadge);
          body.appendChild(saveRow);
          details.appendChild(body);
          card.appendChild(details);

          this.listEl.appendChild(card);
          this._rows.set(c.id, { nameEl });
        });
      }

      characters.forEach((c) => {
        const row = this._rows.get(c.id);
        if (row) row.nameEl.textContent = c.name;
      });
    },

    destroy() {
      if (this.root) this.root.remove();
      this.root = this.nameInput = this.listEl = null;
      this._rows = new Map();
      this.send = null;
    }
  };

  window.WT.registerGMModule(CharacterUI);
})();
