# The battle/initiative tracker takes bookkeeping off the table, not combat itself

Part of the Dungeon Helper specification — see `README.md` for the index.

**What this is for.** Rolling and calling out initiative, then keeping tally
of whose turn it is, was disrupting play more than it should — dice rolls
and turn-order bookkeeping getting in the way of the actual game rather than
serving it. The goal was a GM who can click Start Battle and have a sorted,
correctly-ordered initiative list appear, with the numbers themselves — did
that attack land — staying the GM's own job, not the tracker's.

**Combatants, and where characters come from.** `combatants` is the
current battle's actual participant list: every present character (owned
by `CharacterModule`, not this module — see `characters.md`) plus whatever
monsters got added for this particular fight. `BattleModule` reads a
character's name and stats out of the document store (`ctx.documents`,
per `ARCHITECTURE.md`) rather than owning any character data itself —
character sheets used to live here, but an interview scoping that work
concluded they don't conceptually belong under Battle, so they moved to
their own tile. `battle.setCharacterPresent` benches or restores a
character without touching the character record itself, for the player
who isn't at the table tonight; a newly-created character is auto-present
(`BattleModule` reacts to `CharacterModule`'s `character-added` event), and
a deleted one is auto-dropped from combat (`character-removed`) — same
one-directional emit/listen pattern used everywhere else in this app.
Monsters only ever live in `combatants` — there's no persistent monster
roster, since `stopBattle` clears them out and the next fight's opposition
is rarely the same anyway.

**`hasSecondAction` is the one PC trait `BattleModule` still owns itself.**
Since character sheets are authored documents this module does not own, it does not write onto a
character record even for a trait as battle-specific as "acts twice a
round" — so it keeps its own small map, `secondActionByCharacterId`, keyed
by the same characterId `combatants` already treats as an opaque foreign
key. This is what lets the flag survive `stopBattle`/`startBattle` without
re-flagging every fight, exactly like the old roster-mirrored version did,
just without needing write access to another module's state.

**Starting a battle.** `battle.startBattle` rolls a d20 for any combatant
that doesn't already have an initiative value — manually entered ahead of
time, or left over from before — and leaves everyone else's number alone.
That's deliberate: a GM who prefers to have players call out their own
rolls can enter them ahead of time and Start Battle won't overwrite them,
while anyone else's is filled in automatically. `battle.rerollInitiative`
re-rolls one combatant (with an `id`) or everyone (without one), any time,
active battle or not. A combatant sourced from a character rolls
`d20 + that character's sheet.initiativeBonus` (default 0 if unset);
monsters, having no character link, always roll a flat d20, unaffected by
this. See `characters.md` for what a character's sheet actually holds.

**Turn order and second actions.** The order is every combatant sorted by
initiative, highest first — standard D&D. A combatant flagged
`hasSecondAction` (a fast/hasted character who acts twice a round) gets an
extra pass appended after the main order, in the same initiative-sorted
position among the other second-actors, rather than interleaved into the
main pass. `hasSecondAction` set via `battle.setSecondAction` is mirrored
into `secondActionByCharacterId` when the combatant came from a character,
so a PC's "always acts twice" trait doesn't need re-flagging every fight
the way a monster's would.

Internally, whose turn it is is tracked as a numeric position in a queue
recomputed fresh on every `advanceTurn` call, not by re-finding the current
combatant's id in that queue — a combatant with a second action appears
twice, and finding "the" position of their id would always land on their
first appearance, silently skipping the second-action pass every time.
Advancing past the end of the queue increments `round` and wraps to the
top.

**Stopping a battle.** `battle.stopBattle` drops every monster and resets
initiative and second-action flags back to whatever
`secondActionByCharacterId` stored (so PCs go into their next prep phase
clean), but which characters are present survives untouched. It's a plain
reset, not an archive — nothing about who fought whom is kept once the
tracker closes.
`stopBattle` also emits `battle-stopped`, which is how `TreasureModule`
optionally times its reveal to this exact moment rather than needing a
manual click — see `treasure-screen.md`. Same one-directional pattern as
`BattleModule` reacting to `EncounterModule`'s events below: `TreasureModule`
listens outward, `BattleModule` doesn't know it exists.

**Both sides can advance the turn — deliberately, and it's optional.**
`battle.advanceTurn` is the same message whether it comes from the GM
panel's Next Turn button or the player display's Done button — there's no
special-casing of who's allowed to send it. The player-facing button only
appears when `battle.showPlayerControls` is on (a GM toggle, off by
default) *and* a battle is active; a GM running a table where players
calling "next" out loud is more natural than a screen tap can leave it off
entirely.

**Two deliberate exceptions to "ambient, not read."** Every other GM-only
concern in this app (`EncounterModule`, `FoodModule`) simply has no display
counterpart — see `README.md`'s "felt, not read" stance. The battle
tracker breaks that rule on purpose, in two separate pieces:

- The turn tracker (`#battle-turn`) is opt-in per battle
  (`battle.showPlayerControls`, off by default) and shows nothing but
  whose turn it is and a Done button (no initiative numbers, no full
  order, no HP), disappearing the instant the battle ends or the GM turns
  it off.
- The conditions readout (`#battle-conditions`, see below) shows whichever
  entries in `battle.conditions` are checked, for the duration of
  `battle.active` — *not* gated on `showPlayerControls`. Unlike turn
  order, an environmental condition ("it's dark," "the ground is wet")
  isn't information the GM is choosing whether to reveal — the players'
  characters would simply perceive it — so there's no separate opt-in for
  it. It renders nothing at all when no condition is checked.

Both are the same category of deliberate exception
`todos/2026-08-16-treasure-found-screen.md`'s reward screen also is — a
moment the display is allowed to ask for attention (or, for the
conditions readout, a quiet corner note) because doing otherwise would be
worse for the actual game.

**Encounters activate into battles, and expire if ignored.** The
`EncounterModule.activeEncounters` hook this file originally deferred as a
maybe-convenience got asked for directly, along with a second, related
problem: the encounter list growing without bound during a session was
becoming "a bit of a blocker for working with it." Both are handled by
`EncounterModule` alone reacting outward, never by `BattleModule` reaching
into `EncounterModule` or vice versa — modules never touch each other, the bus is the only
lookup (see `ARCHITECTURE.md`), so each side only ever mutates its own
state.

- **Activate.** The GM panel's Activate button (`encounter.activateEncounter`,
  next to the existing Resolve) removes the encounter from the list exactly
  like resolving it, then emits `encounter-activated` with the encounter's
  label. `BattleModule._activateFromEncounter` is the listener: it calls its
  own `addMonster` with that label, one encounter becoming one combatant —
  "2 wolves" is a single initiative entry, D&D-style, not two rolls — then
  either calls `startBattle` (no fight running yet, so this *is* the GM's
  "start the battle" action) or, if a battle is already active, rolls
  initiative for just the new arrival via `rerollInitiative` instead of
  calling `startBattle` again, which would otherwise reset the round/turn
  already in progress. That second branch is what makes "activate an
  encounter as reinforcements mid-fight" behave like an addition rather than
  a restart.
