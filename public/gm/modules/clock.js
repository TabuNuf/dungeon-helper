// ClockUI — the big time/date readout, pause/resume, speed control, jump
// buttons, and the set-exact-time control.
(function () {
  function parseDatetimeLocalAsUTC(str) {
    const [datePart, timePart] = str.split('T');
    const [y, m, d] = datePart.split('-').map(Number);
    const [hh, mm] = timePart.split(':').map(Number);
    return Date.UTC(y, m - 1, d, hh, mm, 0);
  }

  const ClockUI = {
    id: 'clock',
    name: 'Session Clock',
    send: null,
    bigTime: null,
    bigDate: null,
    pauseBtn: null,
    speedInput: null,
    speedInputFocused: false,

    mount(container) {
      const section = document.createElement('section');
      section.className = 'panel';
      section.id = 'clock-panel';
      section.innerHTML = `
        <h2>Session Clock</h2>
        <div class="readout">
          <div id="big-time">--:--</div>
          <div id="big-date">-</div>
        </div>
        <div class="row">
          <button id="pause-btn" class="toggle-btn">Pause</button>
          <label class="speed-label">
            1 real minute =
            <input type="number" id="speed-input" min="0" step="1" value="30" />
            game minutes
          </label>
        </div>
        <div class="row jump-row">
          <span class="row-label">Jump forward:</span>
          <button data-jump-hours="1">+1 hr</button>
          <button data-jump-hours="6">+6 hrs</button>
          <button data-jump-hours="12">+12 hrs</button>
          <button data-jump-hours="24">+1 day</button>
          <button data-jump-hours="240">+10 days</button>
        </div>
        <div class="row custom-jump-row">
          <span class="row-label">Custom:</span>
          <input type="number" id="custom-jump-value" min="0" step="1" value="1" />
          <select id="custom-jump-unit">
            <option value="hours">hours</option>
            <option value="days">days</option>
          </select>
          <button id="custom-jump-btn">Jump</button>
        </div>
        <div class="row set-time-row">
          <span class="row-label">Set exact time:</span>
          <input type="datetime-local" id="set-datetime" />
          <button id="set-datetime-btn">Set</button>
        </div>
      `;
      container.appendChild(section);

      this.bigTime = section.querySelector('#big-time');
      this.bigDate = section.querySelector('#big-date');
      this.pauseBtn = section.querySelector('#pause-btn');
      this.speedInput = section.querySelector('#speed-input');
      const customJumpValue = section.querySelector('#custom-jump-value');
      const customJumpUnit = section.querySelector('#custom-jump-unit');
      const customJumpBtn = section.querySelector('#custom-jump-btn');
      const setDatetime = section.querySelector('#set-datetime');
      const setDatetimeBtn = section.querySelector('#set-datetime-btn');

      this.speedInput.addEventListener('focus', () => (this.speedInputFocused = true));
      this.speedInput.addEventListener('blur', () => (this.speedInputFocused = false));

      this.pauseBtn.addEventListener('click', () => {
        if (!this.send) return;
        this.send({ type: 'time.setRunning', running: !this.lastRunning });
      });

      this.speedInput.addEventListener('change', () => {
        if (!this.send) return;
        this.send({ type: 'time.setSpeed', speedMultiplier: Number(this.speedInput.value) });
      });

      section.querySelectorAll('[data-jump-hours]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (!this.send) return;
          const hours = Number(btn.dataset.jumpHours);
          this.send({ type: 'time.jumpMs', ms: hours * 3600 * 1000 });
        });
      });

      customJumpBtn.addEventListener('click', () => {
        if (!this.send) return;
        const value = Number(customJumpValue.value) || 0;
        const hours = customJumpUnit.value === 'days' ? value * 24 : value;
        this.send({ type: 'time.jumpMs', ms: hours * 3600 * 1000 });
      });

      setDatetimeBtn.addEventListener('click', () => {
        if (!setDatetime.value || !this.send) return;
        const ms = parseDatetimeLocalAsUTC(setDatetime.value);
        this.send({ type: 'time.setGameTime', gameTime: ms });
      });

      this.root = section;
      return section;
    },

    renderGM(state, send) {
      this.send = send;
      const { time, season, moon } = state.world.environment;

      this.lastRunning = time.running;

      const info = window.WT.describeGameTime(time.gameTime, season.daylightWindow, time);
      this.bigTime.textContent = info.timeStr;
      this.bigDate.textContent = `${info.dateStr} · ${season.season} · ${moon.phaseName}`;

      this.pauseBtn.textContent = time.running ? 'Pause' : 'Resume';
      this.pauseBtn.classList.toggle('running', time.running);

      if (!this.speedInputFocused) this.speedInput.value = time.speedMultiplier;
    },

    destroy() {
      if (this.root) this.root.remove();
      this.root = this.bigTime = this.bigDate = this.pauseBtn = this.speedInput = null;
      this.send = null;
    }
  };

  window.WT.registerGMModule(ClockUI);
})();
