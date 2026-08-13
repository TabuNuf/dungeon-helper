# Build plan

Part of the Weather & Time specification — see `README.md` for the index. This is the sequence: every step from the code as it stands today to the full module architecture, with what each step touches, how you know it worked, and where a decision is needed before it can start.

Steps are ordered so that each one leaves the app working. Nothing here requires a big-bang rewrite, and no step depends on a later step. Where a step is blocked on an unanswered question from `open-questions.md`, it says so at the top of that step rather than burying it.

## Before anything: how to tell a step worked

There's no test suite today, and most of what matters here is visual, so the honest answer is a manual smoke checklist run after each step. It lives in `smoke-checklist.md` and takes about two minutes: connection and reconnection, the clock and its controls, the weather dropdown and manual lock, the display's sky and effects, and from step 3 onward the boundary check that deleting one UI module breaks nothing else.

Anything with pure logic and no DOM is worth a real test instead, and Node's built-in runner (`node --test`, no dependencies) is enough. The candidates are the weighted weather pick, the season and daylight calculation, the weather reinterpretation pass in step 8, and the snow accumulation math in step 8. These are exactly the pieces where a subtle bug is invisible until it produces nonsense weeks later.

## Step 0 — Baseline

**Goal.** A known-good starting point you can get back to.

**Status: done.** The repo is initialised on `main` with a `.gitignore` (excluding `node_modules/` and `.DS_Store`), the baseline commit holds the code untouched plus the specification, and `origin` points at the Bitbucket remote. The app was verified running: both pages serve, and the WebSocket sends its first state frame on connect with the ten flat top-level keys (`climateId`, `climateName`, `availableClimates`, `weatherOptions`, `currentWeather`, `manualWeatherLock`, `speedMultiplier`, `running`, `gameTime`, `serverNow`) that step 1's `legacySerialize` has to reproduce exactly.

Every step below is worth one commit, so a broken step is one `git revert` away rather than an archaeology problem.

## Phase 1 — The refactor, with nothing visibly changing

Three steps, no new features, no visual difference at the end. This is the phase most likely to get skipped and the one that makes everything after it cheap.

### Step 1 — Engine and the first two modules, old wire format kept

**Goal.** `GameState` is gone, replaced by the engine plus `ClockModule` and `WeatherModule`, without touching a single client file.

**Status: done.** `GameState` is gone. `GameEngine`, `EventBus`, and `EngineContext` live under `engine/`, and `ClockModule` (id `time`) and `WeatherModule` (id `weather`) live under `modules/`, holding exactly the fields and methods this step lists. The ordering fix described above is in place: `ClockModule.tick()` and its `jumpMs`/`setGameTime` handlers emit `clock-timeJumped`, and `WeatherModule` listens for it instead of being called directly. `server.js` still carries the translating switch and `legacySerialize` scaffolding, both named so step 2 knows to remove them. Verified over a live WebSocket connection: the initial frame still has the same ten flat keys, `setSpeed`/`setRunning`/`jumpMs`/`setGameTime`/`setWeather`/`releaseWeatherLock`/`setClimate` all round-trip correctly through the engine, and the once-a-second tick both advances `gameTime` and correctly triggers a weather-advance check through the event. `git diff --stat -- public/` is empty.

**New files.** `engine/eventBus.js`, `engine/engineContext.js`, `engine/gameEngine.js`, `modules/clockModule.js`, `modules/weatherModule.js`.

**What moves where.** `ClockModule` (id `time`) takes `gameTime`, `running`, `speedMultiplier`, `lastRealTick`, and the methods `setSpeed`, `setRunning`, `jumpMs`, `setGameTime`, plus the real-elapsed-to-game-time math in `tick()`. `WeatherModule` (id `weather`) takes `climateId`, `currentWeather`, `manualWeatherLock`, `weatherChangesAtGameTime`, the `weightedPick` helper, `_initWeather`, `_scheduleNextChange`, `_maybeAdvanceWeather`, `setClimate`, `setWeather`, `releaseWeatherLock`. Region doesn't exist yet, so `WeatherModule` keeps `climateId` and reads `state/climates.js` exactly as today; step 7 takes that away again.

One ordering detail that matters: `_maybeAdvanceWeather` currently runs inside `jumpMs` and `setGameTime`, which are moving into a different module than the weather logic. Replace that direct call with `ClockModule` emitting a `clock-timeJumped` event that `WeatherModule` listens for. This is the first real use of the event bus and a good check that it works.

