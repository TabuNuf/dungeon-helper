// EncounterModule (build-plan step 12). Rolls against the current
// region's wildlife table on the same "schedule a future roll against
// gameTime" pattern WeatherModule already uses for weather changes,
// filtered by season and by day/night (SeasonModule.isDaytime, added in
// this same step for exactly this). GM-facing by default: a monster
// appearing on the players' ambient display before it appears in the
// fiction would give the game away, so there's no display module here.
//
// An active encounter either gets activated into a battle
// (`activateEncounter`, which emits 'encounter-activated' for BattleModule
// to react to -- see battle-tracker.md) or resolved, manually or on its
// own: `tick` auto-resolves anything the GM hasn't reacted to within
// ENCOUNTER_AUTO_RESOLVE_MS of real time, so the list can't grow without
// bound across a session.
const ENCOUNTER_ROLL_MIN_HOURS = 2;
const ENCOUNTER_ROLL_MAX_HOURS = 8;

// Chance an actual encounter results once a scheduled roll comes due, per
// threat level. A roll that produces nothing still reschedules -- an
// empty road is also a valid outcome, not a bug.
const THREAT_CHANCE = { low: 0.2, normal: 0.4, high: 0.65 };
const THREAT_LEVELS = Object.keys(THREAT_CHANCE);

// Deliberately real (wall-clock) time, not game time: an encounter that
// sits ignored should clear out within a minute of actual play regardless
// of how fast the in-game clock is currently running.
const ENCOUNTER_AUTO_RESOLVE_MS = 60 * 1000;

function weightedPick(entries) {
  const total = entries.reduce((sum, e) => sum + e.weight, 0);
  let r = Math.random() * total;
  for (const e of entries) {
    if (r < e.weight) return e;
    r -= e.weight;
  }
  return entries[entries.length - 1];
}

class EncounterModule {
  id = 'encounter';

  constructor() {
    this.threatLevel = 'normal';
    this.activeEncounters = []; // { id, label, gameTime }
    this.nextRollAtGameTime = 0;
    this._nextLocalId = 1;
  }

  init(ctx) {
    ctx.on('clock-timeJumped', () => this._onTimeJumped(ctx));
    ctx.on('region-changed', () => this._scheduleNextRoll(ctx.gameTime));
    this._scheduleNextRoll(ctx.gameTime);
  }

  // Auto-resolves anything the GM hasn't reacted to within
  // ENCOUNTER_AUTO_RESOLVE_MS of real time -- see the module comment.
  tick(ctx) {
    if (this.activeEncounters.length === 0) return;
    const now = Date.now();
    this.activeEncounters = this.activeEncounters.filter((e) => now - e.realCreatedAt < ENCOUNTER_AUTO_RESOLVE_MS);
  }

  handleMessage(action, payload, ctx) {
    switch (action) {
      case 'addEncounter':
        this.addEncounter(payload.label, ctx);
        return true;
      case 'resolveEncounter':
        this.resolveEncounter(payload.id);
        return true;
      case 'activateEncounter':
        this.activateEncounter(payload.id, ctx);
        return true;
      case 'setThreatLevel':
        this.setThreatLevel(payload.threatLevel);
        return true;
      default:
        return false;
    }
  }

  _scheduleNextRoll(gameTime) {
    const hours = ENCOUNTER_ROLL_MIN_HOURS + Math.random() * (ENCOUNTER_ROLL_MAX_HOURS - ENCOUNTER_ROLL_MIN_HOURS);
    this.nextRollAtGameTime = gameTime + hours * 3600 * 1000;
  }

  _onTimeJumped(ctx) {
    if (ctx.gameTime < this.nextRollAtGameTime) return;
    this._rollEncounter(ctx);
    this._scheduleNextRoll(ctx.gameTime);
  }

  // Guarded exactly like WeatherModule's reinterpretation rules: a
  // filter that leaves nothing (say, a region/season/time-of-day
  // combination with no matching wildlife entries) is a no-op roll
  // rather than an error.
  _rollEncounter(ctx) {
    const chance = THREAT_CHANCE[this.threatLevel] ?? THREAT_CHANCE.normal;
    if (Math.random() >= chance) return;

    const region = ctx.getModule('region').region();
    const seasonModule = ctx.getModule('season');
    const season = seasonModule ? seasonModule.season : null;
    const isDaytime = seasonModule ? seasonModule.isDaytime : true;
    const timeOfDay = isDaytime ? 'day' : 'night';

    const pool = (region.wildlife || []).filter(
      (w) => (!season || w.seasons.includes(season)) && (w.timeOfDay === 'any' || w.timeOfDay === timeOfDay)
    );
    if (pool.length === 0) return;

    this._pushEncounter(weightedPick(pool).label, ctx);
  }

  _pushEncounter(label, ctx) {
    const entry = { id: `enc-${this._nextLocalId++}`, label, gameTime: ctx.gameTime, realCreatedAt: Date.now() };
    this.activeEncounters.push(entry);
    ctx.emit('encounter-added', entry);
  }

  addEncounter(label, ctx) {
    const text = String(label || '').trim();
    if (!text) return;
    this._pushEncounter(text, ctx);
  }

  resolveEncounter(id) {
    this.activeEncounters = this.activeEncounters.filter((e) => e.id !== id);
  }

  // Removes the encounter (same as resolving it) and emits
  // 'encounter-activated' for BattleModule to react to -- this module
  // never reaches into BattleModule itself; ctx.getModule() is for reading
  // another module's state, not mutating it (see ARCHITECTURE.md). One
  // encounter becomes one combatant, D&D-style ("2 wolves" is one
  // initiative entry), which is exactly what BattleModule.addMonster
  // already does with the label as-is.
  activateEncounter(id, ctx) {
    const entry = this.activeEncounters.find((e) => e.id === id);
    if (!entry) return;
    this.activeEncounters = this.activeEncounters.filter((e) => e.id !== id);
    ctx.emit('encounter-activated', { label: entry.label });
  }

  setThreatLevel(level) {
    if (!THREAT_LEVELS.includes(level)) return;
    this.threatLevel = level;
  }

  // _nextLocalId is recomputed from the restored encounters rather than
  // saved directly, so a freshly-added encounter after restore can't reuse
  // an id already sitting in activeEncounters.
  deserialize(data) {
    if (!data) return;
    if (THREAT_LEVELS.includes(data.threatLevel)) this.threatLevel = data.threatLevel;
    // realCreatedAt is backfilled to now for anything restored from a
    // snapshot saved before it existed, so an old encounter gets a fresh
    // full timeout on restore instead of reading as already-expired.
    if (Array.isArray(data.activeEncounters)) {
      this.activeEncounters = data.activeEncounters.map((e) => ({
        ...e,
        realCreatedAt: Number.isFinite(e.realCreatedAt) ? e.realCreatedAt : Date.now()
      }));
    }
    if (Number.isFinite(data.nextRollAtGameTime)) this.nextRollAtGameTime = data.nextRollAtGameTime;

    const maxId = this.activeEncounters.reduce((max, e) => {
      const n = parseInt(String(e.id).replace('enc-', ''), 10);
      return Number.isFinite(n) && n > max ? n : max;
    }, 0);
    this._nextLocalId = maxId + 1;
  }

  serialize() {
    return {
      threatLevel: this.threatLevel,
      activeEncounters: this.activeEncounters,
      nextRollAtGameTime: this.nextRollAtGameTime
    };
  }
}

module.exports = { EncounterModule };
