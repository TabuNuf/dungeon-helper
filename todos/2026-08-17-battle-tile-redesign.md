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

**Added 2026-08-18:** the GM panel side of this got more urgent since
`todos/done-2026-08-17-environmental-combat-conditions.md` shipped —
roster + combatants + start/stop/turn controls + the new 9-item conditions
checklist, all stacked in one narrow single-column panel
(`#battle-panel`), has made the GM's battle tile too long/scrolly. Per the
user, this needs reorganizing and widening (e.g. spanning wider than the
GM grid's usual single-column width, splitting into columns/sections)
rather than just continuing to grow downward. Whether this happens as
part of the fuller redesign above or as a narrower layout-only pass first
is an open call for whoever picks this up.
