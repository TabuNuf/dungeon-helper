// Renders build/icon.svg to build/icon.png (1024x1024, transparent outside
// the rounded square), which electron-builder turns into the Mac .icns and
// the Windows .ico. Run with `npm run icon` after editing the SVG; it uses
// Electron's own renderer, so it needs no image tools installed.
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow } = require('electron');

const SRC = path.join(__dirname, '..', 'build', 'icon.svg');
const OUT = path.join(__dirname, '..', 'build', 'icon.png');
const SIZE = 1024;

app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: SIZE,
    height: SIZE,
    show: false,
    frame: false,
    transparent: true,
    useContentSize: true,
    webPreferences: { offscreen: true }
  });
  win.webContents.setFrameRate(1);
  const svg = fs.readFileSync(SRC, 'utf8');
  const html = `<!doctype html><html><body style="margin:0;background:transparent">${svg}</body></html>`;
  await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  await new Promise((r) => setTimeout(r, 300));
  const image = await win.webContents.capturePage({ x: 0, y: 0, width: SIZE, height: SIZE });
  const sized = image.getSize().width === SIZE ? image : image.resize({ width: SIZE, height: SIZE, quality: 'best' });
  fs.writeFileSync(OUT, sized.toPNG());
  console.log(`Wrote ${OUT} (${sized.getSize().width}x${sized.getSize().height})`);
  app.quit();
});
