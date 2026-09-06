// SeasonalTreeUI — the first piece of scenery, and per build-plan step 9 a
// test of whether the module boundary holds: it reads season, weather, and
// wind (three separate inputs) and stays one self-contained folder that
// can be deleted and re-added without touching anything else (see the
// boundary check in Specification/build-plan.md step 3).
//
// Four things happening in one module, per Specification/seasonal-tree.md:
//   1. a procedurally-branching SVG silhouette (two copies, one per side
//      of the screen, mirrored) with per-branch anchor points
//   2. a canopy of leaf clusters at those anchors, rustling by wind
//   3. autumn leaf fall into a litter layer at the bottom
//   4. branch snow at the anchors, driven by snowAccumulation
//
// The ground pile that used to be a fifth thing here — a small mound
// inside this module's own bottom-right box — moved out to its own
// module, GroundSnowUI (public/display/modules/groundSnow.js), so the
// pile can span the full width of the screen instead of being scoped to
// wherever the tree happens to sit. This module still owns branch snow,
// since that's genuinely part of the tree.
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
  // The branch silhouette is generated once, procedurally, into an
  // abstract coordinate space (viewBox units, not tied to any one
  // instance's on-screen size) and then built into DOM twice — once per
  // side of the screen — so both trees are the same shape, per the
  // redesign decision ("same tree simply mirrored"), not two independent
  // random trees. Coordinates use a portrait-ish box (matching the bare
  // silhouette reference) with the trunk inset from one edge; overflow is
  // left visible so canopy/branches can spread past the box's own edges
  // and get clipped by the screen edge itself rather than by the SVG.
  const VB_W = 80;
  const VB_H = 100;
  const TRUNK_X = 16;
  const TRUNK_Y = 100;
  const TRUNK_LENGTH = 30;
  const MAX_DEPTH = 4; // 0 trunk, 1 limb, 2 branch, 3 sub-branch, 4 twig (terminal)
  const CHILD_COUNTS = [3, 3, 3, 2]; // indexed by parent depth (0..MAX_DEPTH-1)
  const STROKE_WIDTH = [3.4, 2.2, 1.4, 0.8, 0.45]; // indexed by depth
  const SWAY_MULT = [0.05, 0.3, 0.65, 1.0, 1.4]; // how much this depth's own rotation contributes; compounds down the chain
  const SWAY_DURATION = [5.5, 4.2, 3.0, 2.1, 1.4]; // seconds, indexed by depth
  const MIN_LENGTH = 2.5;
  const EARLY_STOP_DEPTH = 3;
  const EARLY_STOP_CHANCE = 0.12;

  const LEAVES_PER_ANCHOR = 2; // overlapping cluster-blobs per twig tip, so neighboring anchors merge into one dense mass instead of leaving gaps

  const WIND_BASE_DEG = 6; // depth-mult * windPct * this = a branch generation's own max rotation

  const LEAF_COLOR = {
    Spring: '#7cb64a',
    Summer: '#3f8f34',
    Autumn: '#c97a2e',
    Winter: '#3f8f34' // unused while bare, kept so a mid-transition frame isn't colorless
  };

  // Branch snow reaches full opacity/scale at this many cm of
  // accumulation. (The ground pile's own cm-to-vmin scale and cap now
  // live in groundSnow.js, alongside the layer they size.)
  const BRANCH_SNOW_FULL_CM = 8;

  function svgEl(tag, attrs) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const k in attrs) el.setAttribute(k, attrs[k]);
    return el;
  }

  // One recursive walk, seeded once at script load, shared by both tree
  // instances. `nodes` is in parent-before-child order (recursion pushes
  // a node before recursing into its children), which is what lets
  // buildSvgFromNodes() build the nested <g> chain in one forward pass.
  function generateBranchData() {
    const nodes = [];
    const anchors = [];
    let counter = 0;

    function recurse(x, y, angleDeg, length, depth, parentId) {
      const id = counter++;
      const wobble = (Math.random() - 0.5) * length * 0.25;
      const rad = (angleDeg * Math.PI) / 180;
      const endX = x + Math.sin(rad) * length;
      const endY = y - Math.cos(rad) * length;
      const midX = (x + endX) / 2 + wobble;
      const midY = (y + endY) / 2;
      nodes.push({ id, parentId, depth, x, y, endX, endY, midX, midY });

      const stopEarly =
        depth >= EARLY_STOP_DEPTH && Math.random() < EARLY_STOP_CHANCE;
      const terminal = depth >= MAX_DEPTH || length < MIN_LENGTH || stopEarly;

      if (terminal) {
        anchors.push({ id: `a${id}`, x: endX, y: endY, depth, branchId: id });
        return;
      }

      const branchCount = CHILD_COUNTS[depth] ?? 2;
      const spread = 34 + depth * 7 + Math.random() * 10;
      for (let i = 0; i < branchCount; i++) {
        const t = branchCount === 1 ? 0 : i / (branchCount - 1) - 0.5;
        const childAngle = Math.max(
          -95,
          Math.min(95, angleDeg + t * spread + (Math.random() - 0.5) * 14)
        );
        const childLength = length * (0.6 + Math.random() * 0.12);
        recurse(endX, endY, childAngle, childLength, depth + 1, id);
      }
    }

    recurse(TRUNK_X, TRUNK_Y, 0, TRUNK_LENGTH, 0, null);
    return { nodes, anchors };
  }

  const BRANCH_DATA = generateBranchData();

  // Builds a fresh DOM copy of the shared branch geometry. Each branch
  // generation's rotation is applied via its own nested <g>, with
  // transform-origin pinned to that branch's start point (view-box units,
  // via CSS `transform-box: view-box`) — since children are nested inside
  // their parent's <g>, a twig's sway compounds on top of its branch's,
  // which compounds on top of its limb's, and so on: "the further from
  // the trunk, the more it moves" falls out of plain SVG transform
  // nesting rather than needing any actual inverse-kinematics math.
  function buildSvgFromNodes(nodes) {
    const svg = svgEl('svg', {
      class: 'tree-svg',
      viewBox: `0 0 ${VB_W} ${VB_H}`,
      preserveAspectRatio: 'none'
    });
    const gById = new Map();
    nodes.forEach((n) => {
      const g = svgEl('g', { class: 'tree-branch-group' });
      g.style.transformOrigin = `${n.x}px ${n.y}px`;
      g.style.setProperty('--depth-mult', String(SWAY_MULT[n.depth] ?? 0));
      g.style.animationDuration = `${(SWAY_DURATION[n.depth] ?? 2) - (n.id % 5) * 0.07}s`;
      g.style.animationDelay = `-${(n.id % 17) * 0.13}s`;

      const path = svgEl('path', {
        class: n.depth === 0 ? 'tree-trunk' : 'tree-branch',
        d: `M${n.x},${n.y} Q${n.midX},${n.midY} ${n.endX},${n.endY}`
      });
      path.style.strokeWidth = String(STROKE_WIDTH[n.depth] ?? 0.6);
      g.appendChild(path);

      const parentG = n.parentId == null ? svg : gById.get(n.parentId);
      parentG.appendChild(g);
      gById.set(n.id, g);
    });
    return svg;
  }

  // A handful of same-color offset circles via box-shadow, so one div
  // reads as a small lumpy cluster of foliage rather than a single
  // perfect blob — cheap (no extra DOM), and matches the reference
  // canopy's clustered/scalloped look.
  function clusterShadow() {
    const n = 3 + Math.floor(Math.random() * 3);
    const parts = [];
    for (let i = 0; i < n; i++) {
      const dx = (Math.random() - 0.5) * 5.2;
      const dy = (Math.random() - 0.5) * 4.6;
      parts.push(`${dx.toFixed(2)}vh ${dy.toFixed(2)}vh 0 0.5vh var(--leaf-color)`);
    }
    return parts.join(', ');
  }

  function anchorPct(anchor) {
    return { leftPct: (anchor.x / VB_W) * 100, topPct: (anchor.y / VB_H) * 100 };
  }

  const SeasonalTreeUI = {
    id: 'seasonalTree',
    instances: [],

    canopyLeaves: [], // kept for API shape parity; unused (see instance.canopyLeaves)
    lastSeason: null,
    lastWindPct: null,

    mount(container) {
      this.instances = ['left', 'right'].map((side) => this._mountOne(container, side));
      return this.instances.map((inst) => inst.root);
    },

    _mountOne(container, side) {
      const root = document.createElement('div');
      root.className = `seasonal-tree seasonal-tree--${side}`;
      root.style.setProperty('--wind', '0.12');

      const litterLayer = document.createElement('div');
      litterLayer.className = 'tree-litter';
      root.appendChild(litterLayer);

      const svg = buildSvgFromNodes(BRANCH_DATA.nodes);
      root.appendChild(svg);

      const branchSnowLayer = document.createElement('div');
      branchSnowLayer.className = 'tree-branch-snow';
      const anchors = BRANCH_DATA.anchors.map((a) => ({ ...a }));
      anchors.forEach((a) => {
        const { leftPct, topPct } = anchorPct(a);
        const blob = document.createElement('div');
        blob.className = 'branch-snow';
        blob.style.left = `${leftPct}%`;
        blob.style.top = `${topPct}%`;
        branchSnowLayer.appendChild(blob);
        a.snowEl = blob;
      });
      root.appendChild(branchSnowLayer);

      const canopyLayer = document.createElement('div');
      canopyLayer.className = 'tree-canopy';
      root.appendChild(canopyLayer);

      container.appendChild(root);

      return {
        side,
        root,
        canopyLayer,
        litterLayer,
        branchSnowLayer,
        anchors,
        canopyLeaves: [],
        fallTimer: null,
        lastSeason: null,
        lastWindPct: null
      };
    },

    _buildFullCanopy(inst, season) {
      inst.canopyLayer.innerHTML = '';
      inst.canopyLeaves = [];
      inst.anchors.forEach((anchor) => {
        for (let i = 0; i < LEAVES_PER_ANCHOR; i++) {
          const { leftPct, topPct } = anchorPct(anchor);
          const el = document.createElement('div');
          el.className = 'leaf-cluster';
          const dx = (Math.random() - 0.5) * 4;
          const dy = (Math.random() - 0.5) * 3.4;
          el.style.left = `${leftPct + dx}%`;
          el.style.top = `${topPct + dy}%`;
          el.style.setProperty('--leaf-color', LEAF_COLOR[season] || LEAF_COLOR.Summer);
          el.style.setProperty('--leaf-scale', (0.8 + Math.random() * 0.5).toFixed(2));
          el.style.boxShadow = clusterShadow();
          el.style.animationDelay = `-${(Math.random() * 2.6).toFixed(2)}s`;
          inst.canopyLayer.appendChild(el);
          inst.canopyLeaves.push({ el, anchor, fallen: false });
        }
      });
    },

    _clearFallTimer(inst) {
      if (inst.fallTimer) clearTimeout(inst.fallTimer);
      inst.fallTimer = null;
    },

    // One leaf detaches, animates into the litter layer (or off-screen
    // entirely in a high wind, per the spec's "mostly leave the screen in
    // a gale"), then the next fall is scheduled. Stops on its own once
    // the canopy is empty or the season has moved on.
    _scheduleNextFall(inst) {
      this._clearFallTimer(inst);
      const windPct = inst.lastWindPct ?? 0.12;
      const minMs = 900 - windPct * 500;
      const maxMs = 3200 - windPct * 1800;
      const delay = minMs + Math.random() * Math.max(200, maxMs - minMs);
      inst.fallTimer = setTimeout(() => this._dropOneLeaf(inst, windPct), delay);
    },

    _dropOneLeaf(inst, windPct) {
      const attached = inst.canopyLeaves.filter((l) => !l.fallen);
      if (inst.lastSeason !== 'Autumn' || attached.length === 0) return;

      const leaf = attached[Math.floor(Math.random() * attached.length)];
      leaf.fallen = true;

      const sideways = (4 + Math.random() * 10) * (0.4 + windPct) * (Math.random() < 0.5 ? -1 : 1);
      const leavesScreen = windPct > 0.65 && Math.random() < 0.6;
      const travel = leavesScreen ? 70 : 45 + Math.random() * 10;

      leaf.el.style.setProperty('--fall-x', `${sideways * (leavesScreen ? 3 : 1)}vh`);
      leaf.el.style.setProperty('--fall-y', `${travel}vh`);
      leaf.el.style.setProperty('--fall-rot', `${180 + Math.random() * 260}deg`);
      leaf.el.style.animationDuration = `${(1.1 + Math.random() * 0.8 - windPct * 0.3).toFixed(2)}s`;
      leaf.el.classList.add('falling');

      const onDone = () => {
        leaf.el.removeEventListener('animationend', onDone);
        if (leaf.el.parentNode) leaf.el.parentNode.removeChild(leaf.el);
        if (!leavesScreen) this._addLitterLeaf(inst);
      };
      leaf.el.addEventListener('animationend', onDone);
      // Belt-and-braces in case animationend doesn't fire (element torn
      // out by a season change mid-flight, or a browser quirk).
      setTimeout(onDone, 2200);

      this._scheduleNextFall(inst);
    },

    _addLitterLeaf(inst) {
      const el = document.createElement('div');
      el.className = 'litter-leaf';
      el.style.left = `${Math.random() * 100}%`;
      el.style.setProperty('--leaf-color', LEAF_COLOR.Autumn);
      el.style.transform = `rotate(${Math.floor(Math.random() * 360)}deg)`;
      inst.litterLayer.appendChild(el);
    },

    // Resolved from scratch on every season change rather than assumed to
    // arrive one step at a time, since a GM jump can skip straight from
    // Summer to Winter in one message.
    _onSeasonChange(inst, season) {
      inst.lastSeason = season;
      this._clearFallTimer(inst);

      if (season === 'Spring' || season === 'Summer') {
        // New growth: full canopy, litter clears (represents last
        // autumn's leaves having broken down over the winter).
        inst.litterLayer.innerHTML = '';
        this._buildFullCanopy(inst, season);
      } else if (season === 'Autumn') {
        // If arriving from a bare winter (or first mount lands here),
        // there's nothing to shed yet — start from a full canopy so
        // there's something to lose over the season.
        if (inst.canopyLeaves.length === 0) this._buildFullCanopy(inst, 'Autumn');
        else inst.canopyLeaves.forEach((l) => { l.el.style.setProperty('--leaf-color', LEAF_COLOR.Autumn); });
        this._scheduleNextFall(inst);
      } else if (season === 'Winter') {
        // Bare. Anything still attached goes straight to the ground with
        // no per-leaf animation — this is the path taken by a clock jump
        // that skips Autumn's real-time fall schedule entirely.
        inst.canopyLeaves.filter((l) => !l.fallen).forEach(() => this._addLitterLeaf(inst));
        inst.canopyLayer.innerHTML = '';
        inst.canopyLeaves = [];
      }
    },

    _updateSnow(inst, snowAccumulation) {
      const ratio = Math.max(0, Math.min(1, snowAccumulation / BRANCH_SNOW_FULL_CM));
      inst.anchors.forEach((a) => {
        a.snowEl.style.opacity = String(ratio);
        a.snowEl.style.transform = `translate(-50%, -50%) scale(${0.4 + 0.6 * ratio})`;
      });
    },

    renderDisplay(state) {
      const season = state.world.environment.season.season;
      const windPct = state.world.environment.weather.windPct ?? 0.12;
      const snowAccumulation = state.world.environment.weather.snowAccumulation ?? 0;

      this.instances.forEach((inst) => {
        if (season !== inst.lastSeason) this._onSeasonChange(inst, season);

        if (windPct !== inst.lastWindPct) {
          inst.lastWindPct = windPct;
          inst.root.style.setProperty('--wind', String(windPct));
        }

        this._updateSnow(inst, snowAccumulation);
      });
    },

    destroy() {
      this.instances.forEach((inst) => {
        this._clearFallTimer(inst);
        if (inst.root) inst.root.remove();
      });
      this.instances = [];
    }
  };

  window.WT.registerDisplayModule(SeasonalTreeUI);
})();
