// TreasureModule. GM pastes a comma-separated loot list, then either clicks
// Show Treasure directly or checks shareOnBattleEnd and lets it fire itself
// off BattleModule's 'battle-stopped' event -- the same moment
// battle-tracker.md already calls out as "hand out rewards right after
// stopping." No ticking, no cross-module reads: everything it needs is
// either entered by the GM or handed to it by that one event. See
// Specification/treasure-screen.md.
class TreasureModule {
  id = 'treasure';

  constructor() {
    this.text = ''; // raw pasted text, kept as-is so the GM's paste box survives a reload
    this.items = []; // parsed from `text`, comma-split and trimmed
    this.visible = false;
    this.shareOnBattleEnd = false;
  }

  init(ctx) {
    ctx.on('battle-stopped', () => this._onBattleStopped());
  }
  tick(ctx) {}

  handleMessage(action, payload, ctx) {
    switch (action) {
      case 'setItems':
        this.setItems(payload.text);
        return true;
      case 'showTreasure':
        this.showTreasure();
        return true;
      case 'clearTreasure':
        this.clearTreasure();
        return true;
      case 'setShareOnBattleEnd':
        this.setShareOnBattleEnd(payload.shareOnBattleEnd);
        return true;
      default:
        return false;
    }
  }

  setItems(text) {
    this.text = String(text || '');
    this.items = this.text
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }

  showTreasure() {
    if (this.items.length === 0) return;
    this.visible = true;
  }

  clearTreasure() {
    this.visible = false;
  }

  setShareOnBattleEnd(shareOnBattleEnd) {
    this.shareOnBattleEnd = !!shareOnBattleEnd;
  }

  _onBattleStopped() {
    if (this.shareOnBattleEnd && this.items.length > 0) this.visible = true;
  }

  deserialize(data) {
    if (!data) return;
    if (typeof data.text === 'string') this.text = data.text;
    if (Array.isArray(data.items)) this.items = data.items;
    if (typeof data.visible === 'boolean') this.visible = data.visible;
    if (typeof data.shareOnBattleEnd === 'boolean') this.shareOnBattleEnd = data.shareOnBattleEnd;
  }

  serialize() {
    return {
      text: this.text,
      items: this.items,
      visible: this.visible,
      shareOnBattleEnd: this.shareOnBattleEnd
    };
  }
}

module.exports = { TreasureModule };
