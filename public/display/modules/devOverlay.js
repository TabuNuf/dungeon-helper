// DevOverlayUI — a perspective grid over the scene, toggled with Ctrl+D.
//
// Hidden by default and off the wire entirely: nothing in world state
// reaches it and nothing it does reaches the engine. It exists because
// the scene's depth model (WT.sceneDepth) places the cloud bands, the
// mountain ranges and the vanishing line by arithmetic, and until you can
// see that arithmetic drawn on the scene the only way to check it is to
// squint at a screenshot and guess.
//
// It reads WT.sceneDepth rather than carrying its own copy of the
// numbers, which is the point: if the grid and the scene ever disagreed,
// the grid would be worse than useless.
(function () {
  const DEPTH = window.WT.sceneDepth;
  const BANDS = 6; // matches CLOUD_BAND_COUNT
  const RAYS = 14; // perspective rays fanning out from the vanishing point

  const DevOverlayUI = {
    id: 'devOverlay',
    root: null,
    onKeyDown: null,

    mount(container) {
      this.root = document.createElement('div');
      this.root.id = 'dev-overlay';
      this.root.className = 'hidden';
      this.root.innerHTML = this.buildGrid();
      container.appendChild(this.root);

      // Ctrl+D is the browser's bookmark shortcut, so the default has to
      // go. Bound on the document rather than the scene because the scene
      // never holds focus.
      this.onKeyDown = (event) => {
        if (!event.ctrlKey || event.metaKey || event.altKey) return;
        if (event.key !== 'd' && event.key !== 'D') return;
        event.preventDefault();
        const showing = this.root.classList.toggle('hidden') === false;
        if (showing) this.refreshRanges();
      };
      document.addEventListener('keydown', this.onKeyDown);

      return this.root;
    },

    // Lines are SVG, labels are HTML. The grid is drawn with
    // preserveAspectRatio "none" so a line at y=58 lands on exactly 58%
    // of the scene's height whatever shape the window is -- and text in
    // that same SVG comes out stretched by the identical transform, and
    // clipped off the top edge when its baseline sits above y=0. Plain
    // positioned divs avoid both.
    buildGrid() {
      const vanish = DEPTH.VANISH_PCT;
      const vpx = 50; // the vanishing point sits on the centre line

      // Rays converge on the vanishing point from below it, which is what
      // makes the line read as a horizon rather than as a stripe. They
      // overshoot both edges so the fan fills the frame.
      let rays = '';
      for (let i = 0; i <= RAYS; i++) {
        const x = (i / RAYS) * 200 - 50;
        rays += `<line class="dev-ray" x1="${vpx}" y1="${vanish}" x2="${x}" y2="110"/>`;
      }

      let bands = '';
      let labels = '';
      for (let b = 0; b < BANDS; b++) {
        const depth = b / (BANDS - 1);
        const y = DEPTH.topPct(depth);
        // The furthest band resolves to the vanishing line itself, so its
        // own label would sit under that one. Skip it and let the
        // vanishing line's label speak for both.
        if (depth < 1) {
          bands += `<line class="dev-band" x1="0" y1="${y}" x2="100" y2="${y}"/>`;
          labels += this.label(y,
            `band ${b} · depth ${depth.toFixed(2)} · z ${DEPTH.z(depth)} · ${y.toFixed(1)}%`);
        }
      }

      return (
        '<svg viewBox="0 0 100 100" preserveAspectRatio="none" class="dev-grid-lines">' +
        `<g>${rays}</g><g>${bands}</g>` +
        `<line class="dev-vanish" x1="0" y1="${vanish}" x2="100" y2="${vanish}"/>` +
        `<line class="dev-centre" x1="${vpx}" y1="0" x2="${vpx}" y2="100"/>` +
        '</svg>' +
        '<div class="dev-ranges"></div>' +
        `<div class="dev-labels">${labels}` +
        this.label(vanish, `vanishing line · depth 1.00 · z ${DEPTH.z(1)} · ${vanish}%`, 'vanish') +
        '</div>' +
        '<div class="dev-legend">Ctrl+D — perspective grid' +
        `<br/>vanishing line ${vanish}% · curve ${DEPTH.CURVE}` +
        `<br/>sky z range ${DEPTH.Z_FAR}–${DEPTH.Z_NEAR}</div>`
      );
    },

    // Labels sit above their line, except near the top of the frame where
    // there is no room and they flip below it.
    label(y, text, extra) {
      const below = y < 4;
      const cls = `dev-label${extra ? ' dev-label-' + extra : ''}${below ? ' below' : ''}`;
      return `<div class="${cls}" style="top:${y}%">${text}</div>`;
    },

    // The mountain ranges are read back off the DOM rather than
    // recomputed here. Their positions come from constants in
    // landscape.js, and a grid that carried its own copy of those could
    // disagree with the thing it is supposed to be measuring. Refreshed on
    // every show, so it can't go stale either.
    refreshRanges() {
      const host = this.root.querySelector('.dev-ranges');
      if (!host) return;
      const ranges = Array.from(document.querySelectorAll('.mountain-range'));
      host.innerHTML = ranges.map((range, i) => {
        const top = parseFloat(range.style.top);
        const depth = range.dataset.sceneDepth;
        const z = range.style.zIndex;
        return `<div class="dev-range-line" style="top:${top}%"></div>` +
          `<div class="dev-label dev-label-range" style="top:${top}%">` +
          `range ${i} · depth ${depth} · z ${z} · ${top.toFixed(1)}%</div>`;
      }).join('');
    },

    renderDisplay() {},

    destroy() {
      if (this.onKeyDown) document.removeEventListener('keydown', this.onKeyDown);
      this.onKeyDown = null;
      if (this.root) this.root.remove();
      this.root = null;
    }
  };

  window.WT.registerDisplayModule(DevOverlayUI);
})();
