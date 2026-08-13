// SeasonalTreeUI — the first piece of scenery, and per build-plan step 9 a
// test of whether the module boundary holds: it reads season, weather, and
// wind (three separate inputs) and stays one self-contained folder that
// can be deleted and re-added without touching anything else (see the
// boundary check in Specification/build-plan.md step 3).
//
// Five things happening in one module, per Specification/seasonal-tree.md:
//   1. a static SVG trunk/branch silhouette with named anchor points
//   2. a canopy of leaves at those anchors, ruffling by --wind
//   3. autumn leaf fall into a litter layer at the bottom
//   4. branch snow at the anchors, driven by snowAccumulation
//   5. a ground pile, also driven by snowAccumulation, sitting over the
//      litter so it buries the fallen leaves
//
// Leaf-fall timing is real-time (setTimeout), the same convention
// WeatherFxUI already uses for its lightning flash — it's ambient, not a
// simulation, so it doesn't need to track game-time speed or survive a
// clock jump frame-accurately. What does need to survive an instantaneous
// multi-season jump (the GM can jump the clock any number of days in one
// message) is the *canopy state*, so season transitions are resolved
// fully from scratch on every change rather than assuming the transition
// arrived one season at a time.
(function () {
  // Percent coordinates (0-100) inside the module's own box, matching the
  // SVG's viewBox="0 0 100 100" one-for-one so leaf/snow elements can be
  // positioned with plain left/top percentages against the same box.
  const ANCHORS = [
    { id: 'b1', x: 30, y: 55 },
    { id: 'b2', x: 68, y: 50 },
    { id: 'b3', x: 50, y: 35 },
    { id: 'b4', x: 20, y: 68 },
    { id: 'b5', x: 78, y: 65 }
  ];

  const LEAVES_PER_ANCHOR = 3;

  const WIND_VALUE = { calm: 0.12, breezy: 0.4, strong: 0.72, gale: 1 };

  const LEAF_COLOR = {
    Spring: '#7cb64a',
    Summer: '#3f8f34',
    Autumn: '#c97a2e',
    Winter: '#3f8f34' // unused while bare, kept so a mid-transition frame isn't colorless
  };

  // Branch snow reaches full opacity/scale at this many cm of
  // accumulation; the ground pile's height is a straight cm-to-vmin scale
  // capped at a max so an uncapped multi-day accumulation (see
  // regions-and-weather.md — the number itself is deliberately not
  // capped) still renders as "very deep" rather than growing off-screen.
  const BRANCH_SNOW_FULL_CM = 8;
  const PILE_VMIN_PER_CM = 0.6;
  const PILE_MAX_VMIN = 26;

  function svgEl(tag, attrs) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const k in attrs) el.setAttribute(k, attrs[k]);
    return el;
  }

  const SeasonalTreeUI = {
    id: 'seasonalTree',
    root: null,
    canopyLayer: null,
    litterLayer: null,
    branchSnowLayer: null,
    groundPile: null,

    canopyLeaves: [], // { el, anchor, fallen }
    fallTimer: null,
    lastSeason: null,
    lastWindLevel: null,

    mount(container) {
      this.root = document.createElement('div');
      this.root.id = 'seasonal-tree';
      this.root.style.setProperty('--wind', String(WIND_VALUE.calm));

      // Litter sits under everything else (leaves that already fell),
      // the pile is added after it so the pile's z-order buries it.
      this.litterLayer = document.createElement('div');
      this.litterLayer.id = 'tree-litter';
      this.root.appendChild(this.litterLayer);

      const svg = svgEl('svg', {
        class: 'tree-svg',
        viewBox: '0 0 100 100',
        preserveAspectRatio: 'none'
      });
      svg.appendChild(svgEl('path', { class: 'tree-trunk', d: 'M50,100 C50,85 50,70 50,58' }));
      svg.appendChild(svgEl('path', { class: 'tree-branch', d: 'M50,58 Q40,57 30,55' }));
      svg.appendChild(svgEl('path', { class: 'tree-branch', d: 'M50,52 Q60,51 68,50' }));
      svg.appendChild(svgEl('path', { class: 'tree-branch', d: 'M50,48 Q50,41 50,35' }));
      svg.appendChild(svgEl('path', { class: 'tree-branch', d: 'M50,64 Q35,66 20,68' }));
      svg.appendChild(svgEl('path', { class: 'tree-branch', d: 'M50,60 Q65,62 78,65' }));
      this.root.appendChild(svg);

      this.branchSnowLayer = document.createElement('div');
      this.branchSnowLayer.id = 'tree-branch-snow';
      ANCHORS.forEach((a) => {
        const blob = document.createElement('div');
        blob.className = 'branch-snow';
        blob.style.left = `${a.x}%`;
        blob.style.top = `${a.y}%`;
        this.branchSnowLayer.appendChild(blob);
        a.snowEl = blob;
      });
      this.root.appendChild(this.branchSnowLayer);

      this.canopyLayer = document.createElement('div');
      this.canopyLayer.id = 'tree-canopy';
      this.root.appendChild(this.canopyLayer);

      this.groundPile = document.createElement('div');
      this.groundPile.id = 'tree-ground-pile';
      this.root.appendChild(this.groundPile);

      container.appendChild(this.root);
      return this.root;
    },

    _buildFullCanopy(season) {
      this.canopyLayer.innerHTML = '';
      this.canopyLeaves = [];
      ANCHORS.forEach((anchor) => {
        for (let i = 0; i < LEAVES_PER_ANCHOR; i++) {
          const el = document.createElement('div');
          el.className = 'leaf';
          const dx = (Math.random() - 0.5) * 12;
          const dy = (Math.random() - 0.5) * 10;
          el.style.left = `${anchor.x + dx}%`;
          el.style.top = `${anchor.y + dy}%`;
          el.style.setProperty('--leaf-color', LEAF_COLOR[season] || LEAF_COLOR.Summer);
          el.style.animationDelay = `-${(Math.random() * 2.6).toFixed(2)}s`;
          this.canopyLayer.appendChild(el);
          this.canopyLeaves.push({ el, anchor, fallen: false });
        }
      });
    },

    _clearFallTimer() {
      if (this.fallTimer) clearTimeout(this.fallTimer);
      this.fallTimer = null;
    },

    // One leaf detaches, animates into the litter layer (or off-screen
    // entirely in a high wind, per the spec's "mostly leave the screen in
    // a gale"), then the next fall is scheduled. Stops on its own once
    // the canopy is empty or the season has moved on.
    _scheduleNextFall() {
      this._clearFallTimer();
      const windValue = WIND_VALUE[this.lastWindLevel] ?? WIND_VALUE.calm;
      const minMs = 900 - windValue * 500;
      const maxMs = 3200 - windValue * 1800;
      const delay = minMs + Math.random() * Math.max(200, maxMs - minMs);
      this.fallTimer = setTimeout(() => this._dropOneLeaf(windValue), delay);
    },

    _dropOneLeaf(windValue) {
      const attached = this.canopyLeaves.filter((l) => !l.fallen);
      if (this.lastSeason !== 'Autumn' || attached.length === 0) return;

      const leaf = attached[Math.floor(Math.random() * attached.length)];
      leaf.fallen = true;

      const sideways = (4 + Math.random() * 10) * (0.4 + windValue) * (Math.random() < 0.5 ? -1 : 1);
      const leavesScreen = windValue > 0.65 && Math.random() < 0.6;
      const travel = leavesScreen ? 70 : 45 + Math.random() * 10;

      leaf.el.style.setProperty('--fall-x', `${sideways * (leavesScreen ? 3 : 1)}vmin`);
      leaf.el.style.setProperty('--fall-y', `${travel}vmin`);
      leaf.el.style.setProperty('--fall-rot', `${180 + Math.random() * 260}deg`);
      leaf.el.style.animationDuration = `${(1.1 + Math.random() * 0.8 - windValue * 0.3).toFixed(2)}s`;
      leaf.el.classList.add('falling');

      const onDone = () => {
        leaf.el.removeEventListener('animationend', onDone);
        if (leaf.el.parentNode) leaf.el.parentNode.removeChild(leaf.el);
        if (!leavesScreen) this._addLitterLeaf();
      };
      leaf.el.addEventListener('animationend', onDone);
      // Belt-and-braces in case animationend doesn't fire (element torn
      // out by a season change mid-flight, or a browser quirk).
      setTimeout(onDone, 2200);

      this._scheduleNextFall();
    },

    _addLitterLeaf() {
      const el = document.createElement('div');
      el.className = 'litter-leaf';
      el.style.left = `${Math.random() * 100}%`;
      el.style.setProperty('--leaf-color', LEAF_COLOR.Autumn);
      el.style.transform = `rotate(${Math.floor(Math.random() * 360)}deg)`;
      this.litterLayer.appendChild(el);
    },

    // Resolved from scratch on every season change rather than assumed to
    // arrive one step at a time, since a GM jump can skip straight from
    // Summer to Winter in one message.
    _onSeasonChange(season) {
      this.lastSeason = season;
      this._clearFallTimer();

      if (season === 'Spring' || season === 'Summer') {
        // New growth: full canopy, litter clears (represents last
        // autumn's leaves having broken down over the winter).
        this.litterLayer.innerHTML = '';
        this._buildFullCanopy(season);
      } else if (season === 'Autumn') {
        // If arriving from a bare winter (or first mount lands here),
        // there's nothing to shed yet — start from a full canopy so
        // there's something to lose over the season.
        if (this.canopyLeaves.length === 0) this._buildFullCanopy('Autumn');
        else this.canopyLeaves.forEach((l) => { l.el.style.setProperty('--leaf-color', LEAF_COLOR.Autumn); });
        this._scheduleNextFall();
      } else if (season === 'Winter') {
        // Bare. Anything still attached goes straight to the ground with
        // no per-leaf animation — this is the path taken by a clock jump
        // that skips Autumn's real-time fall schedule entirely.
        this.canopyLeaves.filter((l) => !l.fallen).forEach(() => this._addLitterLeaf());
        this.canopyLayer.innerHTML = '';
        this.canopyLeaves = [];
      }
    },

    _updateSnow(snowAccumulation) {
      const ratio = Math.max(0, Math.min(1, snowAccumulation / BRANCH_SNOW_FULL_CM));
      ANCHORS.forEach((a) => {
        a.snowEl.style.opacity = String(ratio);
        a.snowEl.style.transform = `translate(-50%, -50%) scale(${0.4 + 0.6 * ratio})`;
      });

      const heightVmin = Math.min(PILE_MAX_VMIN, Math.max(0, snowAccumulation) * PILE_VMIN_PER_CM);
      this.groundPile.style.height = `${heightVmin}vmin`;
    },

    renderDisplay(state, info) {
      const season = state.season.season;
      if (season !== this.lastSeason) this._onSeasonChange(season);

      const windLevel = state.weather.windLevel;
      if (windLevel !== this.lastWindLevel) {
        this.lastWindLevel = windLevel;
        this.root.style.setProperty('--wind', String(WIND_VALUE[windLevel] ?? WIND_VALUE.calm));
      }

      this._updateSnow(state.weather.snowAccumulation ?? 0);
    },

    destroy() {
      this._clearFallTimer();
      if (this.root) this.root.remove();
      this.root = this.canopyLayer = this.litterLayer = this.branchSnowLayer = this.groundPile = null;
      this.canopyLeaves = [];
      this.lastSeason = null;
      this.lastWindLevel = null;
    }
  };

  window.WT.registerDisplayModule(SeasonalTreeUI);
})();
