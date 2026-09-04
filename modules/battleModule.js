// BattleModule — the initiative tracker. `combatants` is the current
// battle's actual participants: present characters (from CharacterModule)
// plus whatever monsters got added for this fight. `startBattle` only
// rolls initiative for whoever doesn't already have a value (manually
// entered or left over from a previous roll), so re-fighting the same
// ambush a minute later doesn't force a fresh set of rolls on everyone.
// `stopBattle` clears monsters and initiative back out but keeps present
// characters (and their hasSecondAction flags) so the next battle starts
// from the same "just click Start Battle" convenience.
//
// Character data itself (name, stat sheet) lives in CharacterModule, read
// here via ctx.getModule('characters') -- read-only, per ARCHITECTURE.md.
// `hasSecondAction` is the one PC-ish trait this module still owns itself,
// keyed by characterId in `secondActionByCharacterId`: since ctx.getModule
// is read-only, this module can't write that flag onto a character record,
// so it keeps its own small map instead, exactly the way `combatants`
// already treats characterId as an opaque foreign key it never mutates
// through. See Specification/battle-tracker.md and characters.md.
//
// Static definitions for the environmental/combat conditions checklist --
// content drawn from the D&D 5e PHB (obscurement, cover, terrain,
// underwater combat, falling, prone). Only darkness and difficultTerrain
// have any signal in the weather/time state to guess from; everything
// else always starts unchecked and is purely the GM's call -- see
// Specification/battle-tracker.md.
const CONDITION_DEFS = [
  {
    id: 'darkness',
    label: 'Darkness',
    rule: 'Heavily obscured -- effectively blinded without darkvision reaching that far: attacks against you have advantage, your attacks have disadvantage.'
  },
  {
    id: 'dimLight',
    label: 'Dim light',
    rule: 'Lightly obscured -- disadvantage on Wisdom (Perception) checks that rely on sight.'
  },
  {
    id: 'difficultTerrain',
    label: 'Difficult terrain',
    rule: 'Each foot of movement through it costs an extra foot.'
  },
  { id: 'halfCover', label: 'Half cover', rule: '+2 AC and Dexterity saving throws.' },
  { id: 'threeQuartersCover', label: 'Three-quarters cover', rule: '+5 AC and Dexterity saving throws.' },
  { id: 'totalCover', label: 'Total cover', rule: "Can't be targeted directly." },
  {
    id: 'underwater',
    label: 'Underwater combat',
    rule: 'Melee attacks have disadvantage unless the attacker has a swimming speed or uses a dagger, javelin, shortsword, spear, or trident. Ranged attacks automatically miss beyond normal range and have disadvantage even within it, except crossbows, nets, and thrown weapons.'
  },
  { id: 'falling', label: 'Falling', rule: '1d6 bludgeoning per 10 feet fallen (max 20d6); the creature lands prone.' },
  {
    id: 'prone',
    label: 'Prone',
    rule: 'Melee attacks against a prone target have advantage; ranged attacks against it have disadvantage. Its own attacks have disadvantage.'
  }
];

class BattleModule {
  id = 'battle';

  constructor() {
    this.combatants = []; // { id, name, source: 'pc'|'monster', characterId, initiative, hasSecondAction }
    this.secondActionByCharacterId = {}; // characterId -> boolean, survives stopBattle
    this.conditions = CONDITION_DEFS.map((c) => ({ ...c, checked: false }));
    this.active = false;
    this.round = 1;
    this.currentTurnId = null;
    this.showPlayerControls = false;
    this._turnIndex = 0; // position in _turnQueue(); see advanceTurn
    this._nextCombatantId = 1;
  }

  // Reacts to EncounterModule's 'encounter-activated' event rather than
  // EncounterModule calling back into this module directly, and to
  // CharacterModule's 'character-added'/'character-removed' the same
  // way -- ctx.getModule() is read-only (see ARCHITECTURE.md), so each
  // module only ever mutates its own state, in reaction to an event.
  init(ctx) {
    ctx.on('encounter-activated', (payload) => this._activateFromEncounter(payload, ctx));
    ctx.on('character-added', ({ id }) => this.setCharacterPresent(id, true, ctx));
    ctx.on('character-removed', ({ id }) => {
      this.combatants = this.combatants.filter((c) => c.characterId !== id);
      delete this.secondActionByCharacterId[id];
    });
  }
  tick(ctx) {}

  handleMessage(action, payload, ctx) {
    switch (action) {
      case 'setCharacterPresent':
        this.setCharacterPresent(payload.id, payload.present, ctx);
        return true;
      case 'addMonster':
        this.addMonster(payload.name);
        return true;
      case 'removeCombatant':
        this.removeCombatant(payload.id);
        return true;
      case 'setInitiative':
        this.setInitiative(payload.id, payload.initiative);
        return true;
      case 'rerollInitiative':
        this.rerollInitiative(payload.id, ctx);
        return true;
      case 'setSecondAction':
        this.setSecondAction(payload.id, payload.hasSecondAction);
        return true;
      case 'setConditionChecked':
        this.setConditionChecked(payload.id, payload.checked);
        return true;
      case 'startBattle':
        this.startBattle(ctx);
        return true;
      case 'stopBattle':
        this.stopBattle(ctx);
        return true;
      case 'advanceTurn':
        this.advanceTurn();
        return true;
      case 'setShowPlayerControls':
        this.setShowPlayerControls(payload.showPlayerControls);
        return true;
      default:
        return false;
    }
  }

