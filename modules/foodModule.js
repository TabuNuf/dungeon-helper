// FoodModule (build-plan step 11). Tracks the party's food supply: a
// simple foodUnits counter that decrements once per in-game day, and a
// forage() roll that tops it back up using the current region's food
// profile and the current season's abundance for that region -- both
// already sitting on region data (see state/regions.js), read fresh on
// every forage rather than cached, so switching region or season changes
// the odds immediately.
//
// Deliberately GM-facing only, no display module: the ambient tablet is
// meant to be felt, not read (Specification/README.md), and a food
// counter is exactly the kind of thing that turns it into a readout.
// That's a design choice, not an oversight -- see this step's status
// note in build-plan.md.
const BASE_FORAGE_UNITS = 4;
const DEFAULT_FOOD_UNITS = 20;
const DEFAULT_CONSUMPTION_PER_DAY = 3; // a full party's worth, illustrative

class FoodModule {
  id = 'food';

  constructor() {
    this.foodUnits = DEFAULT_FOOD_UNITS;
    this.consumptionPerGameDay = DEFAULT_CONSUMPTION_PER_DAY;
    // Surfaced to the GM panel so a forage roll reads as a roll (there
    // was a result) rather than a silent change to the food counter.
    this.lastForageYield = null; // { amount, gameTime } | null
  }

  init(ctx) {
    ctx.on('clock-dayChanged', () => this._onDayChanged());
  }

  tick(ctx) {}

  handleMessage(action, payload, ctx) {
    switch (action) {
      case 'addFood':
        this.addFood(payload.amount);
        return true;
      case 'setConsumptionRate':
        this.setConsumptionRate(payload.consumptionPerGameDay);
        return true;
      case 'forage':
        this.forage(ctx);
        return true;
      default:
        return false;
    }
  }

  _onDayChanged() {
    this.foodUnits = Math.max(0, this.foodUnits - this.consumptionPerGameDay);
  }

  addFood(amount) {
    const n = Number(amount);
    if (!Number.isFinite(n)) return;
    this.foodUnits = Math.max(0, this.foodUnits + n);
  }

  setConsumptionRate(n) {
    const num = Number(n);
    if (Number.isFinite(num) && num >= 0) this.consumptionPerGameDay = num;
  }

  // A forage roll's yield scales up with the region's seasonal abundance
  // and down with its forage difficulty -- a berry-rich coastal autumn
  // and a bare northern winter should not feel remotely similar. A touch
  // of randomness (+/-25%) so back-to-back rolls don't read as a fixed
  // lookup table.
  forage(ctx) {
    const region = ctx.getModule('region').region();
    const seasonModule = ctx.getModule('season');
    const season = seasonModule ? seasonModule.season : null;
    const abundance = (season && region.food.seasonalAbundance[season]) ?? 0.5;
    const base = (BASE_FORAGE_UNITS * abundance) / Math.max(1, region.food.forageDifficulty);
    const amount = Math.round(base * (0.75 + Math.random() * 0.5));
    this.foodUnits += amount;
    this.lastForageYield = { amount, gameTime: ctx.gameTime };
  }

  deserialize(data) {
    if (!data) return;
    if (Number.isFinite(data.foodUnits)) this.foodUnits = data.foodUnits;
    if (Number.isFinite(data.consumptionPerGameDay) && data.consumptionPerGameDay >= 0) {
      this.consumptionPerGameDay = data.consumptionPerGameDay;
    }
    if (data.lastForageYield) this.lastForageYield = data.lastForageYield;
  }

  serialize() {
    return {
      foodUnits: this.foodUnits,
      consumptionPerGameDay: this.consumptionPerGameDay,
      daysRemaining: this.consumptionPerGameDay > 0 ? this.foodUnits / this.consumptionPerGameDay : null,
      lastForageYield: this.lastForageYield
    };
  }
}

module.exports = { FoodModule };
