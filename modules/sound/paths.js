// Every world-state path and outbox path this module touches.
//
// The split between the two is the interesting part. `ambientTrackId` is
// state: it is what is playing right now, it should survive a tablet reload,
// and a client that connects late needs it. `oneShots` are not state at all
// -- a thunderclap is a moment, and replaying one after a restart would be
// wrong. They go through the engine's outbox, delivered once to whoever is
// connected and then dropped. See engine/outbox.js.
const SOUND = {
  ambientTrackId: 'presentation.sound.ambientTrackId',
  // A GM override that sticks until explicitly cleared. World state rather
  // than scratch for the same reason the weather locks are: it is a
  // deliberate choice, and losing it on restart would be a bug.
  manualOverride: 'presentation.sound.manualOverride'
};

const OUTBOX = {
  oneShots: 'presentation.sound.oneShots'
};

const READS = ['environment.season.isDaytime', 'environment.weather.currentWeather'];

module.exports = { SOUND, OUTBOX, READS };
