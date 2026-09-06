// Every world-state path this module touches.
//
// Only the *selection* lives here. The region records themselves are
// authored documents held by the engine's DocumentStore, and this module
// registers that kind rather than owning the records. That split is the
// clearest case the whole redesign has: which region is active changes on a
// GM click and belongs in world state; what a region *is* survives the
// campaign and belongs in a file. One module, both kinds, neither of them
// its own.
//
// regionName is derived from the selection and published purely so clients
// can label the current region without resolving the catalog themselves.
const REGION = {
  regionId: 'environment.region.regionId',
  regionName: 'environment.region.regionName'
};

module.exports = { REGION };