- **No auto-resolve any more.** A rolled encounter used to clear itself out
  after `ENCOUNTER_AUTO_RESOLVE_MS` (one minute) of real time if the GM
  hadn't reacted to it. That's gone: a rolled encounter now sits live until
  the GM resolves it, or until the next successful roll replaces it. Also,
  "start a battle" is no longer the only thing Activate can do — which
  activation flow runs depends on the encounter's type. See `encounters.md`
  for the full type table and the replace-on-next-roll lifecycle; the
  `'combat'`-type activation path (the branch this file cares about) is
  unchanged from what's described above.

**Environmental conditions checklist.** `battle.conditions` is a fixed list
of D&D 5e PHB combat conditions (darkness, dim light, difficult terrain,
half/three-quarters/total cover, underwater combat, falling, prone), each
`{ id, label, rule, checked }`. `battle.startBattle` (`_guessConditions`)
resets every one of them on every battle start — not just the detectable
ones, so a fight never inherits stale toggles left over from the last one —
then sets its best guess for the two conditions that have any signal in the
current weather/time state: `darkness` from `SeasonModule.isDaytime`, and
`difficultTerrain` from whether `WeatherModule.currentWeather.id` is one of
the wet/snowy synthesized states (rain, snow, mixed, storm, blizzard). The
rest (cover, underwater, falling, prone) always start unchecked — nothing
in this app's state models terrain, positioning, or light sources like a
nearby campfire, so those are the GM's call every time via
`battle.setConditionChecked`. This is deliberately a guess, not a lock: the
GM is expected to correct it (e.g. uncheck darkness because there's a
torch lit), and nothing about it is authoritative.

Every checked condition (label + full rule text) is echoed to the player
display's `#battle-conditions` readout — see the "two deliberate
exceptions" section above for why this one isn't gated on
`showPlayerControls` the way the turn tracker is. See
`todos/2026-08-17-environmental-combat-conditions.md` for the scoping
discussion and `todos/2026-08-18-custom-environmental-conditions.md` for
what's still deferred (a way for the GM to add their own custom conditions
beyond this fixed list).

**What this deliberately leaves out.**
- No per-combatant damage tracking or notes during a fight — HP lives on
  a character's sheet as GM-entered reference info only (see
  `characters.md`), nothing decrements it automatically.
- No battle history/log of who fought in past battles — mentioned in
  passing during scoping as a "we'll add something" idea, not a concrete
  requirement, so left out rather than guessed at.
- No "secret roll" UI/message (e.g. rolling a PC's Perception behind the
  screen and having it gate whether an encounter or treasure is noticed).
  Character sheet data is the prerequisite for that, but the roll-and-
  reveal flow itself is a separate, not-yet-built follow-up — see
  `todos/2026-08-19-secret-stat-roll.md`.
