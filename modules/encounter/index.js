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
const { ENCOUNTER_TYPES } = require('../../state/encounterTypes');
const { ENCOUNTER, READS, ROLL_KEY } = require('./paths');
const { SEASON } = require('../season/paths');
const { REGION } = require('../region/paths');

const ENCOUNTER_ROLL_MIN_HOURS = 2;
const ENCOUNTER_ROLL_MAX_HOURS = 8;

// Chance an actual encounter results once a scheduled roll comes due, per
// threat level. A roll that produces nothing still reschedules -- an
// empty road is also a valid outcome, not a bug.
const THREAT_CHANCE = { low: 0.2, normal: 0.4, high: 0.65 };
const THREAT_LEVELS = Object.keys(THREAT_CHANCE);

// pick() and weightedPick() used to live here as private helpers over bare
// Math.random(). Both are now ctx.random.oneOf/ctx.random.pick against the
// engine's seeded source (engine/random.js) -- not to save the twelve
// lines, but because a simulation with its own private randomness cannot be
// replayed, and one that draws from a seeded stream can.

class EncounterModule {
  id = 'encounter';

  // The roll cadence is one scheduler registration (engine/scheduler.js).
  // It used to be a hand-written deadline field, a clock-timeJumped handler
  // to repair it, and a branch in deserialize() to re-derive it -- the same
  // three pieces modules/weather had, written twice and slightly
  // differently.
  init(ctx) {
    ctx.world.own(ENCOUNTER.threatLevel, 'normal');
    ctx.world.own(ENCOUNTER.active, []);
    ctx.world.own(ENCOUNTER.nextLocalId, 1);
    ctx.world.reads(...READS);

    ctx.schedule.in(ROLL_KEY, ENCOUNTER_ROLL_MIN_HOURS, ENCOUNTER_ROLL_MAX_HOURS, () => this._rollEncounter(ctx));
    // A roll scheduled against the old region's wildlife table is not the
    // roll anyone wants once the party has moved.
    ctx.on('region-changed', () => ctx.schedule.reroll(ROLL_KEY, ctx.gameTime));
  }

  tick(ctx) {}

  handleMessage(action, payload, ctx) {
    switch (action) {
      case 'addEncounter':
        this.addEncounter(payload.label, ctx);
        return true;
      case 'resolveEncounter':
        this.resolveEncounter(payload.id, ctx);
        return true;
      case 'activateEncounter':
        this.activateEncounter(payload.id, ctx);
        return true;
      case 'setThreatLevel':
        this.setThreatLevel(payload.threatLevel, ctx);
        return true;
      default:
        return false;
    }
  }

  // Guarded exactly like WeatherModule's reinterpretation rules: a filter
  // that leaves nothing (say, a region/season/time-of-day combination with
  // no matching wildlife entries) is a no-op roll rather than an error --
  // that only applies when the picked type is the 'combat' one, since
  // 'card' types generate from their own static pools and can't come up
  // empty.
  _rollEncounter(ctx) {
    const chance = THREAT_CHANCE[ctx.world.get(ENCOUNTER.threatLevel)] ?? THREAT_CHANCE.normal;
    if (ctx.random() >= chance) return;

    const type = ctx.random.oneOf(ENCOUNTER_TYPES);

    if (type.activation === 'combat') {
      const region = ctx.documents.get('region', ctx.world.get(REGION.regionId));
      const season = ctx.world.get(SEASON.season);
      const timeOfDay = ctx.world.get(SEASON.isDaytime) === false ? 'night' : 'day';

      const pool = (region.wildlife || []).filter(
        (w) => (!season || w.seasons.includes(season)) && (w.timeOfDay === 'any' || w.timeOfDay === timeOfDay)
      );
      if (pool.length === 0) return;

      this._pushRolledEncounter(type, ctx.random.pick(pool).label, ctx);
      return;
    }

    const keywords = Object.values(type.pools).map((pool) => ctx.random.oneOf(pool)).join(', ');
    this._pushRolledEncounter(type, keywords, ctx);
  }

  // Only one rolled encounter is ever live at a time -- a fresh successful
  // roll replaces whatever previous rolled encounter is still sitting there
  // unactivated, rather than piling up. Manually GM-added encounters
  // (source: 'manual') are a separate list from the GM's point of view and
  // aren't touched by this.
  _pushRolledEncounter(type, content, ctx) {
    const kept = ctx.world.get(ENCOUNTER.active).filter((e) => e.source !== 'roll');
    const entry = this._entry(ctx, {
      source: 'roll',
      typeId: type.id,
      typeLabel: type.label,
      activation: type.activation,
      label: content
    });
    ctx.world.set(ENCOUNTER.active, [...kept, entry]);
    ctx.emit('encounter-added', entry);
  }

  addEncounter(label, ctx) {
    const text = String(label || '').trim();
    if (!text) return;
    const entry = this._entry(ctx, {
      source: 'manual',
      typeId: null,
      typeLabel: 'Custom',
      activation: 'combat',
      label: text
    });
    ctx.world.set(ENCOUNTER.active, [...ctx.world.get(ENCOUNTER.active), entry]);
    ctx.emit('encounter-added', entry);
  }

  _entry(ctx, fields) {
    const n = ctx.world.get(ENCOUNTER.nextLocalId);
    ctx.world.set(ENCOUNTER.nextLocalId, n + 1);
    return { id: `enc-${n}`, revealed: false, gameTime: ctx.gameTime, ...fields };
  }

  resolveEncounter(id, ctx) {
    ctx.world.set(ENCOUNTER.active, ctx.world.get(ENCOUNTER.active).filter((e) => e.id !== id));
  }

  // 'combat' entries (monster-ambush or a manually-typed one) behave exactly
  // as before: removed from the list and 'encounter-activated' emitted with
  // the label, for BattleModule to react to -- this module never reaches
  // into BattleModule itself: modules never touch each other, they emit.
  // 'card' entries
  // instead just flip `revealed` and stay put, so the GM panel can show the
  // keyword line -- resolveEncounter is what clears those out once the GM
  // is done improvising.
  activateEncounter(id, ctx) {
    const active = ctx.world.get(ENCOUNTER.active);
    const entry = active.find((e) => e.id === id);
    if (!entry) return;
    if (entry.activation === 'combat') {
      ctx.world.set(ENCOUNTER.active, active.filter((e) => e.id !== id));
      ctx.emit('encounter-activated', { label: entry.label });
      return;
    }
    // Replaced rather than mutated in place: the array is world state now,
    // and a mutation nobody set() would not reach the wire.
    ctx.world.set(ENCOUNTER.active, active.map((e) => (e.id === id ? { ...e, revealed: true } : e)));
  }

  setThreatLevel(level, ctx) {
    if (!THREAT_LEVELS.includes(level)) return;
    ctx.world.set(ENCOUNTER.threatLevel, level);
  }
}

module.exports = { EncounterModule, ENCOUNTER, ROLL_KEY };
