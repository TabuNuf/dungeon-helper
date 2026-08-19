# Treasure generator: auto-generate loot instead of the GM typing it by hand

Raised while scoping `done-2026-08-16-treasure-found-screen.md`: right now
the GM has to type or paste every item into the treasure paste box by hand
(`modules/treasureModule.js`, `treasure.setItems`). A generator that can
suggest or roll a loot list automatically — by treasure tier, by region,
by whatever table makes sense — would save that manual step.

Not scoped beyond the idea itself yet: no decision on a data source/table
shape (a plain data file the way `regions.js`/`regionsAndWeather` supply
other tables would fit the existing pattern), how "roll me some loot"
would surface in the GM panel (a button next to the paste box that fills
`treasure.setItems` with a generated string, presumably), or whether it
should vary by region/encounter difficulty. Needs its own scoping pass
before implementation.

**2026-08-18 update (encounter types shipped):** `EncounterModule` now has a
`hidden-treasure-cache` encounter type (`done-2026-08-17-encounter-types.md`,
`Specification/encounters.md`) that shows the GM a container/condition
keyword card (e.g. "a battered wagon, locked tight") on activation. It is
*not* wired into this module at all — the GM still opens this panel and
pastes the loot list by hand. Worth deciding, when this is picked up,
whether that card should eventually auto-suggest a matching loot list.

**2026-08-18 update:** the intended axis for generation is enemy/encounter
difficulty specifically — harder fights should generate richer loot — rather
than (or possibly in addition to) region. `BattleModule`'s combatants
already carry initiative and roster/monster data, and `EncounterModule` has
`threatLevel`, either of which could stand in for "how hard was this fight"
if difficulty isn't tracked as its own number anywhere yet. The user is
planning to pull in outside reference material (existing tabletop loot
generation systems/tables) before this gets scoped further, so treat
whatever's here as provisional until that research lands.
