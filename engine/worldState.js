// The engine's live simulation values, addressed by dotted path and
// namespaced by domain ('environment.weather.temperatureC'). This is the
// half of Specification/engine-and-modules.md that inverts where state
// lives: a module no longer holds its own fields and hand-writes a
// serialize/deserialize pair for them, it declares which paths it owns and
// the engine does the rest.
//
// Three operations, and the split between them is the whole concurrency
// design:
//
//   get(path)        anyone
//   set(path, value) only the module that declared own(path)
//   add(path, delta) anyone
//
// Absolute writes lose data when they collide (two modules setting
// temperature in one tick means one value silently vanishes), so they get
// exactly one owner. Relative writes cannot collide (+50 then -30 is the
// same as -30 then +50), so they stay open to everyone. That is why there
// are no staged writes, no conflict resolution and no system ordering
// anywhere in this file.
//
// Declared reads (reads()) exist to close the one real weakness of putting
// state behind string paths: without them, renaming a path silently yields
// undefined in three modules and you find out weeks later. verifyDeclarations()
// turns that into a crash on launch instead.

// Reading or writing a path nobody owns is always a bug -- a typo, or a
// rename that missed a call site -- so it throws rather than returning
// undefined. That is the entire reason paths are declared at all.
class UnknownPathError extends Error {}
class OwnershipError extends Error {}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// Turns a flat Map of dotted paths into the nested object the wire carries.
// Shared with engine/outbox.js, which addresses its entries the same way for
// the same reason: one addressing scheme across the whole payload.
function nestByPath(entries) {
  const out = {};
  for (const [path, value] of entries) {
    const segments = path.split('.');
    let node = out;
    for (let i = 0; i < segments.length - 1; i += 1) {
      if (!isPlainObject(node[segments[i]])) node[segments[i]] = {};
      node = node[segments[i]];
    }
    node[segments[segments.length - 1]] = value;
  }
  return out;
}

class WorldState {
  constructor() {
    this._values = new Map(); // path -> current value
    this._owners = new Map(); // path -> moduleId that may set() it
    this._readers = new Map(); // path -> Set<moduleId> that declared reads()
    this._constraints = new Map(); // path -> { min?, max? }
    // A previously-saved snapshot(), consulted by own() so a restored value
    // wins over the module's declared initial. Same shape and same timing
    // as GameEngine's module-slice snapshot: loaded before any module
    // registers, applied one path at a time as each one declares itself.
    this._snapshot = null;
  }

  loadSnapshot(snapshot) {
    this._snapshot = isPlainObject(snapshot) ? snapshot : null;
  }

  // Declares moduleId as the sole writer of path. The initial value is used
  // only when the restored snapshot has nothing at that path, so a module's
  // constructor default never clobbers a saved campaign.
  //
  // opts carries constraints that live with the field rather than being
  // re-checked by every module that touches it: { min, max }. That matters
  // most for add(), which anyone may call -- the floor on food units is a
  // property of food units, not of whoever happens to be subtracting.
  own(moduleId, path, initial, opts) {
    const existing = this._owners.get(path);
    if (existing) {
      throw new OwnershipError(
        `'${path}' is already owned by '${existing}'; '${moduleId}' cannot own it too. ` +
          `Two owners means one of the two writes silently vanishes -- if both modules ` +
          `genuinely need to change this value, one of them should be using add().`
      );
    }
    this._owners.set(path, moduleId);
    if (opts) this._constraints.set(path, opts);
    const restored = this._snapshotValue(path);
    this._values.set(path, restored === undefined ? initial : this._clamp(path, restored));
  }

  // Declares that moduleId reads these paths. Cheap on its own; what makes
  // it worth the one line is verifyDeclarations() below, plus the fact that
  // a module's init() becomes the complete list of what it touches.
  reads(moduleId, ...paths) {
    for (const path of paths) {
      if (!this._readers.has(path)) this._readers.set(path, new Set());
      this._readers.get(path).add(moduleId);
    }
  }

