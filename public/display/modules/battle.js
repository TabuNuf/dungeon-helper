// BattleUI — the player-facing half of the initiative tracker, plus the
// active environmental conditions readout. Both are deliberate exceptions
// to this folder's "ambient, felt not read" stance (see
// Specification/README.md and Specification/battle-tracker.md).
//
// The turn tracker (#battle-turn) is the original exception: the GM opts
// into it per-battle via battle.showPlayerControls, and only while
// battle.active, so it's hidden by default and gone again the moment the
// fight ends. Shows only whose turn it is and a Done button -- the full
// initiative order and everyone's numbers stay GM-only.
//
// The conditions readout (#battle-conditions) is not gated on
// showPlayerControls -- unlike turn order, an environmental condition
// (it's dark, the ground is wet) isn't GM-secret information; it's
// something the players' characters would just perceive. It shows only
// while battle.active, and only the conditions the GM has checked --
// nothing renders at all if none are.
(function () {
  const BattleUI = {
    id: 'battle',
    el: null,
    nameEl: null,
    doneBtn: null,
    conditionsEl: null,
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

      this.conditionsEl = document.createElement('div');
      this.conditionsEl.id = 'battle-conditions';
      this.conditionsEl.classList.add('hidden');
      container.appendChild(this.conditionsEl);

      return this.el;
    },

    renderDisplay(state, info, send) {
      this.send = send;
      const battle = state.world.battle;
      const visible = battle.active && battle.showPlayerControls;
      this.el.classList.toggle('hidden', !visible);
      if (visible) {
        const current = battle.combatants.find((c) => c.id === battle.currentTurnId);
        this.nameEl.textContent = current ? `${current.name}'s turn` : '';
      }

      const active = (battle.conditions || []).filter((c) => c.checked);
      this.conditionsEl.classList.toggle('hidden', !battle.active || active.length === 0);
      if (battle.active && active.length > 0) {
        this.conditionsEl.innerHTML = '';
        active.forEach((c) => {
          const row = document.createElement('div');
          row.className = 'battle-condition';
          const label = document.createElement('strong');
          label.textContent = c.label;
          row.appendChild(label);
          row.appendChild(document.createTextNode(' — ' + c.rule));
          this.conditionsEl.appendChild(row);
        });
      }
    },

    destroy() {
      if (this.el) this.el.remove();
      if (this.conditionsEl) this.conditionsEl.remove();
      this.el = this.nameEl = this.doneBtn = this.conditionsEl = this.send = null;
    }
  };

  window.WT.registerDisplayModule(BattleUI);
})();
