// What a GameModule actually receives as `ctx`. It's a thin, live view onto
// the engine — nothing here is a snapshot except deltaMs, so reading
// ctx.gameTime or ctx.world.get(path) always reflects current state,
// however long ago this particular ctx instance was built.
//
// One of these is built per module per tick and per message, rather than
// one shared across all of them, because `world` and `schedule` need to
// know who is calling: ownership of a path is checked against the module
// id baked in here, so a module cannot claim to be another one.
class EngineContext {
  constructor(engine, deltaMs = 0, moduleId = null) {
    this._engine = engine;
    this.deltaMs = deltaMs;
    this.moduleId = moduleId;
    // Live simulation values, addressed by dotted path. See
    // engine/worldState.js: get() is open, set() is owner-only, add() is
    // open again.
    this.world = engine.world.forModule(moduleId);
    // Authored content, addressed by kind and id. A module registers its
    // own kind and normalizer at init; the store knows nothing about the
    // shapes it holds. See engine/documentStore.js.
    this.documents = engine.documents;
    // One-shot notifications to the clients: ctx.outbox.push(path, value).
    // Delivered once with the next broadcast, then dropped. See
    // engine/outbox.js.
    this.outbox = engine.outbox;
    // Deadlines against gameTime, held in world state so they survive a
    // restart and repair themselves after a time jump. See
    // engine/scheduler.js.
    this.schedule = engine.scheduler.forModule(moduleId);
    // The engine's seeded random source. Deliberately the only one --
    // a bare Math.random() anywhere in modules/ makes the simulation
    // unreplayable. See engine/random.js.
    this.random = engine.random;
  }

  get gameTime() {
    return this._engine.gameTime;
  }

  emit(event, payload) {
    this._engine.events.emit(event, payload);
  }

  on(event, handler) {
    this._engine.events.on(event, handler);
  }
}

module.exports = { EngineContext };
