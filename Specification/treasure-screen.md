# The treasure reveal is a GM-triggered, GM-cleared player-display screen

Part of the Dungeon Helper specification — see `README.md` for the index.

**What this is for.** Handing out loot after a fight was either interrupted
play (the GM reading a list out loud) or left the players with nothing to
look at. The goal was a big, obvious screen the GM can fire whenever they
want, that the players see instantly and the GM clears whenever they're
done with it — not a timed toast, not something tied to the tracker's own
lifecycle beyond one optional shortcut.

**Shape.** `TreasureModule` holds four fields: `text` (the GM's raw pasted
string, kept as-is so the paste box survives a reload), `items` (parsed
from `text` by a plain comma-split with each piece trimmed and empty
entries dropped — no dedup, no other formatting), `visible` (whether the
player display is currently showing it), and `shareOnBattleEnd` (a GM
toggle — see below). No ticking, no cross-module reads: everything it
needs is entered by the GM directly, the same shape `BattleModule` already
has for the same reason. Messages: `treasure.setItems`,
`treasure.showTreasure`, `treasure.clearTreasure`,
`treasure.setShareOnBattleEnd`.

**Two ways to trigger the reveal.** The GM panel always has a manual "Show
Treasure" button (`treasure.showTreasure`, sets `visible = true`; a no-op
if `items` is empty) — usable any time, independent of battle state, e.g.
handing out loot found outside combat. Separately, a "Share treasure when
battle ends" checkbox (`treasure.setShareOnBattleEnd`) lets the GM
pre-load the list before or during a fight and have it reveal itself
automatically: `TreasureModule` listens for `BattleModule`'s
`battle-stopped` event (see `battle-tracker.md`'s "Stopping a battle")
and sets `visible = true` itself if `shareOnBattleEnd` is on and `items`
isn't empty. `BattleModule` never reaches into `TreasureModule` to do
this or vice versa — same one-directional, react-to-the-event pattern
`EncounterModule`/`BattleModule` already use for encounters activating
into battles (`ARCHITECTURE.md`).

**Clearing.** `treasure.clearTreasure` sets `visible = false` and nothing
else — `items`/`text` survive so the GM can reshow the same list, or
overwrite it by pasting something new. There's no auto-dismiss timer; the
screen stays up until the GM explicitly clears it.

**Display side — the one other deliberate exception to "felt, not read."**
`TreasureDisplayUI` is, alongside `BattleDisplayUI`, the second on-purpose
break from this folder's ambient stance (`README.md`): a big panel,
centered on screen rather than tucked in a corner, listing every item as
its own line, visible only while `state.treasure.visible` is true. Unlike
`BattleDisplayUI` it's read-only — no player-facing controls, nothing
sent back to the server.

**What this deliberately leaves out.**
- No treasure generator — parsing is exactly a comma-split of whatever the
  GM typed, nothing rolled or suggested. A follow-up idea, tracked
  separately in the todos backlog.
- No auto-dismiss timer and no auto-trigger beyond the one
  `shareOnBattleEnd` shortcut. `EncounterModule` does now have a
  `hidden-treasure-cache` encounter type (see `encounters.md`), but it's
  still not wired into this module — that type's card just shows the GM a
  container/condition keyword line to improvise from; the GM opens this
  panel and pastes the actual loot list by hand, same as ever.
