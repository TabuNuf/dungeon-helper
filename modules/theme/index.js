// GraphicsThemeModule. Owns activeThemeId, which by default follows the
// current region's themeId, with a GM override that pins it regardless of
// region -- hence the followRegion flag.
//
// Deliberately the lightest module in the app: it reads one field off the
// region document and nothing else, and simulates nothing. The display side
// (ThemeUI) is what actually pays for the "make it look nicer" goal, by
// reskinning the whole scene from one data attribute without SkyUI,
// SeasonalTreeUI or WeatherFxUI knowing a theme system exists at all. That
// is the architectural point of this module as much as the visuals are.
const { THEME, READS } = require('./paths');
const { REGION } = require('../region/paths');

class GraphicsThemeModule {
  id = 'theme';

  init(ctx) {
    ctx.world.own(THEME.activeThemeId, null);
    ctx.world.own(THEME.followRegion, true);
    ctx.world.reads(...READS);

    ctx.on('region-changed', () => this._recompute(ctx));
    this._recompute(ctx);
  }

  tick(ctx) {}

  handleMessage(action, payload, ctx) {
    switch (action) {
      case 'setTheme':
        this.setTheme(payload.themeId, ctx);
        return true;
      case 'followRegion':
        ctx.world.set(THEME.followRegion, true);
        this._recompute(ctx);
        return true;
      default:
        return false;
    }
  }

  _recompute(ctx) {
    if (!ctx.world.get(THEME.followRegion)) return;
    const region = ctx.documents.get('region', ctx.world.get(REGION.regionId));
    ctx.world.set(THEME.activeThemeId, region ? region.themeId : null);
  }

  setTheme(themeId, ctx) {
    const text = String(themeId || '').trim();
    if (!text) return;
    ctx.world.set(THEME.followRegion, false);
    ctx.world.set(THEME.activeThemeId, text);
  }
}

module.exports = { GraphicsThemeModule, THEME };
