// SoundUI (GM panel) — shows the current ambient track and lets the GM
// override it (for a set-piece scene) or clear back to automatic, plus
// two buttons to test the one-shot stings without waiting for the real
// trigger.
(function () {
  const AMBIENT_OPTIONS = [
    'day-calm', 'day-rain', 'day-storm', 'day-snow',
    'night-calm', 'night-rain', 'night-storm', 'night-snow'
  ];

  const SoundUI = {
    id: 'sound',
    name: 'Sound',
    send: null,
    ambientLabel: null,
    overrideSelect: null,

    mount(container) {
      const section = document.createElement('section');
      section.className = 'panel';
      section.id = 'sound-panel';
      section.innerHTML = `
        <h2>Sound</h2>
        <div class="row">
          <span class="row-label">Ambient track:</span>
          <span id="ambient-label">-</span>
        </div>
        <div class="row">
          <select id="ambient-override-select">
            <option value="">(automatic)</option>
            ${AMBIENT_OPTIONS.map((id) => `<option value="${id}">${id}</option>`).join('')}
          </select>
          <button id="ambient-override-btn">Set</button>
          <button id="ambient-auto-btn">Auto</button>
        </div>
        <div class="row">
          <button id="test-thunderclap-btn">Test thunderclap</button>
          <button id="test-howl-btn">Test howl</button>
        </div>
      `;
      container.appendChild(section);

      this.ambientLabel = section.querySelector('#ambient-label');
      this.overrideSelect = section.querySelector('#ambient-override-select');

      section.querySelector('#ambient-override-btn').addEventListener('click', () => {
        if (!this.send || !this.overrideSelect.value) return;
        this.send({ type: 'sound.setAmbient', trackId: this.overrideSelect.value });
      });
      section.querySelector('#ambient-auto-btn').addEventListener('click', () => {
        if (!this.send) return;
        this.send({ type: 'sound.clearAmbientOverride' });
      });
      section.querySelector('#test-thunderclap-btn').addEventListener('click', () => {
        if (this.send) this.send({ type: 'sound.queueOneShot', soundId: 'thunderclap' });
      });
      section.querySelector('#test-howl-btn').addEventListener('click', () => {
        if (this.send) this.send({ type: 'sound.queueOneShot', soundId: 'howl' });
      });

      this.root = section;
      return section;
    },

    renderGM(state, send) {
      this.send = send;
      this.ambientLabel.textContent = state.world.presentation.sound.ambientTrackId || '-';
    },

    destroy() {
      if (this.root) this.root.remove();
      this.root = this.ambientLabel = this.overrideSelect = null;
      this.send = null;
    }
  };

  window.WT.registerGMModule(SoundUI);
})();
