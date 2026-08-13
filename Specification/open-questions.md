# Open questions

Part of the Weather & Time specification — see `README.md` for the index. Everything here is genuinely undecided; when one gets answered, move the answer into the relevant file (noted below) and remove or update the entry here rather than leaving both versions around.

**1. Which weather-axes model?** A, B or C in `regions-and-weather.md`. C is the recommendation, but it's a real fork and the answer changes how much of the corresponding build step there is. If C, the specific thresholds still need a pass — what temperature turns rain into snow, what wind level turns snow into a blizzard — and those are worth setting by feel at the table rather than by physics.

**2. What does the GM's weather control do once axes exist?** Today the GM picks a named weather state and it locks. With temperature and wind in the mix, does the GM still pick only the name and let the engine fill in plausible axes, or do wind and temperature get their own controls? And does locking the weather also lock the temperature, or should a locked storm still be allowed to cool off overnight? Affects `regions-and-weather.md` and the GM panel's UI module.

**3. How does snow accumulate and melt?** How many game hours of snowfall make a pile that reads as "deep"? What temperature and how long does it take to melt? And when you jump the clock forward three days in the middle of a blizzard, should the app simulate three days of accumulation, or is the pile capped at something reasonable? These are three numbers and one rule, but they're the difference between the pile in `seasonal-tree.md` reading as meaningful and reading as random.