**What stays temporarily.** Two pieces of deliberate scaffolding, both deleted in step 2. First, `server.js` keeps its switch statement but each case now forwards to the engine, for example `setSpeed` calling `engine.handleMessage({ type: 'time.setSpeed', ... })`. Second, a `legacySerialize(engine)` function in `server.js` reassembles the old flat payload (`climateId`, `climateName`, `availableClimates`, `weatherOptions`, `currentWeather`, `manualWeatherLock`, `speedMultiplier`, `running`, `gameTime`, `serverNow`) out of the modules' nested output. Name it exactly that so it's obviously temporary.

**Delete.** `state/gameState.js`, once nothing imports it.

**Done when.** The smoke checklist passes and `git diff --stat` shows zero changes under `public/`. That second condition is the whole point of the step: if the client had to change, something leaked.

### Step 2 — Flip the wire format

**Goal.** State goes over the wire nested by module id, messages are namespaced, and the scaffolding from step 1 is gone.

**Status: done.** `legacySerialize` and the translating switch are gone from `server.js`; the WebSocket payload is `{ type: 'state', data: engine.serialize(), serverNow }`, where `data` is `{ time: {...}, weather: {...} }`. Outgoing client messages are namespaced (`time.setSpeed`, `weather.setClimate`, etc.) and go straight to `engine.handleMessage`. `public/gm/gm.js` and `public/display/display.js` were updated to the new property paths only, no behavior changes. Verified live: a WebSocket client sees the nested shape and every namespaced message round-trips; both pages render correctly in a headless browser with no console errors tied to this change; `grep` for a top-level `state.currentWeather` or `state.gameTime` in the client finds nothing.

**Server.** Delete `legacySerialize` and the translating switch. `GameEngine.serialize()` returns `{ time: {...}, weather: {...} }`, and `handleMessage` splits the type on the first `.` and routes to the module.

**Client, `public/gm/gm.js`.** Property paths only: `s.gameTime` becomes `s.time.gameTime`, likewise `running` and `speedMultiplier`; `s.climateId`, `s.availableClimates`, `s.weatherOptions`, `s.currentWeather`, `s.manualWeatherLock` all move under `s.weather`. Outgoing messages become `time.setSpeed`, `time.setRunning`, `time.jumpMs`, `time.setGameTime`, `weather.setClimate`, `weather.setWeather`, `weather.releaseWeatherLock`.

**Client, `public/display/display.js`.** Same treatment: `msg.data.gameTime` becomes `msg.data.time.gameTime` where the interpolation base is captured, `latestState.running` and `latestState.speedMultiplier` move under `time`, and every `latestState.currentWeather` moves under `weather`.

**Done when.** The checklist passes again, and grepping the client for a top-level `state.currentWeather` or `state.gameTime` finds nothing.

### Step 3 — Client module framework

**Goal.** `gm.js` and `display.js` stop being one big file each and become a registration loop, so a visual piece can be added or deleted as one file.

**Status: done.** `public/shared/format.js` now also exposes a tiny client module registry (`WT.registerDisplayModule`/`WT.registerGMModule`), and each UI module's own `<script>` tag registers itself as it loads. `display.js` and `gm.js` are now just the WebSocket connection, the game-time interpolation and rAF loop (display only), and a loop over the registered modules; everything visual moved into `public/display/modules/{sky,celestial,weatherFx,timeDateOverlay,connectionStatus}.js` and `public/gm/modules/{clock,weather,connection}.js`. `describeGameTime` runs once per frame in the display shell and is passed into `renderDisplay(state, info)`, per this step's note. One connection wrinkle both pages share: connection status isn't part of `engine.serialize()`, so it doesn't flow through `renderDisplay`/`renderGM` — the shell feature-detects an optional `setConnected(bool)` on each module and calls it from the socket's open/close handlers instead. One deliberate one-line fix while extracting `ConnectionStatusUI`: `#connection-status` was previously a DOM child of `#hud`, so its top-right CSS positioning was relative to the HUD's own short box instead of the screen; it now mounts as its own top-level element under `#scene`, matching what the CSS values evidently intended. Rarely visible either way since the banner is hidden except during a real disconnect, and it's the only visual difference introduced this step. Verified live: a full headless-browser pass exercising pause/resume, speed change, climate switch, weather pick, and lock/auto-release all work with no console errors; the boundary check specified for this step (commenting out one display module's registration line — tried with `celestial.js`) leaves the page running with everything else intact and no errors from the other modules; screenshots match the pre-step-3 baseline pixel for pixel.

**New structure.** `public/display/modules/` and `public/gm/modules/`, one file per UI module. There's no bundler here and the pages load plain `<script>` tags, so registration is a global list each module pushes itself onto, and script order in `index.html` decides both registration order and DOM stacking order. That's a constraint worth writing in a comment at the top of each `index.html` rather than discovering later.