  // Toggles whether a character is part of the current battle's combatant
  // list, e.g. a player who isn't at the table tonight -- without touching
  // the character record itself. Also how a newly-added character gets
  // auto-presented (see init()'s 'character-added' listener).
  setCharacterPresent(characterId, present, ctx) {
    const already = this.combatants.some((c) => c.characterId === characterId);
    if (present && !already) {
      const characterModule = ctx ? ctx.getModule('characters') : null;
      const character = characterModule ? characterModule.list.find((c) => c.id === characterId) : null;
      if (!character) return; // unknown/deleted character -- nothing to add
      this.combatants.push(
        this._freshCombatant(character.name, 'pc', characterId, !!this.secondActionByCharacterId[characterId])
      );
    } else if (!present && already) {
      this.combatants = this.combatants.filter((c) => c.characterId !== characterId);
    }
  }

  addMonster(name) {
    const text = String(name || '').trim();
    if (!text) return;
    this.combatants.push(this._freshCombatant(text, 'monster', null, false));
  }

  removeCombatant(id) {
    this.combatants = this.combatants.filter((c) => c.id !== id);
  }

  setInitiative(id, initiative) {
    const n = Number(initiative);
    if (!Number.isFinite(n)) return;
    const c = this.combatants.find((c) => c.id === id);
    if (c) c.initiative = n;
  }

  // No id: reroll everyone currently in the fight.
  rerollInitiative(id, ctx) {
    if (id) {
      const c = this.combatants.find((c) => c.id === id);
      if (c) c.initiative = this._rollInitiative(c, ctx);
    } else {
      this.combatants.forEach((c) => {
        c.initiative = this._rollInitiative(c, ctx);
      });
    }
  }

  // Mirrored into secondActionByCharacterId (when this combatant came from
  // a character) so a PC's "fast, gets a second action" trait doesn't need
  // re-entering every fight -- see the module comment.
  setSecondAction(id, hasSecondAction) {
    const c = this.combatants.find((c) => c.id === id);
    if (!c) return;
    c.hasSecondAction = !!hasSecondAction;
    if (c.characterId) this.secondActionByCharacterId[c.characterId] = !!hasSecondAction;
  }

  // One encounter becomes one combatant (D&D-style: "2 wolves" is a single
  // initiative entry, not two). If no battle is running yet, this is the
  // GM's "Activate" action starting one outright; if a battle is already
  // active, this is reinforcements arriving mid-fight, so it rolls
  // initiative for just the new arrival via rerollInitiative rather than
  // calling startBattle again, which would reset the round/turn already in
  // progress.
  _activateFromEncounter({ label }, ctx) {
    this.addMonster(label);
    if (this.active) {
      const added = this.combatants[this.combatants.length - 1];
      this.rerollInitiative(added.id, ctx);
    } else {
      this.startBattle(ctx);
    }
  }

  startBattle(ctx) {
    if (this.combatants.length === 0) return;
    this.combatants.forEach((c) => {
      if (c.initiative === null || c.initiative === undefined) c.initiative = this._rollInitiative(c, ctx);
    });
    this.active = true;
    this.round = 1;
    this._turnIndex = 0;
    this.currentTurnId = this._turnQueue()[0] ?? null;
    this._guessConditions(ctx);
  }

  setConditionChecked(id, checked) {
    const condition = this.conditions.find((c) => c.id === id);
    if (condition) condition.checked = !!checked;
  }

  // Best guess at the start of every battle, from the current weather/time
  // state -- not a lock, just a starting point the GM can freely correct
  // (see Specification/battle-tracker.md). Every condition gets reset here,
  // not just the detectable ones, so a fight doesn't inherit stale toggles
  // left checked from the last one. `ctx` can be missing (module used
  // outside a running engine, e.g. in isolation) or the weather/season
  // modules can be unregistered -- both just fall back to "no guess."
  _guessConditions(ctx) {
    const seasonModule = ctx ? ctx.getModule('season') : null;
    const weatherModule = ctx ? ctx.getModule('weather') : null;
    const isNight = seasonModule ? seasonModule.isDaytime === false : false;
    const weatherId = weatherModule && weatherModule.currentWeather ? weatherModule.currentWeather.id : null;
    const wetGround = ['rain', 'snow', 'mixed', 'storm', 'blizzard'].includes(weatherId);
    const guesses = { darkness: isNight, difficultTerrain: wetGround };
    this.conditions.forEach((c) => {
      c.checked = guesses[c.id] || false;
    });
  }

