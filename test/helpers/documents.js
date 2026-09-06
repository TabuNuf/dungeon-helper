// Points a GameEngine's DocumentStore at a throwaway directory, so a test
// that saves a region writes into the OS temp dir rather than into the
// repo's user-content/. The built-in documents under content/ are still
// read normally -- only the writable layer is redirected.
const fs = require('fs');
const os = require('os');
const path = require('path');

function tempDocumentDirs() {
  return { userContentDir: fs.mkdtempSync(path.join(os.tmpdir(), 'wt-docs-')) };
}

module.exports = { tempDocumentDirs };