**What gets extracted from `display.js`.** `SkyUI` (the `#sky` phase class and `#stars`), `CelestialUI` (the sun/moon arc positioning and the obscured-by-weather opacity), `WeatherFxUI` (`buildClouds`, `buildRain`, `buildSnow`, `buildSand`, the flash scheduling, and `applyWeatherEffects` with its `cloudPlans` table), `TimeDateOverlayUI` (the `#hud` contents), and `ConnectionStatusUI`. What stays in `display.js` is the WebSocket connection, the `currentGameTime()` interpolation, the `requestAnimationFrame` loop, and the loop over registered modules.

One thing worth doing while you're here: `describeGameTime` currently runs once per frame in `display.js` and again in `gm.js`. Compute it once in the shell and pass the result into each module's `renderDisplay(state, info)`, so modules don't each recompute it.

**What gets extracted from `gm.js`.** `ClockUI` (the big time readout, pause, speed, the jump buttons, the set-datetime control), `WeatherUI` (the climate dropdown, the weather buttons, the lock badge and auto button), and `ConnectionUI` (the badge and the display URL copy box).

**Done when.** The checklist passes, nothing looks different, and each of `display.js` and `gm.js` is short enough to read in one screen.

**Boundary check, and this is the one that matters.** Comment out one display module's registration line. The page should still run, just missing that piece, with no console errors from other modules. If anything else breaks, the boundary isn't real yet and it's cheaper to fix here than in step 9. Repeat this check at the end of every later phase.

## Phase 2 — The display fixes

Both steps are client-only and independent of everything on the server, which is why they come before the world-model work. This is also the phase where the app visibly gets better for the first time.

### Step 4 — Display shell: the cut-off bottom and fullscreen

**Goal.** Fix the actual reported bug, then add fullscreen.

**Status: done.** `#scene` is `position: fixed; inset: 0` instead of `width/height: 100vw/100vh`. `#hud` (owned by `TimeDateOverlayUI`) is `position: fixed`, bottom-left only, with `max(Nvmin, env(safe-area-inset-*))` padding and `viewport-fit=cover` added to the viewport meta; its background shrank from a full-width linear gradient to a radial glow behind the corner block. `#connection-status` picked up the same safe-area treatment. `#clock`/`#date-row`/`#weather-row`/`#connection-status` font sizes are wrapped in `clamp()`. Fullscreen is a dblclick handler on `#scene` in the display shell (`document.exitFullscreen()`/`scene.requestFullscreen()`), with a `fullscreenchange` listener toggling an `is-fullscreen` class for future hooks. Verified in a headless browser across a tablet-sized, a narrow-tall, and an ultrawide-short viewport: the HUD's bottom edge stays inside `window.innerHeight` in all three, and clamp() keeps text from blowing up at the ultrawide extreme. A simulated double-click actually entered `document.fullscreenElement` successfully in headless Chromium. **Still needs a human pass on the actual tablet** before relying on it — the Fullscreen API's iPad/iPhone Safari support is exactly the thing this environment can't verify (see the spec's own warning below), and only a real device confirms the notch/safe-area padding is right.

**The bug, confirmed in the CSS.** `public/display/style.css` line 14 sets `#scene { height: 100vh }`, and `#hud` at line 181 is `position: absolute; bottom: 0` inside it. On a tablet browser `100vh` is the viewport as it would be with the browser chrome hidden, so the bottom of `#scene`, and the HUD sitting on it, is underneath the address bar. Fix it by making `#scene` `position: fixed; inset: 0` (or `height: 100dvh` with a `100%` fallback), which is correct whether or not fullscreen is active.

**The overlay.** `#hud` moves out of the scene's flow to `position: fixed`, bottom-left, with `padding: env(safe-area-inset-*)` so it clears notches and home indicators. This needs `viewport-fit=cover` added to the viewport meta in `public/display/index.html`, which currently reads `width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no`. The full-width dark gradient behind the HUD should shrink to sit behind the corner block rather than spanning the screen, since the readout is no longer full width.

**Fullscreen.** `DisplayShell` listens for `dblclick` on `#scene` and calls `requestFullscreen()` or `exitFullscreen()`, plus a `fullscreenchange` listener so state stays right when the user leaves fullscreen with the keyboard instead.

**Responsiveness.** The existing CSS is mostly `vmin`-based already, so the remaining work is wrapping the larger type sizes in `clamp()` so an unusually wide or tall screen doesn't produce absurd text.

