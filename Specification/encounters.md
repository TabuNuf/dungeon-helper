# Encounters roll a random type, not just a random monster

Part of the Weather & Time specification — see `README.md` for the index.

**What this is for.** The original encounter roll only ever produced a
monster off the region's wildlife table, and activating it always meant
"start a battle." The GM wanted more variety on the road — NPCs, treasure,
points of interest, hazards, and more — with the type itself part of the
randomness, and just enough content on each one to improvise from rather
than a script to read aloud.

**The type table.** `state/encounterTypes.js` holds thirty encounter types,
plain data the same way `regions.js` is: add or edit an entry, no code
changes needed elsewhere. Every type has an `id`, a `label`, and an
`activation`:

- `'combat'` — exactly one type, `monster-ambush`. It carries no content of
  its own; `EncounterModule` still rolls the actual creature off the current
  region's `wildlife` table, filtered by season and day/night, the same
  lookup it always used before this table existed.
- `'card'` — the other twenty-nine. Each carries a `pools` object of a few
  short word/phrase lists (2-3 categories, e.g. `subject` and `detail` for
  `wandering-npc`); rolling one picks a random entry from each pool and
  joins them into a short line, e.g. "a lone traveler, carrying odd cargo."
  This is deliberately not generated prose — the GM has no AI assist at the
  table and wants to improvise from a handful of keywords, not read a
  paragraph. `hidden-treasure-cache` is a `'card'` type like any other; its
  pools describe a container and its condition (e.g. "a battered wagon,
  locked tight"). Nothing hooks it into `TreasureModule` automatically — see
  `treasure-screen.md`'s "what this deliberately leaves out."

**Rolling.** `EncounterModule._rollEncounter` keeps the existing
threat-gated schedule (`nextRollAtGameTime`, re-rolled on every
`clock-timeJumped` past that point, chance per `threatLevel`) — nothing
about *when* a roll happens changed. What changed is what a successful roll
produces: it picks one random entry from `ENCOUNTER_TYPES`, then either
rolls a wildlife label (`'combat'`) or generates a keyword line from that
type's pools (`'card'`). A `'combat'` roll that lands on a region/season/
time-of-day combination with no matching wildlife is still a no-op, same as
before — "an empty road" is a valid outcome. A `'card'` roll can't come up
empty; its pools are always non-empty static data.

**Only one rolled encounter is ever live at a time.** There used to be a
real-time auto-resolve timeout (`ENCOUNTER_AUTO_RESOLVE_MS`, one minute) that
cleared out anything the GM hadn't reacted to. That's gone. Instead, a
rolled encounter (`source: 'roll'`) just sits there — revealed or not,
activated or not — until either the GM resolves it manually, or the *next*
successful roll comes due and replaces it outright
(`_pushRolledEncounter` drops any existing `source: 'roll'` entry before
pushing the new one). The GM's own framing: "I can dismiss the encounter if
I don't want to use it, or I can just leave it, and then when the next
encounter arrives, I can pick that instead." A manually GM-typed encounter
(`addEncounter`, `source: 'manual'`) is a separate, older feature this
doesn't touch — it behaves exactly as it always did (a plain label,
`activation: 'combat'`, no pools, coexists with whatever's currently
rolled) since nothing about the type table changes what that button is for.

**Activating.** `encounter.activateEncounter` branches on `activation`:

- `'combat'` entries (the rolled `monster-ambush` type, or any manually
  added encounter) behave exactly as before this feature existed: removed
  from `activeEncounters` and `'encounter-activated'` emitted with the
  label, for `BattleModule._activateFromEncounter` to react to (see
  `battle-tracker.md`) — no changes needed there, the event shape didn't
  change.
- `'card'` entries instead just flip `revealed: true` and stay in the list.
  The GM panel shows only the type's `label` before that (e.g. "Wandering
  NPC"), and `label`: `content` together once revealed (e.g. "Wandering
  NPC: a lone traveler, carrying odd cargo"). `encounter.resolveEncounter`
  is what clears it out once the GM is done improvising with it — same
  message as always, works on any entry regardless of type or reveal state.

**What this deliberately leaves out.**
- No difficulty scaling by party size or level. Raised in the same
  conversation that scoped this, but the GM doesn't track party size/level
  anywhere yet and explicitly deferred that tracking — see
  `todos/2026-08-18-track-party-size-and-level.md`. Every type rolls with
  equal likelihood regardless of how tough the party is.
- No automatic hook from `hidden-treasure-cache` into `TreasureModule` —
  the GM reads the container-flavor card and opens the existing Treasure
  panel by hand if they want to actually run it. An auto-generated loot
  list is its own deferred idea, `todos/2026-08-17-treasure-generator.md`.
- No weighting between types — all thirty roll with equal probability. Easy
  to add a `weight` field to `ENCOUNTER_TYPES` later (same shape as the
  wildlife table's `weight`) if some types turn out to come up too often or
  too rarely in play.
