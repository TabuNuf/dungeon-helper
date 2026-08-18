// BattleModule — the initiative tracker. Two lists: `roster`, the PCs the
// GM adds once and who stay put across every future battle (added via
// `addRosterMember`, never cleared by `stopBattle`), and `combatants`, the
// current battle's actual participants -- present roster members plus
// whatever monsters got added for this fight. `startBattle` only rolls
// initiative for whoever doesn't already have a value (manually entered or
// left over from a previous roll), so re-fighting the same ambush a minute
// later doesn't force a fresh set of rolls on everyone. `stopBattle` clears
// monsters and initiative back out but keeps the roster (and each PC's
// hasSecondAction flag, mirrored onto the roster entry -- see
// setSecondAction) so the next battle starts from the same "just click
// Start Battle" convenience.
class BattleModule {
  id = 'battle';

  constructor() {
    this.roster = []; // { id, name, hasSecondAction } -- persists forever
    this.combatants = []; // { id, name, source: 'pc'|'monster', rosterId, initiative, hasSecondAction }
    this.active = false;
    this.round = 1;
    this.currentTurnId = null;
    this.showPlayerControls = false;
    this._turnIndex = 0; // position in _turnQueue(); see advanceTurn
    this._nextRosterId = 1;
    this._nextCombatantId = 1;
  }

  // Reacts to EncounterModule's 'encounter-activated' event rather than
  // EncounterModule calling back into this module directly -- ctx.getModule()
  // is read-only (see ARCHITECTURE.md), so the mutation happens here, the
  // module that owns the state being mutated. See battle-tracker.md.
  init(ctx) {
    ctx.on('encounter-activated', (payload) => this._activateFromEncounter(payload));
  }
  tick(ctx) {}

  handleMessage(action, payload, ctx) {
    switch (action) {
      case 'addRosterMember':
        this.addRosterMember(payload.name);
        return true;
      case 'removeRosterMember':
        this.removeRosterMember(payload.id);
        return true;
      case 'setRosterPresent':
        this.setRosterPresent(payload.id, payload.present);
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
        this.rerollInitiative(payload.id);
        return true;
      case 'setSecondAction':
        this.setSecondAction(payload.id, payload.hasSecondAction);
        return true;
      case 'startBattle':
        this.startBattle();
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

  addRosterMember(name) {
    const text = String(name || '').trim();
    if (!text) return;
    const id = `pc-${this._nextRosterId++}`;
    this.roster.push({ id, name: text, hasSecondAction: false });
    this.combatants.push(this._freshCombatant(text, 'pc', id, false));
  }

  removeRosterMember(id) {
    this.roster = this.roster.filter((p) => p.id !== id);
    this.combatants = this.combatants.filter((c) => c.rosterId !== id);
  }

  // Toggles whether a roster PC is part of the current battle's combatant
  // list, e.g. a player who isn't at the table tonight -- without touching
  // the roster itself.
  setRosterPresent(id, present) {
    const p = this.roster.find((p) => p.id === id);
    if (!p) return;
    const already = this.combatants.some((c) => c.rosterId === id);
    if (present && !already) {
      this.combatants.push(this._freshCombatant(p.name, 'pc', id, p.hasSecondAction));
    } else if (!present && already) {
      this.combatants = this.combatants.filter((c) => c.rosterId !== id);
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
  rerollInitiative(id) {
    if (id) {
      const c = this.combatants.find((c) => c.id === id);
      if (c) c.initiative = this._rollInitiative();
    } else {
      this.combatants.forEach((c) => {
        c.initiative = this._rollInitiative();
      });
    }
  }

  // Mirrored onto the roster entry (when this combatant came from one) so
  // a PC's "fast, gets a second action" trait doesn't need re-entering
  // every fight -- see the module comment.
  setSecondAction(id, hasSecondAction) {
    const c = this.combatants.find((c) => c.id === id);
    if (!c) return;
    c.hasSecondAction = !!hasSecondAction;
    if (c.rosterId) {
      const p = this.roster.find((p) => p.id === c.rosterId);
      if (p) p.hasSecondAction = !!hasSecondAction;
    }
  }

  // One encounter becomes one combatant (D&D-style: "2 wolves" is a single
  // initiative entry, not two). If no battle is running yet, this is the
  // GM's "Activate" action starting one outright; if a battle is already
  // active, this is reinforcements arriving mid-fight, so it rolls
  // initiative for just the new arrival via rerollInitiative rather than
  // calling startBattle again, which would reset the round/turn already in
  // progress.
  _activateFromEncounter({ label }) {
    this.addMonster(label);
    if (this.active) {
      const added = this.combatants[this.combatants.length - 1];
      this.rerollInitiative(added.id);
    } else {
      this.startBattle();
    }
  }

  startBattle() {
    if (this.combatants.length === 0) return;
    this.combatants.forEach((c) => {
      if (c.initiative === null || c.initiative === undefined) c.initiative = this._rollInitiative();
    });
    this.active = true;
    this.round = 1;
    this._turnIndex = 0;
    this.currentTurnId = this._turnQueue()[0] ?? null;
  }

  // Closes the tracker and goes back to normal: monsters are dropped,
  // initiative is cleared so the next prep starts fresh, but the roster
  // (and each PC's hasSecondAction, restored from the roster) survives.
  // Emits 'battle-stopped' for TreasureModule to react to (see
  // battle-tracker.md and treasure-screen.md) -- this module never reaches
  // into TreasureModule itself, same one-directional pattern as
  // EncounterModule's 'encounter-activated'.
  stopBattle(ctx) {
    this.active = false;
    this.round = 1;
    this.currentTurnId = null;
    this._turnIndex = 0;
    this.combatants = this.combatants
      .filter((c) => c.source === 'pc')
      .map((c) => {
        const p = this.roster.find((p) => p.id === c.rosterId);
        return { ...c, initiative: null, hasSecondAction: p ? p.hasSecondAction : false };
      });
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

  _freshCombatant(name, source, rosterId, hasSecondAction) {
    return {
      id: `bc-${this._nextCombatantId++}`,
      name,
      source,
      rosterId,
      initiative: null,
      hasSecondAction: !!hasSecondAction
    };
  }

  _rollInitiative() {
    return Math.floor(Math.random() * 20) + 1;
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

  // _nextRosterId/_nextCombatantId are recomputed from the restored lists
  // rather than saved directly, same reasoning as EncounterModule's
  // _nextLocalId: a freshly-added entry after a restart can't reuse an id
  // already in use.
  deserialize(data) {
    if (!data) return;
    if (Array.isArray(data.roster)) this.roster = data.roster;
    if (Array.isArray(data.combatants)) this.combatants = data.combatants;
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
    this._nextRosterId = maxId(this.roster, 'pc-') + 1;
    this._nextCombatantId = maxId(this.combatants, 'bc-') + 1;
  }

  serialize() {
    return {
      roster: this.roster,
      combatants: this.combatants,
      active: this.active,
      round: this.round,
      currentTurnId: this.currentTurnId,
      showPlayerControls: this.showPlayerControls,
      turnIndex: this._turnIndex
    };
  }
}

module.exports = { BattleModule };
