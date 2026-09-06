// ThemeUI (GM panel) — shows the active theme and whether it's following
// the region automatically, with a dropdown override and a button to
// hand control back to the region.
(function () {
  const KNOWN_THEMES = ['northern-pine', 'arid-highland', 'coastal-mediterranean', 'temperate-inland'];

  const ThemeUI = {
    id: 'theme',
    name: 'Theme',
    send: null,
    activeLabel: null,
    followBadge: null,
    themeSelect: null,

    mount(container) {
      const section = document.createElement('section');
      section.className = 'panel';
      section.id = 'theme-panel';
      section.innerHTML = `
        <h2>Theme</h2>
        <div class="row">
          <span class="row-label">Active:</span>
          <span id="theme-active-label">-</span>
          <span id="theme-follow-badge" class="badge"></span>
        </div>
        <div class="row">
          <select id="theme-select">
            ${KNOWN_THEMES.map((t) => `<option value="${t}">${t}</option>`).join('')}
          </select>
          <button id="theme-set-btn">Set</button>
          <button id="theme-follow-btn">Follow region</button>
        </div>
      `;
      container.appendChild(section);

      this.activeLabel = section.querySelector('#theme-active-label');
      this.followBadge = section.querySelector('#theme-follow-badge');
      this.themeSelect = section.querySelector('#theme-select');

      section.querySelector('#theme-set-btn').addEventListener('click', () => {
        if (!this.send) return;
        this.send({ type: 'theme.setTheme', themeId: this.themeSelect.value });
      });
      section.querySelector('#theme-follow-btn').addEventListener('click', () => {
        if (this.send) this.send({ type: 'theme.followRegion' });
      });

      this.root = section;
      return section;
    },

    renderGM(state, send) {
      this.send = send;
      this.activeLabel.textContent = state.world.presentation.theme.activeThemeId || '-';
      this.followBadge.textContent = state.world.presentation.theme.followRegion ? 'following region' : 'manually set';
    },

    destroy() {
      if (this.root) this.root.remove();
      this.root = this.activeLabel = this.followBadge = this.themeSelect = null;
      this.send = null;
    }
  };

  window.WT.registerGMModule(ThemeUI);
})();
