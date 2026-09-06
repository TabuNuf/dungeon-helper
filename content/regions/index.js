// The shipped region documents, as a plain object keyed by id. The files in
// this directory are the source of truth -- the engine's DocumentStore loads
// them from disk at startup and knows nothing about this file.
//
// This exists for the two callers that want the built-ins without standing
// up a store: the tests, and modules/region/schema.js's default shape. Adding
// a region is still "drop a JSON file in here", plus one line below.
module.exports = {
  regions: {
    'northern': require('./northern.json'),
    'arid-highland': require('./arid-highland.json'),
    'coastal': require('./coastal.json'),
    'temperate-inland': require('./temperate-inland.json'),
    'tropical-basin': require('./tropical-basin.json')
  }
};
