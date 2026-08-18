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
