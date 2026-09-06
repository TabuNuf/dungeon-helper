// Every world-state path this module touches.
//
// `presentation` is the fourth namespace, alongside environment/party/battle
// -- the domains the architecture review took from the user's own three-way
// split. Sound and theme are neither world nor party nor fight: they are how
// the whole thing is dressed, and grouping them says so.
const THEME = {
  activeThemeId: 'presentation.theme.activeThemeId',
  followRegion: 'presentation.theme.followRegion'
};

const READS = ['environment.region.regionId'];

module.exports = { THEME, READS };
