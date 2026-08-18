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
