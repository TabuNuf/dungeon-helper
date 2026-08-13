const test = require('node:test');
const assert = require('node:assert/strict');
const { GameEngine } = require('../engine/gameEngine');
const { ClockModule } = require('../modules/clockModule');
const { SeasonModule } = require('../modules/seasonModule');
const { RegionModule } = require('../modules/regionModule');
const { WeatherModule } = require('../modules/weatherModule');
const { GraphicsThemeModule } = require('../modules/graphicsThemeModule');
const { regions } = require('../state/regions');

function buildEngine() {
  const engine = new GameEngine();
  engine.registerModule(new ClockModule());
  engine.registerModule(new SeasonModule());
  engine.registerModule(new RegionModule());
  engine.registerModule(new WeatherModule());
  engine.registerModule(new GraphicsThemeModule());
  return engine;
}

test('starts following the default region\'s theme', () => {
  const engine = buildEngine();
  const theme = engine.getModule('theme');
  assert.equal(theme.followRegion, true);
  assert.equal(theme.activeThemeId, regions['temperate-inland'].themeId);
});

test('switching region updates the theme while still following', () => {
  const engine = buildEngine();
  const theme = engine.getModule('theme');
  engine.handleMessage({ type: 'region.setRegion', regionId: 'northern' });
  assert.equal(theme.activeThemeId, regions.northern.themeId);
  assert.equal(theme.followRegion, true);
});

test('setTheme pins an override and stops following the region', () => {
  const engine = buildEngine();
  const theme = engine.getModule('theme');
  engine.handleMessage({ type: 'theme.setTheme', themeId: 'gothic' });
  assert.equal(theme.activeThemeId, 'gothic');
  assert.equal(theme.followRegion, false);

  // Switching region should NOT override a pinned theme.
  engine.handleMessage({ type: 'region.setRegion', regionId: 'coastal' });
  assert.equal(theme.activeThemeId, 'gothic');
});

test('followRegion message hands control back and immediately resyncs to the current region', () => {
  const engine = buildEngine();
  const theme = engine.getModule('theme');
  engine.handleMessage({ type: 'region.setRegion', regionId: 'arid-highland' });
  engine.handleMessage({ type: 'theme.setTheme', themeId: 'gothic' });
  assert.equal(theme.activeThemeId, 'gothic');

  engine.handleMessage({ type: 'theme.followRegion' });
  assert.equal(theme.followRegion, true);
  assert.equal(theme.activeThemeId, regions['arid-highland'].themeId);
});

test('setTheme ignores blank input', () => {
  const engine = buildEngine();
  const theme = engine.getModule('theme');
  const before = theme.activeThemeId;
  engine.handleMessage({ type: 'theme.setTheme', themeId: '   ' });
  assert.equal(theme.activeThemeId, before);
  assert.equal(theme.followRegion, true);
});
