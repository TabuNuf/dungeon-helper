// BattleUI — the player-facing half of the initiative tracker. Deliberately
// an exception to this folder's "ambient, felt not read" stance (see
// Specification/README.md and Specification/battle-tracker.md): the GM
// opts into it per-battle via battle.showPlayerControls, and only while
// battle.active, so it's hidden by default and gone again the moment the
// fight ends. Shows only whose turn it is and a Done button -- the full
// initiative order and everyone's numbers stay GM-only, in
// public/gm/modules/battle.js.
(function () {
  const BattleUI = {
    id: 'battle',
    el: null,
    nameEl: null,
    doneBtn: null,
    send: null,

    mount(container) {
      this.el = document.createElement('div');
      this.el.id = 'battle-turn';
      this.el.classList.add('hidden');

      this.nameEl = document.createElement('span');
      this.nameEl.id = 'battle-turn-name';

      this.doneBtn = document.createElement('button');
      this.doneBtn.id = 'battle-turn-done';
      this.doneBtn.textContent = 'Done';
      this.doneBtn.addEventListener('click', () => {
        if (this.send) this.send({ type: 'battle.advanceTurn' });
      });

      this.el.appendChild(this.nameEl);
      this.el.appendChild(this.doneBtn);
      container.appendChild(this.el);
      return this.el;
    },

    renderDisplay(state, info, send) {
      this.send = send;
      const battle = state.battle;
      const visible = battle.active && battle.showPlayerControls;
      this.el.classList.toggle('hidden', !visible);
      if (!visible) return;

      const current = battle.combatants.find((c) => c.id === battle.currentTurnId);
      this.nameEl.textContent = current ? `${current.name}'s turn` : '';
    },

    destroy() {
      if (this.el) this.el.remove();
      this.el = this.nameEl = this.doneBtn = this.send = null;
    }
  };

  window.WT.registerDisplayModule(BattleUI);
})();