**Test on the real tablet before relying on it.** The Fullscreen API on an arbitrary element is well supported on desktop and Android but has historically not been available on iPhone Safari, with iPad support varying by version. If the target tablet is one of the unsupported ones, the fallback is adding the display to the home screen as a standalone web app, which removes browser chrome entirely. Two minutes now, versus a surprise after the tree is built.

**Done when.** Nothing is cut off at the bottom on the actual tablet, in and out of fullscreen, and double-click toggles reliably.

### Step 5 — Sky crossfade

**Goal.** Day and night stop snapping.

**Status: done.** `SkyUI` now renders two stacked `.sky-layer` elements instead of one `#sky`. The visible layer holds the current phase class; a phase change gives the *other* (hidden) layer the new phase class, adds `.visible` to it and removes `.visible` from the outgoing one, and a 5s `transition: opacity` on `.sky-layer` crossfades between them. The four phase color rules are unchanged, just re-targeted from `#sky.sky-*` to `.sky-layer.sky-*`. Deleted the dead `#sky { transition: background 4s linear }` rule this was never going to fix. Verified live: sampling both layers' computed opacity every 400ms while driving the clock through a real dawn crossing shows them holding genuine intermediate values in lockstep (e.g. 0.49 / 0.51), not a snap between 0 and 1, and a mid-transition screenshot shows a visibly blended dawn-to-day sky color.

**Why the current CSS doesn't do it.** `style.css` line 21 already declares `transition: background 4s linear` on `#sky`, and lines 26 to 29 give each phase class a different `linear-gradient()`. CSS cannot interpolate between two gradient images, so that transition can never fire. It isn't a missing transition, it's one that can't apply.

**The change.** `SkyUI` renders two stacked full-size layers instead of one. The visible layer holds the current phase class, the hidden one gets the next phase's class, opacity crossfades over several seconds, then the roles swap. The four existing phase classes stay exactly as they are, which matters because the colours are already right. Delete the dead `transition: background` line.

**One honest limitation.** This smooths the transition between phases, but the phases themselves are still four discrete steps chosen from `dayProgress` in `format.js` (dawn below 0.12, dusk above 0.88, day between, night otherwise). It will read as a slow, natural change rather than a snap, which is the goal. Genuinely continuous colour across the whole day is a different job, either registering colour custom properties with `@property` and interpolating those, or defining more phases; leave it unless the four-phase version still looks wrong once you see it moving.

**Done when.** Sitting through a dawn at high clock speed shows a gradual change with no visible jump.

## Phase 3 — The world model

### Step 6 — Season becomes real

**Goal.** Season stops being a client-side display string and becomes server state other modules can react to.

**Status: done.** `modules/seasonModule.js` computes both the season and the daylight window server-side and serializes `{ season, daylightWindow }`; `public/shared/format.js` lost `getSeason`/`getDaylightWindow` entirely and `describeGameTime(ms, daylightWindow)` now takes the window as a parameter instead of deriving it, per this step's note. Both callers (the display shell and the GM `ClockUI`) pass `state.season.daylightWindow` through; `info.season` is gone, callers read `state.season.season` directly. `ClockModule` now also emits `clock-dayChanged` on a UTC calendar-day boundary crossing, for `FoodModule` in step 11 — a multi-day jump fires it once, not once per day crossed, noted in a code comment for whoever writes that listener. Added `test/seasonModule.test.js` and `test/clockModule.test.js` (`node --test`, wired up as `npm test`) covering: correct season/window at the default start date, exactly one `season-changed` on a boundary-crossing jump, zero events on a same-season jump, exactly one event when a jump skips an entire intermediate season, and the day-changed/time-jumped emission counts. All 7 pass. Also verified live: jumping the clock to a December date over the WebSocket updates the season text on both pages to "Winter", sourced from server state.

**The wrinkle worth deciding here.** `public/shared/format.js` computes both `getSeason` and `getDaylightWindow`, and the display uses the daylight window for sun and moon positioning. If the server starts computing season too, there are two implementations of the same rule in two languages of the same codebase, which will drift. The clean fix is for the server to be authoritative: `SeasonModule` computes the season, and the daylight window moves server-side with it, both arriving in the serialized state. `format.js` keeps the formatting helpers and stops computing either. That's a small API change to `describeGameTime`, done now while only two callers exist.

**New.** `modules/seasonModule.js`, emitting `season-changed` when it crosses a boundary. `ClockModule` also starts emitting `clock-dayChanged` here, since `FoodModule` needs it later and it belongs to the clock.

**Done when.** The display's season text comes from the server, and jumping the clock across a season boundary emits exactly one `season-changed`.

### Step 7 — Regions

**Goal.** Climate becomes one field on a bigger Region object. Full data shape and the four starter templates are in `regions-and-weather.md`.

