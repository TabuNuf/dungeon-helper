// Authored content: the things a person writes, that outlive any one
// campaign, and that are worth keeping in version control. Region records
// and character sheets today.
//
// The distinction this draws against world state is not "static vs.
// changing" — a region can be edited mid-session and a character's HP moves
// constantly. It is *what the value is for*. World state is one campaign in
// progress and is disposable; delete `save-state.json` and you have lost a
// session. A document is a thing you made; deleting it loses an hour of
// authoring, and no amount of playing recreates it. They therefore live in
// different files, and only one of the two is worth committing.
//
// **This store does not know what a region is.** A module registers a kind
// at init and supplies the normalizer; the engine only knows about identity,
// storage, listing, and validation-by-delegation. That is what keeps "add a
// weather axis" a data-file edit rather than an engine edit, and it is the
// whole reason this is a store rather than a RegionRepository.
//
// Two layers per kind, which is exactly the override model regions already
// had before this existed:
//
//   content/<kind>/<id>.json        built-ins, shipped with the app, tracked
//   user-content/<kind>/<id>.json   authored here, shadows a built-in id
//
// Deleting a user document reveals the built-in underneath again if there is
// one, and removes the document entirely if there is not.
//
// `normalize` runs on **every** load, not on a version bump. That is the
// whole migration story: a document written six months ago, a partial one, or
// one somebody hand-edited all come back current with defaults filled in.
// `modules/region/schema.js` already worked this way and was already trusted
// to guard the running weather engine, so this generalizes something proven
// rather than importing a pattern.
const fs = require('fs');
const path = require('path');

const { DATA_DIR, USER_CONTENT } = require('./dataDir');

// Built-ins ship with the code; what the GM authors lives in the per-user
// data folder (engine/dataDir.js), so updating the code never touches it.
const DEFAULT_CONTENT_DIR = path.join(__dirname, '..', 'content');
const DEFAULT_USER_CONTENT_DIR = path.join(DATA_DIR, USER_CONTENT);

// Document ids become filenames, so they have to survive that trip. Anything
// with a slash, a dot-segment or a space is rejected rather than sanitised:
// a silently-renamed document is worse than a refused one.
const SAFE_ID = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/;

function isSafeId(id) {
  return typeof id === 'string' && SAFE_ID.test(id);
}

