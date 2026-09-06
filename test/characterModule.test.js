const test = require('node:test');
const assert = require('node:assert/strict');
const { GameEngine } = require('../engine/gameEngine');
const { CharacterModule } = require('../modules/characters');
const { normalizeCharacterRecord } = require('../modules/characters/schema');
const { tempDocumentDirs } = require('./helpers/documents');

function buildEngine() {
  const engine = new GameEngine({ documentDirs: tempDocumentDirs() });
  engine.registerModule(new CharacterModule());
  return engine;
}

test('addCharacter gives every new character a fully-shaped default sheet', () => {
  const engine = buildEngine();
  const characters = engine.getModule('characters');
  engine.handleMessage({ type: 'characters.addCharacter', name: '  Aria  ' });

  assert.equal(characters.list.length, 1);
  assert.equal(characters.list[0].name, 'Aria');
  const sheet = characters.list[0].sheet;
  assert.deepEqual(Object.keys(sheet.abilities).sort(), ['cha', 'con', 'dex', 'int', 'str', 'wis']);
  assert.ok(Object.values(sheet.abilities).every((a) => a.score === 10));
  assert.equal(sheet.proficiencyBonus, 2);
  assert.equal(Object.keys(sheet.skills).length, 18);
  assert.ok(Object.values(sheet.skills).every((s) => s.proficient === false));
  assert.ok(Object.values(sheet.saves).every((s) => s.proficient === false));
  assert.equal(sheet.initiativeBonus, 0);
  assert.equal(sheet.armorClass, 10);
  assert.deepEqual(sheet.hp, { current: 0, max: 0 });
});

test('addCharacter is a no-op for a blank name', () => {
  const engine = buildEngine();
  const characters = engine.getModule('characters');
  engine.handleMessage({ type: 'characters.addCharacter', name: '   ' });
  assert.equal(characters.list.length, 0);
});

test('removeCharacter drops exactly the matching character and no-ops on an unknown id', () => {
  const engine = buildEngine();
  const characters = engine.getModule('characters');
  engine.handleMessage({ type: 'characters.addCharacter', name: 'Aria' });
  engine.handleMessage({ type: 'characters.addCharacter', name: 'Boro' });
  const [aria, boro] = characters.list;

  engine.handleMessage({ type: 'characters.removeCharacter', id: 'nonsense' });
  assert.equal(characters.list.length, 2, 'unknown id is a no-op');

  engine.handleMessage({ type: 'characters.removeCharacter', id: aria.id });
  assert.equal(characters.list.length, 1);
  assert.equal(characters.list[0].id, boro.id);
});

test('updateCharacterSheet replaces a sheet with sanitized values and no-ops for an unknown id', () => {
  const engine = buildEngine();
  const characters = engine.getModule('characters');
  engine.handleMessage({ type: 'characters.addCharacter', name: 'Aria' });
  const id = characters.list[0].id;

  engine.handleMessage({
    type: 'characters.updateCharacterSheet',
    id,
    sheet: {
      abilities: { dex: { score: 16 } },
      proficiencyBonus: 3,
      skills: { perception: { proficient: true }, stealth: 'not-an-object' },
      saves: { wis: { proficient: true } },
      initiativeBonus: 3,
      armorClass: 15,
      hp: { current: 27, max: 27 }
    }
  });

  const sheet = characters.list[0].sheet;
  assert.deepEqual(sheet.abilities.dex, { score: 16 });
  assert.deepEqual(sheet.abilities.str, { score: 10 }, 'untouched ability falls back to default');
  assert.equal(sheet.proficiencyBonus, 3);
  assert.equal(sheet.skills.perception.proficient, true);
  assert.equal(sheet.skills.stealth.proficient, false, 'malformed input falls back to default');
  assert.equal(sheet.saves.wis.proficient, true);
  assert.equal(sheet.saves.str.proficient, false);
  assert.equal(sheet.initiativeBonus, 3);
  assert.equal(sheet.armorClass, 15);
  assert.deepEqual(sheet.hp, { current: 27, max: 27 });

  engine.handleMessage({ type: 'characters.updateCharacterSheet', id: 'nonsense', sheet: { armorClass: 99 } });
  assert.equal(characters.list.length, 1, 'unknown id is a no-op');
});

