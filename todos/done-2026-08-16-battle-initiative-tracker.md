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

**Fix:** Scoped via an interview, then implemented as `BattleModule`
(`modules/battleModule.js`), a GM UI module (`public/gm/modules/battle.js`),
and a player-display module (`public/display/modules/battle.js`) — the
first display module that both reads state and sends messages back
(`display.js` gained a `send` function for this). PCs are added once to a
persistent `roster` and stay there forever; `combatants` is the current
fight's present roster members plus per-battle monsters. `startBattle`
rolls initiative only for whoever doesn't already have a value; turn order
is highest-initiative-first, with `hasSecondAction` combatants getting an
extra pass appended after the main round (mirrored onto the roster entry
so a PC's "acts twice" trait persists across battles without re-flagging).
`advanceTurn` is one message sent by either the GM's Next Turn button or
the player display's optional Done button (gated behind a GM-toggled
`showPlayerControls` flag, off by default) — the one deliberate exception
to this app's "ambient, not read" display philosophy. `stopBattle` drops
monsters and resets initiative but keeps the roster. Full shape and
reasoning in `Specification/battle-tracker.md`.

Two pieces were explicitly scoped out during the interview and split into
their own backlog items instead of being bundled in:
environmental combat-condition penalties
(`todos/2026-08-17-environmental-combat-conditions.md`) and the
already-existing post-battle reward flow
(`todos/2026-08-16-treasure-found-screen.md`, confirmed as the intended
next step after `stopBattle`, not redesigned here). A vague "remember
which battles happened" idea mentioned once during scoping was left as a
one-line deferred note in the spec rather than actioned, since it was never
a concrete request.
