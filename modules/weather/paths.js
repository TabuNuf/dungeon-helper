// Every world-state path this module touches. Read this before index.js:
// 700 lines of mean-reverting axis math is a lot to scan for "what does
// weather actually depend on," and the answer is the three entries in READS
// plus the region document.
//
// The split between WEATHER.* and WEATHER.truth.* is the one thing here
// that is not obvious, and it is load-bearing.
//
// Four axes step in big jumps once per cadence, but the display eases
// toward the new value in 15-in-game-minute quanta (see _easedAxisValue in
// index.js). So there are genuinely two values per axis: the simulation's
// ground truth, which policy reads and snow accumulation depends on, and
// the projection every client actually renders. Before world state this
// distinction hid inside serialize(), which quietly emitted the eased
// values while the module kept the raw ones -- convenient, and invisible.
//
// Naming them separately makes it explicit which one a reader wants.
// WEATHER.* is the projection: what the weather looks like right now, and
// what the wire carries. WEATHER.truth.* is where the simulation actually
// is. A client wants the former; a policy decision wants the latter.
//
// Everything not listed under truth has only one value -- snow depth, the
// synthesized name, the phenomenon, the locks -- because nothing about them
// eases.
const WEATHER = {
  // The projection: eased, republished on every clock movement, and the
  // shape the clients read.
  currentWeather: 'environment.weather.currentWeather',
  temperatureC: 'environment.weather.temperatureC',
  cloudCover: 'environment.weather.cloudCover',
  windPct: 'environment.weather.windPct',
  windLevel: 'environment.weather.windLevel',
  lightningIntensity: 'environment.weather.lightningIntensity',
  lightningActive: 'environment.weather.lightningActive',
  precipitation: 'environment.weather.precipitation',
  activePhenomenonId: 'environment.weather.activePhenomenonId',
  snowAccumulation: 'environment.weather.snowAccumulation',
  forecastPending: 'environment.weather.forecastPending',

  // GM overrides. World state rather than scratch: a lock is a deliberate
  // choice and losing it on restart would be a bug, not a cosmetic reset.
  manualTemperatureLock: 'environment.weather.manualTemperatureLock',
  manualCloudLock: 'environment.weather.manualCloudLock',
  manualWindLock: 'environment.weather.manualWindLock',
  manualLightningLock: 'environment.weather.manualLightningLock',
  manualPhenomenonLock: 'environment.weather.manualPhenomenonLock',

  // Ground truth. Stepped once per cadence, never eased.
  truth: {
    temperatureC: 'environment.weather.truth.temperatureC',
    cloudCover: 'environment.weather.truth.cloudCover',
    windPct: 'environment.weather.truth.windPct',
    lightningIntensity: 'environment.weather.truth.lightningIntensity',
    precipitation: 'environment.weather.truth.precipitation',
    lastSnowUpdateGameTime: 'environment.weather.truth.lastSnowUpdateGameTime'
  }
};

const READS = [
  'environment.time.gameTime',
  'environment.season.season',
  'environment.region.regionId'
];

// The scheduler key for the weather cadence. Its deadline lives in world
// state at schedule.weather.cycle, which is why this module no longer
// carries a weatherChangesAtGameTime of its own, no longer repairs it on a
// time jump, and no longer has to decide whether to persist it.
const CYCLE_KEY = 'weather.cycle';

module.exports = { WEATHER, READS, CYCLE_KEY };
