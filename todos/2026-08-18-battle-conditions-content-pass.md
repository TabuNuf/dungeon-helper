# Interview: expand the battle conditions checklist and rewrite it as short statements

Follow-up to `todos/done-2026-08-17-environmental-combat-conditions.md`,
which shipped a fixed 9-item checklist (darkness, dim light, difficult
terrain, cover x3, underwater, falling, prone) pulled from a first-pass
PHB skim, with full PHB-style explanatory rule text (`CONDITION_DEFS` in
`modules/battleModule.js`) shown both as a GM-panel tooltip and, in full,
on the player display's `#battle-conditions` readout.

Two things bundled into this one task:

- **Wording.** The current text explains the rule ("Lightly obscured --
  disadvantage on Wisdom (Perception) checks that rely on sight.'"). The
  user wants it to read as a short, stated effect instead — not an
  explanation. Their example: for "Dim light," something like
  "Disadvantage for those without darkvision," not the full PHB sentence.
  This should apply everywhere the text is shown (GM tooltip and player
  display), and to whatever the final condition list ends up being, not
  just the current 9.
- **Content.** Run an interview on what the *complete* list of conditions
  should be — the current 9 was never a scoped decision, just what came
  out of listing the PHB's environmental/combat rules. Related to (but
  distinct from) `todos/2026-08-18-custom-environmental-conditions.md`'s
  ask for a GM-added custom-condition field — worth checking during the
  interview whether a richer built-in list reduces or removes the need
  for that, or whether both are still wanted.

Needs the interview skill given how open this is (which conditions belong
on the fixed list, how granular/short the wording should get without
losing what it means, whether every condition needs a display-side echo
or just some) — see CLAUDE.md's guidance on interviewing before big/
ambiguous work.
