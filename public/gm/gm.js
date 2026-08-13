(function () {
  const $ = (id) => document.getElementById(id);

  const el = {
    connBadge: $('conn-badge'),
    bigTime: $('big-time'),
    bigDate: $('big-date'),
    pauseBtn: $('pause-btn'),
    speedInput: $('speed-input'),
    customJumpValue: $('custom-jump-value'),
    customJumpUnit: $('custom-jump-unit'),
    customJumpBtn: $('custom-jump-btn'),
    setDatetime: $('set-datetime'),
    setDatetimeBtn: $('set-datetime-btn'),
    climateSelect: $('climate-select'),
    currentWeatherLabel: $('current-weather-label'),
    lockBadge: $('lock-badge'),
    autoBtn: $('auto-btn'),
    weatherOptions: $('weather-options'),
    displayUrl: $('display-url'),
    copyUrlBtn: $('copy-url-btn')
  };

  el.displayUrl.value = `${location.protocol}//${location.host}/display`;
  el.copyUrlBtn.addEventListener('click', () => {
    el.displayUrl.select();
    navigator.clipboard?.writeText(el.displayUrl.value).catch(() => {});
  });

  let ws = null;
  let latestState = null;
  let lastClimateId = null;
  let speedInputFocused = false;

  el.speedInput.addEventListener('focus', () => (speedInputFocused = true));
  el.speedInput.addEventListener('blur', () => (speedInputFocused = false));

  function send(msg) {
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  }

  function connect() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}`);

    ws.addEventListener('open', () => {
      el.connBadge.textContent = 'connected';
      el.connBadge.className = 'badge online';
    });

    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      if (msg.type === 'state') {
        latestState = msg.data;
        render();
      }
    });

    ws.addEventListener('close', () => {
      el.connBadge.textContent = 'reconnecting…';
      el.connBadge.className = 'badge offline';
      setTimeout(connect, 2000);
    });

    ws.addEventListener('error', () => ws.close());
  }

  function rebuildClimateSelect() {
    el.climateSelect.innerHTML = '';
    latestState.availableClimates.forEach((c) => {
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = c.name;
      el.climateSelect.appendChild(opt);
    });
    el.climateSelect.value = latestState.climateId;
  }

  function rebuildWeatherOptions() {
    el.weatherOptions.innerHTML = '';
    latestState.weatherOptions.forEach((w) => {
      const btn = document.createElement('button');
      btn.textContent = w.label;
      btn.dataset.weatherId = w.id;
      btn.addEventListener('click', () => send({ type: 'setWeather', weatherId: w.id }));
      el.weatherOptions.appendChild(btn);
    });
  }

  function render() {
    const s = latestState;
    if (!s) return;

    const info = window.WT.describeGameTime(s.gameTime);
    el.bigTime.textContent = info.timeStr;
    el.bigDate.textContent = `${info.dateStr} · ${info.season}`;

    el.pauseBtn.textContent = s.running ? 'Pause' : 'Resume';
    el.pauseBtn.classList.toggle('running', s.running);

    if (!speedInputFocused) el.speedInput.value = s.speedMultiplier;

    if (s.climateId !== lastClimateId) {
      lastClimateId = s.climateId;
      rebuildClimateSelect();
      rebuildWeatherOptions();
    }

    el.currentWeatherLabel.textContent = s.currentWeather.label;
    el.lockBadge.classList.toggle('hidden', !s.manualWeatherLock);
    el.autoBtn.classList.toggle('hidden', !s.manualWeatherLock);

    Array.from(el.weatherOptions.children).forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.weatherId === s.currentWeather.id);
    });
  }

  el.climateSelect.addEventListener('change', () => {
    send({ type: 'setClimate', climateId: el.climateSelect.value });
  });

  el.autoBtn.addEventListener('click', () => send({ type: 'releaseWeatherLock' }));

  el.pauseBtn.addEventListener('click', () => {
    send({ type: 'setRunning', running: !latestState.running });
  });

  el.speedInput.addEventListener('change', () => {
    send({ type: 'setSpeed', speedMultiplier: Number(el.speedInput.value) });
  });

  document.querySelectorAll('[data-jump-hours]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const hours = Number(btn.dataset.jumpHours);
      send({ type: 'jumpMs', ms: hours * 3600 * 1000 });
    });
  });

  el.customJumpBtn.addEventListener('click', () => {
    const value = Number(el.customJumpValue.value) || 0;
    const hours = el.customJumpUnit.value === 'days' ? value * 24 : value;
    send({ type: 'jumpMs', ms: hours * 3600 * 1000 });
  });

  function parseDatetimeLocalAsUTC(str) {
    const [datePart, timePart] = str.split('T');
    const [y, m, d] = datePart.split('-').map(Number);
    const [hh, mm] = timePart.split(':').map(Number);
    return Date.UTC(y, m - 1, d, hh, mm, 0);
  }

  el.setDatetimeBtn.addEventListener('click', () => {
    if (!el.setDatetime.value) return;
    const ms = parseDatetimeLocalAsUTC(el.setDatetime.value);
    send({ type: 'setGameTime', gameTime: ms });
  });

  connect();
})();
