// SoundModule. Reactive rather than ticking: it listens for
// clock-dayNightChanged and weather-changed and derives an ambientTrackId
// from the combination, plus one-shot stings for momentary events (a
// thunderclap off lightning, a howl off a new encounter).
//
// The thunderclap listens for weather-lightningStruck specifically, emitted
// on lightning's false->true edge, rather than for the weather name becoming
// 'storm' -- lightning can fire independently of the display label (dry
// lightning over heavy cloud with no rain), so the sting needs its own hook.
//
// Playback is entirely client-side (public/display/modules/sound.js); this
// module only ever names a track id and queues sound ids, and never touches
// an <audio> element.
//
// Nothing is held here: the ambient track is world state and the stings go
// to the engine's outbox. See paths.js for why those are different places.
const { SOUND, OUTBOX, READS } = require('./paths');
const { SEASON } = require('../season/paths');
const { WEATHER } = require('../weather/paths');

const WEATHER_BUCKET = {
  clear: 'calm',
  'partly-cloudy': 'calm',
  overcast: 'calm',
  fog: 'calm',
  sandstorm: 'calm',
  rain: 'rain',
  storm: 'storm',
  snow: 'snow',
  blizzard: 'snow',
  mixed: 'rain'
};

class SoundModule {
  id = 'sound';

  init(ctx) {
    ctx.world.own(SOUND.ambientTrackId, null);
    ctx.world.own(SOUND.manualOverride, null);
    ctx.world.reads(...READS);

    ctx.on('clock-dayNightChanged', () => this._recomputeAmbient(ctx));
    ctx.on('weather-changed', () => this._recomputeAmbient(ctx));
    ctx.on('region-changed', () => this._recomputeAmbient(ctx));
    ctx.on('weather-lightningStruck', () => ctx.outbox.push(OUTBOX.oneShots, 'thunderclap'));
    ctx.on('encounter-added', () => ctx.outbox.push(OUTBOX.oneShots, 'howl'));
    this._recomputeAmbient(ctx);
  }

  tick(ctx) {}

  handleMessage(action, payload, ctx) {
    switch (action) {
      case 'setAmbient':
        this.setAmbient(payload.trackId, ctx);
        return true;
      case 'clearAmbientOverride':
        ctx.world.set(SOUND.manualOverride, null);
        this._recomputeAmbient(ctx);
        return true;
      case 'queueOneShot':
        ctx.outbox.push(OUTBOX.oneShots, payload.soundId);
        return true;
      default:
        return false;
    }
  }

  _bucketFor(weatherId) {
    return WEATHER_BUCKET[weatherId] || 'calm';
  }

  _recomputeAmbient(ctx) {
    const override = ctx.world.get(SOUND.manualOverride);
    if (override) {
      ctx.world.set(SOUND.ambientTrackId, override);
      return;
    }
    const dayNight = ctx.world.get(SEASON.isDaytime) === false ? 'night' : 'day';
    const weather = ctx.world.get(WEATHER.currentWeather);
    const bucket = weather ? this._bucketFor(weather.id) : 'calm';
    ctx.world.set(SOUND.ambientTrackId, `${dayNight}-${bucket}`);
  }

  // A manual override that sticks until explicitly cleared -- for a GM who
  // wants "ominous drone" playing regardless of what the weather or clock
  // say, e.g. for a set-piece scene.
  setAmbient(trackId, ctx) {
    const text = String(trackId || '').trim();
    if (!text) return;
    ctx.world.set(SOUND.manualOverride, text);
    ctx.world.set(SOUND.ambientTrackId, text);
  }
}

module.exports = { SoundModule, SOUND, OUTBOX };