**Status: done.** **Decision (open question 4):** region is a single global GM setting, not party travel — recorded in `regions-and-weather.md`, removed from `open-questions.md`. `state/climates.js` is replaced by `state/regions.js` with all four starter templates from `regions-and-weather.md`, full data shape included (seasonal temperature, wind profile, rainfall, wildlife, food, theme id) even though only `weatherStates` is consumed by any code yet — steps 8, 11, 12 and 14 read the rest as they're built, so a region only needs to be authored once. `modules/regionModule.js` holds `regionId` and read-only accessors, emits `region-changed`, simulates nothing. `WeatherModule` lost `climateId`/`setClimate` and now reads the weather table through `ctx.getModule('region')`; `weather.setClimate` is gone, replaced by `region.setRegion`. One shape change worth flagging: the *menu* of available weather options moved from `weather.weatherOptions` to `region.weatherOptions`, since it's "what's possible in this place" (region data) rather than "what got rolled" (weather's actual job) — `WeatherModule.serialize()` has no `ctx` to look the region up through, so it couldn't keep reporting it anyway. The GM panel's climate dropdown is now a region dropdown (`#region-select`), panel heading relabeled "Region & Weather". Weather behavior itself is unchanged, as intended: same weighted roll, same scheduling, on whichever table the current region provides. Verified live over a WebSocket connection: default region is `temperate-inland`, an invalid region id no-ops, switching region re-rolls weather from the new table and clears any lock, and coastal's table correctly has no `snow` state. Confirmed in a headless browser too: the region dropdown and weather-option buttons rebuild correctly on switch, no console errors.

**Decision needed first.** Open question 4: is the region a single global GM setting, or does the party travel between regions? If it's a global setting this step is as described. If parties travel, changing region needs to be a transition rather than a jump, and what happens to the weather roll and any accumulated snow needs deciding before the code is written.

**The work.** `state/climates.js` becomes `state/regions.js` with the four templates. `modules/regionModule.js` holds `regionId` and the accessors, emits `region-changed`, and simulates nothing. `WeatherModule` loses `climateId` and `setClimate` and reads its weather table through `ctx.getModule('region')`. The GM panel's climate dropdown becomes a region dropdown, and `weather.setClimate` becomes `region.setRegion`.

**Deliberately not in this step.** Weather behaviour shouldn't change at all. The same weighted roll runs on a table that now lives somewhere else. If the weather feels different afterward, something broke.

**Done when.** Switching region changes the available weather states, and adding a fifth region to `regions.js` requires editing no other file.

### Step 8 — Weather axes and snow accumulation

**Goal.** Temperature, wind, and cloud cover become real values, and cold plus cloudy starts producing snow rather than rain.

**Status: done.** **Decisions (open questions 1–3), recorded in full in `regions-and-weather.md`:** model is Option C (roll the discrete state, then reinterpret against rolled temperature and wind); the GM gets separate temperature and wind controls rather than name-only; snow accumulation is simulated exactly across a multi-day jump, not capped. `WeatherModule` now rolls `temperatureC` from the region's `seasonalTemperature[season]` range and `windLevel` from `windProfile`, alongside the existing discrete-state roll, then runs `_reinterpret` — guarded per-rule by whether the target state exists in the current region's table, so a rule that doesn't apply (coastal has no snow, arid-highland has no blizzard) is a no-op rather than reaching for a state that isn't there. `cloudCover` is a fixed lookup on whichever state survives that pass. `manualWeatherLock`, `manualTemperatureLock`, and `manualWindLock` are independent: locking the name alone still lets temperature and wind roll on their own schedule, and switching region clears all three. `snowAccumulation` builds at `0.4` cm/hour for `snow` and `1.2` cm/hour for `blizzard` while at or below freezing, melts at `0.25` cm/hour/degree above freezing, floors at 0, and is computed off elapsed game-hours on every `clock-timeJumped` event (which fires from both the once-a-second tick and an explicit jump), so a multi-day jump mid-blizzard produces the real, uncapped number. Added `test/weatherModule.test.js`: 26 cases (all passing) covering the reinterpretation table directly against a bare `WeatherModule` instance (cold rain/storm → snow, warm snow → rain, moderate-cold snow staying snow, strong/gale wind plus snow → blizzard only where the region has one, gale wind → sandstorm only where the region has one, a non-target state passing through gale wind untouched), the snow accumulation math (build rate, blizzard's faster build rate, melt rate, floor at zero, a three-day cold-snap jump producing the correct uncapped ~86cm, a zero/backwards-delta no-op), and the independent-locking behavior through the engine (locked temperature survives a reroll, releasing it lets a deliberately implausible manual value drift back to a plausible one, `setWind` rejects an invalid band, rolled temperature stays inside the region's seasonal range over repeated rolls, switching region clears all three locks). Verified live over a WebSocket connection: locking name/temperature/wind together holds all three fixed across repeated server ticks at high speed while `snowAccumulation` climbs correctly under a locked snow+gale+northern-winter combination. Verified in a headless browser: the GM panel's new Temperature and Wind rows render, the Set buttons apply a value and show the lock badge, and the Auto button releases the lock; cloud cover and snow depth read-only labels update from server state.

**Decision needed first.** Open question 1: models A, B, or C in `regions-and-weather.md`, with C recommended. The size of this step depends entirely on the answer. Open question 3 also lands here, since it decides how the snow pile behaves.

**The work, assuming C.** `WeatherModule` rolls the discrete state as it does now, then rolls temperature within the region's seasonal range and a wind band from the region's `windProfile`, then runs one reinterpretation pass where the axes can override the state. A locked state skips the reinterpretation entirely, which is what keeps the GM's manual control working unchanged. Add `snowAccumulation`, rising while snow falls and falling above freezing, and decide what a multi-day clock jump does to it.

**Serialize** `temperatureC`, `windLevel`, `cloudCover`, and `snowAccumulation`. Nothing consumes wind yet, and that's fine: doing this before the tree means the tree has all three inputs waiting the day it's built.

**Worth a real test.** The reinterpretation table and the accumulation math are pure functions of their inputs, so `node --test` over a handful of cases (cold rain becomes snow, warm snow becomes rain, gale plus snow becomes blizzard, a three-day jump doesn't produce absurd depth) is cheap and catches the bugs that would otherwise show up as weird weather in a session.

**Done when.** Running the clock fast through a northern winter produces snow and through a coastal summer never does, and the GM's manual weather lock still holds.

## Phase 4 — The scenery

### Step 9 — The seasonal tree

**Goal.** The tree from `seasonal-tree.md`, reading season, weather, and wind.

**Status: done.** `public/display/modules/seasonalTree.js` (`SeasonalTreeUI`), mounted bottom-right, opposite the HUD. All five pieces from the spec: a static inline SVG trunk/branch silhouette with five named anchor points; a canopy of leaves at those anchors ruffling via a `--wind` custom property (0-1, mapped from `windLevel`) that drives both the ruffle's amplitude and its animation duration via `calc()`, so calm and gale are one CSS rule with a different input rather than two code paths, exactly as the spec asks; autumn leaf fall on a real-time schedule (the same convention `WeatherFxUI`'s lightning flash already uses, since this is ambient rather than simulated) that speeds up with wind and mostly sends leaves off-screen rather than into the litter layer at high wind; branch snow and a ground pile both driven directly by `snowAccumulation`, with the pile's height capped at a fixed max in `vmin` — a rendering cap only, not a change to the uncapped number itself, which stays exactly as step 8 recorded it. Season transitions are resolved fully from scratch on every `season-changed`-driven check rather than assumed to arrive one step at a time, since the GM can jump the clock straight from summer to winter in one message: entering Winter drops any still-attached leaves to litter instantly with no per-leaf animation, entering Spring/Summer clears litter and regrows a full canopy, entering Autumn (from a full canopy) starts the fall schedule. Verified live over a WebSocket connection and in a headless browser: the tree mounts with a full 15-leaf canopy in summer; setting wind to gale sets `--wind` to `1`; jumping straight to a December date empties the canopy into 15 litter leaves with no crash; jumping forward to July regrows a fresh 15-leaf canopy and clears the litter; locking `northern` region's `blizzard` weather at -8°C and fast-forwarding raised `snowAccumulation` to ~27cm, which correctly drove the branch-snow blobs to full opacity and the ground pile to a visibly deep mound in a screenshot. **Boundary check:** commenting out the module's `<script>` line in `index.html` leaves the display running with everything else (confirmed: the sky layers) intact and no console errors, and re-adding the line restores it.

Build it in five passes, each visible on its own, rather than all at once: the SVG trunk and branch silhouette with its named anchor points; the canopy with the `--wind` custom property driving the ruffle; leaf fall in autumn with the litter layer at the bottom; branch snow on the anchors; the ground pile driven by `snowAccumulation`, sitting above the litter so it buries the leaves.

**Done when.** Running a full year at high speed shows leaves arriving, falling, being buried by snow, and the pile melting away, without a reload.

**Boundary check.** The whole tree should be one folder plus its registration line. Deleting both should leave a working display with no tree and no errors.

### Step 10 — The forecast label

**Goal.** The v1 corner label from `forecast.md`.

**Status: done.** `WeatherModule.forecastPending()` compares `weatherChangesAtGameTime` against a cached `_lastKnownGameTime` (kept fresh in `_initWeather`/`_onTimeJumped`, since `serialize()` has no `ctx` of its own to read the live clock through) against a one-in-game-hour `FORECAST_THRESHOLD_MS` and returns only a boolean; `serialize()` adds that one field and nothing else describing what's coming — no `weatherChangesAtGameTime`, no preview of the next state. `public/display/modules/forecast.js` (`ForecastUI`) is a small fixed-position "forecast" label, lower-right per the spec, positioned above `SeasonalTreeUI` in z-order since that's the other module living in that corner. Added four cases to `test/weatherModule.test.js` (30 total, all passing): false well before a scheduled change, true once the change is inside the threshold, false again once the cycle has already rerolled and rescheduled past the window, and a direct check that no field naming the upcoming weather or its raw timestamp appears in `serialize()`'s output. Verified live over a WebSocket connection that `weatherChangesAtGameTime` never appears in the wire payload, and in a headless browser: the label starts hidden, fast-forwarding the clock until the server reports `forecastPending: true` reveals the label with no polling gap, and the boundary check (commenting out the module's script tag) leaves the rest of the display, including the tree, running with no console errors.

