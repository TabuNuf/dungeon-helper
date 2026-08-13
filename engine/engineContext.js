// What a GameModule actually receives as `ctx`. It's a thin, live view onto
// the engine — nothing here is a snapshot except deltaMs, so reading
// ctx.gameTime or ctx.getModule(id) always reflects current state, however
// long ago this particular ctx instance was built.
class EngineContext {
  constructor(engine, deltaMs = 0) {
    this._engine = engine;
    this.deltaMs = deltaMs;
  }

  get gameTime() {
    return this._engine.clock ? this._engine.clock.gameTime : 0;
  }

  emit(event, payload) {
    this._engine.events.emit(event, payload);
  }

  on(event, handler) {
    this._engine.events.on(event, handler);
  }

  // Read-only lookup of another module's public state. Modules should
  // treat whatever comes back as read-only — mutate through messages or
  // events, not by reaching into another module's fields.
  getModule(id) {
    return this._engine.getModule(id);
  }
}

module.exports = { EngineContext };
