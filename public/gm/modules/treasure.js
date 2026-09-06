// TreasureUI — the GM's loot panel. A paste box (comma-separated item
// list), a Show/Clear toggle for the player display's reveal, and a
// checkbox that lets Stop Battle trigger the reveal itself instead of
// needing a manual click. itemsFocused mirrors FoodUI's consumptionFocused
// flag: renderGM runs about once a second, and without the guard it would
// clobber the textarea mid-paste/mid-edit.
(function () {
  const TreasureUI = {
    id: 'treasure',
    name: 'Treasure',
    send: null,
    itemsInput: null,
    itemsFocused: false,
    shareCheckbox: null,
    showBtn: null,
    clearBtn: null,
    statusLabel: null,

    mount(container) {
      const section = document.createElement('section');
      section.className = 'panel';
      section.id = 'treasure-panel';
      section.innerHTML = `
        <h2>Treasure</h2>
        <div class="row">
          <textarea id="treasure-items-input" rows="3" placeholder="Comma-separated items..." style="width:100%"></textarea>
        </div>
        <div class="row">
          <button id="treasure-show-btn">Show Treasure</button>
          <button id="treasure-clear-btn" class="danger-btn">Clear</button>
          <span id="treasure-status-label" class="badge"></span>
        </div>
        <div class="row">
          <label><input id="treasure-share-checkbox" type="checkbox" /> Share treasure when battle ends</label>
        </div>
      `;
      container.appendChild(section);

      this.itemsInput = section.querySelector('#treasure-items-input');
      this.shareCheckbox = section.querySelector('#treasure-share-checkbox');
      this.showBtn = section.querySelector('#treasure-show-btn');
      this.clearBtn = section.querySelector('#treasure-clear-btn');
      this.statusLabel = section.querySelector('#treasure-status-label');

      this.itemsInput.addEventListener('focus', () => (this.itemsFocused = true));
      this.itemsInput.addEventListener('blur', () => {
        this.itemsFocused = false;
        if (this.send) this.send({ type: 'treasure.setItems', text: this.itemsInput.value });
      });

      this.showBtn.addEventListener('click', () => {
        if (this.send) this.send({ type: 'treasure.setItems', text: this.itemsInput.value });
        if (this.send) this.send({ type: 'treasure.showTreasure' });
      });
      this.clearBtn.addEventListener('click', () => {
        if (this.send) this.send({ type: 'treasure.clearTreasure' });
      });
      this.shareCheckbox.addEventListener('change', () => {
        if (this.send) {
          this.send({ type: 'treasure.setShareOnBattleEnd', shareOnBattleEnd: this.shareCheckbox.checked });
        }
      });

      this.root = section;
      return section;
    },

    renderGM(state, send) {
      this.send = send;
      const treasure = state.world.battle.treasure;

      if (!this.itemsFocused) this.itemsInput.value = treasure.text;
      if (document.activeElement !== this.shareCheckbox) {
        this.shareCheckbox.checked = treasure.shareOnBattleEnd;
      }
      this.statusLabel.textContent = treasure.visible ? 'Showing on display' : '';
    },

    destroy() {
      if (this.root) this.root.remove();
      this.root = this.itemsInput = this.shareCheckbox = null;
      this.showBtn = this.clearBtn = this.statusLabel = null;
      this.itemsFocused = false;
      this.send = null;
    }
  };

  window.WT.registerGMModule(TreasureUI);
})();
