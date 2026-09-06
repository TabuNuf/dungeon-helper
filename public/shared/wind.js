// The player-facing wind scale, shared by the tablet display and the GM
// panel. Loaded as a plain script after format.js (no bundler), extends
// window.WT.
//
// The engine's `windPct` (0-1) is a made-up scalar, not a real speed, and
// its own `windLevel` bands (calm/breezy/strong/gale) are gameplay
// thresholds -- what phenomena can roll, whether a rainstorm synthesizes
// as a storm. Neither is a number a GM can narrate. So both clients scale
// `windPct` to m/s and name it off the real-world Beaufort scale
// (https://en.wikipedia.org/wiki/Beaufort_scale) instead.
//
// This lives here rather than in the display module that first needed it
// because the GM panel shows the same figure back: its wind control is a
// percentage, and without seeing what that percentage is worth in the
// units the display speaks, "50" reads as a speed and the two screens look
// like they disagree (todos/archive/done-2026-09-06-gm-wind-percent-reads-as-speed.md).
// One scale in one file is the only way the two can't drift.
//
// WIND_SPEED_MAX_MS is what `windPct` 1 is worth. It's 33, so full wind is
// a hurricane and every row of the table below is reachable; it used to be
// 20, which capped the whole app at force 8 and left the top four rows as
// dead code.
(function () {
  const WIND_SPEED_MAX_MS = 33;

  // Upper bound (m/s) for each Beaufort force, in ascending order, plus
  // its probable open-sea wave height in meters -- named/valued for
  // player-facing display, not the engine's own internal bands. Wave
  // height is the scale's own "probable wave height" figures (Wikipedia's
  // Beaufort scale table), included on the theory that a party might go
  // sailing and want a feel for sea state, not just wind on land.
  const BEAUFORT_SCALE = [
    { maxMs: 0.5, name: 'Calm', waveM: 0 },
    { maxMs: 1.5, name: 'Light air', waveM: 0.1 },
    { maxMs: 3.3, name: 'Light breeze', waveM: 0.2 },
    { maxMs: 5.5, name: 'Gentle breeze', waveM: 0.6 },
    { maxMs: 7.9, name: 'Moderate breeze', waveM: 1 },
    { maxMs: 10.7, name: 'Fresh breeze', waveM: 2 },
    { maxMs: 13.8, name: 'Strong breeze', waveM: 3 },
    { maxMs: 17.1, name: 'Near gale', waveM: 4 },
    { maxMs: 20.7, name: 'Gale', waveM: 5.5 },
    { maxMs: 24.4, name: 'Strong gale', waveM: 7 },
    { maxMs: 28.4, name: 'Storm', waveM: 9 },
    { maxMs: 32.6, name: 'Violent storm', waveM: 11.5 },
    { maxMs: Infinity, name: 'Hurricane', waveM: 14 }
  ];

  // windPct (0-1) -> { ms, name, waveM }. Non-numeric input reads as calm
  // rather than throwing: both callers hand this straight through from
  // wire state, and a missing axis shouldn't blank the whole readout.
  function describeWind(windPct) {
    const pct = Number(windPct);
    const ms = (Number.isFinite(pct) ? pct : 0) * WIND_SPEED_MAX_MS;
    const band = BEAUFORT_SCALE.find((b) => ms <= b.maxMs);
    return { ms, name: band.name, waveM: band.waveM };
  }

  // How wind turns into motion, for every display module that animates
  // something in it. Both curves started life inside seasonalTree.js and
  // moved here once the clouds needed them too
  // (todos/archive/done-2026-09-06-clouds-ignore-wind-changes.md): the sky
  // and the trees have to agree on how urgent a given wind feels, or a
  // hurricane looks like it's happening to the trees and not to the
  // weather.
  //
  // windGust() is the amplitude curve, and is deliberately super-linear.
  // Amplitude used to be plain linear in windPct, which meant a hurricane
  // was only twice a fresh breeze and everything read as barely moving at
  // the top of the scale. This keeps low and middling wind roughly where
  // they were and then runs away with itself: at windPct 1 it returns 4,
  // so things swing four times as far as linear would give. It is
  // unbounded by design — callers scale a base amplitude by it.
  //
  // windRush() is the duration curve, and is the other half: something
  // that travels four times as far over the same five seconds just looks
  // heavy. Multiply any dead-calm duration by this and full wind runs it
  // at a third of the time. Bounded to (0, 1].
  const GUST_GAIN = 3; // how much super-linear swing to add at the top of the scale
  const GUST_EXP = 3; // how late it arrives: higher keeps calm/breezy wind nearer linear
  const RUSH_GAIN = 0.667; // fraction of the dead-calm duration full wind strips away
  const RUSH_EXP = 1.4;

  function windGust(windPct) {
    const w = Number(windPct);
    const pct = Number.isFinite(w) ? w : 0;
    return pct * (1 + GUST_GAIN * Math.pow(pct, GUST_EXP));
  }

  function windRush(windPct) {
    const w = Number(windPct);
    const pct = Number.isFinite(w) ? w : 0;
    return 1 - RUSH_GAIN * Math.pow(pct, RUSH_EXP);
  }

  window.WT = window.WT || {};
  window.WT.WIND_SPEED_MAX_MS = WIND_SPEED_MAX_MS;
  window.WT.describeWind = describeWind;
  window.WT.windGust = windGust;
  window.WT.windRush = windRush;
})();
