// Dungeon Helper as a desktop app (Electron), for Windows and Mac.
//
// The server runs right here, in Electron's main process: it is plain Node
// with no npm packages, so server.js's startServer() needs nothing else.
// The GM panel opens in the app's own window. Closing that window quits the
// app, which saves and stops the server. Tablets keep connecting over the
// LAN to /display, exactly as with `npm start`.
//
// If something already answers on the port (another copy of the server,
// say from `npm start`), the window just opens that one and leaves it
// running on quit.
const fs = require('fs');
const path = require('path');
const http = require('http');
const { app, BrowserWindow, Menu, dialog, shell, clipboard } = require('electron');

app.setName('Dungeon Helper');

const { startServer } = require('../server');
const { DATA_DIR } = require('../engine/dataDir');

const PORT = Number(process.env.PORT) || 3000;
const LOG_FILE = path.join(DATA_DIR, 'server.log');

// Electron's own browser data (cache, cookies, local storage) would by
// default land in a folder named after the app, which is the data folder
// itself. Keep it in a subfolder so the campaign files stay easy to find.
app.setPath('userData', path.join(DATA_DIR, 'browser'));

// A built app gets its icon from the installer (build/icon.png, turned into
// .icns and .ico by electron-builder). Run from the project folder with
// `npm run desktop`, it would show Electron's own icon, so set it here.
const DEV_ICON = app.isPackaged ? undefined : path.join(__dirname, '..', 'build', 'icon.png');
if (DEV_ICON && app.dock) app.whenReady().then(() => app.dock.setIcon(DEV_ICON));

// Server output goes to server.log in the data folder, overwritten on each
// start, and to the terminal when there is one (`npm run desktop`).
let logStream = null;
function openLog() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  logStream = fs.createWriteStream(LOG_FILE, { flags: 'w' });
  logStream.write(`Dungeon Helper ${app.getVersion()}, ${new Date().toString()}\n`);
}
const log = {
  log: (...a) => { console.log(...a); logStream && logStream.write(a.join(' ') + '\n'); },
  warn: (...a) => { console.warn(...a); logStream && logStream.write(a.join(' ') + '\n'); }
};

function logTail(lines = 15) {
  try {
    return fs.readFileSync(LOG_FILE, 'utf8').trimEnd().split('\n').slice(-lines).join('\n');
  } catch (e) {
    return '';
  }
}

function fail(headline, detail) {
  dialog.showErrorBox('Dungeon Helper', `${headline}\n\n${detail || logTail()}\n\nFull log: ${LOG_FILE}`);
}

// Does a server already answer at this URL?
function answers(url) {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => { res.resume(); resolve(true); });
    req.on('error', () => resolve(false));
    req.setTimeout(1000, () => { req.destroy(); resolve(false); });
  });
}

let server = null; // what startServer() returned, when this app owns the server
let gmUrl = `http://localhost:${PORT}/gm`;
let mainWindow = null;
let tabletUrl = '';

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    title: 'Dungeon Helper',
    backgroundColor: '#14161c',
    icon: DEV_ICON,
    webPreferences: { contextIsolation: true, nodeIntegration: false }
  });
  mainWindow.loadURL(gmUrl);

  // Pages of the app itself (region editor, backlog) open in another app
  // window; anything else goes to the system browser.
  const ownOrigin = new URL(gmUrl).origin;
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(ownOrigin)) return { action: 'allow' };
    shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.on('closed', () => { mainWindow = null; });
}

function openHelp() {
  const win = new BrowserWindow({ width: 1000, height: 800, title: 'Dungeon Helper help' });
  win.loadFile(path.join(__dirname, '..', 'help.html'));
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: 'File',
      submenu: [
        {
          label: 'Copy Tablet Address',
          enabled: !!tabletUrl,
          click: () => clipboard.writeText(tabletUrl)
        },
        { label: 'Show Data Folder', click: () => shell.openPath(DATA_DIR) },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' }
      ]
    },
    { role: 'editMenu' },
    { role: 'viewMenu' },
    { role: 'windowMenu' },
    {
      role: 'help',
      submenu: [
        { label: 'Dungeon Helper Help', click: openHelp },
        { label: 'Open Server Log', click: () => shell.openPath(LOG_FILE) }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function start() {
  openLog();
  try {
    server = await startServer({ port: PORT, backlog: !app.isPackaged, log });
    gmUrl = server.gmUrl;
    const lan = server.lanOrigins();
    tabletUrl = `${lan.length ? lan[0] : `http://localhost:${server.port}`}/display`;
  } catch (err) {
    if (err.code === 'EADDRINUSE' && (await answers(gmUrl))) {
      log.log(`Port ${PORT} is taken by a server that answers; opening it instead.`);
    } else {
      log.warn(err.stack || String(err));
      fail(
        err.code === 'EADDRINUSE'
          ? `Port ${PORT} is in use by another program, so the server could not start.`
          : 'The server could not be started.'
      );
      app.exit(1);
      return;
    }
  }
  buildMenu();
  createWindow();
}

// One copy at a time: a second launch brings the first one's window forward.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return createWindow();
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(start);

  // Closing the GM window quits, on every platform: the app is the server,
  // and a server with no window would be easy to forget running.
  app.on('window-all-closed', () => app.quit());

  // Save and stop the server before the process goes.
  let stopping = false;
  app.on('before-quit', (event) => {
    if (!server || stopping) return;
    event.preventDefault();
    stopping = true;
    server.stop().finally(() => {
      server = null;
      log.log('Server stopped.');
      app.quit();
    });
  });

  // Something the server didn't catch: say so instead of vanishing.
  process.on('uncaughtException', (err) => {
    log.warn(err.stack || String(err));
    fail('The server stopped because of an error.');
    app.exit(1);
  });
}
