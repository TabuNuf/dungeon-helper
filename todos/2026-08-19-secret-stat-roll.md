# Secret stat rolls that gate whether an encounter or treasure is noticed

Follow-up to `todos/done-2026-08-17-party-roster-character-sheets.md`, which
added a manually-entered D&D 5e stat block (`sheet`) to each party
character — ability scores, proficiency-based skills/saves, initiative
bonus, AC, HP — specifically so the GM could roll a PC's stat secretly,
behind the screen, without disrupting play. That data now lives in its own
`CharacterModule` (`Specification/characters.md`), read by `BattleModule`
for initiative the same read-only way this task's roll-and-decide logic
would read it. That data now exists; this task is the actual roll-and-
reveal flow that uses it, which was explicitly deferred out of the
character-sheet pass.

From the scoping interview: the GM's mental model is that starting an
encounter (or a hidden bit of treasure lying around) shouldn't immediately
put it in front of the players. Instead, the GM wants the app to roll the
party's relevant stat (Perception, most obviously) secretly, and:

- If nobody notices, the encounter/treasure quietly "slides away" — no
  disruption, nothing shown to the players.
- If someone notices, it surfaces (and could grant advantage/surprise,
  though the GM described this loosely, not as a fully worked mechanic).
- The GM can always manually override and force a reveal regardless of the
  roll, since it's their call ultimately.

Open questions to work through (probably worth another short interview
pass, not a full one, given how much groundwork the previous interview
already covered):

- Which stat(s) roll for which trigger — is Perception the only one that
  matters here, or should this be configurable per encounter/treasure?
- What "notices" means mechanically — roll against what DC, or against
  some abstracted threat/stealth level already tracked elsewhere
  (`EncounterModule.threatLevel`)?
- Whose stat rolls — every present roster PC, just the highest, GM's
  choice of which PC is "on watch"?
- Where this lives architecturally: `EncounterModule` and `TreasureModule`
  would need to read `ctx.getModule('characters').list` (read-only, same
  one-directional pattern already used elsewhere per `ARCHITECTURE.md`) —
  does the roll-and-decide logic belong in each of those modules
  separately, or is there enough shared behavior to factor out?
- What the GM actually sees: just a yes/no "they noticed" note, or the
  roll result itself, before deciding whether to override?
