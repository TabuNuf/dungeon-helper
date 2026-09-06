// TreasureModule. The GM pastes a comma-separated loot list, then either
// clicks Show Treasure directly or checks shareOnBattleEnd and lets it fire
// itself off the 'battle-stopped' event -- the same moment
// battle-tracker.md already calls out as "hand out rewards right after
// stopping."
//
// No ticking, no cross-module reads at all: everything it needs is either
// entered by the GM or handed to it by that one event, which makes it the
// cleanest example in the app of a leaf module. Its whole dependency
// declaration is empty. See Specification/treasure-screen.md.
const { TREASURE } = require('./paths');

class TreasureModule {
  id = 'treasure';

  init(ctx) {
    ctx.world.own(TREASURE.text, '');
    ctx.world.own(TREASURE.items, []);
    ctx.world.own(TREASURE.visible, false);
    ctx.world.own(TREASURE.shareOnBattleEnd, false);

    ctx.on('battle-stopped', () => this._onBattleStopped(ctx));
  }

  tick(ctx) {}

  handleMessage(action, payload, ctx) {
    switch (action) {
      case 'setItems':
        this.setItems(payload.text, ctx);
        return true;
      case 'showTreasure':
        this.showTreasure(ctx);
        return true;
      case 'clearTreasure':
        ctx.world.set(TREASURE.visible, false);
        return true;
      case 'setShareOnBattleEnd':
        ctx.world.set(TREASURE.shareOnBattleEnd, !!payload.shareOnBattleEnd);
        return true;
      default:
        return false;
    }
  }

  setItems(text, ctx) {
    const raw = String(text || '');
    ctx.world.set(TREASURE.text, raw);
    ctx.world.set(
      TREASURE.items,
      raw.split(',').map((s) => s.trim()).filter(Boolean)
    );
  }

  // An empty list is not a reveal -- showing a blank panel to the table
  // would read as a bug rather than as "you found nothing."
  showTreasure(ctx) {
    if (ctx.world.get(TREASURE.items).length === 0) return;
    ctx.world.set(TREASURE.visible, true);
  }

  _onBattleStopped(ctx) {
    if (!ctx.world.get(TREASURE.shareOnBattleEnd)) return;
    this.showTreasure(ctx);
  }
}

module.exports = { TreasureModule, TREASURE };
