# Encounters should activate into battles, and auto-resolve if ignored

Right now `EncounterModule.activeEncounters` are purely passive GM-facing
notes (see `Specification/battle-tracker.md`'s "what this deliberately
leaves out" — hooking encounters into the battle tracker was explicitly cut
from that pass) — the only thing a GM can do with one is hit Resolve
(`modules/encounterModule.js` `resolveEncounter`, wired up in
`public/gm/modules/encounter.js`). Meanwhile `BattleModule`
(`modules/battleModule.js`) has no notion of encounters at all; battles are
started from whatever's already in the roster/combatant list.

Two related behaviors requested:

1. **Activate turns an encounter into a battle.** When a wildlife/manual
   encounter appears, the GM should be able to press "Activate" on it (in
   place of, or alongside, the existing Resolve button) to kick off a
   battle from it — presumably adding the encounter's creature as a
   combatant and starting the initiative tracker, though the exact
   mechanics (does it call `startBattle` immediately, or just seed
   `combatants` and leave Start Battle as a separate click; single monster
   per encounter or does an encounter's label need to expand into one+
   combatants) need scoping.
2. **Encounters auto-resolve if ignored.** An encounter that's been active
   for some in-game duration without the GM activating it should resolve
   itself automatically — modeling "the threat moved on/lost interest"
   rather than sitting in the list forever. Needs a duration policy (fixed
   game-hours? tied to `threatLevel`?) and needs to distinguish "GM
   activated it" from "GM manually resolved it" from "timed out" if that
   distinction matters anywhere (e.g. logging, player-facing feedback).

This is exactly the hook `Specification/battle-tracker.md` deferred as a
"maybe-convenience, worth revisiting" — now being asked for directly, plus
the new auto-timeout piece which wasn't discussed in that original scoping
pass at all. Given the open questions above, this probably wants its own
scoping/interview pass before implementation rather than guessing at the
timeout duration and activation mechanics.

**Fix:** Scoped via a short interview, then implemented. `EncounterModule`
gained `activateEncounter(id, ctx)` (wired to a new "Activate" button next
to Resolve in `public/gm/modules/encounter.js`): it removes the encounter
from the list and emits `encounter-activated` with the label.
`BattleModule` listens for that event (`init(ctx)` → `ctx.on(...)`, never a
direct cross-module method call, per the read-only `ctx.getModule()` rule
in `ARCHITECTURE.md`) and reacts in `_activateFromEncounter`: one encounter
becomes one combatant ("2 wolves" is a single initiative entry, D&D-style),
and either starts the battle outright if none is running, or — if a battle
is already active — just rolls initiative for the new arrival via
`rerollInitiative` so reinforcements mid-fight don't reset the round
already in progress. Separately, `EncounterModule.tick` now auto-resolves
any encounter that's sat unactivated/unresolved for over
`ENCOUNTER_AUTO_RESOLVE_MS` (one real-world minute, deliberately wall-clock
rather than game time — see `Specification/battle-tracker.md`'s "Encounters
activate into battles" section for why). Covered by
`test/encounterBattleActivation.test.js`. Encounter *types* beyond plain
monster-to-battle (e.g. a treasure-find encounter) and a per-encounter
configurable timeout were both explicitly deferred to
`todos/2026-08-17-encounter-types.md`, per the user's own framing during
scoping.
