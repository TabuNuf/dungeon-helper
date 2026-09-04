// CharacterModule — the party roster, independent of any one feature that
// reads it. Holds `list`, PCs added once via the GM's Characters panel and
// never touched by anything else automatically. Each character's `sheet`
// is a manually-entered D&D 5e stat block: ability *scores* only (the
// modifier is derived, `floor((score-10)/2)`, computed client-side rather
// than stored, since it's a pure function of the score and storing it too
// would just be a second copy that could go stale), a `proficiencyBonus`,
// and a proficiency checkbox per skill/save -- the displayed bonus
// (abilityMod + proficiencyBonus if proficient) is likewise computed at
// display time, not stored. Initiative bonus, armor class, and HP stay
// plain manually-entered numbers, same reasoning as before: they're not
// reliably derivable from anything else the app models (feats, HP rolls,
// etc.), so the GM types them in directly. See Specification/characters.md.
//
// This module emits 'character-added'/'character-removed' rather than any
// other module (e.g. BattleModule) reaching in to read/write `list`
// directly -- ctx.getModule() is read-only (see ARCHITECTURE.md), so a
// module that needs to react to a roster change listens for the event
// instead.
const ABILITY_IDS = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

const SKILL_IDS = [
  'acrobatics', 'animalHandling', 'arcana', 'athletics', 'deception', 'history',
  'insight', 'intimidation', 'investigation', 'medicine', 'nature', 'perception',
  'performance', 'persuasion', 'religion', 'sleightOfHand', 'stealth', 'survival'
];

class CharacterModule {
  id = 'characters';

  constructor() {
    this.list = []; // { id, name, sheet }
    this._nextId = 1;
  }

  init(ctx) {}
  tick(ctx) {}

  handleMessage(action, payload, ctx) {
    switch (action) {
      case 'addCharacter':
        this.addCharacter(payload.name, ctx);
        return true;
      case 'removeCharacter':
        this.removeCharacter(payload.id, ctx);
        return true;
      case 'updateCharacterSheet':
        this.updateCharacterSheet(payload.id, payload.sheet);
        return true;
      default:
        return false;
    }
  }

  addCharacter(name, ctx) {
    const text = String(name || '').trim();
    if (!text) return;
    const id = `char-${this._nextId++}`;
    this.list.push({ id, name: text, sheet: this._defaultSheet() });
    if (ctx) ctx.emit('character-added', { id, name: text });
  }

  removeCharacter(id, ctx) {
    const existed = this.list.some((c) => c.id === id);
    this.list = this.list.filter((c) => c.id !== id);
    if (existed && ctx) ctx.emit('character-removed', { id });
  }

  // Whole-sheet replace, committed via the GM panel's per-character Save
  // button -- not a live per-field update. Always runs through
  // _normalizeSheet so a stray input (or a payload from an old client)
  // can't leave a character half-shaped. No-op for an unknown id.
  updateCharacterSheet(id, sheet) {
    const c = this.list.find((c) => c.id === id);
    if (!c) return;
    c.sheet = this._normalizeSheet(sheet);
  }

  _defaultSheet() {
    return {
      abilities: Object.fromEntries(ABILITY_IDS.map((id) => [id, { score: 10 }])),
      proficiencyBonus: 2,
      skills: Object.fromEntries(SKILL_IDS.map((id) => [id, { proficient: false }])),
      saves: Object.fromEntries(ABILITY_IDS.map((id) => [id, { proficient: false }])),
      initiativeBonus: 0,
      armorClass: 10,
      hp: { current: 0, max: 0 }
    };
  }

  // Rebuilds a sheet field-by-field from whatever partial/missing input
  // arrives (old save data, or a client payload) -- never a blind
  // spread/merge, since abilities/skills/saves/hp are nested and a shallow
  // merge would let stale sub-fields silently survive.
  _normalizeSheet(input) {
    const src = input && typeof input === 'object' ? input : {};
    const num = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
    const abilities = src.abilities && typeof src.abilities === 'object' ? src.abilities : {};
    const skills = src.skills && typeof src.skills === 'object' ? src.skills : {};
    const saves = src.saves && typeof src.saves === 'object' ? src.saves : {};
    const hp = src.hp && typeof src.hp === 'object' ? src.hp : {};
    return {
      abilities: Object.fromEntries(
        ABILITY_IDS.map((id) => {
          const a = abilities[id] && typeof abilities[id] === 'object' ? abilities[id] : {};
          return [id, { score: num(a.score, 10) }];
        })
      ),
      proficiencyBonus: num(src.proficiencyBonus, 2),
      skills: Object.fromEntries(
        SKILL_IDS.map((id) => {
          const s = skills[id] && typeof skills[id] === 'object' ? skills[id] : {};
          return [id, { proficient: !!s.proficient }];
        })
      ),
      saves: Object.fromEntries(
        ABILITY_IDS.map((id) => {
          const s = saves[id] && typeof saves[id] === 'object' ? saves[id] : {};
          return [id, { proficient: !!s.proficient }];
        })
      ),
      initiativeBonus: num(src.initiativeBonus, 0),
      armorClass: num(src.armorClass, 10),
      hp: { current: num(hp.current, 0), max: num(hp.max, 0) }
    };
  }

  _normalizeEntry(c) {
    return { id: c.id, name: c.name, sheet: this._normalizeSheet(c.sheet) };
  }

  // _nextId is recomputed from the restored list rather than saved
  // directly, same pattern every other module's _nextXId counter uses.
  deserialize(data) {
    if (!data) return;
    if (Array.isArray(data.list)) this.list = data.list.map((c) => this._normalizeEntry(c));
    const maxId = this.list.reduce((max, c) => {
      const n = parseInt(String(c.id).replace('char-', ''), 10);
      return Number.isFinite(n) && n > max ? n : max;
    }, 0);
    this._nextId = maxId + 1;
  }

  serialize() {
    return { list: this.list };
  }
}

module.exports = { CharacterModule, ABILITY_IDS, SKILL_IDS };
