# Weather & Time

A local web app for running an atmospheric weather-and-time display during
tabletop RPG sessions. Your computer runs the server. Players watch a tablet
(or any device with a browser) showing the current in-world time, date,
season, and weather. You control everything from a separate GM panel.

## What's in this first version

- A game clock that runs on its own, at a speed you set (e.g. "1 real minute
  = 30 game minutes"), which you can pause, resume, or jump forward by hours
  or days.
- Four starter climates (Temperate, Desert, Tropical/Jungle, Arctic) that
  each auto-cycle through plausible weather over time, or that you can
  override by hand at any moment.
- A full-screen tablet display with a day/night sky, a moving sun or moon,
  clouds, rain, snow, fog, sandstorms, and thunderstorm lightning.

Sound effects aren't in yet, that's a planned follow-up.

## Requirements

[Node.js](https://nodejs.org) installed on the computer that will act as the
server (the GM's computer). Version 18 or newer is fine.

## Running it

From this folder:

```
npm install
npm start
```

You'll see something like:

```
GM control panel: http://localhost:3000/gm
Tablet display:   http://localhost:3000/display
```

Open the GM control panel in a browser on the same computer.

## Connecting the tablet over your local network

The tablet needs your computer's local network (LAN) IP address, not
`localhost`, since `localhost` only means "this device" on the tablet too.

**On the GM computer (Mac):**

1. Make sure the computer and the tablet are on the same Wi-Fi network.
2. Open Terminal and run:
   ```
   ipconfig getifaddr en0
   ```
   (If that returns nothing, try `en1` instead of `en0`.) This prints
   something like `192.168.1.42`.
   Alternatively: System Settings → Wi-Fi → Details → look for the IP
   address.
3. On the tablet's browser, go to:
   ```
   http://192.168.1.42:3000/display
   ```
   using the IP address you found instead of the example above.

The GM panel also shows this URL for easy copy-pasting once the server is
running (it fills in the address it thinks the tablet should use, though
you'll still want to double check the IP matches your network).

A few notes on keeping this reliable session to session:

- Your computer's local IP can change when it reconnects to Wi-Fi. If the
  tablet stops connecting, just re-check the IP.
- Setting a static/reserved IP for your computer in your router's settings
  avoids this entirely, worth doing if you'll run this often.
- Put the tablet in a browser's full-screen mode (in Safari: the address
  bar's "..." menu, or add it to the home screen as a web app) so no browser
  chrome is visible.

## Playing over the internet instead of a LAN

Not needed for the same-room setup, but if you ever want a remote player's
tablet to connect over the internet instead of local Wi-Fi, that's a later
step, not something to worry about now. When you're ready, the two common
approaches are port-forwarding on your router, or a tunneling tool like
Tailscale or ngrok that avoids router configuration entirely. Ask when you
get there and it can be set up without changing anything about the app
itself.

## Adding or editing climates

Climates are defined as plain data in `state/climates.js`. Each one lists
possible weather states, how likely each is (relative `weight`), and how
long (in game hours) a weather state tends to last before the engine rolls a
new one. Add a new climate by copying an existing entry and adjusting it;
no other code needs to change.

## Project structure

```
server.js            the web + WebSocket server, holds the live game state
state/gameState.js    the clock and weather engine
state/climates.js     climate/weather data
public/gm/            GM control panel (open this on your computer)
public/display/       tablet display (open this on the tablet)
public/shared/        formatting helpers used by both pages
```
