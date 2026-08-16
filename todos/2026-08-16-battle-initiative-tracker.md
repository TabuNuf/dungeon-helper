# New feature: battle/initiative tracker with a "Start Battle" flow

New GM-facing feature to run combat. As described by the user:

- A persistent roster of player characters that the GM adds once and which
  then stay in the list permanently (not re-entered per battle).
- The ability to add monsters/opponents, including multiple opponents in
  one battle.
- Each combatant (PC or monster) can have an initiative value.
- A "Start Battle" action in the GM panel that gets everything ready:
  initiative is either taken from values the GM already entered, or rolled
  automatically for whoever doesn't have one yet.
- A "re-roll initiative" action (presumably per-combatant and/or for
  everyone at once).
- Once "Start Battle" is pressed, a **"Battle" time** kicks in — a new time
  concept that starts running once combat begins.

**Existing related code (for context, not a match):**
- `modules/encounterModule.js` / `public/gm/modules/encounter.js` already
  handle *random ambient wildlife encounters* (a threat-level-driven roll
  against the region's wildlife table) — this is a different concept from a
  GM-run initiative tracker and shouldn't be conflated with it, though the
  new feature may want to hook into `EncounterModule`'s existing
  `activeEncounters` list as a source of "monster just appeared, add it to
  the roster" convenience, if that fits.
- `modules/clockModule.js` (`id: 'time'`) owns the existing continuous
  in-game clock (`gameTime`, real-time-to-game-time scaling). "Battle time"
  as described sounds like a distinct, separate clock/mode (e.g. a round
  counter or its own elapsed-time readout) that starts on "Start Battle,"
  not a repurposing of the existing calendar clock — needs to be designed
  as its own thing.
- No existing module or GM screen currently models characters, monsters, or
  initiative at all — this is new state end to end (server module + GM UI
  module), likely following the existing `GameModule`/`UIModule` pattern
  described in `Specification/ARCHITECTURE.md`.

**Open questions to settle before/while designing (don't guess — ask):**
- Is the player-character roster shared across all battles (added once,
  ever), or per-campaign/session?
- What does "Battle time" actually measure/display — elapsed real time
  since battle start, in-game time elapsed, or a round/turn counter? Does
  it show anywhere on the player display, or is it GM-only like
  initiative/HP would be?
- Does "Start Battle" reset/clear monsters from the previous battle while
  keeping the PC roster, or keep everything until manually cleared?
- Turn order display/advancement (whose turn is it now, next/prev turn) —
  in scope for this pass, or a later addition on top of just having
  initiative values sorted?
- Any per-combatant fields beyond name + initiative (HP, notes, etc.), or
  is this pass strictly about roster + initiative + battle start/timer?

This is a substantial new feature (new module, new GM UI, new state shape)
rather than a small fix — per project workflow, this should get a proper
interview/scoping pass before implementation starts, not be built straight
from this description.
