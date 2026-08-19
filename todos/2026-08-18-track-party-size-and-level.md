# Track party size and level, for scaling random encounter difficulty

Raised while scoping `done-2026-08-17-encounter-types.md`'s random
encounter generator: the GM wants encounter difficulty to scale off two
numbers, party size and average/party level, but neither is tracked
anywhere in the app today. Explicitly called out as a *future* task — the
GM said tracking itself isn't a priority right now, so the encounter-types
pass that shipped does **not** do any difficulty scaling at all (no manual
inputs, no derived values); it's all keyword flavor, not filtered by
level or size. This task covers building that scaling once it's picked up.

Likely overlaps with `[[2026-08-17-party-roster-character-sheets]]`, which
already covers a fuller party data model (name, equipment, stats) reused
across battle/treasure/food. Worth deciding, when this is picked up,
whether party size/level is just an early slice of that roster work or a
separate lightweight field pair — the roster task's own scope note flags it
needs an interview pass anyway.
