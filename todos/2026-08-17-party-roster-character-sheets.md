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
