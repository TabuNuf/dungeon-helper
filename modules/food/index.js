// FoodModule. Tracks the party's food supply: a foodUnits counter that
// decrements once per in-game day, and a forage roll that tops it back up
// using the current region's food profile and the current season's abundance
// for that region -- both already sitting on the region document, read fresh
// on every forage rather than cached, so switching region or season changes
// the odds immediately.
//
// Deliberately GM-facing only, no display module: the ambient tablet is meant
// to be felt, not read (Specification/README.md), and a food counter is
// exactly the kind of thing that turns it into a readout. That's a design
// choice, not an oversight.
const { FOOD, READS } = require('./paths');
const { SEASON } = require('../season/paths');
const { REGION } = require('../region/paths');

const BASE_FORAGE_UNITS = 4;
const DEFAULT_FOOD_UNITS = 20;
const DEFAULT_CONSUMPTION_PER_DAY = 3; // a full party's worth, illustrative

class FoodModule {
  id = 'food';

  init(ctx) {
    ctx.world.own(FOOD.foodUnits, DEFAULT_FOOD_UNITS, { min: 0 });
    ctx.world.own(FOOD.consumptionPerGameDay, DEFAULT_CONSUMPTION_PER_DAY, { min: 0 });
    ctx.world.own(FOOD.daysRemaining, null);
    ctx.world.own(FOOD.lastForageYield, null); // { amount, gameTime } | null
    ctx.world.reads(...READS);

    ctx.on('clock-dayChanged', () => this._onDayChanged(ctx));
    this._publishDaysRemaining(ctx);
  }

  tick(ctx) {}

  handleMessage(action, payload, ctx) {
    switch (action) {
      case 'addFood':
        this.addFood(payload.amount, ctx);
        return true;
      case 'setConsumptionRate':
        this.setConsumptionRate(payload.consumptionPerGameDay, ctx);
        return true;
      case 'forage':
        this.forage(ctx);
        return true;
      default:
        return false;
    }
  }

  // Derived, but published rather than left to each client to compute --
  // the GM panel and any future readout should agree on it, and the divide
  // has an awkward zero case that is better answered once.
  _publishDaysRemaining(ctx) {
    const rate = ctx.world.get(FOOD.consumptionPerGameDay);
    ctx.world.set(FOOD.daysRemaining, rate > 0 ? ctx.world.get(FOOD.foodUnits) / rate : null);
  }

  _onDayChanged(ctx) {
    ctx.world.add(FOOD.foodUnits, -ctx.world.get(FOOD.consumptionPerGameDay));
    this._publishDaysRemaining(ctx);
  }

  addFood(amount, ctx) {
    ctx.world.add(FOOD.foodUnits, amount);
    this._publishDaysRemaining(ctx);
  }

  setConsumptionRate(n, ctx) {
    const num = Number(n);
    if (!Number.isFinite(num) || num < 0) return;
    ctx.world.set(FOOD.consumptionPerGameDay, num);
    this._publishDaysRemaining(ctx);
  }

  // A forage roll's yield scales up with the region's seasonal abundance and
  // down with its forage difficulty -- a berry-rich coastal autumn and a bare
  // northern winter should not feel remotely similar. A touch of randomness
  // (+/-25%) so back-to-back rolls don't read as a fixed lookup table.
  forage(ctx) {
    const region = ctx.documents.get('region', ctx.world.get(REGION.regionId));
    const season = ctx.world.get(SEASON.season);
    const abundance = (season && region.food.seasonalAbundance[season]) ?? 0.5;
    const base = (BASE_FORAGE_UNITS * abundance) / Math.max(1, region.food.forageDifficulty);
    const amount = Math.round(base * (0.75 + ctx.random() * 0.5));
    ctx.world.add(FOOD.foodUnits, amount);
    ctx.world.set(FOOD.lastForageYield, { amount, gameTime: ctx.gameTime });
    this._publishDaysRemaining(ctx);
  }
}

module.exports = { FoodModule, FOOD };
