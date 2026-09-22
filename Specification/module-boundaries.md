# Module boundaries — what "removable" actually has to mean

## Why this file exists

`ARCHITECTURE.md` states the bar for a clean module boundary in one
sentence: *"If deleting a module ever requires editing another module, the
boundary has leaked and the fix belongs in the boundary, not in the
caller."*

Measured against exactly that sentence, the code passes. No module
`require`s another module's file; every cross-module read goes through
world state or the document store, and every cross-module reaction goes
through the event bus. Deleting `TreasureModule` requires editing no other
module.

The problem is that the sentence doesn't cover everything a module owns.
A module is not just its class on the server — it is also its GM tile, its
display piece, its `<script>` tag, and its CSS. Its registration lines
live in files shared with every other module, and the shells
(`server.js`, `gm.js`, `display.js`, `pages.js`) sit outside the test
entirely. That is
where the boundary actually leaks today, and it is invisible to the rule
as written.

This file replaces that one sentence with a test that covers the whole
surface, names the three tiers modules actually fall into, and records the
four known leaks so they can be fixed rather than rediscovered.

## The boundary test

Deleting a module must require editing **no other module, no shell, and no
shared stylesheet**. The only permitted edits are:

1. Deleting the module's own files (`modules/<x>/` or `modules/<x>Module.js`,
   `public/gm/modules/<x>.js`, `public/display/modules/<x>.js`, their CSS,
   their tests, and — if it registered a document kind — its seed directory
   under `content/`).
2. Deleting its one registration line in `server.js`.
3. Deleting its one `<script>` tag — and, if it has any styles of its own,
   the one `<link rel="stylesheet">` tag directly above it — in
   `public/gm/index.html` and/or `public/display/index.html`.
4. Deleting its own spec file and its `Specification/README.md` index line.

Anything else — a guard to add, a shell line to fix, an orphaned CSS block
to hunt down, another module's render function to patch — is a leak, and
belongs on the list below rather than in the change that removes the
module.

Adding a module is the same list forwards, plus the `Specification/`
update the root `CLAUDE.md` requires.

## The three tiers

Modules are not equally removable, and pretending otherwise is what lets
leaks accumulate. Every module sits in exactly one tier, and the tier is
decided by *who reads it*, not by what it does.

**Core — a shell reads it by name.** *Empty, and meant to stay that way.*

It used to hold `time`, `season` and `moon`, because
`public/display/display.js` built the per-frame `info` object from
`state.world.environment.time.gameTime`,
`state.world.environment.season.daylightWindow` and
`state.world.environment.moon.window` directly, so removing any of the
three took the display shell down with it. The optimization behind that was
right — `describeGameTime()` should run once per frame rather than once per
module — but the shell was the wrong place for it. It now lives in
`TimeInfoUI` (`public/display/modules/timeInfo.js`), a display module that
draws nothing, registers first, and publishes `info` on `window.WT.timeInfo`
for the rest of the frame. The shell forwards whatever is there and reads no
state slice of its own; `public/gm/gm.js` never read one at all.

The tier stays named because it is still the coupling to check a change
against. Anything that lands here is a module a shell cannot start without,
and the fix is always the same one applied above: move the computation
behind a module and let the shell forward its result.

**Hub — other modules read it.** `region`, `weather`, `time`, `season`,
`moon`. Four modules depend on the region, each by reading
`environment.region.regionId` and then pulling the record out of
`ctx.documents`; several display modules read
`state.world.environment.weather`. `time`, `season` and `moon` arrived here
from core: `TimeInfoUI` reads all three, and on the server `modules/moon`
and `modules/season` both recompute from `environment.time.gameTime`.
Removing any of them is now a module-level breakage rather than a dead
shell — tear out `TimeInfoUI` and every display module gets a null `info`
and skips its frame.

Note what "hub" means now. Nothing reads the *module* — it reads paths and
documents the module happens to own. Removing `modules/region` would still
break four modules, so the tier is real, but the breakage would be a startup
crash naming every reader rather than four silent `undefined`s.

`characters` left this tier entirely when it became a document kind. The
roster is `ctx.documents.list('character')`: reachable by anyone, belonging
to no module. A document kind is the cleanest way out of the hub tier,
because the data stops belonging to a module at all. A hub module is removable only by also removing everything
that reads it, which in practice means it isn't. Hub modules must never
read anything but core, or the dependency graph stops being a graph.

**Leaf — nothing reads it.** `food`, `encounter`, `characters`, `battle`,
`treasure`, `sound`, `theme`. These are pure consumers: they read core and
hub state, listen for events, and emit their own, but no other module and
no shell reads them. This tier is where the architecture's promise is
actually kept, and **every new module should land here.** A new module that
would need to be read by an existing one is a design smell — invert it into
an event the new module listens for instead.

