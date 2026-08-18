# Environmental advantages/disadvantages display during combat

Surface D&D-style environmental combat rules (e.g. fighting in darkness, by
firelight, in rain, etc.) as a readout somewhere on screen during battle —
e.g. a corner note like "fighting in darkness: disadvantage on attacks
without darkvision" driven by current weather/time-of-day conditions.

Split out from the battle/initiative tracker interview
(`2026-08-16-battle-initiative-tracker.md`) — the user wants this as its own
separate task, not bundled into initiative tracking.

## Scope (decided 2026-08-18)

- Auto-detect from existing weather/time state where it applies: e.g. night
  with no nearby fire → darkness rules; rain + night → wet/slippery ground.
- Lives in the combat tile as a GM-editable field/panel: a list of
  conditions currently in effect, pre-populated with sensible defaults
  derived from weather/time (e.g. "night, no firelight"), which the GM can
  then edit.
- GM can also manually add/toggle conditions that aren't inferable from
  weather/time — e.g. terrain type ("uneven ground", "slippery rocks"),
  proximity to a light source ("near the fire").
- Should read from the existing weather/time module state rather than
  duplicating it.
- First pass: just enumerate the relevant PHB conditions/rules (see chat)
  before designing the auto-detection logic or the GM panel UI.

## UI model (decided 2026-08-18)

Every condition in the list is a checkbox (on/off), always visible in the
GM's combat-tile panel — not just the auto-detectable ones. At the start of
each combat, the app sets its best guess for each checkbox based on current
weather/time state; the GM can then freely check/uncheck any of them
(auto-guess is a starting point, not a lock). Conditions with no signal in
the weather/time state (e.g. underwater combat, cover, prone) default to
unchecked and are purely manual.

Initial checkbox list (from PHB, see chat for rule text):
- Dim light (disadvantage on sight-based Perception)
- Darkness (heavily obscured — effectively blinded without darkvision)
- Difficult terrain
- Half cover / Three-quarters cover / Total cover
- Underwater combat
- Falling (just occurred)
- Prone (target is prone)

**Fix:** Added `BattleModule.conditions`, a fixed nine-item checklist (the
PHB list above, each `{ id, label, rule, checked }`) rendered in the GM's
battle panel under the roster/combatant lists (`public/gm/modules/battle.js`),
with an (i) info-icon per row showing the rule text on hover/focus, reusing
the existing tooltip pattern from the region form. `battle.startBattle`
resets every condition on every battle start and sets a best guess for the
two with any signal in existing state: `darkness` from
`SeasonModule.isDaytime`, `difficultTerrain` from whether the synthesized
weather is one of rain/snow/mixed/storm/blizzard. Everything else (cover,
underwater, falling, prone) always starts unchecked — nothing in this app
models terrain/light sources, so those are the GM's call via the new
`battle.setConditionChecked` message. Checked conditions are also echoed
to the player display (`public/display/modules/battle.js`, `#battle-conditions`,
top-left corner readout) for the duration of `battle.active` — unlike the
turn tracker, this isn't gated on `battle.showPlayerControls`, since an
environmental condition isn't GM-secret information the way turn order is.
Spec updated in `Specification/battle-tracker.md`; tests added in
`test/battleModule.test.js`. Deferred to
`todos/2026-08-18-custom-environmental-conditions.md`: letting the GM add
their own conditions beyond this fixed list.