  // Run once, after every module has registered. Every declared read must
  // have a matching owner somewhere, or the app refuses to start. This is
  // the difference between a convention and a rule: rename an owned path
  // and forget a reader, and you get a startup crash naming both sides
  // instead of an undefined that surfaces three sessions later.
  verifyDeclarations() {
    const missing = [];
    for (const [path, readers] of this._readers) {
      if (!this._owners.has(path)) {
        missing.push(`  '${path}' is read by ${[...readers].map((r) => `'${r}'`).join(', ')} but owned by nobody`);
      }
    }
    if (missing.length) {
      throw new UnknownPathError(`World state has undeclared paths:\n${missing.join('\n')}`);
    }
  }

  get(path) {
    if (!this._owners.has(path)) {
      throw new UnknownPathError(`No module owns '${path}', so there is nothing to read.`);
    }
    return this._values.get(path);
  }

  // Absolute write. Owner only -- see the header comment for why.
  set(moduleId, path, value) {
    const owner = this._owners.get(path);
    if (owner === undefined) {
      throw new UnknownPathError(`No module owns '${path}', so '${moduleId}' cannot set it.`);
    }
    if (owner !== moduleId) {
      throw new OwnershipError(
        `'${path}' is owned by '${owner}'; '${moduleId}' may read it or add() to it, but not set() it.`
      );
    }
    this._values.set(path, this._clamp(path, value));
  }

  // Relative write, open to anyone. Non-numeric current values and deltas
  // are ignored rather than producing NaN, which would then poison every
  // later read of the path.
  add(moduleId, path, delta) {
    if (!this._owners.has(path)) {
      throw new UnknownPathError(`No module owns '${path}', so '${moduleId}' cannot add to it.`);
    }
    const current = this._values.get(path);
    const n = Number(delta);
    if (!Number.isFinite(current) || !Number.isFinite(n)) return;
    this._values.set(path, this._clamp(path, current + n));
  }

  has(path) {
    return this._owners.has(path);
  }


  _clamp(path, value) {
    const opts = this._constraints.get(path);
    if (!opts || !Number.isFinite(value)) return value;
    let next = value;
    if (Number.isFinite(opts.min)) next = Math.max(opts.min, next);
    if (Number.isFinite(opts.max)) next = Math.min(opts.max, next);
    return next;
  }

  _snapshotValue(path) {
    if (!this._snapshot) return undefined;
    let node = this._snapshot;
    for (const segment of path.split('.')) {
      if (!isPlainObject(node) || !(segment in node)) return undefined;
      node = node[segment];
    }
    return node;
  }

  // Nested by path segment, so the wire payload reads
  // state.world.environment.weather.temperatureC. Only declared paths are
  // emitted, which means the save file and the broadcast can never contain
  // a stale key left behind by a deleted module.
  snapshot() {
    return nestByPath(this._values);
  }

  // The module dependency map, derived from who owns what and who reads
  // what rather than drawn by hand in Specification/ and left to drift.
  // Exposed on the engine so it can be printed or asserted against.
  dependencyGraph() {
    const modules = new Map();
    const entry = (id) => {
      if (!modules.has(id)) modules.set(id, { owns: [], reads: [], dependsOn: new Set() });
      return modules.get(id);
    };
    for (const [path, owner] of this._owners) entry(owner).owns.push(path);
    for (const [path, readers] of this._readers) {
      const owner = this._owners.get(path);
      for (const reader of readers) {
        entry(reader).reads.push(path);
        if (owner && owner !== reader) entry(reader).dependsOn.add(owner);
      }
    }
    const out = {};
    for (const [id, record] of modules) {
      out[id] = {
        owns: record.owns.sort(),
        reads: record.reads.sort(),
        dependsOn: [...record.dependsOn].sort()
      };
    }
    return out;
  }

  // The per-module face of this store. A module never sees the raw
  // WorldState -- it gets one of these off its ctx, with its own id already
  // baked in, so it cannot accidentally claim to be another module.
  forModule(moduleId) {
    return {
      own: (path, initial, opts) => this.own(moduleId, path, initial, opts),
      reads: (...paths) => this.reads(moduleId, ...paths),
      get: (path) => this.get(path),
      set: (path, value) => this.set(moduleId, path, value),
      add: (path, delta) => this.add(moduleId, path, delta),
      has: (path) => this.has(path)
    };
  }
}

module.exports = { WorldState, UnknownPathError, OwnershipError, nestByPath };
