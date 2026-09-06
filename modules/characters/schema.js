// The character document's normalizer, handed to the engine's DocumentStore
// at init. Same job as modules/region/schema.js and the same reason for
// existing: it runs on **every** load, so a sheet written six months ago, a
// partial one, or one edited by hand in a text editor all come back current
// with any newly-added field filled in.
//
// Characters had none of this before. Regions were already a document store
// with a catalog, an override layer and a normalizer, while character sheets
// were a plain array with no validation at all -- the same kind of data
// getting two completely different treatments, which was one of the clearest
// symptoms that the engine had no rule about what it owned.
//
// The sheet is a manually-entered D&D 5e stat block, and what is *not* in it
// matters as much as what is. Ability modifiers are not stored: the modifier
// is `floor((score - 10) / 2)`, a pure function of the score, and storing it
// too would just be a second copy that could go stale. Skill and save
// bonuses are likewise computed at display time from the ability modifier
// plus the proficiency bonus when proficient. Initiative bonus, armor class
// and HP stay plain typed-in numbers, because they are not reliably
// derivable from anything else the app models -- feats, HP rolls, and so on.
// See Specification/characters.md.
const ABILITY_IDS = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

const SKILL_IDS = [
  'acrobatics', 'animalHandling', 'arcana', 'athletics', 'deception', 'history',
  'insight', 'intimidation', 'investigation', 'medicine', 'nature', 'perception',
  'performance', 'persuasion', 'religion', 'sleightOfHand', 'stealth', 'survival'
];

function num(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function obj(value) {
  return value && typeof value === 'object' ? value : {};
}

function defaultSheet() {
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

// Rebuilt field-by-field rather than spread or merged: abilities, skills,
// saves and hp are nested, and a shallow merge would let a stale sub-field
// silently survive an edit that was meant to replace it.
function normalizeSheet(input) {
  const src = obj(input);
  const abilities = obj(src.abilities);
  const skills = obj(src.skills);
  const saves = obj(src.saves);
  const hp = obj(src.hp);
  return {
    abilities: Object.fromEntries(
      ABILITY_IDS.map((id) => [id, { score: num(obj(abilities[id]).score, 10) }])
    ),
    proficiencyBonus: num(src.proficiencyBonus, 2),
    skills: Object.fromEntries(
      SKILL_IDS.map((id) => [id, { proficient: !!obj(skills[id]).proficient }])
    ),
    saves: Object.fromEntries(
      ABILITY_IDS.map((id) => [id, { proficient: !!obj(saves[id]).proficient }])
    ),
    initiativeBonus: num(src.initiativeBonus, 0),
    armorClass: num(src.armorClass, 10),
    hp: { current: num(hp.current, 0), max: num(hp.max, 0) }
  };
}

// The document shape the store holds: `{ id, name, sheet }`. The id is
// inside the record as well as being its filename, so a character file
// stands alone -- you can copy one out of user-content/characters/, hand it
// to another GM, and it is still that character.
function normalizeCharacterRecord(id, input) {
  const src = obj(input);
  const name = typeof src.name === 'string' && src.name.trim() ? src.name.trim() : id;
  return { id, name, sheet: normalizeSheet(src.sheet) };
}

module.exports = { normalizeCharacterRecord, normalizeSheet, defaultSheet, ABILITY_IDS, SKILL_IDS };
