// Every world-state path this module touches. Owned paths first, then what
// it reads -- read the two lists and you know the module's whole data
// interface without opening index.js.
//
// isDaytime is a discrete, edge-triggered world-state flag recomputed once
// per clock movement, not the continuous per-frame value
// public/shared/format.js derives for sun/moon positioning. Two different
// jobs; see the comment in index.js before assuming one can replace the
// other.
const SEASON = {
  season: 'environment.season.season',
  daylightWindow: 'environment.season.daylightWindow',
  isDaytime: 'environment.season.isDaytime'
};

const READS = ['environment.time.gameTime'];

module.exports = { SEASON, READS };