  // Closes the tracker and goes back to normal: monsters are dropped,
  // initiative is cleared so the next prep starts fresh, but present
  // characters (and their hasSecondAction, restored from
  // secondActionByCharacterId) survive. Emits 'battle-stopped' for
  // TreasureModule to react to (see battle-tracker.md and
  // treasure-screen.md) -- this module never reaches into TreasureModule
  // itself, same one-directional pattern as EncounterModule's
  // 'encounter-activated'.
  stopBattle(ctx) {
    this.active = false;
    this.round = 1;
    this.currentTurnId = null;
    this._turnIndex = 0;
    this.combatants = this.combatants
      .filter((c) => c.source === 'pc')
      .map((c) => ({
        ...c,
        initiative: null,
        hasSecondAction: c.characterId ? !!this.secondActionByCharacterId[c.characterId] : false
      }));
    if (ctx) ctx.emit('battle-stopped');
  }

  // Both the GM panel and the player display (when showPlayerControls is
  // on) send this same message -- whoever's turn it is finishing it works
  // identically from either side. Walked by _turnIndex, a position in the
  // freshly recomputed queue, rather than by looking up currentTurnId's
  // position: a combatant with a second action appears twice in the
  // queue, and indexOf() would always find their *first* appearance,
  // silently skipping their second-action turn every time. The one real
  // edge case this index-based approach has instead -- the queue's shape
  // changing (a combatant added/removed) between one advance and the
  // next -- just lands on whatever the same numeric position now holds,
  // which is an acceptable, rare imperfection rather than a bug that fires
  // on every single second-action combatant.
  advanceTurn() {
    if (!this.active) return;
    const queue = this._turnQueue();
    if (queue.length === 0) {
      this.currentTurnId = null;
      return;
    }
    this._turnIndex += 1;
    if (this._turnIndex >= queue.length) {
      this.round += 1;
      this._turnIndex = 0;
    }
    this.currentTurnId = queue[this._turnIndex];
  }

  setShowPlayerControls(showPlayerControls) {
    this.showPlayerControls = !!showPlayerControls;
  }

  _freshCombatant(name, source, characterId, hasSecondAction) {
    return {
      id: `bc-${this._nextCombatantId++}`,
      name,
      source,
      characterId,
      initiative: null,
      hasSecondAction: !!hasSecondAction
    };
  }

  // Monsters (no characterId) and characters without a sheet's
  // initiativeBonus set both fall back to 0 -- identical to a flat-d20.
  _initiativeBonusFor(combatant, ctx) {
    if (!combatant || !combatant.characterId) return 0;
    const characterModule = ctx ? ctx.getModule('characters') : null;
    const character = characterModule ? characterModule.list.find((c) => c.id === combatant.characterId) : null;
    return character && character.sheet && Number.isFinite(character.sheet.initiativeBonus)
      ? character.sheet.initiativeBonus
      : 0;
  }

  _rollInitiative(combatant, ctx) {
    return Math.floor(Math.random() * 20) + 1 + this._initiativeBonusFor(combatant, ctx);
  }

  // A full pass through every combatant by initiative (highest first),
  // then a second pass through only those with hasSecondAction, same
  // ordering -- "a second round for the ones that have second actions,"
  // stitched onto the end of the main one instead of interleaved with it.
  _turnQueue() {
    const byInitiativeDesc = (a, b) => (b.initiative ?? -Infinity) - (a.initiative ?? -Infinity);
    const main = this.combatants.slice().sort(byInitiativeDesc).map((c) => c.id);
    const second = this.combatants
      .filter((c) => c.hasSecondAction)
      .sort(byInitiativeDesc)
      .map((c) => c.id);
    return main.concat(second);
  }

  // _nextCombatantId is recomputed from the restored list rather than
  // saved directly, same reasoning as EncounterModule's _nextLocalId: a
  // freshly-added entry after a restart can't reuse an id already in use.
  deserialize(data) {
    if (!data) return;
    if (Array.isArray(data.combatants)) this.combatants = data.combatants;
    if (data.secondActionByCharacterId && typeof data.secondActionByCharacterId === 'object') {
      this.secondActionByCharacterId = data.secondActionByCharacterId;
    }
    if (Array.isArray(data.conditions)) this.conditions = data.conditions;
    if (typeof data.active === 'boolean') this.active = data.active;
    if (Number.isFinite(data.round)) this.round = data.round;
    if (typeof data.currentTurnId === 'string') this.currentTurnId = data.currentTurnId;
    if (typeof data.showPlayerControls === 'boolean') this.showPlayerControls = data.showPlayerControls;
    if (Number.isFinite(data.turnIndex)) this._turnIndex = data.turnIndex;

    const maxId = (list, prefix) =>
      list.reduce((max, item) => {
        const n = parseInt(String(item.id).replace(prefix, ''), 10);
        return Number.isFinite(n) && n > max ? n : max;
      }, 0);
    this._nextCombatantId = maxId(this.combatants, 'bc-') + 1;
  }

  serialize() {
    return {
      combatants: this.combatants,
      secondActionByCharacterId: this.secondActionByCharacterId,
      conditions: this.conditions,
      active: this.active,
      round: this.round,
      currentTurnId: this.currentTurnId,
      showPlayerControls: this.showPlayerControls,
      turnIndex: this._turnIndex
    };
  }
}

module.exports = { BattleModule };
