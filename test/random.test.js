const test = require('node:test');
const assert = require('node:assert/strict');
const { WorldState } = require('../engine/worldState');
const { createRandom, RANDOM_STATE_PATH } = require('../engine/random');

function build(seed = 1) {
  const world = new WorldState();
  world.own('engine', RANDOM_STATE_PATH, seed);
  return { world, random: createRandom(world.forModule('engine')) };
}

test('the same seed produces the same sequence -- which is the whole point', () => {
  // Before this, five modules called bare Math.random(). You could unit-test
  // a function but you could not assert "this campaign, run for thirty game
  // days, produces this weather."
  const a = build(42);
  const b = build(42);
  const seqA = Array.from({ length: 10 }, () => a.random());
  const seqB = Array.from({ length: 10 }, () => b.random());
  assert.deepEqual(seqA, seqB);
});

test('different seeds produce different sequences', () => {
  const a = build(1);
  const b = build(2);
  assert.notDeepEqual(
    Array.from({ length: 10 }, () => a.random()),
    Array.from({ length: 10 }, () => b.random())
  );
});

test('every value lands in [0, 1)', () => {
  const { random } = build(7);
  for (let i = 0; i < 500; i++) {
    const v = random();
    assert.ok(v >= 0 && v < 1, `got ${v}`);
  }
});

test('the stream position is held in world state, so a restore resumes rather than replays', () => {
  const first = build(99);
  const drawn = Array.from({ length: 5 }, () => first.random());
  const saved = first.world.snapshot();

  // A fresh engine restoring that save picks up exactly where it left off.
  const world = new WorldState();
  world.loadSnapshot(saved);
  world.own('engine', RANDOM_STATE_PATH, 0);
  const resumed = createRandom(world.forModule('engine'));

  assert.deepEqual(
    Array.from({ length: 5 }, () => resumed()),
    Array.from({ length: 5 }, () => first.random()),
    'the restored stream continues the sequence instead of starting it over'
  );
  assert.equal(drawn.length, 5);
});

test('int() is inclusive on both ends, the way dice are talked about', () => {
  const { random } = build(3);
  const seen = new Set();
  for (let i = 0; i < 2000; i++) {
    const v = random.int(1, 20);
    assert.ok(Number.isInteger(v) && v >= 1 && v <= 20, `got ${v}`);
    seen.add(v);
  }
  assert.equal(seen.size, 20, 'a d20 should reach both 1 and 20');
});

test('int() with an empty or inverted range returns the low bound rather than NaN', () => {
  const { random } = build(3);
  assert.equal(random.int(5, 5), 5);
  assert.equal(random.int(9, 2), 9);
});

test('pick() respects weights', () => {
  const { random } = build(11);
  const entries = [{ id: 'common', weight: 9 }, { id: 'rare', weight: 1 }];
  const counts = { common: 0, rare: 0 };
  for (let i = 0; i < 4000; i++) counts[random.pick(entries).id]++;
  assert.ok(counts.common > counts.rare * 4, `expected common to dominate, got ${JSON.stringify(counts)}`);
  assert.ok(counts.rare > 0, 'a weight of 1 should still come up sometimes');
});

test('pick() treats an empty, all-zero or weightless list as "nothing to pick", not a crash', () => {
  const { random } = build(5);
  assert.equal(random.pick([]), null);
  assert.equal(random.pick([{ id: 'a', weight: 0 }]), null);
  assert.equal(random.pick(undefined), null);
});

test('oneOf() picks uniformly from a plain array and returns null for an empty one', () => {
  const { random } = build(5);
  const seen = new Set();
  for (let i = 0; i < 300; i++) seen.add(random.oneOf(['a', 'b', 'c']));
  assert.deepEqual([...seen].sort(), ['a', 'b', 'c']);
  assert.equal(random.oneOf([]), null);
});