// Ids are sorted naturally rather than lexically, so 'char-2' comes before
// 'char-10' the way a person expects. The index goes straight onto the wire
// and drives the order tiles render in, so an unstable or surprising order
// here is visible in the GM panel.
const NATURAL = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function readJsonDir(dir) {
  let names;
  try {
    names = fs.readdirSync(dir);
  } catch (e) {
    return []; // absent directory is a legitimate empty set, not an error
  }
  const out = [];
  for (const name of names) {
    if (!name.endsWith('.json')) continue;
    const id = name.slice(0, -'.json'.length);
    if (!isSafeId(id)) continue;
    try {
      out.push([id, JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'))]);
    } catch (e) {
      // A corrupt or hand-mangled file is skipped rather than taking the
      // whole app down with it. The rest of the catalog still loads.
      console.warn(`Skipping unreadable document ${path.join(dir, name)}: ${e.message}`);
    }
  }
  return out;
}

class DocumentStore {
  constructor({ contentDir = DEFAULT_CONTENT_DIR, userContentDir = DEFAULT_USER_CONTENT_DIR } = {}) {
    this.contentDir = contentDir;
    this.userContentDir = userContentDir;
    // kind -> { normalize, builtIns: Map, user: Map }
    this._kinds = new Map();
  }

  // Called from a module's init(). `normalize(id, input)` must return a
  // complete record from whatever partial input it is handed -- it is the
  // only validation this store performs, and it performs it by delegation.
  registerKind(kind, { normalize, seedDir = kind } = {}) {
    if (this._kinds.has(kind)) throw new Error(`Document kind '${kind}' is already registered.`);
    if (typeof normalize !== 'function') {
      throw new Error(`Document kind '${kind}' needs a normalize(id, input) function.`);
    }
    const record = { normalize, seedDir, builtIns: new Map(), user: new Map() };
    this._kinds.set(kind, record);

    for (const [id, raw] of readJsonDir(path.join(this.contentDir, seedDir))) {
      record.builtIns.set(id, normalize(id, raw));
    }
    for (const [id, raw] of readJsonDir(path.join(this.userContentDir, seedDir))) {
      record.user.set(id, normalize(id, raw));
    }
  }

  kinds() {
    return [...this._kinds.keys()];
  }

  _kind(kind) {
    const record = this._kinds.get(kind);
    if (!record) throw new Error(`No module registered a '${kind}' document kind.`);
    return record;
  }

  // An index, not the documents: { id, name, builtIn }. `builtIn` means a
  // shipped version of this id exists, whether or not it is currently
  // shadowed -- it is what tells a UI whether "delete" means revert or
  // remove.
  list(kind) {
    const record = this._kind(kind);
    const ids = [...new Set([...record.builtIns.keys(), ...record.user.keys()])];
    ids.sort((a, b) => NATURAL.compare(a, b));
    return ids.map((id) => {
      const doc = record.user.get(id) || record.builtIns.get(id);
      return { id, name: doc.name, builtIn: record.builtIns.has(id) };
    });
  }

  // A user document always wins over the shipped one of the same id.
  get(kind, id) {
    const record = this._kind(kind);
    return record.user.get(id) || record.builtIns.get(id);
  }

  has(kind, id) {
    return !!this.get(kind, id);
  }

  // Whether an *authored* document exists at this id, ignoring any shipped
  // one underneath. `has()` answers "can this id be resolved"; this answers
  // "is there a file of the user's here" -- the difference matters when
  // deciding whether writing would clobber something they made.
  hasUser(kind, id) {
    return this._kind(kind).user.has(id);
  }

  // Every document of a kind, keyed by id, with the override merge already
  // resolved. This is what goes on the wire.
  all(kind) {
    const record = this._kind(kind);
    const out = {};
    for (const id of new Set([...record.builtIns.keys(), ...record.user.keys()])) {
      out[id] = this.get(kind, id);
    }
    return out;
  }

  // Normalizes and writes one file, immediately. Not on the save interval:
  // authoring is a deliberate act and should be on disk the moment it
  // happens, and a document you cannot find on disk right after saving it is
  // not really a file.
  //
  // Returns the stored record, or null if the id was unusable.
  save(kind, id, input) {
    const record = this._kind(kind);
    if (!isSafeId(id)) return null;
    const normalized = record.normalize(id, input);
    record.user.set(id, normalized);
    const dir = path.join(this.userContentDir, record.seedDir);
    fs.mkdirSync(dir, { recursive: true });
    const target = path.join(dir, `${id}.json`);
    const tmp = `${target}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(normalized, null, 2)}\n`);
    fs.renameSync(tmp, target);
    return normalized;
  }

  // Removes the user document. If a built-in of the same id exists, this
  // reverts to it; otherwise the document is gone. Returns true if anything
  // was removed.
  delete(kind, id) {
    const record = this._kind(kind);
    if (!record.user.has(id)) return false;
    record.user.delete(id);
    try {
      fs.unlinkSync(path.join(this.userContentDir, record.seedDir, `${id}.json`));
    } catch (e) {
      // Already gone from disk is the outcome we wanted anyway.
    }
    return true;
  }

  // The documents as the clients see them: every kind, every record, plus an
  // index. Sent whole, as the region catalog already was -- at this scale it
  // is fine, and an index-plus-fetch protocol is not worth building until it
  // stops being.
  snapshot() {
    const out = {};
    for (const kind of this._kinds.keys()) {
      out[kind] = { index: this.list(kind), records: this.all(kind) };
    }
    return out;
  }
}

module.exports = { DocumentStore, DEFAULT_CONTENT_DIR, DEFAULT_USER_CONTENT_DIR, isSafeId };
