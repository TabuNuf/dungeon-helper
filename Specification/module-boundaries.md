# Module boundaries — what "removable" actually has to mean

## Why this file exists

`ARCHITECTURE.md` states the bar for a clean module boundary in one
sentence: *"If deleting a module ever requires editing another module, the
boundary has leaked and the fix belongs in the boundary, not in the
caller."*

Measured against exactly that sentence, the code passes. No module
`require`s another module's file; every cross-module read goes through
`ctx.getModule(id)` and every cross-module reaction goes through the event
bus. Deleting `TreasureModule` requires editing no other module.

The problem is that the sentence doesn't cover everything a module owns.
A module is not just its class on the server — it is also its GM tile, its
display piece, its `<script>` tag, and its CSS. Three of those live in
files shared with every other module, and the shells (`server.js`,
`gm.js`, `display.js`, `pages.js`) sit outside the test entirely. That is
where the boundary actually leaks today, and it is invisible to the rule
as written.

This file replaces that one sentence with a test that covers the whole
surface, names the three tiers modules actually fall into, and records the
four known leaks so they can be fixed rather than rediscovered.

## The boundary test

Deleting a module must require editing **no other module, no shell, and no
shared stylesheet**. The only permitted edits are:

1. Deleting the module's own files (`modules/<x>Module.js`,
   `public/gm/modules/<x>.js`, `public/display/modules/<x>.js`, their CSS,
   their tests).
2. Deleting its one registration line in `server.js`.
3. Deleting its one `<script>` tag in `public/gm/index.html` and/or
   `public/display/index.html`.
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

**Core — a shell reads it by name.** `time`, `season`, `moon`.
`public/display/display.js` builds the per-frame `info` object from
`state.time.gameTime`, `state.season.daylightWindow` and
`state.moon.window` directly, so removing any of the three takes the
display shell down with it. This is a deliberate optimization —
`describeGameTime()` is computed once per frame for all thirteen display
modules rather than thirteen times — but the cost is that these three are
not removable and the shell is not feature-agnostic. If a fourth module
ever ends up in this tier, that is a signal the optimization needs a
different home, not that the tier should grow.

**Hub — other modules read it.** `region`, `weather`. Four modules read
the region through `ctx.getModule('region')`; several display modules read
`state.weather`. A hub module is removable only by also removing everything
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

## Guard convention

`ctx.getModule(id)` returns `undefined` for an unregistered module. Every
call site must therefore treat a missing module as a normal condition and
degrade, not throw:

```js
const seasonModule = ctx.getModule('season');
const season = seasonModule ? seasonModule.season : null;
```

`modules/battleModule.js` already does this correctly and documents why
("modules can be unregistered — both just fall back to no guess"). The
same rule applies to client modules reading a state slice they don't own:
`state.characters` can be absent, so `state.characters && ...` before
touching `.list`.

This is not defensive programming for its own sake. It is the mechanism
that makes the tier list above true: a leaf module stays a leaf only as
long as every read of a module it doesn't own is guarded.

## A module owns its CSS

A module's styles belong in a CSS file loaded next to its script, not in
the shared `public/gm/style.css` / `public/display/style.css`. Shared
stylesheets are the one part of a module that nothing forces you to delete
along with it, so they silently accumulate rules for modules that no longer
exist.

Shell-owned chrome — the scene container, the vignette, the GM panel's grid
and sidebar, the shared design tokens — stays in the shared stylesheet,
because the shell owns it.

## Known leaks

Recorded here so the tier list above is honest about what is currently
true versus what is intended. Each has an entry in `todos/open/`.

1. **`display.js` hardcodes three module ids.** `state.time.gameTime`,
   `state.season.daylightWindow` and `state.moon.window` are read by the
   shell, which is what creates the core tier.
   (`todos/open/2026-09-05-display-shell-hardcodes-module-ids.json`)

2. **`region` is read unguarded by four modules.** `weatherModule.js:223`,
   `foodModule.js:72`, `encounterModule.js:108` and
   `graphicsThemeModule.js:40` all call
   `ctx.getModule('region').region()` with no guard, while every `season`
   read in the same files *is* guarded. Same pattern, two conventions.
   (`todos/open/2026-09-05-guard-region-module-reads.json`)

3. **Client modules read other modules' state slices unguarded.**
   `public/gm/modules/battle.js:179` does `characters.list.map(...)` and
   `public/gm/modules/weather.js:277` reaches into `state.region.catalog`.
   The server tolerates an unregistered `characters`; the GM panel does
   not.
   (`todos/open/2026-09-05-guard-client-state-slice-reads.json`)

4. **CSS has no module boundary.** Two ~650-line stylesheets hold every
   module's rules.
   (`todos/open/2026-09-05-per-module-css-files.json`)

## Two things that are not leaks

Worth writing down so they don't get "fixed" later.

`GameEngine` keeping a direct `this.clock` reference special-cases the
`time` module, but the alternative — `modules.get('time')` on every
`ctx.gameTime` access — is the same coupling with worse ergonomics. `time`
is core by definition; the reference just admits it.

Event names being plain strings with no central registry means a typo
silently no-ops, since `EventBus.emit` returns early when nothing is
listening. That is a real cost, but a registry would mean every module
importing a shared constants file, which is exactly the direct dependency
the bus exists to avoid. The tests are the right place to catch this, not
the type system.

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
