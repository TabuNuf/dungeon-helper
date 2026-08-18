# Redesign the battle tile — GM panel, display, and player side

The battle/initiative tracker UI (GM panel `public/gm/modules/battle.js`,
player display `public/display/modules/battle.js`, styling in
`public/gm/style.css` / `public/display/style.css`) needs a redesign pass.
Per the user: "it has some things that works and some things that doesn't
work" and it needs to be visually/structurally different so that everyone
at the table — GM and players — can easily follow who's next.

Current state for reference:
- GM panel: roster list + combatant list (name, source badge, initiative
  input, 2nd-action checkbox, reroll/remove buttons) + Start/Stop/Next
  Turn buttons and a plain text turn label ("Round N — Name").
- Player display: opt-in (`battle.showPlayerControls`), shows only the
  current combatant's name + a Done button, hidden whenever a battle isn't
  active. Deliberately minimal per `Specification/battle-tracker.md`'s
  "ambient, not read" exception.

**Not yet scoped:** which specific things are currently broken or
confusing, and what the redesign should look like on each surface. Needs a
conversation (interview) before implementation to pin down: what's
actually not working today on each of the three surfaces (GM/display/
player), and what "easy to follow who's next" should look like — e.g. a
visible upcoming-turn-order strip vs. just the current name, bigger/more
prominent turn indicator, etc. May overlap with
[[2026-08-17-party-roster-character-sheets]] if the redesign also surfaces
richer per-combatant info.
