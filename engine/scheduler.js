// Deadlines against gameTime, in one place. Before this,
// modules/encounterModule.js and modules/weatherModule.js each implemented
// the same thing independently -- pick random hours in a range, add
// hours * 3600 * 1000 to gameTime, store the deadline, compare it in a
// handler, reschedule -- and each then separately repaired that deadline on
// clock-timeJumped and separately re-derived it on restore. They also
// disagreed about whether the deadline was worth persisting at all
// (encounter saved it, weather did not), which is the sort of thing nobody
// decides on purpose.
//
// Three properties fall out of holding the deadlines in world state rather
// than in the modules:
//
//   Restore is automatic. A saved deadline is adopted by whichever module
//   re-registers that key at startup, so there is no deserialize() to write
//   and no "re-derive it if it looks stale" branch.
//
//   Time jumps need no repair. The engine ticks this with the current
//   gameTime; anything now overdue fires on that tick. The four separate
//   clock-timeJumped handlers that existed only to fix up a deadline stop
//   having a job.
//
//   The deadlines are inspectable. They show up in the snapshot next to
//   everything else instead of being private to whoever scheduled them.
//
// Keys are explicit strings ('weather.nextChange'), not opaque handles,
// because a handle cannot survive a restart and a key can. They are
// greppable for the same reason world-state paths are.
const HOUR_MS = 3600 * 1000;

class Scheduler {
  // `now` returns the current gameTime. It is a function rather than a
  // value passed to tick() because in() has to roll its first deadline at
  // *registration* time, during a module's init(), long before the first
  // tick -- and getting that wrong schedules everything relative to epoch
  // zero instead of relative to the campaign's clock.
  constructor(world, random, now, engineId = 'engine') {
    this._world = world;
    this._random = random;
    this._now = now;
    this._engineId = engineId;
    // key -> { path, fn, minHours, maxHours, repeating }. Rebuilt from
    // scratch on every startup by the modules' init() calls; only the
    // deadlines persist, never the callbacks.
    this._jobs = new Map();
  }

  _path(key) {
    return `schedule.${key}`;
  }

  _claim(key) {
    const path = this._path(key);
    if (!this._world.has(path)) this._world.own(this._engineId, path, null);
    return path;
  }

  // Repeating: fires when the deadline passes, immediately rolls the next
  // one, and only then calls fn -- so fn can read nextAt(key) and see the
  // deadline it is scheduling against rather than the one that just
  // expired. modules/weather needs exactly that to know how long its axis
  // ramps have to run.
  //
  // A deadline restored from a save is adopted as-is rather than rerolled,
  // which is what makes "restore is automatic" true.
  in(key, minHours, maxHours, fn) {
    const path = this._claim(key);
    this._jobs.set(key, { path, fn, minHours, maxHours, repeating: true });
    if (!this._adoptable(this._world.get(path), maxHours)) this._roll(key, this._now());
    return key;
  }

  // Persisting deadlines buys automatic restore, but it also means a bad
  // one persists -- and a deadline too far out simply never fires, freezing
  // whatever it drives with no error and no symptom except "the weather
  // stopped changing." The old hand-rolled schedulers could not have this
  // bug, because they rescheduled from scratch on every startup.
  //
  // A saved deadline is only adoptable if this job could plausibly have
  // produced it: no further ahead than its own maximum interval. Anything
  // beyond that is garbage (a save from an older build, a hand-edit, a
  // clock moved backwards by centuries) and is quietly rerolled. An overdue
  // deadline needs no such check -- it just fires on the next tick.
  _adoptable(due, maxHours) {
    if (!Number.isFinite(due)) return false;
    return due <= this._now() + maxHours * HOUR_MS;
  }

  // One-shot at an absolute gameTime. Clears its deadline after firing, so
  // it cannot re-fire on the next tick or after a restart.
  at(key, gameTime, fn) {
    const path = this._claim(key);
    this._jobs.set(key, { path, fn, repeating: false });
    this._world.set(this._engineId, path, gameTime);
    return key;
  }

  // Throws the current deadline away and rolls a fresh one from `gameTime`.
  // For the case where something invalidated what the pending deadline was
  // *for* -- modules/encounterModule rerolls when the region changes,
  // because a roll scheduled against the old region's wildlife table is no
  // longer the roll anyone wants.
  reroll(key, gameTime) {
    if (this._jobs.has(key)) this._roll(key, gameTime);
  }

  cancel(key) {
    const job = this._jobs.get(key);
    if (!job) return;
    this._jobs.delete(key);
    this._world.set(this._engineId, job.path, null);
  }

  // The gameTime this key is currently waiting for, or null if it has no
  // deadline. Read by modules that need to pace something against the next
  // firing rather than just react to it.
  nextAt(key) {
    const job = this._jobs.get(key);
    return job ? this._world.get(job.path) : null;
  }

  _roll(key, gameTime) {
    const job = this._jobs.get(key);
    if (!job) return;
    const span = Math.max(0, job.maxHours - job.minHours);
    const hours = job.minHours + this._random() * span;
    this._world.set(this._engineId, job.path, gameTime + hours * HOUR_MS);
  }

  // Called by GameEngine once per tick, before the modules' own tick().
  // A jump spanning many intervals fires once, not once per interval
  // crossed -- same as the hand-rolled versions this replaces, and the
  // right call for a GM skipping ahead three days who wants one weather
  // change, not seventy.
  tick(gameTime) {
    for (const [key, job] of [...this._jobs]) {
      const due = this._world.get(job.path);
      if (!Number.isFinite(due) || gameTime < due) continue;
      if (job.repeating) {
        this._roll(key, gameTime);
      } else {
        this._world.set(this._engineId, job.path, null);
        this._jobs.delete(key);
      }
      job.fn(gameTime);
    }
  }

  forModule() {
    return {
      in: (key, minHours, maxHours, fn) => this.in(key, minHours, maxHours, fn),
      at: (key, gameTime, fn) => this.at(key, gameTime, fn),
      cancel: (key) => this.cancel(key),
      reroll: (key, gameTime) => this.reroll(key, gameTime),
      nextAt: (key) => this.nextAt(key)
    };
  }
}

module.exports = { Scheduler, HOUR_MS };
