const { EventBus } = require('./eventBus');
const { EngineContext } = require('./engineContext');
const { WorldState } = require('./worldState');
const { Scheduler } = require('./scheduler');
const { createRandom } = require('./random');
const { DocumentStore } = require('./documentStore');
const { Outbox } = require('./outbox');
const { RANDOM_STATE_PATH } = require('./random');

const ENGINE_ID = 'engine';
const GAME_TIME_PATH = 'environment.time.gameTime';

// Hosts every GameModule, routes namespaced messages to the right one, and
// produces the serialized state broadcast to clients. See
// Specification/engine-and-modules.md for the module contract this is built
// around and Specification/ARCHITECTURE.md for what is built today.
//
// Every module has the same shape now: it declares the world-state paths it
// owns and the document kinds it defines, and holds nothing. The engine owns
// the state and therefore owns persisting it, which is why there is no
// serialize()/deserialize() in the module contract and no branch here that
// asks a module for its slice.
class GameEngine {
  // `documentDirs` is only ever passed by tests, which point the store at a
  // temp directory so a test that authors a region does not write into the
  // repo. The running app takes the defaults.
  constructor({ documentDirs } = {}) {
    this.modules = new Map();
    this.events = new EventBus();
    this.world = new WorldState();
    // Authored content -- region records, character sheets. Separate from
    // world state because the two have genuinely different lifetimes: one
    // campaign's live values are disposable, and the things a person wrote
    // are not. See engine/documentStore.js.
    this.documents = new DocumentStore(documentDirs);
    // One-shot notifications to the clients -- a thunderclap, a howl.
    // Delivered with the next broadcast and then dropped; never saved. See
    // engine/outbox.js for why these are messages rather than state.
    this.outbox = new Outbox();
    // The seed for every roll in the simulation, owned by the engine
    // itself rather than by any module. Held in world state so it persists,
    // which is what lets a campaign be replayed rather than merely
    // restarted -- see engine/random.js.
    this.world.own(ENGINE_ID, RANDOM_STATE_PATH, (Date.now() ^ 0x9e3779b9) >>> 0);
    this.random = createRandom(this.world.forModule(ENGINE_ID));
    this.scheduler = new Scheduler(this.world, this.random, () => this.gameTime, ENGINE_ID);
  }

  // Call before registering modules. Restore then happens as a side effect
  // of declaration: WorldState#own consults the saved snapshot, so a path is
  // already holding its restored value the instant a module declares it, and
  // that module's own init() can read it. Registration order still reflects
  // dependencies (server.js registers time before season, region before
  // weather) because a later module's init() reads the earlier ones' values.
  loadSnapshot(snapshot) {
    this.world.loadSnapshot(snapshot && snapshot.world);
    // The seed is owned in the constructor (nothing can roll before then),
    // so it is the one path that has to be re-applied from the snapshot by
    // hand rather than picked up by own().
    const savedSeed = snapshot && snapshot.world && snapshot.world.engine && snapshot.world.engine.randomState;
    if (Number.isFinite(savedSeed)) this.world.set(ENGINE_ID, RANDOM_STATE_PATH, savedSeed);
  }

  registerModule(module) {
    this.modules.set(module.id, module);
    module.init(this._buildContext(0, module.id));
  }

  // Run once, after every module is registered (server.js does this). Every
  // path a module declared it reads must have an owner, or the app refuses
  // to start rather than handing out undefined for the next six months.
  //
  // Deliberately not called from registerModule(): a partial engine -- a
  // test registering four modules to exercise one interaction -- is a
  // legitimate thing to build, and it would fail this check for a reason
  // that is not a bug.
  // A module by id, for the host and for tests. Deliberately *not* reachable
  // from a module: ctx has no getModule, so a module cannot find another one
  // to read. That was the compatibility path during the migration and it is
  // gone. What remains here is a registry lookup, not a channel -- and a
  // module holds nothing worth reading anyway.
  getModule(id) {
    return this.modules.get(id);
  }

  verifyDeclarations() {
    this.world.verifyDeclarations();
  }

  // The module dependency map, derived rather than drawn. Every arrow comes
  // from a real own()/reads() declaration, so it cannot drift out of date
  // the way a diagram in Specification/ can.
  dependencyGraph() {
    return this.world.dependencyGraph();
  }

  get gameTime() {
    return this.world.has(GAME_TIME_PATH) ? this.world.get(GAME_TIME_PATH) : 0;
  }

  _buildContext(deltaMs = 0, moduleId = null) {
    return new EngineContext(this, deltaMs, moduleId);
  }

  // Called roughly once a second from server.js's interval. The scheduler
  // runs last, after every module's own tick(), so that a callback it fires
  // is the final word on this tick -- the values it writes are what
  // serialize() picks up immediately afterwards, with no one-tick lag.
  tick() {
    for (const module of this.modules.values()) {
      module.tick(this._buildContext(0, module.id));
    }
    this.scheduler.tick(this.gameTime);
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
    module.handleMessage(action, msg, this._buildContext(0, moduleId));
  }

  // What goes on the wire: live values, authored content, and any one-shot
  // notifications waiting to be delivered. Three stores, no module slices.
  serialize() {
    return {
      world: this.world.snapshot(),
      documents: this.documents.snapshot(),
      outbox: this.outbox.snapshot()
    };
  }

  // What goes in save-state.json. Documents are deliberately absent: they
  // are their own files under content/ and user-content/, written the moment
  // they are authored. Mixing them back in here is what made the old save
  // file 46KB of runtime state with an hour of region authoring buried
  // inside it, unreadable and unshareable.
  persistable() {
    const out = this.serialize();
    delete out.documents;
    // Outbox entries are moments, not state. Restoring one would replay a
    // thunderclap from last Tuesday.
    delete out.outbox;
    return out;
  }
}

module.exports = { GameEngine, ENGINE_ID, GAME_TIME_PATH };
