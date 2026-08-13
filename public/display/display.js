(function () {
  const $ = (id) => document.getElementById(id);

  const el = {
    sky: $('sky'),
    stars: $('stars'),
    celestial: $('celestial'),
    clouds: $('clouds-layer'),
    precip: $('precip-layer'),
    fog: $('fog-layer'),
    flash: $('flash-layer'),
    clockTime: $('clock-time'),
    dateStr: $('date-str'),
    seasonStr: $('season-str'),
    weatherIcon: $('weather-icon'),
    weatherText: $('weather-text'),
    connStatus: $('connection-status')
  };

  const ICONS = {
    sun: '☀️',
    'partly-cloudy': '🌤️',
    cloud: '☁️',
    rain: '🌧️',
    storm: '⛈️',
    fog: '🌫️',
    snow: '🌨️',
    sandstorm: '💨',
    blizzard: '❄️'
  };

  let latestState = null;
  let baseGameTime = 0;
  let baseReceivedAt = 0;
  let lastRenderedWeatherId = null;
  let flashTimer = null;

  function connect() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}`);

    ws.addEventListener('open', () => {
      el.connStatus.classList.add('hidden');
    });

    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      if (msg.type === 'state') {
        latestState = msg.data;
        baseGameTime = msg.data.time.gameTime;
        baseReceivedAt = performance.now();
      }
    });

    ws.addEventListener('close', () => {
      el.connStatus.classList.remove('hidden');
      setTimeout(connect, 2000);
    });

    ws.addEventListener('error', () => ws.close());
  }

  function currentGameTime() {
    if (!latestState) return Date.now();
    if (!latestState.time.running || latestState.time.speedMultiplier === 0) return baseGameTime;
    const elapsedReal = performance.now() - baseReceivedAt;
    return baseGameTime + elapsedReal * latestState.time.speedMultiplier;
  }

  function clearLayer(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function buildClouds(container, { count, dark, scale }) {
    clearLayer(container);
    for (let i = 0; i < count; i++) {
      const wrapper = document.createElement('div');
      wrapper.className = 'cloud-drift';
      wrapper.style.position = 'absolute';
      wrapper.style.top = `${5 + Math.random() * 35}%`;
      wrapper.style.left = '0';
      const duration = 45 + Math.random() * 40;
      wrapper.style.animationDuration = `${duration}s`;
      wrapper.style.animationDelay = `-${Math.random() * duration}s`;

      const puffs = [
        { dx: 0, dy: 0, w: 14, h: 8 },
        { dx: 8, dy: -3, w: 10, h: 7 },
        { dx: -6, dy: 2, w: 9, h: 6 },
        { dx: 16, dy: 2, w: 8, h: 6 }
      ];
      const s = scale * (0.7 + Math.random() * 0.6);
      puffs.forEach((p) => {
        const puff = document.createElement('div');
        puff.className = 'cloud' + (dark ? ' dark' : '');
        puff.style.width = `${p.w * s}vmin`;
        puff.style.height = `${p.h * s}vmin`;
        puff.style.left = `${p.dx * s}vmin`;
        puff.style.top = `${p.dy * s}vmin`;
        wrapper.appendChild(puff);
      });
      container.appendChild(wrapper);
    }
  }

  function buildRain(container, { count, heavy }) {
    for (let i = 0; i < count; i++) {
      const drop = document.createElement('div');
      drop.className = 'raindrop';
      drop.style.left = `${Math.random() * 100}%`;
      const duration = heavy ? 0.45 + Math.random() * 0.3 : 0.8 + Math.random() * 0.5;
      drop.style.animationDuration = `${duration}s`;
      drop.style.animationDelay = `-${Math.random() * duration}s`;
      drop.style.opacity = String(0.4 + Math.random() * 0.5);
      container.appendChild(drop);
    }
  }

  function buildSnow(container, { count, blizzard }) {
    for (let i = 0; i < count; i++) {
      const flake = document.createElement('div');
      flake.className = 'snowflake';
      flake.style.left = `${Math.random() * 100}%`;
      const duration = blizzard ? 1.5 + Math.random() * 1.5 : 4 + Math.random() * 5;
      flake.style.animationDuration = `${duration}s`;
      flake.style.animationDelay = `-${Math.random() * duration}s`;
      flake.style.setProperty('--drift', `${(blizzard ? 20 : 4) * (Math.random() * 2 - 1)}vw`);
      const size = 0.4 + Math.random() * (blizzard ? 1.2 : 0.8);
      flake.style.width = `${size}vmin`;
      flake.style.height = `${size}vmin`;
      container.appendChild(flake);
    }
  }

  function buildSand(container, { count }) {
    for (let i = 0; i < count; i++) {
      const streak = document.createElement('div');
      streak.className = 'sand-streak';
      streak.style.top = `${Math.random() * 100}%`;
      streak.style.width = `${8 + Math.random() * 18}vw`;
      const duration = 1.2 + Math.random() * 1.6;
      streak.style.animationDuration = `${duration}s`;
      streak.style.animationDelay = `-${Math.random() * duration}s`;
      streak.style.opacity = String(0.3 + Math.random() * 0.5);
      container.appendChild(streak);
    }
  }

  function stopFlashing() {
    if (flashTimer) clearTimeout(flashTimer);
    flashTimer = null;
    el.flash.classList.remove('flashing');
  }

  function scheduleFlash() {
    const delay = 2500 + Math.random() * 6500;
    flashTimer = setTimeout(() => {
      el.flash.classList.add('flashing');
      setTimeout(() => el.flash.classList.remove('flashing'), 120 + Math.random() * 80);
      scheduleFlash();
    }, delay);
  }

  // Rebuild weather effect layers only when the weather category changes,
  // so animations don't restart every render tick.
  function applyWeatherEffects(weatherId) {
    if (weatherId === lastRenderedWeatherId) return;
    lastRenderedWeatherId = weatherId;

    clearLayer(el.clouds);
    clearLayer(el.precip);
    el.fog.className = '';
    stopFlashing();

    const cloudPlans = {
      'partly-cloudy': { count: 3, dark: false, scale: 1 },
      cloud: { count: 6, dark: false, scale: 1.3 },
      rain: { count: 6, dark: true, scale: 1.3 },
      storm: { count: 8, dark: true, scale: 1.6 },
      snow: { count: 5, dark: false, scale: 1.2 },
      blizzard: { count: 7, dark: true, scale: 1.5 }
    };
    if (cloudPlans[weatherId]) buildClouds(el.clouds, cloudPlans[weatherId]);

    if (weatherId === 'rain') buildRain(el.precip, { count: 90, heavy: false });
    if (weatherId === 'storm') {
      buildRain(el.precip, { count: 140, heavy: true });
      scheduleFlash();
    }
    if (weatherId === 'snow') buildSnow(el.precip, { count: 70, blizzard: false });
    if (weatherId === 'blizzard') buildSnow(el.precip, { count: 160, blizzard: true });
    if (weatherId === 'sandstorm') buildSand(el.precip, { count: 40 });

    if (weatherId === 'fog') el.fog.className = 'on';
    if (weatherId === 'sandstorm') el.fog.className = 'sand-on';
    if (weatherId === 'blizzard') el.fog.className = 'blizzard-on';
  }

  function render() {
    if (!latestState) {
      requestAnimationFrame(render);
      return;
    }

    const gameTime = currentGameTime();
    const info = window.WT.describeGameTime(gameTime);

    el.clockTime.textContent = info.timeStr;
    el.dateStr.textContent = info.dateStr;
    el.seasonStr.textContent = info.season;

    // Sky phase.
    let phase = 'sky-night';
    if (info.isDaytime) {
      if (info.dayProgress < 0.12) phase = 'sky-dawn';
      else if (info.dayProgress > 0.88) phase = 'sky-dusk';
      else phase = 'sky-day';
    } else {
      phase = 'sky-night';
    }
    if (!el.sky.classList.contains(phase)) {
      el.sky.className = phase;
    }
    el.stars.classList.toggle('visible', !info.isDaytime);

    // Sun / moon position along a simple arc.
    const progress = info.isDaytime ? info.dayProgress : info.nightProgress;
    const xPct = 8 + progress * 84;
    const yPct = 68 - Math.sin(progress * Math.PI) * 50;
    el.celestial.style.left = `${xPct}%`;
    el.celestial.style.top = `${yPct}%`;
    el.celestial.className = info.isDaytime ? 'sun' : 'moon';

    const obscured = ['overcast', 'storm', 'fog', 'sandstorm', 'blizzard'].includes(
      latestState.weather.currentWeather.id
    );
    el.celestial.style.opacity = obscured ? '0.2' : '1';

    // Weather text + icon.
    el.weatherIcon.textContent = ICONS[latestState.weather.currentWeather.icon] || '';
    el.weatherText.textContent = latestState.weather.currentWeather.label;

    applyWeatherEffects(latestState.weather.currentWeather.id);

    requestAnimationFrame(render);
  }

  connect();
  requestAnimationFrame(render);
})();
