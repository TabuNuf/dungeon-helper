// SoundUI — plays whatever SoundModule names, entirely client-side (the
// server only ever names a track id or queues a sound id, per
// modules/soundModule.js). Browser autoplay policy requires a user
// gesture before audio can actually start; this listens for the first
// pointerdown anywhere on the page (the same gesture the
// double-click-to-fullscreen in display.js already relies on covers
// this) and only calls play() once that's happened. Before that, the
// ambient track is loaded and ready but silent, and any one-shot that
// would have played is simply dropped rather than queued for later --
// stings are meant to land at the moment they're for, not catch up.
(function () {
  const AMBIENT_BASE = '/shared/sound/ambient/';
  const ONESHOT_BASE = '/shared/sound/oneshot/';

  const SoundUI = {
    id: 'sound',
    ambientAudio: null,
    interacted: false,
    lastAmbientTrackId: null,
    _onFirstGesture: null,

    mount(container) {
      this.ambientAudio = document.createElement('audio');
      this.ambientAudio.loop = true;
      this.ambientAudio.volume = 0.6;
      this.ambientAudio.preload = 'auto';
      container.appendChild(this.ambientAudio);

      this._onFirstGesture = () => {
        this.interacted = true;
        document.removeEventListener('pointerdown', this._onFirstGesture);
        if (this.ambientAudio.src) this.ambientAudio.play().catch(() => {});
      };
      document.addEventListener('pointerdown', this._onFirstGesture);

      return this.ambientAudio;
    },

    _setAmbient(trackId) {
      this.lastAmbientTrackId = trackId;
      this.ambientAudio.src = `${AMBIENT_BASE}${trackId}.mp3`;
      if (this.interacted) this.ambientAudio.play().catch(() => {});
    },

    _playOneShot(soundId) {
      if (!this.interacted) return;
      const audio = new Audio(`${ONESHOT_BASE}${soundId}.mp3`);
      audio.volume = 0.8;
      audio.play().catch(() => {});
    },

    renderDisplay(state) {
      const sound = state.world.presentation.sound;
      if (!sound) return;
      if (sound.ambientTrackId && sound.ambientTrackId !== this.lastAmbientTrackId) {
        this._setAmbient(sound.ambientTrackId);
      }
      // One-shot stings arrive in the outbox, not in state: they are
      // delivered once, to whoever is connected at that moment, and are
      // absent from every later broadcast. A tablet that joins a second
      // after a thunderclap should not hear it.
      const oneShots = (state.outbox.presentation && state.outbox.presentation.sound) || {};
      (oneShots.oneShots || []).forEach((id) => this._playOneShot(id));
    },

    destroy() {
      if (this._onFirstGesture) document.removeEventListener('pointerdown', this._onFirstGesture);
      if (this.ambientAudio) {
        this.ambientAudio.pause();
        this.ambientAudio.remove();
      }
      this.ambientAudio = null;
      this.lastAmbientTrackId = null;
      this.interacted = false;
      this._onFirstGesture = null;
    }
  };

  window.WT.registerDisplayModule(SoundUI);
})();
