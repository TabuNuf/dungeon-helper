const { EventBus } = require('./eventBus');
const { EngineContext } = require('./engineContext');

// Hosts every GameModule, routes namespaced messages to the right one, and
// produces the serialized state broadcast to clients. See
// Specification/ARCHITECTURE.md for the module contract this is built
// around.
class GameEngine {
  constructor() {
    this.modules = new Map();
    this.events = new EventBus();
    // Kept as a direct reference (not just modules.get('time')) because
    // EngineContext#gameTime needs it on every access, including before
    // any tick or message has happened.
    this.clock = null;
    // A previously-saved GameEngine.serialize() snapshot, keyed by module
    // id, applied one module at a time as each one registers. null means
    // "nothing to restore" (first run, or no save file found).
    this._snapshot = null;
  }

  // Call before registering modules. Registration order already reflects
  // each module's dependencies on the others (server.js registers time
  // before season, region before weather/food/encounter/theme, etc.), and
  // restoring a module's saved state immediately after its own init --
  // rather than after every module has registered -- is what lets a later
  // module's init() see the earlier ones' *restored* values instead of
  // their fresh constructor defaults.
  loadSnapshot(snapshot) {
    this._snapshot = snapshot || null;
  }

  registerModule(module) {
    this.modules.set(module.id, module);
    if (module.id === 'time') this.clock = module;
    module.init(this._buildContext());
    const saved = this._snapshot && this._snapshot[module.id];
    if (saved && typeof module.deserialize === 'function') {
      module.deserialize(saved);
    }
  }

  getModule(id) {
    return this.modules.get(id);
  }

  _buildContext(deltaMs = 0) {
    return new EngineContext(this, deltaMs);
  }

  // Called roughly once a second from server.js's interval.
  tick() {
    const ctx = this._buildContext();
    for (const module of this.modules.values()) {
      module.tick(ctx);
    }
  }

  // msg.type is 'moduleId.action', e.g. 'time.setSpeed' or
  // 'weather.setClimate'. Everything else on msg is passed through as the
  // payload so modules can read whatever fields they need off it.
  handleMessage(msg) {
    if (!msg || typeof msg.type !== 'string') return;
    const dot = msg.type.indexOf('.');
    if (dot === -1) return;
    const moduleId = msg.type.slice(0, dot);
    const action = msg.type.slice(dot + 1);
    const module = this.modules.get(moduleId);
    if (!module) return;
    module.handleMessage(action, msg, this._buildContext());
  }

  serialize() {
    const out = {};
    for (const [id, module] of this.modules) {
      out[id] = module.serialize();
    }
    return out;
  }
}

module.exports = { GameEngine };
