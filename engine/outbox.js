// One-shot notifications to the clients: a thunderclap, a howl. Things that
// happened, that need to reach whoever is connected *now*, exactly once, and
// that are meaningless a second later.
//
// This is a category `Specification/engine-and-modules.md`'s four kinds of
// state does not have. A queued sting is not a document, not world state
// (restoring it would replay a thunderclap from last Tuesday), not view
// state, and not private scratch — everyone needs to see it. It is a
// message, and the honest thing is to name it as one rather than dressing it
// up as a value.
//
// It used to live inside `SoundModule.serialize()`, which drained the queue
// as a side effect of being asked for its state. That worked, and it was
// invisible: `serialize()` is also called by the save interval, so the only
// thing keeping a sting from being swallowed by an autosave instead of
// broadcast was that Node timers cannot preempt a synchronous block. Hoisting
// it here makes the once-only delivery explicit and puts it somewhere a
// second module can use it without reinventing the trick.
//
// Delivery is at-most-once and deliberately so: a tablet that connects a
// moment after a thunderclap should not hear it. Anything that must survive
// a reload is world state, not an outbox entry.
const { nestByPath } = require('./worldState');

class Outbox {
  constructor() {
    this._entries = new Map(); // path -> array of values
  }

  // Addressed by dotted path, same as world state, so the whole wire payload
  // uses one addressing scheme.
  push(path, value) {
    // An empty id is a caller mistake, not a sound. Dropping it here keeps
    // every push site from having to guard.
    if (!value) return;
    if (!this._entries.has(path)) this._entries.set(path, []);
    this._entries.get(path).push(value);
  }

  peek(path) {
    return this._entries.get(path) || [];
  }

  snapshot() {
    return nestByPath(this._entries);
  }

  // Called by server.js immediately after a broadcast, never by serialize()
  // itself. An explicit call in the shell beats a side effect in a getter:
  // the previous arrangement made "who drains this, and when" a question you
  // had to reconstruct from three call sites.
  clear() {
    this._entries.clear();
  }

  get size() {
    let n = 0;
    for (const list of this._entries.values()) n += list.length;
    return n;
  }
}

module.exports = { Outbox };
