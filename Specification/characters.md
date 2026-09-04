# Characters — the party roster and each PC's stat sheet

Part of the Weather & Time specification — see `README.md` for the index.

**What this is for.** `CharacterModule` owns the party roster independent
of any one feature that reads it. It started life inside `BattleModule` (a
roster added once, used to seed initiative), but a follow-up interview
concluded character data doesn't conceptually belong under Battle — it's
information about the PCs themselves, and Battle is just its first
consumer. `BattleModule` now reads it read-only via `ctx.getModule()` (see
`ARCHITECTURE.md`); `battle-tracker.md` covers that consumer relationship
in detail.

**The roster.** `list` is an array of `{ id, name, sheet }`, added once via
the GM panel's Characters tile and never touched automatically except by
the GM's own edits. Messages: `addCharacter` (blank names are a no-op),
`removeCharacter`, `updateCharacterSheet` (a whole-sheet replace, committed
via a Save button — not a live per-field update, same "local edit buffer"
reasoning the Region panel's settings form uses). Adding or removing a
character emits `character-added`/`character-removed`, letting
`BattleModule` react (auto-present a new PC, drop a deleted one from
combat) without either module reaching into the other's state directly.

**The sheet.** Every character's `sheet` is a manually-entered D&D 5e stat
block: six ability *scores*, a `proficiencyBonus`, a proficiency checkbox
per skill (all 18) and per saving throw (all 6), an initiative bonus,
armor class, and current/max HP.

```js
{
  abilities: { str: { score: 16 }, dex: { score: 14 }, con: { score: 13 },
    int: { score: 10 }, wis: { score: 12 }, cha: { score: 8 } },
  proficiencyBonus: 3,
  skills: { acrobatics: { proficient: false }, /* ...all 18... */ perception: { proficient: true } },
  saves: { str: { proficient: true }, dex: { proficient: false }, /* ...all 6... */ },
  initiativeBonus: 2,
  armorClass: 16,
  hp: { current: 27, max: 27 }
}
```

**Ability modifiers and skill/save bonuses are computed, not stored.**
This reverses the sheet's original design (which deliberately avoided any
derived math, on the theory that re-deriving 5e rules was exactly the
bookkeeping this app exists to remove). Direct user feedback overrode that
default: modifiers and bonuses are computed live, client-side, in
`public/shared/characterSheetForm.js` —
`abilityMod(score) = floor((score-10)/2)`, and a skill or save's displayed
bonus is `abilityMod(governing ability) + (proficient ? proficiencyBonus : 0)`
— and never persisted as a separate field, since a stored copy could only
ever go stale against the score/proficiency it was computed from. The
server-side `_normalizeSheet` sanitizes the raw inputs (score,
proficiencyBonus, the proficiency booleans) but performs no derivation of
its own.

**Initiative bonus, armor class, and HP stay plain manually-entered
numbers.** Unlike skills/saves, these aren't reliably derivable from
anything else the app models — a sheet's real initiative bonus can include
a feat like Alert, HP is rolled/tracked by the player, and AC depends on
worn equipment the app doesn't track — so the GM types them in directly,
same as before.

**Layout note.** The GM panel deliberately puts initiative/AC/HP/
proficiency bonus in an always-visible stat strip at the top of each
character's card, with ability scores and the skill/save checklist tucked
into a collapsed-by-default "Full sheet" accordion below it — the top-line
numbers are what a GM glances at constantly mid-session, while a full
stat block for several characters at once would otherwise make the panel
an unwieldy scroll.

**What this deliberately leaves out.**
- No equipment, money, or food-per-PC — ruled out in the interview that
  originally scoped the character sheet: players already track their own
  inventory on paper, and duplicating that here would add bookkeeping
  rather than cut it. See `todos/done-2026-08-17-party-roster-character-sheets.md`.
- No character level modeling — `proficiencyBonus` is a single GM-entered
  number per character rather than something derived from level, since the
  app doesn't otherwise track level anywhere.
- No "secret roll" UI (e.g. rolling a PC's Perception behind the screen and
  having it gate whether an encounter or treasure is noticed). This
  module's sheet data is the prerequisite for that feature, not the
  feature itself — see `todos/2026-08-19-secret-stat-roll.md`.
- No per-combatant damage tracking — HP here is reference info the GM
  updates by hand, same as `battle-tracker.md`'s stance on the same field.
