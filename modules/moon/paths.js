// Every world-state path this module touches.
//
// window is deliberately not derived from the season's daylightWindow: the
// whole point of the moon is a second body with its own schedule. It reads
// gameTime and nothing else.
const MOON = {
  phase: 'environment.moon.phase',
  phaseName: 'environment.moon.phaseName',
  window: 'environment.moon.window'
};

const READS = ['environment.time.gameTime'];

module.exports = { MOON, READS };
