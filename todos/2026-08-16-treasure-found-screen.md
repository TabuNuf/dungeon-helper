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
