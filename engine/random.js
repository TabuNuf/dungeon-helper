// The engine's one source of randomness, seeded and held in world state so
// a campaign's rolls survive a restart and -- the actual point -- so the
// simulation can be replayed. Before this, five modules called bare
// Math.random() and you could unit-test a function but could not assert
// "this campaign, run for thirty game days, produces this weather."
//
// mulberry32: 32-bit state, one multiply-xor-shift round per call. Chosen
// because it is nine lines, has no dependencies, and passes well enough for
// weather and encounter rolls -- this is not cryptography and does not need
// to be.
const RANDOM_STATE_PATH = 'engine.randomState';

function mulberry32(state) {
  let t = (state + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { value: ((t ^ (t >>> 14)) >>> 0) / 4294967296, state: t >>> 0 };
}

// The state advances on every call and is written straight back to world
// state, so the save file always holds the exact stream position rather
// than just the original seed. Restoring a save therefore resumes the
// sequence instead of replaying it.
// `world` is a per-module WorldState facade (see WorldState#forModule), so
// its set() already knows who is writing.
function createRandom(world) {
  const random = () => {
    const { value, state } = mulberry32(world.get(RANDOM_STATE_PATH) >>> 0);
    world.set(RANDOM_STATE_PATH, state);
    return value;
  };

  // Inclusive on both ends, matching how dice are talked about: int(1, 20)
  // is a d20.
  random.int = (min, max) => {
    const lo = Math.ceil(min);
    const hi = Math.floor(max);
    if (!(hi >= lo)) return lo;
    return lo + Math.floor(random() * (hi - lo + 1));
  };

  // Lifted out of modules/encounterModule.js, where it was private. Entries
  // are { weight, ... }; a missing or non-positive weight is treated as
  // zero, and an all-zero (or empty) list returns null rather than throwing
  // -- callers already treat "nothing to pick" as a legitimate no-op roll.
  random.pick = (entries) => {
    const list = Array.isArray(entries) ? entries : [];
    const total = list.reduce((sum, e) => sum + Math.max(0, Number(e && e.weight) || 0), 0);
    if (total <= 0) return null;
    let r = random() * total;
    for (const entry of list) {
      r -= Math.max(0, Number(entry && entry.weight) || 0);
      if (r <= 0) return entry;
    }
    return list[list.length - 1];
  };

  // Uniform pick from a plain array, for tables with no weights.
  random.oneOf = (items) => {
    const list = Array.isArray(items) ? items : [];
    if (!list.length) return null;
    return list[random.int(0, list.length - 1)];
  };

  return random;
}

module.exports = { createRandom, RANDOM_STATE_PATH };
