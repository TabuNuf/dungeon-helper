// GraphicsThemeModule (build-plan step 14). Holds activeThemeId, which by
// default follows the current region's themeId (state/regions.js already
// carries one per region), with a GM override that pins it regardless of
// region. This is deliberately the lightest possible module -- it reads
// region.themeId and nothing else, simulates nothing, and the display
// side (ThemeUI) is what actually pays for the "make it look nicer" goal
// by reskinning the whole scene from one data attribute, without SkyUI,
// SeasonalTreeUI, or WeatherFxUI knowing a theme system exists at all.
// That's the architectural point of this step as much as the visuals are.
class GraphicsThemeModule {
  id = 'theme';

  constructor() {
    this.activeThemeId = null;
    this.followRegion = true;
  }

  init(ctx) {
    ctx.on('region-changed', () => this._recompute(ctx));
    this._recompute(ctx);
  }

  tick(ctx) {}

  handleMessage(action, payload, ctx) {
    switch (action) {
      case 'setTheme':
        this.setTheme(payload.themeId);
        return true;
      case 'followRegion':
        this.setFollowRegion(ctx);
        return true;
      default:
        return false;
    }
  }

  _recompute(ctx) {
    if (!this.followRegion) return;
    this.activeThemeId = ctx.getModule('region').region().themeId;
  }

  setTheme(themeId) {
    const text = String(themeId || '').trim();
    if (!text) return;
    this.followRegion = false;
    this.activeThemeId = text;
  }

  setFollowRegion(ctx) {
    this.followRegion = true;
    this._recompute(ctx);
  }

  deserialize(data) {
    if (!data) return;
    if (typeof data.followRegion === 'boolean') this.followRegion = data.followRegion;
    if (data.activeThemeId) this.activeThemeId = data.activeThemeId;
  }

  serialize() {
    return {
      activeThemeId: this.activeThemeId,
      followRegion: this.followRegion
    };
  }
}

module.exports = { GraphicsThemeModule };
