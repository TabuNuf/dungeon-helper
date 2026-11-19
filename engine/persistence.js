// Reads and writes the engine's serialized snapshot to a JSON file on disk,
// so state (clock, weather, region, food, encounters, sound, theme)
// survives a server restart instead of every module resetting to its
// hardcoded default. Deliberately plain JSON, not a database or a custom
// format -- it's the exact same shape GameEngine.serialize() already
// produces for the WebSocket broadcast, so there's only one state shape to
// keep in sync, not two.
//
// The file lives in the per-user data folder, not the code folder; see
// engine/dataDir.js.
const fs = require('fs');
const path = require('path');
const { DATA_DIR, SAVE_FILE } = require('./dataDir');

const DEFAULT_SAVE_PATH = path.join(DATA_DIR, SAVE_FILE);

function loadSnapshot(savePath = DEFAULT_SAVE_PATH) {
  try {
    return JSON.parse(fs.readFileSync(savePath, 'utf8'));
  } catch (e) {
    // Missing file (first run) or corrupt/unreadable content -- either
    // way, there's nothing usable to restore, so every module falls back
    // to its own constructor defaults.
    return null;
  }
}

// Write to a temp file and rename over the real path, so a crash mid-write
// can never leave a truncated, unparseable save file for the next startup
// to trip over -- the rename is atomic, the old file stays valid until it
// succeeds.
function saveSnapshot(snapshot, savePath = DEFAULT_SAVE_PATH) {
  const tmpPath = `${savePath}.tmp`;
  fs.mkdirSync(path.dirname(savePath), { recursive: true });
  fs.writeFileSync(tmpPath, JSON.stringify(snapshot, null, 2));
  fs.renameSync(tmpPath, savePath);
}

module.exports = { loadSnapshot, saveSnapshot, DEFAULT_SAVE_PATH };
