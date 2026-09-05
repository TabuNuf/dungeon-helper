// GM panel pages — the left sidebar and per-page tile layout.
//
// Every registered UI module stays mounted and keeps receiving renderGM
// for the whole session, exactly as before; a page only decides which
// tiles are *visible* and in what order. Hiding is a CSS class, never an
// unmount, because world state doesn't stop when the GM looks away.
//
// Layout lives in this browser's localStorage, not on the server: the GM
// panel is always the same laptop, so there's nothing to sync.
//
// A module absent from a page's `tiles` array is hidden on that page.
// That one rule is also the migration story — a module added later shows
// up nowhere until the GM deliberately enables it, with no versioning.
(function () {
  const STORAGE_KEY = 'wt.gm.pages.v1';

  // Tiles a page starts with, by module id. Modules not listed here are
  // hidden on that page.
  const STARTER_PAGES = [
    { id: 'travel', name: 'Travel', tiles: ['clock', 'region', 'weather', 'food', 'encounter'] },
    { id: 'combat', name: 'Combat', tiles: ['battle', 'characters', 'treasure'] },
    { id: 'downtime', name: 'Downtime', tiles: ['clock', 'characters', 'food', 'treasure'] },
    { id: 'setup', name: 'Setup', tiles: ['connection', 'theme', 'sound', 'region'] }
  ];

  function defaultState() {
    return {
      version: 1,
      collapsed: false,
      activePageId: STARTER_PAGES[0].id,
      pages: STARTER_PAGES.map((p) => ({
        id: p.id,
        name: p.name,
        tiles: p.tiles.map((moduleId) => ({ moduleId, visible: true }))
      }))
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.pages)) return defaultState();
      return parsed;
    } catch (err) {
      return defaultState();
    }
  }

  function newId() {
    return `page-${Date.now().toString(36)}`;
  }

  const GMPages = {
    container: null,
    modules: [],
    state: null,
    editing: false,
    draggingId: null,
    sidebar: null,
    pageList: null,
    editBtn: null,

    init(container, modules) {
      this.container = container;
      this.modules = modules;
      this.state = load();
      if (!this.activePage()) {
        this.state.activePageId = this.state.pages.length ? this.state.pages[0].id : null;
      }
      this.buildSidebar();
      this.bindDragging();
      document.body.classList.toggle('sidebar-collapsed', !!this.state.collapsed);
      this.renderSidebar();
      this.applyLayout();
    },

    save() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
      } catch (err) {
        /* storage full or blocked: the layout just won't survive a reload */
      }
    },

    activePage() {
      return this.state.pages.find((p) => p.id === this.state.activePageId) || null;
    },

    // Every registered module, in the active page's order: tiles the page
    // knows about first, then anything it doesn't, in registration order.
    orderedModules() {
      const page = this.activePage();
      if (!page) return this.modules.slice();
      const known = [];
      page.tiles.forEach((tile) => {
        const mod = this.modules.find((m) => m.id === tile.moduleId);
        if (mod && !known.includes(mod)) known.push(mod);
      });
      return known.concat(this.modules.filter((m) => !known.includes(m)));
    },

    tileEntry(page, moduleId) {
      return page ? page.tiles.find((t) => t.moduleId === moduleId) || null : null;
    },

    elementsFor(moduleId) {
      return Array.from(this.container.querySelectorAll(`[data-module-id="${moduleId}"]`));
    },

    // ---- layout ----------------------------------------------------

    applyLayout() {
      const page = this.activePage();
      this.orderedModules().forEach((mod, index) => {
        const entry = this.tileEntry(page, mod.id);
        const visible = this.editing ? true : !!(entry && entry.visible);
        this.elementsFor(mod.id).forEach((el) => {
          el.classList.toggle('gm-tile-hidden', !visible);
          el.classList.toggle('gm-tile-off', this.editing && !(entry && entry.visible));
          el.style.order = String(index);
        });
      });
    },

    // ---- edit mode -------------------------------------------------

    setEditing(on) {
      this.editing = on;
      if (on) this.materializeTiles();
      document.body.classList.toggle('gm-editing', on);
      this.modules.forEach((mod) => {
        this.elementsFor(mod.id).forEach((el) => {
          el.draggable = on;
          const existing = el.querySelector(':scope > .gm-tile-edit');
          if (existing) existing.remove();
          if (on) el.insertBefore(this.buildEditBar(mod), el.firstChild);
        });
      });
      if (!on) this.save();
      this.renderSidebar();
      this.applyLayout();
    },

    // Entering edit mode gives the active page an explicit entry for every
    // registered module, so the page's `tiles` array is the single source
    // of both order and visibility while dragging.
    materializeTiles() {
      const page = this.activePage();
      if (!page) return;
      this.modules.forEach((mod) => {
        if (!this.tileEntry(page, mod.id)) {
          page.tiles.push({ moduleId: mod.id, visible: false });
        }
      });
    },

    // The shell owns this node inside a module's panel, and only while
    // edit mode is on. Modules neither read nor write it.
    buildEditBar(mod) {
      const page = this.activePage();
      const entry = this.tileEntry(page, mod.id);
      const bar = document.createElement('div');
      bar.className = 'gm-tile-edit';

      const grip = document.createElement('span');
      grip.className = 'gm-tile-grip';
      grip.title = 'Drag to reorder';
      grip.textContent = '⠿';

      const label = document.createElement('label');
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = !!(entry && entry.visible);
      box.addEventListener('change', () => {
        const target = this.tileEntry(this.activePage(), mod.id);
        if (target) target.visible = box.checked;
        this.save();
        this.applyLayout();
      });
      label.appendChild(box);
      label.appendChild(document.createTextNode(mod.name || mod.id));

      bar.appendChild(grip);
      bar.appendChild(label);
      return bar;
    },

    bindDragging() {
      this.container.addEventListener('dragstart', (e) => {
        if (!this.editing) return;
        const tile = e.target.closest('[data-module-id]');
        if (!tile) return;
        this.draggingId = tile.dataset.moduleId;
        tile.classList.add('gm-tile-dragging');
        if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
      });

      this.container.addEventListener('dragover', (e) => {
        if (!this.editing || !this.draggingId) return;
        e.preventDefault();
        const tile = e.target.closest('[data-module-id]');
        if (!tile) return;
        const overId = tile.dataset.moduleId;
        if (overId === this.draggingId) return;
        const page = this.activePage();
        if (!page) return;
        const from = page.tiles.findIndex((t) => t.moduleId === this.draggingId);
        const to = page.tiles.findIndex((t) => t.moduleId === overId);
        if (from < 0 || to < 0) return;
        page.tiles.splice(to, 0, page.tiles.splice(from, 1)[0]);
        this.applyLayout();
      });

      this.container.addEventListener('drop', (e) => {
        if (this.editing) e.preventDefault();
      });

      this.container.addEventListener('dragend', () => {
        if (!this.draggingId) return;
        this.elementsFor(this.draggingId).forEach((el) => el.classList.remove('gm-tile-dragging'));
        this.draggingId = null;
        this.save();
      });
    },

    // ---- sidebar ---------------------------------------------------

    buildSidebar() {
      this.sidebar = document.createElement('nav');
      this.sidebar.id = 'gm-sidebar';
      this.sidebar.innerHTML = `
        <div class="gm-sidebar-head">Pages</div>
        <ul class="gm-page-list"></ul>
        <div class="gm-sidebar-actions">
          <button type="button" class="gm-new-page">+ New page</button>
          <button type="button" class="gm-edit-toggle">Edit layout</button>
        </div>
      `;
      this.container.parentNode.insertBefore(this.sidebar, this.container);
      this.pageList = this.sidebar.querySelector('.gm-page-list');
      this.editBtn = this.sidebar.querySelector('.gm-edit-toggle');

      this.editBtn.addEventListener('click', () => this.setEditing(!this.editing));
      this.sidebar.querySelector('.gm-new-page').addEventListener('click', () => this.createPage());

      const toggle = document.getElementById('gm-sidebar-toggle');
      if (toggle) {
        toggle.addEventListener('click', () => {
          this.state.collapsed = !this.state.collapsed;
          document.body.classList.toggle('sidebar-collapsed', this.state.collapsed);
          this.save();
        });
      }
    },

    renderSidebar() {
      this.pageList.textContent = '';
      this.state.pages.forEach((page) => {
        const li = document.createElement('li');
        li.className = 'gm-page-item' + (page.id === this.state.activePageId ? ' active' : '');

        const pick = document.createElement('button');
        pick.type = 'button';
        pick.className = 'gm-page-name';
        pick.textContent = page.name;
        pick.addEventListener('click', () => this.selectPage(page.id));
        li.appendChild(pick);

        if (this.editing && page.id === this.state.activePageId) {
          li.appendChild(this.pageActionBtn('✎', 'Rename page', () => this.renamePage(page)));
          li.appendChild(this.pageActionBtn('✕', 'Delete page', () => this.deletePage(page)));
        }

        this.pageList.appendChild(li);
      });

      this.editBtn.classList.toggle('active', this.editing);
      this.editBtn.textContent = this.editing ? 'Done editing' : 'Edit layout';
      this.editBtn.disabled = !this.activePage();
    },

    pageActionBtn(glyph, title, onClick) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gm-page-action';
      btn.title = title;
      btn.textContent = glyph;
      btn.addEventListener('click', onClick);
      return btn;
    },

    selectPage(id) {
      if (id === this.state.activePageId) return;
      if (this.editing) this.setEditing(false);
      this.state.activePageId = id;
      this.save();
      this.renderSidebar();
      this.applyLayout();
    },

    createPage() {
      const name = (prompt('Name for the new page:') || '').trim();
      if (!name) return;
      if (this.editing) this.setEditing(false);
      const page = { id: newId(), name, tiles: [] };
      this.state.pages.push(page);
      this.state.activePageId = page.id;
      this.save();
      // A brand new page shows nothing, so go straight into edit mode to
      // pick its tiles rather than landing the GM on a blank grid.
      this.setEditing(true);
    },

    renamePage(page) {
      const name = (prompt('Rename page:', page.name) || '').trim();
      if (!name) return;
      page.name = name;
      this.save();
      this.renderSidebar();
    },

    deletePage(page) {
      if (!confirm(`Delete the "${page.name}" page?`)) return;
      this.state.pages = this.state.pages.filter((p) => p.id !== page.id);
      if (this.state.activePageId === page.id) {
        this.state.activePageId = this.state.pages.length ? this.state.pages[0].id : null;
      }
      this.setEditing(false);
    }
  };

  window.WT.GMPages = GMPages;
})();
