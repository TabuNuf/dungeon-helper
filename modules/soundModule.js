// SoundModule (build-plan step 13). Mostly reactive rather than ticking:
// it listens for weather-changed (added in this step to WeatherModule)
// and clock-dayNightChanged (added in step 12 to SeasonModule, a step
// early, for exactly this) and derives an ambientTrackId from the
// combination of the two. A separate oneShotQueue carries momentary
// stings (a thunderclap off a storm arriving, a howl off a new
// encounter) rather than folding them into the ambient track.
//
// Playback itself is entirely client-side (public/display/modules/sound.js);
// this module only ever names a track id and queues sound ids, never
// touches an <audio> element.
const WEATHER_BUCKET = {
  clear: 'calm',
  'partly-cloudy': 'calm',
  overcast: 'calm',
  fog: 'calm',
  sandstorm: 'calm',
  rain: 'rain',
  storm: 'storm',
  snow: 'snow',
  blizzard: 'snow'
};

class SoundModule {
  id = 'sound';

  constructor() {
    this.ambientTrackId = null;
    // GM override (sound.setAmbient) wins over the computed value until
    // sound.clearAmbientOverride puts it back on autopilot.
    this._manualAmbientOverride = null;
    // Drained by serialize() every broadcast -- see the comment there.
    this.oneShotQueue = [];
  }

  init(ctx) {
    ctx.on('clock-dayNightChanged', () => this._recomputeAmbient(ctx));
    ctx.on('weather-changed', (payload) => this._onWeatherChanged(payload, ctx));
    ctx.on('region-changed', () => this._recomputeAmbient(ctx));
    ctx.on('encounter-added', () => this.queueOneShot('howl'));
    this._recomputeAmbient(ctx);
  }

  tick(ctx) {}

  handleMessage(action, payload, ctx) {
    switch (action) {
      case 'setAmbient':
        this.setAmbient(payload.trackId);
        return true;
      case 'clearAmbientOverride':
        this._manualAmbientOverride = null;
        this._recomputeAmbient(ctx);
        return true;
      case 'queueOneShot':
        this.queueOneShot(payload.soundId);
        return true;
      default:
        return false;
    }
  }

  _bucketFor(weatherId) {
    return WEATHER_BUCKET[weatherId] || 'calm';
  }

  _recomputeAmbient(ctx) {
    if (this._manualAmbientOverride) {
      this.ambientTrackId = this._manualAmbientOverride;
      return;
    }
    const seasonModule = ctx.getModule('season');
    const dayNight = seasonModule && seasonModule.isDaytime === false ? 'night' : 'day';
    const weatherModule = ctx.getModule('weather');
    const bucket =
      weatherModule && weatherModule.currentWeather ? this._bucketFor(weatherModule.currentWeather.id) : 'calm';
    this.ambientTrackId = `${dayNight}-${bucket}`;
  }

  _onWeatherChanged(payload, ctx) {
    this._recomputeAmbient(ctx);
    if (payload && payload.toId === 'storm') this.queueOneShot('thunderclap');
  }

  // A manual override that sticks until explicitly cleared -- for a GM
  // who wants "ominous drone" playing regardless of what the weather or
  // clock say, e.g. for a set-piece scene.
  setAmbient(trackId) {
    const text = String(trackId || '').trim();
    if (!text) return;
    this._manualAmbientOverride = text;
    this.ambientTrackId = text;
  }

  queueOneShot(soundId) {
    if (!soundId) return;
    this.oneShotQueue.push(soundId);
  }

  // Side-effecting on purpose: every connected client gets exactly one
  // broadcast built from exactly one serialize() call (see server.js's
  // broadcast()), so draining the queue here means each sting is sent
  // once and only once, to whoever happens to be connected at that
  // moment -- a late-joining tablet shouldn't catch up on stings from
  // before it connected, the same reasoning WeatherModule's
  // forecastPending applies to not exposing raw schedule state.
  serialize() {
    const queue = this.oneShotQueue;
    this.oneShotQueue = [];
    return {
      ambientTrackId: this.ambientTrackId,
      oneShotQueue: queue
    };
  }
}

module.exports = { SoundModule };
