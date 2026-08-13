# The forecast, in two stages

Part of the Weather & Time specification — see `README.md` for the index. Covers `ForecastUI` from `ARCHITECTURE.md`.

**v1, now.** A small text label reading "forecast" in the lower-right corner, appearing when a weather change is coming. Deliberately minimal.

One implementation note that's worth getting right the first time: the server should send the display a boolean, not the upcoming weather. `WeatherModule` already knows `changesAtGameTime`, so `forecastPending()` is a comparison against the current game time and a threshold. Serializing only the boolean means the next weather state genuinely isn't on the tablet, so nobody can find out what's coming by opening dev tools, and the display module stays trivial. If you later decide the label should hint at *what's* coming, that's a change to what the server sends and a change to one label, which is a small enough seam to leave for later.

**v2, deferred.** Something visual brewing in the background — clouds building before the storm actually arrives, that kind of thing — rather than a text label at all. Explicitly not now. What makes it cheap later is that it's a new display module reading the same forecast field, registered alongside or in place of `ForecastUI`. No server change, no other module touched. This is the case the whole module boundary is being built for, so it's worth checking against it: if adding v2 turns out to require editing anything outside its own folder, the boundary needs another look.
