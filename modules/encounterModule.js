// EncounterModule (build-plan step 12). Rolls against the current
// region's wildlife table on the same "schedule a future roll against
// gameTime" pattern WeatherModule already uses for weather changes,
// filtered by season and by day/night (SeasonModule.isDaytime, added in
// this same step for exactly this). GM-facing by default: a monster
// appearing on the players' ambient display before it appears in the
// fiction would give the game away, so there's no display module here.
const ENCOUNTER_ROLL_MIN_HOURS = 2;
const ENCOUNTER_ROLL_MAX_HOURS = 8;

// Chance an actual encounter results once a scheduled roll comes due, per
// threat level. A roll that produces nothing still reschedules -- an
// empty road is also a valid outcome, not a bug.
const THREAT_CHANCE = { low: 0.2, normal: 0.4, high: 0.65 };
const THREAT_LEVELS = Object.keys(THREAT_CHANCE);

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

  tick(ctx) {}

  handleMessage(action, payload, ctx) {
    switch (action) {
      case 'addEncounter':
        this.addEncounter(payload.label, ctx);
        return true;
      case 'resolveEncounter':
        this.resolveEncounter(payload.id);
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
    const entry = { id: `enc-${this._nextLocalId++}`, label, gameTime: ctx.gameTime };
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