`ARCHITECTURE.md`'s class diagram already shows this shape; this file just
names it so a change can be checked against it.

## Declared reads replaced the guard convention

There used to be a convention here: `ctx.getModule(id)` returned `undefined`
for an unregistered module, so every call site had to treat that as normal
and degrade. That convention is gone, along with `ctx.getModule` itself.

**A module declares and crashes.** It calls `ctx.world.reads(...)` in
`init()` and `ctx.world.get(path)` afterwards. A path nobody owns is a
startup error from `engine.verifyDeclarations()`, naming both the path and
the module reading it. There is no degrading, and that is the point: the
whole reason to declare reads is to turn a silent `undefined` into a crash on
launch.

The cost is real and worth stating. A module that declares a read cannot be
tested without the module that owns it. `modules/battle` reads season and
weather to guess a fight's opening conditions, so `test/battleModule.test.js`
registers six modules where it used to register two. The old harness was not
testing battle in isolation — it was testing it against a guard convention
that hid the dependency and answered on its behalf. Making the dependency
declared made the test honest, and longer.

**The client side keeps a degrading rule**, because a client module cannot
declare anything: guard before touching a slice you don't own, the same way
`state.documents.character && …` would. The per-frame `info` object is the
same rule one level up: `SkyUI`, `CelestialUI` and `NightTintUI` open
`renderDisplay` with `if (!info) return;` and `TimeDateOverlayUI` guards just
its clock and date lines, so an absent `TimeInfoUI` costs those modules a
frame instead of throwing.

This is not defensive programming for its own sake. It is the mechanism that
makes the tier list above true: a leaf module stays a leaf only as long as
every read of something it doesn't own is declared.

## A module owns its CSS

A module's styles live in `modules/<x>.css` next to its script, loaded by a
`<link rel="stylesheet">` sitting directly above that `<script>` in the
shell's HTML. There is no build step, so that one tag is the whole
mechanism. Keep the `<link>` order identical to the `<script>` order: on
the display side script order already decides DOM stacking, and link order
now decides which rule wins a same-specificity tie.

Why not one shared stylesheet: it is the one part of a module that nothing
forces you to delete along with it, so it silently accumulates rules for
modules that no longer exist.

Shell-owned chrome stays in the shared stylesheet, because the shell owns
it — on the display side `#scene` and `#vignette` (both created by
`display.js`), on the GM side the page frame and the sidebar and tile-edit
rules `pages.js` creates.

So does the vocabulary a tile is *built from*, as opposed to the rules that
make it that tile: `.panel`, `.row`, `.row-label`, `button`, the input and
`details` element styling, `.badge`, `.toggle-btn`, `.danger-btn`,
`.info-icon`, `.section-divider`, `.section-heading`, `.hidden`. These are
shared by three or more tiles and by `todos.html` and
`region-editor.html`, which load `public/gm/style.css` and no module
stylesheet at all. Duplicating them per module would be worse than sharing
them. A single-variant rule is not shared vocabulary, though — `.badge`
stays in the shell while `.badge.forecast` lives in `modules/weather.css`
and `.badge.online` / `.badge.offline` in `modules/connection.css`.

Two consequences worth knowing:

- A module with no styles of its own gets no file and no `<link>`. Six GM
  tiles (region, food, encounter, sound, theme, treasure) are built
  entirely from the shared vocabulary.
- `public/shared/regionForm.js` and `public/shared/characterSheetForm.js`
  are shared components, not modules, so their styles sit next to *them*
  (`public/shared/<name>.css`) and are linked by every page that loads the
  script. `public/shared/wind.js` is shared the same way but draws
  nothing — it is one scale (`windPct` to m/s and a Beaufort name) that two
  modules on two different pages must agree on, so it has no stylesheet.
  `public/shared/themes.js` is the same shape of thing again: the theme
  catalogue, read by the GM panel's Theme tile, the region editor's
  Visuals dropdown and `LandscapeUI`'s pack lookup. Before it existed the
  first of those carried a hard-coded list missing a shipped theme, the
  second asked for the id as free text, and the third decided on its own
  which ids it had artwork for — three answers to one question.
  `public/shared/sceneDepth.js` is the same shape of thing for the display
  alone: the scene's vanishing line, its depth curve and the slice of the
  stacking order that the sky and the landscape share. `WeatherFxUI`,
  `LandscapeUI` and `DevOverlayUI` all build off it, and the moment two of
  them held their own copy of the vanishing line the mountains would stand
  on a horizon the clouds weren't converging to, with nothing on screen
  pointing at the cause. `regionForm.css` is loaded by both `gm/index.html` and
  `gm/region-editor.html`; page-specific markup stays with the page, which
  is why the region editor's own `<fieldset>` layout is in
  `gm/region-editor.css`.

