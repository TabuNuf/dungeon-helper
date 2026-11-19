// Where the app keeps what it writes at runtime: `save-state.json` (one
// campaign in progress) and `user-content/` (what the GM authored). Kept out
// of the code folder so that updating the code (a `git pull`, or later a
// packaged app replacing itself) can never touch a campaign.
//
// `WT_DATA_DIR` overrides the location, for a hosted server's persistent
// volume or for a test that wants a throwaway folder. Otherwise it is the
// platform's per-user application-data folder.
const fs = require('fs');
const os = require('os');
const path = require('path');

const APP_DIR_NAME = 'Weather And Time';

function resolveDataDir(env = process.env, platform = process.platform, home = os.homedir()) {
  if (env.WT_DATA_DIR) return path.resolve(env.WT_DATA_DIR);
  if (platform === 'darwin') return path.join(home, 'Library', 'Application Support', APP_DIR_NAME);
  if (platform === 'win32') return path.join(env.APPDATA || path.join(home, 'AppData', 'Roaming'), APP_DIR_NAME);
  return path.join(env.XDG_DATA_HOME || path.join(home, '.local', 'share'), 'weather-and-time');
}

const DATA_DIR = resolveDataDir();

// The two things that used to live in the repo root before the data folder
// existed. Listed here so the migration below and the defaults in
// persistence.js and documentStore.js cannot disagree about the names.
const SAVE_FILE = 'save-state.json';
const USER_CONTENT = 'user-content';

// One-time move of a pre-data-folder install's files from the code folder
// into the data folder. Runs at server startup. Each item moves only if the
// data folder has no copy of its own yet; if both exist, the old one is left
// where it is and reported, rather than one silently overwriting the other.
// Returns what happened, for the startup log.
function migrateLegacyData(fromDir, toDir = DATA_DIR) {
  const report = { moved: [], leftBehind: [] };
  for (const name of [SAVE_FILE, USER_CONTENT]) {
    const from = path.join(fromDir, name);
    const to = path.join(toDir, name);
    if (!fs.existsSync(from)) continue;
    if (fs.existsSync(to)) {
      report.leftBehind.push(from);
      continue;
    }
    fs.mkdirSync(toDir, { recursive: true });
    try {
      fs.renameSync(from, to);
    } catch (e) {
      // A data folder on another volume can't be renamed into; copy, then
      // remove the original only once the copy is complete.
      if (e.code !== 'EXDEV') throw e;
      fs.cpSync(from, to, { recursive: true });
      fs.rmSync(from, { recursive: true });
    }
    report.moved.push(name);
  }
  return report;
}

module.exports = { DATA_DIR, SAVE_FILE, USER_CONTENT, resolveDataDir, migrateLegacyData };
