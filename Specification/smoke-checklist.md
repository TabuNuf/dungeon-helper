# Smoke checklist

Part of the Weather & Time specification — see `README.md` for the index, and `build-plan.md` for which step you're on.

Run this after every step in the build plan. There's no automated test suite, and most of what matters here is visual, so this list is the safety net. It takes about two minutes once you know it.

Start with `npm start`, open `http://localhost:3000/gm` on the computer, and `http://localhost:3000/display` on the tablet (or a second browser window).

## Connection

- [ ] GM panel shows the connection badge as **connected**.
- [ ] Display connects and the "Reconnecting…" notice is hidden.
- [ ] Stopping and restarting the server makes both pages reconnect on their own within a few seconds.
- [ ] Reloading the display recovers the current state immediately, rather than waiting for the next change.
- [ ] Two displays open at once show the same time and the same weather.

## Clock

- [ ] The clock is running and the minutes advance.
- [ ] Pause stops it; resume starts it again.
- [ ] Changing the speed multiplier changes how fast it moves.
- [ ] The hour and day jump buttons move the clock by the right amount.
- [ ] Setting an explicit date and time takes effect on both pages.
- [ ] The display's clock keeps moving smoothly between server updates, not in one-second steps.

## Weather

- [ ] The climate (later region) dropdown switches, and the weather options change with it.
- [ ] Clicking a weather button changes the weather and the lock badge appears.
- [ ] While locked, the weather does not roll over on its own, even at high speed.
- [ ] The auto button releases the lock and the weather eventually rolls again.
- [ ] The display's icon and label match what the GM panel shows.

## Display visuals

- [ ] The sky matches the time of day, and the sun or moon is positioned along its arc.
- [ ] Stars appear at night and not during the day.
- [ ] Rain, snow, fog, sandstorm, and thunderstorm lightning each render when that weather is selected.
- [ ] Nothing is cut off at the bottom of the tablet screen (from step 4 onward).
- [ ] Double-click toggles fullscreen in and out (from step 4 onward).
- [ ] Day and night change gradually, with no visible snap (from step 5 onward).
- [ ] All three landscape planes are there: mountains behind the vanishing line, hills with a wood on the far ridge, and a foreground with trees.
- [ ] Ctrl+D's vanishing line lands on the back edge of the middle ground, and every mountain range is labelled.
- [ ] Raising the wind moves the foreground trees, the trees on the ridges, the wood and the bushes, all of them.
- [ ] Accumulating snow whitens the mountain ridges and the hill crests before it buries the foreground, not all at once.
- [ ] Switching region fades one landscape into the next, and the trees change species with it.
- [ ] The jungle (`tropical-jungle`) draws limestone towers, a closed canopy with no grass showing anywhere, and fronds in both top corners.

## Boundary check

From step 3 onward, when the display is built out of registered UI modules:

- [ ] Commenting out one display module's registration — its `<script>` and the `<link>` above it — leaves the page working, just missing that piece, with no console errors from any other module.
- [ ] With that module gone, no rule anywhere still targets it: its stylesheet went with it, and `public/display/style.css` (or `public/gm/style.css`) has nothing left mentioning it.

This is the check the whole architecture exists to pass. If it fails, fix the boundary before building the next thing on top of it.

## Console

- [ ] No errors in the browser console on either page.
- [ ] No unhandled exceptions in the server's terminal output.