`WeatherModule` exposes `forecastPending()`, a comparison of `changesAtGameTime` against the current game time and a threshold, and serializes only that boolean. `ForecastUI` is a small fixed-position label in the bottom right. The upcoming weather deliberately never leaves the server, so nobody at the table can read the next state out of dev tools.

**Done when.** The label appears shortly before weather changes and nothing in the serialized state reveals what's coming.

## Phase 5 — The remaining modules

These four are each a server module plus a UI module, each reading tables that regions already provide, and each independent of the others. Order them by what you want at the table first; nothing below blocks anything else.

**Step 11 — Food. Status: done.** `modules/foodModule.js` holds `foodUnits` (default 20) and `consumptionPerGameDay` (default 3), decrementing once on every `clock-dayChanged` (a multi-day jump still only fires that event once, per step 6's note, so a five-day jump costs one day's consumption here too — asserted directly in `test/foodModule.test.js`). `forage(ctx)` reads the current region's `food.seasonalAbundance[season]` and `food.forageDifficulty` fresh on every roll (not cached), so a berry-rich coastal summer and a bare northern winter produce visibly different yields — verified in the test with 12 rolls of each and asserting the coastal-summer total beats the northern-winter total. `foodUnits` floors at zero. Messages: `food.addFood`, `food.setConsumptionRate`, `food.forage`. **Deliberately no display module** — the ambient tablet is meant to be felt, not read (`Specification/README.md`), and a food counter is exactly the readout that design principle argues against, so `FoodUI` (`public/gm/modules/food.js`) is GM-only: supply, days-remaining, an Add-food control, a Forage button showing the last roll's yield, and a consumption-rate control. 8 new tests, all passing (38 total across the suite). Verified live over a WebSocket connection (forage and consumption-rate changes apply correctly) and in a headless browser (the panel renders, Forage and Add both update the displayed count with no console errors).

