// Every world-state path this module touches.
//
// Under `battle` rather than `party`, which looks odd for loot until you
// notice what actually drives it: this exists to be revealed at the moment a
// fight ends, and `shareOnBattleEnd` is the whole feature. The party keeps
// the loot; the *reveal* is part of the fight. Grouping follows what a
// person would go looking for it next to.
//
// `visible` sits here rather than in the browser's localStorage even though
// it is a display concern, because it is a display concern shared by every
// connected tablet at once -- the GM reveals it to the table, not to one
// screen. That is world state by the same test snowAccumulation passes.
const TREASURE = {
  // Raw pasted text, kept as-is so the GM's paste box survives a reload.
  text: 'battle.treasure.text',
  // Parsed from text: comma-split and trimmed.
  items: 'battle.treasure.items',
  visible: 'battle.treasure.visible',
  shareOnBattleEnd: 'battle.treasure.shareOnBattleEnd'
};

module.exports = { TREASURE };