test('the normalizer backfills a missing or partial sheet, on every load', () => {
  // This is the whole migration story for documents: a character file
  // written before a field existed, or hand-edited in a text editor, comes
  // back complete rather than half-shaped.
  const record = normalizeCharacterRecord('char-1', { name: 'Aria' });

  assert.equal(record.id, 'char-1');
  assert.equal(record.name, 'Aria');
  assert.equal(record.sheet.proficiencyBonus, 2);
  assert.equal(record.sheet.initiativeBonus, 0);
  assert.equal(Object.keys(record.sheet.skills).length, 18);
  assert.deepEqual(record.sheet.hp, { current: 0, max: 0 });
});

test('a character with no name at all falls back to its id rather than being nameless', () => {
  assert.equal(normalizeCharacterRecord('char-9', {}).name, 'char-9');
  assert.equal(normalizeCharacterRecord('char-9', { name: '   ' }).name, 'char-9');
});

test('a fully-populated sheet round-trips intact through serialize/deserialize', () => {
  const engine = buildEngine();
  const characters = engine.getModule('characters');
  engine.handleMessage({ type: 'characters.addCharacter', name: 'Aria' });
  const id = characters.list[0].id;
  const sheet = {
    abilities: {
      str: { score: 14 }, dex: { score: 16 }, con: { score: 13 },
      int: { score: 10 }, wis: { score: 12 }, cha: { score: 8 }
    },
    proficiencyBonus: 3,
    skills: Object.fromEntries(Object.keys(characters.list[0].sheet.skills).map((k) => [k, { proficient: true }])),
    saves: { str: { proficient: true }, dex: { proficient: false }, con: { proficient: true },
      int: { proficient: false }, wis: { proficient: false }, cha: { proficient: false } },
    initiativeBonus: 3,
    armorClass: 15,
    hp: { current: 27, max: 27 }
  };
  engine.handleMessage({ type: 'characters.updateCharacterSheet', id, sheet });

  // A restart re-reads the document from disk. Nothing about the character
  // travels in save-state.json any more.
  const restarted = new GameEngine({ documentDirs: { userContentDir: engine.documents.userContentDir } });
  restarted.registerModule(new CharacterModule());

  assert.deepEqual(restarted.getModule('characters').list[0].sheet, characters.list[0].sheet);
  assert.equal(restarted.getModule('characters').list[0].name, 'Aria');
});

test('a character is one JSON file, standing alone with its own id inside it', () => {
  const fs = require('fs');
  const path = require('path');
  const dirs = tempDocumentDirs();
  const engine = new GameEngine({ documentDirs: dirs });
  engine.registerModule(new CharacterModule());
  engine.handleMessage({ type: 'characters.addCharacter', name: 'Aria' });

  const file = path.join(dirs.userContentDir, 'characters', 'char-1.json');
  const written = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(written.id, 'char-1');
  assert.equal(written.name, 'Aria');
  assert.equal(written.sheet.armorClass, 10);
});

test('a removed character takes its file with it, and its id is not reused', () => {
  const fs = require('fs');
  const path = require('path');
  const dirs = tempDocumentDirs();
  const engine = new GameEngine({ documentDirs: dirs });
  engine.registerModule(new CharacterModule());
  engine.handleMessage({ type: 'characters.addCharacter', name: 'Aria' });
  engine.handleMessage({ type: 'characters.addCharacter', name: 'Boro' });
  engine.handleMessage({ type: 'characters.removeCharacter', id: 'char-1' });

  assert.equal(fs.existsSync(path.join(dirs.userContentDir, 'characters', 'char-1.json')), false);

  engine.handleMessage({ type: 'characters.addCharacter', name: 'Cass' });
  const ids = engine.getModule('characters').list.map((c) => c.id);
  assert.deepEqual(ids, ['char-2', 'char-3'], "a deleted id is not handed to the next character");
});

test('addCharacter emits character-added and removeCharacter emits character-removed', () => {
  const engine = buildEngine();
  const added = [];
  const removed = [];
  engine.events.on('character-added', (payload) => added.push(payload));
  engine.events.on('character-removed', (payload) => removed.push(payload));

  engine.handleMessage({ type: 'characters.addCharacter', name: 'Aria' });
  const id = engine.getModule('characters').list[0].id;
  assert.deepEqual(added, [{ id, name: 'Aria' }]);

  engine.handleMessage({ type: 'characters.removeCharacter', id });
  assert.deepEqual(removed, [{ id }]);

  engine.handleMessage({ type: 'characters.removeCharacter', id: 'nonsense' });
  assert.equal(removed.length, 1, 'removing an unknown id does not emit');
});
