// The theme catalogue: every theme id the app knows, what to call it in a
// dropdown, and which landscape it draws with. Loaded as a plain script
// before anything that names a theme (no bundler), extends window.WT.
//
// This lives here rather than in any one of them because four separate
// places had to agree about it and two already didn't: the GM panel's
// Theme tile hard-coded a list of four ids that silently omitted
// `tropical-jungle`, so the theme `content/regions/tropical-basin.json`
// actually ships with could not be chosen from the only dropdown that
// offered any. The region editor asked for the id as free text, which is
// how a GM ends up unable to find where the visuals are set at all
// (that is the bug this file was written for). And `landscape.js` decided
// for itself which theme ids it had artwork for.
//
// `landscape` is the declaration, not a description: LandscapeUI keys its
// packs by these values and resolves a theme id through this table, so a
// theme mapped to 'british-isles' here draws the British Isles landscape
// by construction rather than by two files happening to say the same
// thing. Giving a theme its own landscape is a matter of adding a pack in
// landscape.js and pointing this row at it.
//
// A theme id is also a CSS hook (`#scene[data-theme="..."]` in
// modules/theme.css) for the colour grade over the whole scene. That is a
// separate axis from the landscape: `temperate-inland` is the deliberate
// ungraded baseline, and `tropical-jungle` has no grade rule of its own,
// so both render unfiltered. The jungle needs one less than it did before
// it had a landscape, since the landscape is now carrying the difference.
(function () {
  window.WT = window.WT || {};

  // The landscapes LandscapeUI has packs for. Keys are what THEMES below
  // points at; the values are only for labelling a dropdown.
  const LANDSCAPES = {
    'british-isles': 'British Isles',
    'northern-pine': 'Northern pine',
    'jungle': 'Jungle'
  };

  const THEMES = [
    { id: 'temperate-inland', label: 'Temperate inland', landscape: 'british-isles' },
    { id: 'northern-pine', label: 'Northern pine', landscape: 'northern-pine' },
    { id: 'arid-highland', label: 'Arid highland', landscape: 'british-isles' },
    { id: 'coastal-mediterranean', label: 'Coastal Mediterranean', landscape: 'british-isles' },
    { id: 'tropical-jungle', label: 'Tropical jungle', landscape: 'jungle' }
  ];

  const DEFAULT_THEME_ID = 'temperate-inland';

  function themeFor(themeId) {
    return THEMES.find((t) => t.id === themeId) || null;
  }

  // Which landscape pack a theme draws with. An unknown id (a region
  // hand-edited in a text editor, or one from a future version) falls back
  // to the default rather than leaving the scene empty.
  function landscapeFor(themeId) {
    const theme = themeFor(themeId) || themeFor(DEFAULT_THEME_ID);
    return theme.landscape;
  }

  // What a dropdown shows. The landscape is named even when it isn't the
  // theme's own, because picking "Arid highland" and getting a green
  // British Isles valley is otherwise a surprise the GM only finds out
  // about on the tablet.
  function themeOptionLabel(theme) {
    const name = LANDSCAPES[theme.landscape];
    return name ? `${theme.label} — ${name} landscape` : theme.label;
  }

  // Fills a <select> with every theme, one option each. Used by the GM
  // panel's Theme tile and by the region editor, so the two can't drift.
  function fillThemeSelect(select) {
    select.innerHTML = '';
    THEMES.forEach((theme) => {
      const option = document.createElement('option');
      option.value = theme.id;
      option.textContent = themeOptionLabel(theme);
      select.appendChild(option);
    });
    return select;
  }

  window.WT.THEMES = THEMES;
  window.WT.LANDSCAPES = LANDSCAPES;
  window.WT.DEFAULT_THEME_ID = DEFAULT_THEME_ID;
  window.WT.themeFor = themeFor;
  window.WT.landscapeFor = landscapeFor;
  window.WT.themeOptionLabel = themeOptionLabel;
  window.WT.fillThemeSelect = fillThemeSelect;
})();