The mechanical check that this still holds: every class and id a module
stylesheet selects on should be produced by that module's own script and
by nothing else, with the shared vocabulary above as the only exception.

## Known leaks

Recorded here so the tier list above is honest about what is currently
true versus what is intended. Each has an entry in `todos/open/`.

1. ~~**`display.js` hardcodes three module ids.**~~ **Fixed.** The
   per-frame `info` computation moved out of the shell into `TimeInfoUI`
   (`public/display/modules/timeInfo.js`), which owns both the game-time
   interpolation and the `describeGameTime()` call and publishes the result
   on `window.WT.timeInfo`. `display.js` now reads no state slice and knows
   no module id, which is what emptied the core tier above.
   (`todos/archive/done-2026-09-05-display-shell-hardcodes-module-ids.md`)

2. ~~**`region` is read unguarded by four modules.**~~ **Resolved**, not
   fixed: `ctx.getModule()` no longer exists, so there is nothing left to
   guard. All four declare `environment.region.regionId` as a read, which
   makes a missing region a startup crash naming every reader instead of a
   runtime `undefined`. The same goes for the `season` reads in those files.
   (`todos/open/2026-09-05-guard-cross-module-state-reads.json` is superseded.)

3. **Client modules read other modules' state slices unguarded.**
   `public/gm/modules/battle.js` and `public/gm/modules/weather.js` reach
   into `state.documents.character` and `state.documents.region` with no
   guard. The server tolerates an unregistered module; the GM panel does
   not. Moving these onto the document store renamed the reads without
   guarding them.
   (`todos/open/2026-09-05-guard-cross-module-state-reads.json`)

4. ~~**CSS has no module boundary.**~~ **Fixed.** The two ~650-line
   stylesheets were split into one file per module, loaded by a `<link>`
   next to that module's `<script>`; what remains in
   `public/gm/style.css` and `public/display/style.css` is shell chrome
   and the shared vocabulary described above. Two rules that matched
   nothing (`.custom-tag`, `.region-form-fieldset--season`) were deleted
   rather than moved — exactly the silent accumulation the split exists
   to prevent.
   (`todos/archive/done-2026-09-05-per-module-css-files.md`)

## Two things that are not leaks

Worth writing down so they don't get "fixed" later.

`GameEngine` used to keep a direct `this.clock` reference, special-casing
the `time` module so `ctx.gameTime` had something to read. That is gone:
`ctx.gameTime` now resolves `environment.time.gameTime` out of world state
like any other path, and the engine knows no module id by name at all. The
coupling did not disappear — something still has to own that path — but it
is now the same kind of coupling as everything else rather than a special
case in the engine.

Event names being plain strings with no central registry means a typo
silently no-ops, since `EventBus.emit` returns early when nothing is
listening. That is a real cost, but a registry would mean every module
importing a shared constants file, which is exactly the direct dependency
the bus exists to avoid. The tests are the right place to catch this, not
the type system.

Note that world-state paths are *not* in the same position, even though they
are also plain strings: `reads()` plus `verifyDeclarations()` gives them the
check the event bus lacks. If event typos ever become a real problem, that
is the pattern to copy.

`clock-timeJumped` firing on every tick, not only on a jump, is a misleading
name rather than a leak. `modules/time` emits it from `tick()` as well as
from a jump, so it is the per-tick heartbeat — which is why six modules have
an empty `tick()` and do all their work in that handler. Worth knowing
before assuming `ctx.schedule` can replace it: the scheduler handles
deadlines, not "recompute myself whenever the clock moves."

## What is not a module

`todos/`, `tools/todosApi.js` and `public/gm/todos.html` / `todos.js` /
`todos.css` are the backlog editor. They are a local dev tool that happens
to be served by the same Express app, mounted directly via
`mountTodosApi(app)` in `server.js`. They do not register with the engine,
do not implement `GameModule` or `UIModule`, do not appear in
`serialize()`, and never touch the WebSocket.

They are therefore out of scope for anything architectural. Don't read
them for context when changing the app, don't treat `todosApi.js` as an
example of how anything in the app works, and don't let a refactor of the
module system reach into them. The only reason to open those files is to
change the backlog editor itself.

The same goes the other way: a change to the module system, the wire
format or the engine can never require a change to the backlog editor. If
it appears to, something has been wired together that shouldn't be.
