# Desktop launcher app instead of starting the server in a terminal

Starting the app currently means opening a terminal and running `npm start`. Replace that with a small double-clickable Mac app that runs the server from the project folder and opens the GM page in the browser. The tablet keeps connecting to `/display` over the LAN as today.

This is option 1 of three discussed on 2026-11-19 (launcher over the project folder, single executable, Electron with auto-update). It was picked because it needs no build step: edits to `public/`, `modules/` or `engine/` take effect on the next launch. It is a prototype for personal use. A sellable Electron build (option 3) may come later, so nothing here should block that.

## Scope

- **Launcher.** A Mac `.app` (AppleScript applet) that:
  - optionally runs `git pull` in the project folder first, as the automatic update (should fail quietly when offline or when the tree has local changes, and still start);
  - starts `node server.js` from the project folder (path configured once, quoted: the folder name contains spaces);
  - waits until the server answers, then opens `http://localhost:3000/gm`;
  - doesn't start a second server if one is already running on the port, just opens the page;
  - stops the server when the launcher is quit (no orphaned `node` process holding port 3000).
- **Tablet URL.** Show the LAN address for `/display` somewhere visible (launcher dialog, or the GM page), so you don't have to look up the IP.
- **Save location.** Move `save-state.json` (`engine/persistence.js`, `DEFAULT_SAVE_PATH`), `state/` and `user-content/` out of the code folder into a per-user data folder (e.g. `~/Library/Application Support/Storm Haven/`), with a one-time migration of existing files. Not strictly needed for option 1, but doing it now makes the later move to a packaged app packaging work only. Keep an env override for tests.
- **Firewall.** First network listen triggers the macOS firewall prompt. The tablet can't connect until it's allowed.

## Decisions (2026-11-19)

- **Wrapper:** AppleScript applet, not Platypus.
- **Updates:** `git pull --ff-only` on launch, skipped quietly when offline or when the tree has uncommitted changes. The server starts either way.
- **Server log:** written to a log file in `~/Library/Application Support/Storm Haven/`. The applet has no output window, so when startup fails it shows the last lines of that file in a dialog.

## Docs

Update `help.html` (Getting started: how to launch; troubleshooting rows for the firewall prompt and port already in use) and the persistence part of `Specification/` for the new save location.


**Fix:** A stay-open AppleScript applet, built by `launcher/build.sh` (which writes the project path into it) and doing its work through `launcher/start-server.sh`. On launch it runs `git pull --ff-only` when the tree has no uncommitted changes (skipped quietly otherwise, or when offline, with a 20-second limit), starts `node server.js` with output to `server.log` in the data folder, waits for the server to answer and opens `/gm`. If a server is already running it only opens the page and quits. Quitting it sends SIGTERM so the server saves, and it shows the end of the log if the server fails to start or stops on its own. `save-state.json` and `user-content/` moved to a per-user data folder (`engine/dataDir.js`, `WT_DATA_DIR` to override), with a one-time never-overwrite move at server startup. `state/` stayed: it holds code (`encounterTypes.js`), not data. `/gm/display-link.json` now also returns the LAN addresses, and the GM panel shows the tablet address in its header on every page, copying the full link on click. The app was later renamed Storm Haven, and the applet and data folder with it. The launcher is Mac-only; the Windows-and-Mac app is `2026-12-08-cross-platform-desktop-app`, which retires the applet when it lands.
