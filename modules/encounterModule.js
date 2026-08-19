// EncounterModule (build-plan step 12). Rolls against the current
// region's wildlife table on the same "schedule a future roll against
// gameTime" pattern WeatherModule already uses for weather changes,
// filtered by season and by day/night (SeasonModule.isDaytime, added in
// this same step for exactly this). GM-facing by default: a monster
// appearing on the players' ambient display before it appears in the
// fiction would give the game away, so there's no display module here.
//
// A roll picks a random entry from ENCOUNTER_TYPES (state/encounterTypes.js).
// 'combat' types (just monster-ambush) still draw the actual creature off
// the region's wildlife table, same lookup as before this table existed.
// 'card' types generate a short keyword line from the type's own pools
// instead -- not scripted text, just enough for the GM to improvise from.
// Either way, activating it removes it (or, for a card, reveals it) --
// see activateEncounter. There's no real-time auto-resolve any more: a
// rolled encounter stays live until the GM activates/resolves it, or until
// the next successful roll replaces it -- see _pushRolledEncounter. A
// manually GM-typed encounter (addEncounter) is untouched by that
// replacement; it's a separate, always-available escape hatch that
// predates the type table and behaves exactly as it always has (a plain
// label that activates straight into battle). See Specification/encounters.md.
const { ENCOUNTER_TYPES } = require('../state/encounterTypes');

const ENCOUNTER_ROLL_MIN_HOURS = 2;
const ENCOUNTER_ROLL_MAX_HOURS = 8;

// Chance an actual encounter results once a scheduled roll comes due, per
// threat level. A roll that produces nothing still reschedules -- an
// empty road is also a valid outcome, not a bug.
const THREAT_CHANCE = { low: 0.2, normal: 0.4, high: 0.65 };
const THREAT_LEVELS = Object.keys(THREAT_CHANCE);

function pick(entries) {
  return entries[Math.floor(Math.random() * entries.length)];
}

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
    this.activeEncounters = []; // { id, source, typeId, typeLabel, activation, label, revealed, gameTime }
    this.nextRollAtGameTime = 0;
    this._nextLocalId = 1;
  }

  init(ctx) {
    ctx.on('clock-timeJumped', () => this._onTimeJumped(ctx));
    ctx.on('region-changed', () => this._scheduleNextRoll(ctx.gameTime));
    this._scheduleNextRoll(ctx.gameTime);
  }

  tick(ctx) {}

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

  // Guarded exactly like WeatherModule's reinterpretation rules: a filter
  // that leaves nothing (say, a region/season/time-of-day combination with
  // no matching wildlife entries) is a no-op roll rather than an error --
  // that only applies when the picked type is the 'combat' one, since
  // 'card' types generate from their own static pools and can't come up
  // empty.
  _rollEncounter(ctx) {
    const chance = THREAT_CHANCE[this.threatLevel] ?? THREAT_CHANCE.normal;
    if (Math.random() >= chance) return;

    const type = pick(ENCOUNTER_TYPES);

    if (type.activation === 'combat') {
      const region = ctx.getModule('region').region();
      const seasonModule = ctx.getModule('season');
      const season = seasonModule ? seasonModule.season : null;
      const isDaytime = seasonModule ? seasonModule.isDaytime : true;
      const timeOfDay = isDaytime ? 'day' : 'night';

      const pool = (region.wildlife || []).filter(
        (w) => (!season || w.seasons.includes(season)) && (w.timeOfDay === 'any' || w.timeOfDay === timeOfDay)
      );
      if (pool.length === 0) return;

      this._pushRolledEncounter(type, weightedPick(pool).label, ctx);
      return;
    }

    const keywords = Object.values(type.pools).map(pick).join(', ');
    this._pushRolledEncounter(type, keywords, ctx);
  }

  // Only one rolled encounter is ever live at a time -- a fresh successful
  // roll replaces whatever previous rolled encounter is still sitting there
  // unactivated, rather than piling up. Manually GM-added encounters
  // (source: 'manual') are a separate list from the GM's point of view and
  // aren't touched by this.
  _pushRolledEncounter(type, content, ctx) {
    this.activeEncounters = this.activeEncounters.filter((e) => e.source !== 'roll');
    const entry = {
      id: `enc-${this._nextLocalId++}`,
      source: 'roll',
      typeId: type.id,
      typeLabel: type.label,
      activation: type.activation,
      label: content,
      revealed: false,
      gameTime: ctx.gameTime
    };
    this.activeEncounters.push(entry);
    ctx.emit('encounter-added', entry);
  }

  addEncounter(label, ctx) {
    const text = String(label || '').trim();
    if (!text) return;
    const entry = {
      id: `enc-${this._nextLocalId++}`,
      source: 'manual',
      typeId: null,
      typeLabel: 'Custom',
      activation: 'combat',
      label: text,
      revealed: false,
      gameTime: ctx.gameTime
    };
    this.activeEncounters.push(entry);
    ctx.emit('encounter-added', entry);
  }

  resolveEncounter(id) {
    this.activeEncounters = this.activeEncounters.filter((e) => e.id !== id);
  }

  // 'combat' entries (monster-ambush or a manually-typed one) behave exactly
  // as before: removed from the list and 'encounter-activated' emitted with
  // the label, for BattleModule to react to -- this module never reaches
  // into BattleModule itself; ctx.getModule() is for reading another
  // module's state, not mutating it (see ARCHITECTURE.md). 'card' entries
  // instead just flip `revealed` and stay put, so the GM panel can show the
  // keyword line -- resolveEncounter is what clears those out once the GM
  // is done improvising.
  activateEncounter(id, ctx) {
    const entry = this.activeEncounters.find((e) => e.id === id);
    if (!entry) return;
    if (entry.activation === 'combat') {
      this.activeEncounters = this.activeEncounters.filter((e) => e.id !== id);
      ctx.emit('encounter-activated', { label: entry.label });
      return;
    }
    entry.revealed = true;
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
    if (Array.isArray(data.activeEncounters)) this.activeEncounters = data.activeEncounters;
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
