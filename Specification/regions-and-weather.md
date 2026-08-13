# Regions and weather

Part of the Weather & Time specification — see `README.md` for the index.

## Regions

**Region is a single global GM setting for the whole table (open question 4, answered).** Switching it is instant and re-rolls weather fresh against the new table, exactly like switching climate used to. There's no travel/transition model — no re-roll delay, no species change animation, no carrying the snow pile across regions. If the party ever needs to travel between regions over multiple sessions, that's a new decision to make later, not one baked in here.

A region answers "where are the players," and everything that varies by place hangs off it. It replaces `state/climates.js` with `state/regions.js`, and keeps the same promise: it's plain data, you add an entry, nothing else changes.

The `weatherStates` array inside a region is byte-for-byte the shape `climates.js` uses today, so the weighted-pick logic and the display's icon table keep working through the move. Everything else on the object is new.

```js
// state/regions.js
const regions = {
  northern: {
    id: 'northern',
    name: 'The Northern Reach',   // placeholder for your "Scandinavian" region
    themeId: 'northern-pine',

    // How long a weather state tends to hold before the engine rolls again.
    minDurationHours: 4,
    maxDurationHours: 20,

    // Degrees Celsius. Nothing in the code cares about the unit, only that
    // these numbers and the thresholds in the weather resolver agree.
    seasonalTemperature: {
      Winter: { min: -14, max: -2 },
      Spring: { min: -1, max: 11 },
      Summer: { min: 9, max: 22 },
      Autumn: { min: -2, max: 10 }
    },

    // Relative weights for the four wind bands. Rolled alongside weather.
    windProfile: { calm: 3, breezy: 5, strong: 3, gale: 1 },

    // How wet the region is overall, and a per-season multiplier on that.
    rainfall: {
      baseChance: 0.45,
      seasonBias: { Winter: 0.8, Spring: 1.1, Summer: 1.0, Autumn: 1.2 }
    },

    // Identical shape to today's climates.js weatherStates.
    weatherStates: [
      { id: 'clear', label: 'Clear and cold', icon: 'sun', weight: 22 },
      { id: 'partly-cloudy', label: 'Partly cloudy', icon: 'partly-cloudy', weight: 20 },
      { id: 'overcast', label: 'Grey overcast', icon: 'cloud', weight: 20 },
      { id: 'rain', label: 'Cold rain', icon: 'rain', weight: 12 },
      { id: 'snow', label: 'Snow', icon: 'snow', weight: 18 },
      { id: 'blizzard', label: 'Blizzard', icon: 'blizzard', weight: 5 },
      { id: 'fog', label: 'Freezing fog', icon: 'fog', weight: 3 }
    ],

    // What the encounter roll draws from here.
    wildlife: [
      { id: 'wolves', label: 'Wolf pack', weight: 5, seasons: ['Autumn', 'Winter'], timeOfDay: 'night' },
      { id: 'elk', label: 'Elk', weight: 8, seasons: ['Spring', 'Summer', 'Autumn'], timeOfDay: 'any' },
      { id: 'bear', label: 'Bear', weight: 3, seasons: ['Spring', 'Summer', 'Autumn'], timeOfDay: 'day' },
      { id: 'frost-troll', label: 'Frost troll', weight: 1, seasons: ['Winter'], timeOfDay: 'night' }
    ],

    // What foraging is like. abundance is a multiplier on what a day's
    // foraging yields; 0 means "don't bother."
    food: {
      forageDifficulty: 3,
      staples: ['fish', 'game', 'root vegetables'],
      seasonalAbundance: { Winter: 0.1, Spring: 0.5, Summer: 1.0, Autumn: 0.8 }
    }
  }
  // ... other regions
};

module.exports = { regions };
```

### The four starter regions

**Every number in these templates is an illustrative starting value, not researched climate data.** They exist so there's something to run against on day one and so the shape is obvious; they're meant to be edited until the table feels right, which is a taste question, not an accuracy one. The names are the placeholders from the interview and are expected to be renamed into your world's own geography.

`northern` — the "Scandinavian" one, written out in full above. Cold, long winters, snow as a common state rather than an exception, low winter forage, wolves and worse in the dark half of the year.

`arid-highland` — the "Turkish" one. Hot dry summers, cold nights, sharp seasonal swing (say Summer 18–38, Winter -3–10), low `rainfall.baseChance` around 0.15 with what rain there is bunched into spring and autumn, `windProfile` weighted toward `strong`, a `sandstorm` state in the table, and forage that is decent in spring and close to nothing at the height of summer. Wildlife leans toward jackals, wild goats, raptors.

`coastal` — the "Greek/Italian ocean" one. Mild wet winters and hot dry summers, a narrow annual range (Winter 6–15, Summer 20–33), rainfall inverted from the others with `seasonBias` favouring Winter and Autumn, `windProfile` weighted toward `breezy` because there's always something coming off the water, no `snow` state at all, and generous forage nearly year-round. Wildlife leans toward boar, seabirds, whatever you want to put in the water.

`temperate-inland` — the "French" one, and the closest thing to the existing `temperate` climate. Moderate everything (Winter -1–8, Summer 14–28), rainfall spread evenly across the seasons, the full weather table including an uncommon `snow`, and the most forgiving forage profile of the four. This is the sensible default region for a group that hasn't gone anywhere in particular yet.

