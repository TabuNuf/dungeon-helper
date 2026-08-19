# Different types of encounters, each with their own activation flow

Right now every `EncounterModule` entry is just a text label, and
`activateEncounter` always does the same thing: turn it into a battle (see
`Specification/battle-tracker.md`'s "Encounters activate into battles"
section, `modules/encounterModule.js`, `modules/battleModule.js`
`_activateFromEncounter`). Requested as a future extension: an encounter
could instead be a treasure find, or some other non-combat event, and
Activate would trigger a different flow depending on the encounter's type
(a combat encounter starts a battle; a treasure encounter opens something
like the treasure-found screen from
`todos/2026-08-16-treasure-found-screen.md`, if that ships first;
others TBD).

Also flagged in the same conversation: the one-minute real-time
auto-resolve timeout (`ENCOUNTER_AUTO_RESOLVE_MS` in
`modules/encounterModule.js`) is currently a single fixed constant for every
encounter. Letting the GM set a different timeout per encounter (or per
type) would be a nice-to-have here too, once there's more than one type to
hang that setting off of.

Needs its own scoping pass — the user's own framing was "let's add a task
so we can create different types of encounters, and I can make a list,"
i.e. this is intentionally not scoped yet beyond "more than one type should
be possible."

**Fix:** Scoped via an interview, then implemented. `state/encounterTypes.js`
holds thirty encounter types, each with an `activation` of `'combat'` (just
`monster-ambush`, which still rolls off the region's wildlife table exactly
as before) or `'card'` (the other twenty-nine, which generate a short
keyword line from the type's own pools, e.g. "a lone traveler, carrying odd
cargo" — deliberately not scripted prose, just enough to improvise from).
The roll itself now picks a random type in addition to the existing
threat-gated schedule. Activating a `'combat'` entry is unchanged (removed,
`encounter-activated` emitted for `BattleModule`); activating a `'card'`
entry instead reveals it in place (`revealed: true`) so the GM panel shows
the type label plus its keyword line, and `resolveEncounter` clears it out
whenever the GM's done with it.

The one-minute real-time auto-resolve timeout is gone entirely, replaced
with a different lifecycle: a rolled encounter (`source: 'roll'`) stays live
indefinitely until the GM resolves it or the *next* successful roll replaces
it outright. A manually GM-typed encounter (`addEncounter`, `source:
'manual'`) is untouched by that replacement and still behaves exactly as it
always did. No per-encounter configurable timeout was built — the whole
concept of a real-time timeout is gone, not just made configurable.

Explicitly left out, both raised in the same interview: difficulty scaling
by party size/level (party tracking doesn't exist yet — split out to
`todos/2026-08-18-track-party-size-and-level.md`) and any automatic hook
from the treasure-flavored `hidden-treasure-cache` type into `TreasureModule`
(still fully manual — see `todos/2026-08-17-treasure-generator.md`).

Full design writeup in `Specification/encounters.md`; `battle-tracker.md`,
`treasure-screen.md`, `ARCHITECTURE.md`, and `README.md` updated to match.
