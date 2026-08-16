# Moon needs to be its own thing, not a repaint of the sun

Right now there's only one celestial body. `public/display/modules/celestial.js`
has a single element whose CSS class flips between `sun` and `moon` based on
`info.isDaytime`, and its position formula is `info.isDaytime ? info.dayProgress
: info.nightProgress` — so "the moon" is really just "the sun's slot, repainted,
while it's night," gated to nighttime and locked to the same arc as the sun.
That's not how the moon actually behaves, and it's the reason it can't
currently be visible during the day.

What's wanted instead:

- A real second entity, independent of the sun, that can be on screen during
  the day as well as at night (moon rises/sets on its own schedule, which
  overlaps daylight hours roughly half the time in reality).
- A lunar phase cycle, full to new and back, on a period around a month long.
  Doesn't need to match the real ~29.5-day cycle or track real-world lunar
  mechanics, just needs to be roughly a month, and given this app already
  runs on in-game time (`ClockModule`'s `gameTime`, with its own calendar and
  speed multiplier), "a month" almost certainly means one in-game month, not
  a month of real wall-clock time.
- Its own path across the sky, moving at its own pace rather than being tied
  to the sunrise/sunset window the way the sun currently is.

This is bigger than a tweak to the existing file. It likely needs a real
data source for phase + rise/set (probably a new server-side module, similar
in shape to `SeasonModule`, computing phase and position from `gameTime` and
serializing it down) plus a genuinely separate client display module (not a
class swap on the sun's element) so the two bodies can render independently
and overlap on screen. Also connects to item 1: whatever new arc/position
logic the moon gets should get the same "actually goes below the horizon"
treatment, ideally solving both at once rather than fixing the sun's arc now
and redoing it for the moon later.

**Fix:** New server-side `modules/moonModule.js` (`MoonModule`), registered
right after `SeasonModule`, computes `phase` (0 = new, 0.5 = full, back to
1 = new, over a fixed ~29.5-game-day cycle — approximate on purpose, and
deliberately not tied to the Gregorian calendar's variable month lengths)
and its own rise/set `window`, always exactly a 12-hour span, anchored to
`phase` itself rather than to `SeasonModule`'s `daylightWindow` (new moon
rises with the sun, full moon rises at sunset, drifting through all 24
hours over one cycle — same mechanism as real moonrise creeping ~50
minutes later each day). It shares no reference point with the sun's
window at all, which is what lets it be up during the day. Purely derived
from `ClockModule`'s `gameTime`, so like `SeasonModule` it needs no
`deserialize` of its own.

`public/shared/format.js`'s `describeGameTime` grew a fourth, optional
`moonWindow` parameter and now computes `isMoonUp`/`moonProgress`
continuously per frame, the same way it already did `isDaytime`/
`dayProgress`. `CelestialUI` (`celestial.js`) now mounts two independent
elements, `#celestial-sun` and `#celestial-moon` (inside one wrapper root
so the module still has a single node to mount/destroy), each reading its
own up/down flag and arc progress — one body's visibility no longer says
anything about the other's. The moon disc also shows its phase visually,
via the classic two-overlapping-circles CSS technique (a same-size dark
circle over the lit disc, shifted by a `--moon-shadow-offset` custom
property set from `MoonModule`'s `phase`, clipped back to a circle by the
parent's `overflow: hidden`), giving a true crescent/gibbous shape rather
than a straight-edged approximation. The GM panel's clock readout now
appends the phase name (e.g. "Waning Gibbous") next to the season. See
`Specification/display-shell.md`'s new "The moon is its own body, not a
repaint of the sun" section for the full detail, and
`test/moonModule.test.js` for coverage.