## Weather with more axes

Three designs were on the table for how temperature, wind and cloud cover relate to the named weather state. All three are kept below for the record, followed by which one got built.

**Option A — axes as decoration.** The discrete state stays the source of truth exactly as it is now. Temperature, wind and cloud cover get derived from the state plus the region's seasonal range, purely so the display and other modules have numbers to read. Cheapest by a wide margin, breaks nothing, and the tree gets its wind value immediately. But it can't produce the behaviour actually wanted — cold and cloudy can't *decide* snow, because the state was already chosen before the temperature existed.

**Option B — axes as the simulation.** Temperature, cloud cover and wind each become continuously-simulated values that drift over time within the region's seasonal bounds, and the named weather state is derived from them by a rule table: below freezing plus high cloud plus precipitation equals `snow`, above freezing with the same inputs equals `rain`, and so on. This is the fully expressive version and it's the one that makes weather feel like it's evolving rather than flipping. The costs are real though: it needs thresholds nobody has decided, it needs drift rates tuned so weather doesn't oscillate, and the GM's "make it rain" button has to work backwards from a state to a set of axis values that resolve to it, which is fiddly to get right.

**Option C — roll the state, then reinterpret.** Pick a discrete state exactly as today, weighted by the region and biased by season. Then roll temperature within the region's seasonal range and wind from the region's wind profile. Then run one short reinterpretation pass where the axes are allowed to override the state: precipitation below freezing becomes snow, snow above a few degrees becomes rain, high wind plus snow becomes blizzard, high wind plus a dry hot region becomes sandstorm. Cloud cover falls out of whichever state survives that.

Option C produces the cold-and-cloudy-becomes-snow behaviour that was wanted, it needs only a handful of thresholds instead of a whole tuned simulation, the region tables stay readable because a weight still means what it looks like it means, and the GM lock keeps working unchanged — a locked state simply skips the reinterpretation. It's also not a dead end: the reinterpretation pass lives entirely inside `WeatherModule`, so moving to Option B later is a rewrite of one file, and nothing that reads the serialized weather would notice.

```mermaid
flowchart TB
    A["Region and current season"] --> B["Weighted roll on weatherStates"]
    A --> C["Roll temperature inside the seasonal range"]
    A --> D["Roll wind band from windProfile"]
    B --> E["Reinterpretation pass"]
    C --> E
    D --> E
    E --> F["Resolved weather - id, label, icon, temperature, wind, cloud cover"]
    F --> G["Serialize to every connected client"]
```

### Decisions recorded (step 8, open questions 1–3)

**Model: Option C.** Built exactly as described above, in `modules/weatherModule.js`. Each weather cycle rolls the discrete state, a temperature inside the region's seasonal range, and a wind band from the region's `windProfile`, then runs the reinterpretation pass: precipitation at or below freezing becomes `snow` (if the region has it), `snow` above `SNOW_TO_RAIN_C` (3°C) becomes `rain` (if the region has it), `snow` under `strong` or `gale` wind becomes `blizzard` (if the region has it), and `gale` wind on a clear/partly-cloudy/overcast sky becomes `sandstorm` in a region that has one. Every rule is guarded by whether the target state actually exists in the current region's table, so a rule that doesn't apply there — coastal has no snow, arid-highland has no blizzard — is just a no-op. Cloud cover is a fixed lookup keyed by whichever state survives the pass. The thresholds above are a first pass, not physics; retune them once you've run a season at the table.

**GM control: separate temperature and wind controls (open question 2, answered).** The GM chose the fuller option over "name only, engine fills axes in." Weather name, temperature, and wind each carry their own independent manual-lock flag (`manualWeatherLock`, `manualTemperatureLock`, `manualWindLock`), set via `weather.setTemperature` / `weather.setWind` alongside the existing `weather.setWeather`, and released independently via `weather.releaseTemperatureLock` / `weather.releaseWindLock` / `weather.releaseWeatherLock`. Locking the name only skips the reinterpretation pass for the name; temperature and wind still roll on their own schedule unless separately locked, and a locked storm genuinely can keep drifting warmer or colder overnight if temperature isn't also locked. Switching region clears all three locks, matching the "weather behaviour resets when you leave" premise from step 7. The GM panel's Region & Weather section exposes matching Set/Auto controls for temperature and wind, plus read-only cloud cover and snow depth readouts.

**Snow accumulation: simulated exactly, not capped (open question 3, answered).** `snowAccumulation` (cm) builds while the current weather is `snow` or `blizzard` and the temperature is at or below freezing, at `0.4` cm/hour for snow and `1.2` cm/hour for blizzard, and melts at `0.25` cm per degree Celsius per hour whenever the temperature is above freezing. The update runs off elapsed game-hours since the last check, computed on every `clock-timeJumped` event — which fires from the server's once-a-second tick as well as an explicit clock jump — so a GM jumping the clock forward three days mid-blizzard gets three real days of accumulation math, deliberately uncapped, rather than a number clamped to some "reasonable" ceiling. The floor is 0 (it can't melt past bare ground). These rates are a starting guess for what reads as "deep" at the table, not measured physics — retune `SNOW_BUILD_RATE_CM_PER_HOUR` and `SNOW_MELT_RATE_CM_PER_HOUR_PER_DEGREE` in `modules/weatherModule.js` once a winter has actually been run.
