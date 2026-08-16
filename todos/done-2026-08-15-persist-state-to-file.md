# Save state to a file, reload it on server start

Right now everything (clock, weather, season, region, food, encounters,
sound, theme) lives only in memory. Stopping and restarting `node server.js`
loses all of it and every module comes back at its hardcoded default. This
overlaps with item 6 in `DEPLOYMENT-TODO.md` ("Decide what happens to state
on restart") but is worth having as its own local-use item too, since it
matters even without ever going online.

What's already there to build on: `GameEngine.serialize()` in
`engine/gameEngine.js` already walks every registered module and calls its
`serialize()`, producing one JSON-shaped snapshot keyed by module id (this
is the same object sent to clients over the WebSocket). There's no matching
"load a snapshot back in" path yet, no module has a `deserialize`/`restore`
method, and nothing currently writes that snapshot to disk on an interval
or on shutdown, or reads it back on startup before `server.listen()`.

Open question before building this: the file format. Requested as an "MD
file," but the state itself is structured data (nested objects, numbers,
enums per module), which markdown isn't a natural fit for round-tripping.
Plain JSON would be simpler and less error-prone to parse back in; a `.md`
file could still work as a human-readable save-file wrapper (e.g. state as
a fenced JSON code block inside a `.md` file) if the requirement is
specifically the `.md` extension rather than markdown formatting. Worth
confirming which is wanted before starting. **Answered: plain JSON.**

**Fix:** New `engine/persistence.js` (`loadSnapshot`/`saveSnapshot`) reads
and writes `save-state.json` (gitignored, project root) using the exact
shape `GameEngine.serialize()` already produces — no separate save format.
`GameEngine` gained `loadSnapshot(snapshot)` plus a restore step inside
`registerModule()`: each module's saved slice is applied via a new
optional `deserialize(data)` method immediately after that module's own
`init(ctx)`, so a later module's `init()` sees earlier modules' *restored*
values (this is why `SeasonModule`, purely derived from `ClockModule`'s
`gameTime`, needs no `deserialize` of its own — it recomputes correctly as
long as the clock restored first, which the existing registration order
already guarantees). Every stateful module implements it: `ClockModule`,
`RegionModule`, `WeatherModule`, `FoodModule`, `EncounterModule` (also
recomputes its local id counter so a post-restart encounter can't reuse a
restored id), `SoundModule` (persists the GM's manual ambient override,
but not the one-shot queue — a queued sting is a moment-in-time
notification, not state), and `GraphicsThemeModule`. `server.js` loads the
snapshot before registering modules, then saves on a 30-second interval
and on `SIGINT`/`SIGTERM` (a graceful `Ctrl+C` stop) — an ungraceful crash
can still lose up to 30 seconds. See `Specification/ARCHITECTURE.md`'s new
"Persisting state across restarts" section for the full design, and
`test/gameEngine.test.js` / `test/persistence.test.js` for coverage.