**Step 12 — Encounters. Status: done.** `modules/encounterModule.js` schedules a future roll against `gameTime` exactly like `WeatherModule` does for weather (`nextRollAtGameTime`, redrawn on every check). When a roll comes due, a per-`threatLevel` chance (low 20%, normal 40%, high 65%) decides whether anything actually shows up — a roll that produces nothing still reschedules, since an empty road is a valid outcome, not a bug — and if it does, the region's `wildlife` table is filtered by the current season and by day/night before a weighted pick. **Side effect worth flagging:** day/night didn't exist as world state before this step, so `SeasonModule` gained an `isDaytime` field and a `clock-dayNightChanged` event, recomputed the same way `public/shared/format.js`'s client-side `isDaytime` already is — a deliberate, commented duplication (one is a continuous per-frame rendering value, the other a discrete edge-triggered world event) rather than the season-drift problem step 6 fixed, but flagged in code in case the sunrise/sunset rule ever changes and only one copy gets updated. This also hands step 13 (`SoundModule`) the event `ARCHITECTURE.md` already called for, a step early. Messages: `encounter.addEncounter`, `encounter.resolveEncounter`, `encounter.setThreatLevel`. GM-facing only, no display module, per the spec's own reasoning. Added `test/encounterModule.test.js` (9 cases) and 3 new `SeasonModule` day/night cases (50 total across the suite, all passing), including a forced-high-threat loop confirming at least one roll produces a wildlife-table-valid encounter, a forced-low-threat loop confirming the schedule always advances even when nothing spawns, and a region-switch case confirming active encounters and threat level survive while the schedule redraws. Verified live over a WebSocket connection (manual add/resolve round-trip correctly, `season.isDaytime` is now on the wire) and in a headless browser (the GM panel's threat selector, add box, and per-encounter Resolve buttons all work with no console errors; the display page still renders clean with the new `encounter` and `season.isDaytime` fields present in state but nothing reading them).

**Step 13 — Sound. Status: done.** `modules/soundModule.js` reacts to `weather-changed` (new — `WeatherModule` now emits it from both `_rollCycle` and `setWeather`, but only when the id genuinely changes, so a locked reroll to the same state stays silent) and `clock-dayNightChanged` (from step 12) to compute `ambientTrackId` as `"<day|night>-<bucket>"`, where `bucket` groups each region's weather ids into `calm`/`rain`/`storm`/`snow`. A GM override (`sound.setAmbient`) sticks until `sound.clearAmbientOverride` puts it back on autopilot — useful for a set-piece scene the GM wants to hold regardless of what the sky is doing. `oneShotQueue` carries momentary stings: a `storm` arrival queues `thunderclap`, a new encounter (reacting to step 12's `encounter-added`) queues `howl`. `serialize()` drains the queue every call, so each sting reaches whoever's connected at that broadcast and doesn't replay for a late joiner — deliberately the same one-shot-not-persisted reasoning `forecastPending` uses for spoilers, applied here for a different reason (momentary events, not secrecy). Playback is entirely client-side: `public/display/modules/sound.js` (`SoundUI`) owns one looping `<audio>` for the ambient track (swapping `src` on change) and spins up a throwaway `Audio()` per one-shot; nothing plays until the first `pointerdown` anywhere on the page, the same gesture the fullscreen dblclick from step 4 already needs, and anything queued before that gesture is simply dropped rather than saved for later. `public/gm/modules/sound.js` shows the current track and adds override/auto controls plus two test-sting buttons. **Placeholder audio**: `public/shared/sound/{ambient,oneshot}/*.mp3` are short synthesized tones generated with `ffmpeg` (8 ambient loops, 2 stings), not real recordings — they exist so the playback mechanism is genuinely exercised rather than pointed at missing files, and are meant to be swapped for real audio. Like step 4's Fullscreen API note, actual audible output and real autoplay-gesture behavior on the target tablet's browser can't be verified from this environment and want a human pass. Added `test/soundModule.test.js` (10 cases, 60 total across the suite, all passing) covering ambient computation, the day/night flip preserving the weather bucket, thunderclap-on-storm-arrival (and not on a no-op reroll to the same id), howl-on-encounter, the drain-once serialize behavior, and the override/auto round-trip. Verified live over a WebSocket connection that the served `.mp3` files return real audio and match the computed track ids, and in a headless browser (with a simulated click standing in for the user gesture): the ambient `<audio>` element loads, plays, and switches source correctly on a weather change; a storm arrival and a manually-added encounter each produce the expected one-shot network request; the GM panel's override/auto/test-sting controls all work with no console errors; and the boundary check (commenting out the display module's script tag) leaves the rest of the display running clean.

**Step 14 — Themes.** `GraphicsThemeModule` holding `activeThemeId`, following the region's `themeId` by default with a GM override. This is the step that pays off the "make it look nicer" goal properly, because by then the tree, sky, and weather effects are all separate modules that a theme can restyle.

## Phase 6 — Deferred, and the audit

Forecast v2 (something building in the background rather than a text label) whenever it's wanted. More scenery on the same pattern as the tree.

Before calling the architecture done, run the audit the whole thing is for: delete the tree module and the forecast module, confirm the app runs clean, then add them back. Then add a fifth region and confirm it needs no code change. If either one requires touching a file outside the module in question, the boundary leaked somewhere and that's the real next task.

## Where the decisions gate the work

```mermaid
flowchart TB
    Q1["Open question 1 - weather axes model"] --> S8["Step 8 - axes and snow"]
    Q3["Open question 3 - snow accumulation and melt"] --> S8
    Q4["Open question 4 - global region or travel"] --> S7["Step 7 - regions"]
    Q2["Open question 2 - GM control once axes exist"] --> S8
    S7 --> S8 --> S9["Step 9 - seasonal tree"]
```

Steps 0 through 6 need no decisions at all, which is most of the refactor and both display fixes. That's roughly half the work available before anything in `open-questions.md` has to be settled, so the answers can wait until you've seen the app running in its new shape.
