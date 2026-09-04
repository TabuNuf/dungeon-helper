# Party roster: full character sheets, reusable across battle/treasure/food

Right now `BattleModule`'s roster (`modules/battleModule.js`, GM UI in
`public/gm/modules/battle.js`) only stores PC **name** — added once via the
GM panel, auto-marked present, used to seed battle combatants with a rolled
or manually-set initiative. `Specification/battle-tracker.md` explicitly
scoped this down on purpose: "No per-combatant HP, damage tracking, or
notes — this pass is roster + initiative + turn order only, per the
interview that scoped it."

The user now wants that scope revisited/expanded into a proper party setup
screen in the GM panel:

- Add each PC once with name and initiative dice (already partly there —
  currently just a flat d20 roll in `battle.startBattle`; may need to
  support per-PC dice/bonus).
- A full roster entry per PC beyond just name: equipment and stats, not
  just initiative.
- Reuse that roster elsewhere instead of re-entering names: picking names
  from the roster when handling battle combatants (already happens) and
  when handling treasure/food distribution — see
  [[2026-08-16-treasure-found-screen]], which currently only imagines a
  flat comma-separated item list with no per-PC assignment.
- An overview view: who currently has what (equipment/items), across the
  roster.

**Scope note:** this is a broad, multi-part feature (character sheet data
model, GM UI for editing it, and hooks into at least two other features —
battle and treasure/food). It likely touches `modules/battleModule.js`,
possibly a new module for inventory/equipment, `public/gm/modules/battle.js`,
and whatever treasure-assignment UI comes out of
[[2026-08-16-treasure-found-screen]]. Worth an interview pass when picked
up to decide: is this one `PartyModule`/roster data model that battle and
treasure both read from, or does each feature keep its own bolt-on fields?
What "stats" actually means here (just flavor/reference, or anything the
app computes with)? Does equipment assignment happen through the same
"treasure found" flow, or is it a separate always-available roster screen?

**Fix:** Ran the interview this note called for, which substantially
narrowed the scope. The real driver turned out to be the GM wanting to roll
a PC's stat (Perception, a save, etc.) secretly, behind the screen, plus
not hand-rolling flat initiative for PCs with a real bonus — not equipment
tracking. Equipment, money, and food-per-PC were explicitly ruled out:
players already track their own inventory on paper, and the app's guiding
principle is cutting cognitive load, not duplicating bookkeeping that
already has a home. So `[[2026-08-16-treasure-found-screen]]`'s per-PC
assignment and the "who has what" overview are **not being built** — this
stays out of scope by decision, not by oversight.

What shipped: each roster PC in `modules/battleModule.js` now carries a
`sheet` sub-object (all six 5e ability scores + modifiers, all 18 skills,
all six saves, an initiative bonus, AC, current/max HP), entered manually
by the GM through a "Sheet" accordion on that PC's roster row in the GM
panel (`public/gm/modules/battle.js` + the new
`public/shared/rosterSheetForm.js`, saved as a whole via
`battle.updateRosterSheet`). Every number is the GM's own final printed
bonus, never proficiency/level-derived math. `startBattle`/
`rerollInitiative` now roll `d20 + sheet.initiativeBonus` for roster-sourced
combatants (monsters unaffected, still a flat d20). Stayed inside
`BattleModule` rather than a new `PartyModule` — the only real consumer
today is initiative, and a future cross-module reader would just read
`ctx.getModule('battle').roster`, the same one-directional pattern
`EncounterModule` already uses against `RegionModule`. See
`Specification/battle-tracker.md` and the "Battle." section of
`ARCHITECTURE.md` for the full shape and reasoning.

Deliberately not built in this pass: the actual "secret roll" UI/message
(rolling a stat behind the screen and having it gate whether an encounter
or treasure is noticed) — the sheet data this pass adds is the
prerequisite, but the roll-and-reveal flow is its own follow-up; see
`todos/2026-08-19-secret-stat-roll.md`.
