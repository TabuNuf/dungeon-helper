# Display shell hardcodes three module ids

`public/display/display.js` is supposed to be feature-agnostic — the file
comment says it "owns only what genuinely can't belong to one visual
piece." It doesn't. It reads three specific modules' state slices by name:

- `display.js:66` — `baseGameTime = msg.data.time.gameTime`
- `display.js:81`, `:83` — `latestState.time.running`, `.speedMultiplier`
- `display.js:93-94` — `window.WT.describeGameTime(gameTime, latestState.season.daylightWindow, latestState.time, latestState.moon.window)`

`public/gm/modules/clock.js:116` does the same thing one layer down
(`state.time.gameTime`, `state.season.daylightWindow`), but that's a
module reading hub state, which is allowed. The shell doing it is not.

**Root cause.** `describeGameTime()` is deliberately computed once per
frame in the shell rather than thirteen times in thirteen display
modules, and it needs inputs from three different modules to do it. The
optimization is correct; the place it lives is not. This is what creates
the "core" tier in `Specification/module-boundaries.md` — `time`,
`season` and `moon` cannot be removed without taking the display shell
down with them, and unregistering any of the three throws a TypeError on
the first frame rather than degrading.

**Fix.** Two options, pick one:

1. *Guard in place (cheap).* Have the shell build `info` only when all
   three slices are present, and skip the frame otherwise —
   `if (!latestState.time || !latestState.season) { requestAnimationFrame(render); return; }`
   and pass `latestState.moon && latestState.moon.window` (the fourth
   argument is already optional in `format.js`). Modules then need to
   tolerate a null `info`, which most already would. This removes the
   crash but leaves the shell knowing three module ids.

2. *Move it behind a module (correct).* Make the per-frame `info`
   computation the job of a UI module that registers first — e.g. a
   `TimeInfoUI` — which reads the three slices, computes `info` once, and
   publishes it on `window.WT` for the rest of the frame. The shell then
   loops over modules with no knowledge of any module's state shape, and
   `time`/`season`/`moon` drop from core to hub.

Option 2 is what makes the tier list in `module-boundaries.md` true.
Option 1 is worth doing regardless if option 2 gets deferred.

**Also update** `Specification/module-boundaries.md` — the "Known leaks"
entry for this and, if option 2 lands, the core tier description, which
exists only because of this.


---

## Relationship to the engine redesign

`Specification/engine-and-modules.md` (proposal, ~7/10 confidence) does
not remove this leak — under it the shell would read
`state.world.environment.gameTime` instead of `state.time.gameTime`, which
is the same coupling with a different path. Option 2 above (move the
per-frame `info` computation behind a UI module) is the fix in either
world, and it is worth doing independently of whether that design is
accepted. Option 1 (guard in place) is the cheap stopgap.

---

**Fix:** Option 2. The per-frame `info` computation moved out of the display
shell into a new UI module, `TimeInfoUI`
(`public/display/modules/timeInfo.js`) — the one display module that draws
nothing. It owns both halves of what the shell used to do: the game-time
interpolation between server updates (`baseGameTime`/`baseReceivedAt` and the
`running`/`speedMultiplier` check) and the `describeGameTime()` call over the
result. It publishes the result on `window.WT.timeInfo`, guarding
`environment.time` and `environment.season.daylightWindow` and treating
`environment.moon` as optional, which `describeGameTime`'s fourth argument
already was.

`public/display/display.js` now reads no module's state slice and names no
module id. Its render loop is
`modules.forEach((mod) => mod.renderDisplay(latestState, window.WT.timeInfo, send))`,
reading `window.WT.timeInfo` fresh per module rather than hoisting it, since
`TimeInfoUI` sets it during its own `renderDisplay` and is registered first
(its `<script>` tag leads `index.html`'s module list, with a comment saying
why — script order was already the registration-order contract).

Capturing the interpolation base needed a message-time hook, not a frame-time
one, or the clock would lag by one frame's worth of real time times the speed
multiplier after every update. The shell grew `onState(state)`, a second
optional module hook alongside the existing `setConnected` and
feature-detected the same way, so it stayed generic: the shell calls it on
whichever modules define it and knows nothing about who does.

Four modules dereferenced `info` and now degrade instead of throwing:
`SkyUI`, `CelestialUI` and `NightTintUI` open `renderDisplay` with
`if (!info) return;`, and `TimeDateOverlayUI` guards only its clock and date
lines so its season/weather row keeps rendering. `BattleDisplayUI`,
`TreasureDisplayUI` and `WeatherFxUI` take `info` in their signature but
never read it, so they needed nothing.

Verified live in a browser: the clock advances (11:04 → 11:07), the sun moves
along its arc (28.5% → 39.0%), night tint and theme apply, and there are no
console errors. Then, with `TimeInfoUI` torn out of the registry at runtime,
all thirteen remaining modules render a frame with `info === null` and zero
errors — the frame that previously threw a `TypeError` immediately — while
`ThemeUI` and the weather row keep working. `npm test`: 213 pass.

Spec updated: `module-boundaries.md`'s core tier is now empty (nothing is
read by a shell by name; `public/gm/gm.js` never read state at all) and
`time`/`season`/`moon` moved to hub, leak 1 is marked fixed, and the client
degrading rule cites the null-`info` guards as its example.
`display-shell.md` gained a section on `TimeInfoUI` and the `onState` hook,
`ARCHITECTURE.md`'s class diagram gained `TimeInfoUI` and a `UIModuleOptional`
interface for the two feature-detected hooks, and `build-plan.md` step 3's
status notes that its own "compute it once in the shell" instruction is what
created the leak and has since been amended.
