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
// Character data itself (name, stat sheet) is an authored document, read
// here through ctx.documents. `hasSecondAction` is a battle-shaped fact
// about a character and stays here, in this module's own world state --
// see paths.js. `combatants` treats characterId as an opaque foreign key
// it never writes through. See Specification/battle-tracker.md and
// characters.md.
//
// This module holds nothing of its own. Every value below is a declared
// world-state path, and arrays and objects are *replaced* rather than
// mutated in place: a mutation nobody set() would still reach the wire by
// accident, through a shared object reference, and that is exactly the kind
// of accident the ownership rule exists to make impossible.
//
// Static definitions for the environmental/combat conditions checklist --
// content drawn from the D&D 5e PHB (obscurement, cover, terrain,
// underwater combat, falling, prone). Only darkness and difficultTerrain
// have any signal in the weather/time state to guess from; everything
// else always starts unchecked and is purely the GM's call -- see
// Specification/battle-tracker.md.
const { BATTLE, READS } = require('./paths');
const { SEASON } = require('../season/paths');
const { WEATHER } = require('../weather/paths');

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

  // Reacts to EncounterModule's 'encounter-activated' event rather than
  // EncounterModule calling back into this module directly, and to
  // 'character-added'/'character-removed' the same way. No module ever
  // writes another's state; they emit and react.
  init(ctx) {
    ctx.world.own(BATTLE.combatants, []);
    ctx.world.own(BATTLE.secondActionByCharacterId, {});
    ctx.world.own(BATTLE.conditions, CONDITION_DEFS.map((c) => ({ ...c, checked: false })));
    ctx.world.own(BATTLE.active, false);
    ctx.world.own(BATTLE.round, 1, { min: 1 });
    ctx.world.own(BATTLE.currentTurnId, null);
    ctx.world.own(BATTLE.showPlayerControls, false);
    ctx.world.own(BATTLE.turnIndex, 0, { min: 0 });
    ctx.world.own(BATTLE.nextCombatantId, 1);
    ctx.world.reads(...READS);

    ctx.on('encounter-activated', (payload) => this._activateFromEncounter(payload, ctx));
    ctx.on('character-added', ({ id }) => this.setCharacterPresent(id, true, ctx));
    ctx.on('character-removed', ({ id }) => {
      this._setCombatants(ctx, this._combatants(ctx).filter((c) => c.characterId !== id));
      const map = { ...ctx.world.get(BATTLE.secondActionByCharacterId) };
      delete map[id];
      ctx.world.set(BATTLE.secondActionByCharacterId, map);
    });
  }

  tick(ctx) {}

  _combatants(ctx) {
    return ctx.world.get(BATTLE.combatants);
  }

  _setCombatants(ctx, list) {
    ctx.world.set(BATTLE.combatants, list);
  }

  // Replaces one combatant by id, leaving the rest alone. Every edit goes
  // through here rather than mutating the entry, for the reason in the
  // module comment.
  _patchCombatant(ctx, id, patch) {
    this._setCombatants(ctx, this._combatants(ctx).map((c) => (c.id === id ? { ...c, ...patch } : c)));
  }

  handleMessage(action, payload, ctx) {
    switch (action) {
      case 'setCharacterPresent':
        this.setCharacterPresent(payload.id, payload.present, ctx);
        return true;
      case 'addMonster':
        this.addMonster(payload.name, ctx);
        return true;
      case 'removeCombatant':
        this._setCombatants(ctx, this._combatants(ctx).filter((c) => c.id !== payload.id));
        return true;
      case 'setInitiative':
        this.setInitiative(payload.id, payload.initiative, ctx);
        return true;
      case 'rerollInitiative':
        this.rerollInitiative(payload.id, ctx);
        return true;
      case 'setSecondAction':
        this.setSecondAction(payload.id, payload.hasSecondAction, ctx);
        return true;
      case 'setConditionChecked':
        this.setConditionChecked(payload.id, payload.checked, ctx);
        return true;
      case 'startBattle':
        this.startBattle(ctx);
        return true;
      case 'stopBattle':
        this.stopBattle(ctx);
        return true;
      case 'advanceTurn':
        this.advanceTurn(ctx);
        return true;
      case 'setShowPlayerControls':
        ctx.world.set(BATTLE.showPlayerControls, !!payload.showPlayerControls);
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
    const already = this._combatants(ctx).some((c) => c.characterId === characterId);
    if (present && !already) {
      const character = ctx.documents.get('character', characterId);
      if (!character) return; // unknown/deleted character -- nothing to add
      const remembered = !!ctx.world.get(BATTLE.secondActionByCharacterId)[characterId];
      this._setCombatants(ctx, [
        ...this._combatants(ctx),
        this._freshCombatant(ctx, character.name, 'pc', characterId, remembered)
      ]);
    } else if (!present && already) {
      this._setCombatants(ctx, this._combatants(ctx).filter((c) => c.characterId !== characterId));
    }
  }

  addMonster(name, ctx) {
    const text = String(name || '').trim();
    if (!text) return;
    this._setCombatants(ctx, [...this._combatants(ctx), this._freshCombatant(ctx, text, 'monster', null, false)]);
  }

  setInitiative(id, initiative, ctx) {
    const n = Number(initiative);
    if (!Number.isFinite(n)) return;
    this._patchCombatant(ctx, id, { initiative: n });
  }

  // No id: reroll everyone currently in the fight.
  rerollInitiative(id, ctx) {
    this._setCombatants(
      ctx,
      this._combatants(ctx).map((c) =>
        !id || c.id === id ? { ...c, initiative: this._rollInitiative(c, ctx) } : c
      )
    );
  }

  // Mirrored into secondActionByCharacterId (when this combatant came from
  // a character) so a PC's "fast, gets a second action" trait doesn't need
  // re-entering every fight -- see paths.js.
  setSecondAction(id, hasSecondAction, ctx) {
    const c = this._combatants(ctx).find((entry) => entry.id === id);
    if (!c) return;
    const flag = !!hasSecondAction;
    this._patchCombatant(ctx, id, { hasSecondAction: flag });
    if (!c.characterId) return;
    ctx.world.set(BATTLE.secondActionByCharacterId, {
      ...ctx.world.get(BATTLE.secondActionByCharacterId),
      [c.characterId]: flag
    });
  }

  // One encounter becomes one combatant (D&D-style: "2 wolves" is a single
  // initiative entry, not two). If no battle is running yet, this is the
  // GM's "Activate" action starting one outright; if a battle is already
  // active, this is reinforcements arriving mid-fight, so it rolls
  // initiative for just the new arrival via rerollInitiative rather than
  // calling startBattle again, which would reset the round/turn already in
  // progress.
  _activateFromEncounter({ label }, ctx) {
    this.addMonster(label, ctx);
    if (ctx.world.get(BATTLE.active)) {
      const list = this._combatants(ctx);
      this.rerollInitiative(list[list.length - 1].id, ctx);
    } else {
      this.startBattle(ctx);
    }
  }

  startBattle(ctx) {
    const list = this._combatants(ctx);
    if (list.length === 0) return;
    // Only rolls for whoever has no value yet -- manually entered, or left
    // over from a previous fight -- so re-fighting the same ambush a minute
    // later doesn't force a fresh set of rolls on everyone.
    this._setCombatants(
      ctx,
      list.map((c) => (c.initiative === null || c.initiative === undefined
        ? { ...c, initiative: this._rollInitiative(c, ctx) }
        : c))
    );
    ctx.world.set(BATTLE.active, true);
    ctx.world.set(BATTLE.round, 1);
    ctx.world.set(BATTLE.turnIndex, 0);
    ctx.world.set(BATTLE.currentTurnId, this._turnQueue(ctx)[0] ?? null);
    this._guessConditions(ctx);
  }

  setConditionChecked(id, checked, ctx) {
    ctx.world.set(
      BATTLE.conditions,
      ctx.world.get(BATTLE.conditions).map((c) => (c.id === id ? { ...c, checked: !!checked } : c))
    );
  }

  // Best guess at the start of every battle, from the current weather/time
  // state -- not a lock, just a starting point the GM can freely correct
  // (see Specification/battle-tracker.md). Every condition gets reset here,
  // not just the detectable ones, so a fight doesn't inherit stale toggles
  // left checked from the last one.
  _guessConditions(ctx) {
    const isNight = ctx.world.get(SEASON.isDaytime) === false;
    const weather = ctx.world.get(WEATHER.currentWeather);
    const wetGround = ['rain', 'snow', 'mixed', 'storm', 'blizzard'].includes(weather ? weather.id : null);
    const guesses = { darkness: isNight, difficultTerrain: wetGround };
    ctx.world.set(
      BATTLE.conditions,
      ctx.world.get(BATTLE.conditions).map((c) => ({ ...c, checked: guesses[c.id] || false }))
    );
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
    const remembered = ctx.world.get(BATTLE.secondActionByCharacterId);
    ctx.world.set(BATTLE.active, false);
    ctx.world.set(BATTLE.round, 1);
    ctx.world.set(BATTLE.currentTurnId, null);
    ctx.world.set(BATTLE.turnIndex, 0);
    this._setCombatants(
      ctx,
      this._combatants(ctx)
        .filter((c) => c.source === 'pc')
        .map((c) => ({
          ...c,
          initiative: null,
          hasSecondAction: c.characterId ? !!remembered[c.characterId] : false
        }))
    );
    ctx.emit('battle-stopped');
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
  advanceTurn(ctx) {
    if (!ctx.world.get(BATTLE.active)) return;
    const queue = this._turnQueue(ctx);
    if (queue.length === 0) {
      ctx.world.set(BATTLE.currentTurnId, null);
      return;
    }
    let index = ctx.world.get(BATTLE.turnIndex) + 1;
    if (index >= queue.length) {
      ctx.world.add(BATTLE.round, 1);
      index = 0;
    }
    ctx.world.set(BATTLE.turnIndex, index);
    ctx.world.set(BATTLE.currentTurnId, queue[index]);
  }

  _freshCombatant(ctx, name, source, characterId, hasSecondAction) {
    const n = ctx.world.get(BATTLE.nextCombatantId);
    ctx.world.set(BATTLE.nextCombatantId, n + 1);
    return {
      id: `bc-${n}`,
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
    const character = ctx.documents.get('character', combatant.characterId);
    return character && Number.isFinite(character.sheet.initiativeBonus) ? character.sheet.initiativeBonus : 0;
  }

  _rollInitiative(combatant, ctx) {
    return ctx.random.int(1, 20) + this._initiativeBonusFor(combatant, ctx);
  }

  // A full pass through every combatant by initiative (highest first),
  // then a second pass through only those with hasSecondAction, same
  // ordering -- "a second round for the ones that have second actions,"
  // stitched onto the end of the main one instead of interleaved with it.
  _turnQueue(ctx) {
    const byInitiativeDesc = (a, b) => (b.initiative ?? -Infinity) - (a.initiative ?? -Infinity);
    const list = this._combatants(ctx);
    const main = list.slice().sort(byInitiativeDesc).map((c) => c.id);
    const second = list.filter((c) => c.hasSecondAction).sort(byInitiativeDesc).map((c) => c.id);
    return main.concat(second);
  }

}

module.exports = { BattleModule, BATTLE, CONDITION_DEFS };
