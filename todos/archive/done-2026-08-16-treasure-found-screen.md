# New feature: "Treasure Found" screen on the player display after battle

Once a battle ends, the player display should show a "treasure found"
screen listing the items/rewards found. The GM triggers this from a small
input on the GM panel: a text box where the GM pastes a comma-separated
list of everything found, and the display then shows those items to the
players.

**Depends on / related to:**
[[2026-08-16-battle-initiative-tracker]] — this is described as something
that happens "once a battle is done," so it likely hooks off whatever
battle-end event that feature introduces (or can just be a manually
triggered GM action independent of battle state, if the battle tracker
isn't built yet / battle end isn't a distinct detectable moment).

**Existing related code (for context):**
- No existing display module shows a triggered one-off "screen"/overlay
  like this — closest precedent for a small always-present player-facing
  overlay is `public/display/modules/forecast.js` (tiny persistent label),
  but this needs to be a GM-triggered, dismissable/timed reveal instead,
  which is a new pattern for the display side.
- No existing GM UI has a free-text/paste input driving player-display
  content either — this is new UI on both the GM panel
  (`public/gm/modules/`) and the player display (`public/display/modules/`).
- Follows the existing `GameModule`/`UIModule` split described in
  `Specification/ARCHITECTURE.md`: likely a small new module pair (server
  module holds the current item list + visibility state, GM UI module has
  the paste box + show/trigger button, display UI module renders the
  overlay).

**Open questions to settle before/while designing:**
- How is the list of items parsed/displayed — plain comma-split into a
  bullet list, or does it need trimming/dedup/formatting?
- Does the screen auto-dismiss after some time, stay until the GM manually
  clears it, or dismiss on the next weather/scene change?
- Is this purely manually triggered by the GM (a "show treasure" button),
  or does it need to auto-appear right when a battle ends (once the battle
  tracker feature exists)?
- Any visual style expectations (matches the ambient/embient-first design
  philosophy in `Specification/README.md`, or is this an intentional
  exception — a moment where the display *should* grab attention)?

**Fix:** Added `TreasureModule` (`modules/treasureModule.js`) plus GM and
display UI counterparts (`public/gm/modules/treasure.js`,
`public/display/modules/treasure.js`). Parsing is a plain comma-split,
trimmed, empty entries dropped. The GM panel has a paste box, a manual
"Show Treasure" button, a "Clear" button, and a "Share treasure when
battle ends" checkbox; the reveal stays up until the GM clears it, no
auto-dismiss timer. `BattleModule.stopBattle` now emits a `battle-stopped`
event that `TreasureModule` reacts to when that checkbox is on. The
display panel is a big centered overlay, the second deliberate exception
(alongside the battle turn tracker) to this app's "felt, not read" stance.
Full shape documented in `Specification/treasure-screen.md`. A treasure
generator (auto-suggesting loot rather than requiring a manual paste) was
raised as a natural follow-up and split out to its own backlog item,
`todos/2026-08-17-treasure-generator.md`.
