# Phenomena (fog/sandstorm) aren't covered by any GM lock

Discovered while chasing a flaky test during the GM-screen-rearrangement
work: `modules/weatherModule.js` has four manual locks —
`manualTemperatureLock`, `manualCloudLock`, `manualWindLock`,
`manualLightningLock` — one per axis. Locking all four is meant to freeze
the weather in place, but `_rollPhenomena()` isn't gated by any of them —
fog/sandstorm reroll on every scheduled cycle regardless. So a GM who
locks every axis to hold a specific scene steady can still see the
displayed weather flip (e.g. "Overcast" to "Fog") out from under them, with
no control to stop it and no lock badge suggesting it could happen.

Two ways to close this: add a fifth lock (`manualPhenomenonLock`, set via
something like `weather.setPhenomenon`/`weather.releasePhenomenonLock`,
mirroring the other four), or fold "phenomenon active" into the existing
lock set implicitly — e.g. locking all four axes also freezes
`activePhenomenonId` until any one of them is released. The former is more
explicit and consistent with "each control affects its own axis"; the
latter needs no new GM-facing control but is a slightly surprising
implicit coupling. Worth deciding when this gets picked up.

**Fix:** Went with the explicit fifth lock. `WeatherModule` gained
`manualPhenomenonLock`, set via `weather.lockPhenomenon` and released via
`weather.releasePhenomenonLock`. It's shaped differently from the other
four locks because there's no GM-settable *value* for a phenomenon the way
there is for temperature/cloud/wind/lightning — `lockPhenomenon` doesn't
set anything, it just freezes whatever `activePhenomenonId` currently is
(fog, sandstorm, or none) by making `_rollPhenomena()` a no-op while the
lock holds, even across a season boundary that would otherwise drop the
frozen phenomenon from that season's list. Reset alongside the other four
on an actual region switch (`_onRegionChanged`), left untouched on a
data-only region edit, and round-trips through `serialize()`/`deserialize()`
like every other lock. GM panel (`public/gm/modules/weather.js`) gained a
"Phenomenon" subsection: an active-phenomenon readout, a "Freeze
phenomenon"/"let it change automatically again" button pair, and a lock
badge, matching the pattern the other four axes already use. See
`Specification/regions-and-weather.md`'s "GM control" section for the
detail, and `test/weatherModule.test.js` for coverage.
