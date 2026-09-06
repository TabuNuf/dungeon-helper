const test = require('node:test');
const assert = require('node:assert/strict');
const { GameEngine } = require('../engine/gameEngine');
const { ClockModule } = require('../modules/time');
const { SeasonModule } = require('../modules/season');
const { RegionModule } = require('../modules/region');
const { WeatherModule } = require('../modules/weather');
const { GraphicsThemeModule } = require('../modules/theme');
const { regions } = require('../content/regions');
const { tempDocumentDirs } = require('./helpers/documents');

function buildEngine() {
  const engine = new GameEngine({ documentDirs: tempDocumentDirs() });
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
  assert.equal(engine.world.get('presentation.theme.followRegion'), true);
  assert.equal(engine.world.get('presentation.theme.activeThemeId'), regions['temperate-inland'].themeId);
});

test('switching region updates the theme while still following', () => {
  const engine = buildEngine();
  const theme = engine.getModule('theme');
  engine.handleMessage({ type: 'region.setRegion', regionId: 'northern' });
  assert.equal(engine.world.get('presentation.theme.activeThemeId'), regions.northern.themeId);
  assert.equal(engine.world.get('presentation.theme.followRegion'), true);
});

test('setTheme pins an override and stops following the region', () => {
  const engine = buildEngine();
  const theme = engine.getModule('theme');
  engine.handleMessage({ type: 'theme.setTheme', themeId: 'gothic' });
  assert.equal(engine.world.get('presentation.theme.activeThemeId'), 'gothic');
  assert.equal(engine.world.get('presentation.theme.followRegion'), false);

  // Switching region should NOT override a pinned theme.
  engine.handleMessage({ type: 'region.setRegion', regionId: 'coastal' });
  assert.equal(engine.world.get('presentation.theme.activeThemeId'), 'gothic');
});

test('followRegion message hands control back and immediately resyncs to the current region', () => {
  const engine = buildEngine();
  const theme = engine.getModule('theme');
  engine.handleMessage({ type: 'region.setRegion', regionId: 'arid-highland' });
  engine.handleMessage({ type: 'theme.setTheme', themeId: 'gothic' });
  assert.equal(engine.world.get('presentation.theme.activeThemeId'), 'gothic');

  engine.handleMessage({ type: 'theme.followRegion' });
  assert.equal(engine.world.get('presentation.theme.followRegion'), true);
  assert.equal(engine.world.get('presentation.theme.activeThemeId'), regions['arid-highland'].themeId);
});

test('setTheme ignores blank input', () => {
  const engine = buildEngine();
  const theme = engine.getModule('theme');
  const before = engine.world.get('presentation.theme.activeThemeId');
  engine.handleMessage({ type: 'theme.setTheme', themeId: '   ' });
  assert.equal(engine.world.get('presentation.theme.activeThemeId'), before);
  assert.equal(engine.world.get('presentation.theme.followRegion'), true);
});
