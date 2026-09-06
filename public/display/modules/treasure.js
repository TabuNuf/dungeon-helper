// TreasureUI — the player-facing treasure reveal. Deliberately the same
// category of exception to "ambient, felt not read" as BattleUI's turn
// tracker (see Specification/README.md and Specification/treasure-screen.md):
// a big, centered, attention-grabbing panel rather than a quiet corner
// readout, shown only while treasure.visible and gone again the instant the
// GM clears it. Read-only, unlike BattleUI -- there's no player-facing
// action here, only a GM-triggered reveal.
(function () {
  const TreasureUI = {
    id: 'treasure',
    el: null,
    listEl: null,

    mount(container) {
      this.el = document.createElement('div');
      this.el.id = 'treasure-reveal';
      this.el.classList.add('hidden');

      const title = document.createElement('div');
      title.id = 'treasure-reveal-title';
      title.textContent = 'Treasure Found';

      this.listEl = document.createElement('ul');
      this.listEl.id = 'treasure-reveal-list';

      this.el.appendChild(title);
      this.el.appendChild(this.listEl);
      container.appendChild(this.el);
      return this.el;
    },

    renderDisplay(state, info, send) {
      const treasure = state.world.battle.treasure;
      this.el.classList.toggle('hidden', !treasure.visible);
      if (!treasure.visible) return;

      const currentIds = treasure.items.join('|');
      if (this.listEl.dataset.itemsKey === currentIds) return;
      this.listEl.dataset.itemsKey = currentIds;
      this.listEl.innerHTML = '';
      treasure.items.forEach((item) => {
        const li = document.createElement('li');
        li.textContent = item;
        this.listEl.appendChild(li);
      });
    },

    destroy() {
      if (this.el) this.el.remove();
      this.el = this.listEl = null;
    }
  };

  window.WT.registerDisplayModule(TreasureUI);
})();
