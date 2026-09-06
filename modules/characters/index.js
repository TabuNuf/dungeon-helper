// CharacterModule — the party roster, independent of any one feature that
// reads it.
//
// It holds nothing. Each character is an authored document in the engine's
// DocumentStore, which means the roster *is* the catalog: adding a character
// creates `user-content/characters/<id>.json`, and removing one deletes that
// file. There is no separate list to keep in step with anything.
//
// That is the change this module exists to demonstrate. A character sheet is
// an hour of somebody's evening, and it used to be buried inside a 46KB
// runtime save alongside the current wind speed — not readable, not
// diffable, not something you could hand to another GM. Now it is one small
// JSON file per character that you can copy, commit, or edit in a text
// editor, and `schema.js` makes sure a hand-edit or an older file still
// loads.
//
// This module emits 'character-added'/'character-removed' rather than
// BattleModule reaching in to read or write the roster directly. A module
// that needs to react to a roster change listens for the event.
//
// No world state: nothing here changes on a tick. Current HP is the one
// arguable case — it moves constantly during a fight — but it is kept on the
// sheet deliberately, because splitting it out would mean the GM's HP edits
// and their AC edits went to two different stores through the same form. See
// Specification/characters.md.
const { normalizeCharacterRecord, defaultSheet, ABILITY_IDS, SKILL_IDS } = require('./schema');

const KIND = 'character';

class CharacterModule {
  id = 'characters';

  constructor() {
    // Captured in init() so `list` below can stay a plain property. ctx.documents
    // is a live handle on the engine's one store, not a snapshot.
    this._documents = null;
  }

  init(ctx) {
    this._documents = ctx.documents;
    ctx.documents.registerKind(KIND, { normalize: normalizeCharacterRecord, seedDir: 'characters' });
  }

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
        this.updateCharacterSheet(payload.id, payload.sheet, ctx);
        return true;
      default:
        return false;
    }
  }

  // The roster as full records. A convenience over
  // ctx.documents.list('character'), which returns the index; the store
  // sorts by natural id order, so this is stable across restarts rather than
  // following whatever order the filesystem handed back. Nothing else in
  // modules/ uses it -- BattleModule reads ctx.documents directly, and the
  // clients read the documents off the wire.
  get list() {
    if (!this._documents) return [];
    return this._documents.list(KIND).map((entry) => this._documents.get(KIND, entry.id));
  }

  // Ids are filenames now, so they have to be stable and safe. The
  // incrementing `char-N` scheme is kept -- derived from what is already on
  // disk rather than from a counter, so a deleted character's id is not
  // reused by the next one added.
  _nextId() {
    const used = this._documents.list(KIND).map((entry) => idOrder(entry.id));
    return `char-${Math.max(0, ...used) + 1}`;
  }

  addCharacter(name, ctx) {
    const text = String(name || '').trim();
    if (!text) return;
    const id = this._nextId();
    ctx.documents.save(KIND, id, { name: text, sheet: defaultSheet() });
    ctx.emit('character-added', { id, name: text });
  }

  removeCharacter(id, ctx) {
    if (!ctx.documents.delete(KIND, id)) return;
    ctx.emit('character-removed', { id });
  }

  // Whole-sheet replace, committed via the GM panel's per-character Save
  // button -- not a live per-field update. The store normalizes on the way
  // in, so a stray input or a payload from an old client can't leave a
  // character half-shaped. No-op for an unknown id.
  updateCharacterSheet(id, sheet, ctx) {
    const existing = ctx.documents.get(KIND, id);
    if (!existing) return;
    ctx.documents.save(KIND, id, { name: existing.name, sheet });
  }
}

function idOrder(id) {
  const n = parseInt(String(id).replace('char-', ''), 10);
  return Number.isFinite(n) ? n : 0;
}

module.exports = { CharacterModule, KIND, ABILITY_IDS, SKILL_IDS };
