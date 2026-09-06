// FoodUI — the GM-only food panel. No display counterpart by design (see
// modules/foodModule.js): the ambient tablet is felt, not read, and a
// food counter belongs to the GM's own bookkeeping, not the table's mood
// lighting.
(function () {
  const FoodUI = {
    id: 'food',
    name: 'Food',
    send: null,
    foodUnitsLabel: null,
    daysRemainingLabel: null,
    addFoodInput: null,
    consumptionInput: null,
    consumptionFocused: false,
    forageResultLabel: null,
    lastShownForageGameTime: null,

    mount(container) {
      const section = document.createElement('section');
      section.className = 'panel';
      section.id = 'food-panel';
      section.innerHTML = `
        <h2>Food</h2>
        <div class="row">
          <span class="row-label">Supply:</span>
          <span id="food-units-label">-</span>
          <span id="food-days-label" class="badge"></span>
        </div>
        <div class="row">
          <input id="add-food-input" type="number" step="1" value="5" style="width:5em" />
          <button id="add-food-btn">Add</button>
          <button id="forage-btn">Forage</button>
          <span id="forage-result-label"></span>
        </div>
        <div class="row">
          <label>Consumption per day:
            <input id="consumption-input" type="number" min="0" step="1" style="width:5em" />
          </label>
          <button id="consumption-set-btn">Set</button>
        </div>
      `;
      container.appendChild(section);

      this.foodUnitsLabel = section.querySelector('#food-units-label');
      this.daysRemainingLabel = section.querySelector('#food-days-label');
      this.addFoodInput = section.querySelector('#add-food-input');
      this.consumptionInput = section.querySelector('#consumption-input');
      this.forageResultLabel = section.querySelector('#forage-result-label');

      section.querySelector('#add-food-btn').addEventListener('click', () => {
        if (!this.send || this.addFoodInput.value === '') return;
        this.send({ type: 'food.addFood', amount: Number(this.addFoodInput.value) });
      });

      section.querySelector('#forage-btn').addEventListener('click', () => {
        if (!this.send) return;
        this.send({ type: 'food.forage' });
      });

      this.consumptionInput.addEventListener('focus', () => (this.consumptionFocused = true));
      this.consumptionInput.addEventListener('blur', () => (this.consumptionFocused = false));
      section.querySelector('#consumption-set-btn').addEventListener('click', () => {
        if (!this.send || this.consumptionInput.value === '') return;
        this.send({ type: 'food.setConsumptionRate', consumptionPerGameDay: Number(this.consumptionInput.value) });
      });

      this.root = section;
      return section;
    },

    renderGM(state, send) {
      this.send = send;
      const food = state.world.party;

      this.foodUnitsLabel.textContent = `${food.foodUnits} units`;
      this.daysRemainingLabel.textContent =
        food.daysRemaining !== null ? `~${food.daysRemaining.toFixed(1)} days left` : '';

      if (!this.consumptionFocused) this.consumptionInput.value = food.consumptionPerGameDay;

      if (food.lastForageYield && food.lastForageYield.gameTime !== this.lastShownForageGameTime) {
        this.lastShownForageGameTime = food.lastForageYield.gameTime;
        this.forageResultLabel.textContent = `+${food.lastForageYield.amount} from foraging`;
      }
    },

    destroy() {
      if (this.root) this.root.remove();
      this.root = this.foodUnitsLabel = this.daysRemainingLabel = null;
      this.addFoodInput = this.consumptionInput = this.forageResultLabel = null;
      this.send = null;
      this.lastShownForageGameTime = null;
    }
  };

  window.WT.registerGMModule(FoodUI);
})();
