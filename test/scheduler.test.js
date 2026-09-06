const test = require('node:test');
const assert = require('node:assert/strict');
const { WorldState } = require('../engine/worldState');
const { Scheduler, HOUR_MS } = require('../engine/scheduler');

// A scheduler over a bare WorldState, with a clock the test moves by hand
// and a random source that always lands halfway through the range.
function build(startGameTime = 1000, snapshot = null) {
  const world = new WorldState();
  if (snapshot) world.loadSnapshot(snapshot);
  const clock = { now: startGameTime };
  const scheduler = new Scheduler(world, () => 0.5, () => clock.now);
  return { world, clock, scheduler };
}

test('in() rolls its first deadline against the current gameTime, not epoch zero', () => {
  // The bug this pins: in() runs during a module's init(), long before the
  // first tick, so a scheduler that only learns gameTime from tick() puts
  // the deadline centuries away on any campaign whose clock is not near 0.
  const { world, scheduler } = build(-18851846399880);
  scheduler.in('weather.cycle', 3, 18, () => {});

  const due = world.get('schedule.weather.cycle');
  assert.equal(due, -18851846399880 + 10.5 * HOUR_MS, 'halfway through a 3-18 hour range');
});

test('a due deadline fires on tick, and a repeating job reschedules itself', () => {
  const { world, clock, scheduler } = build(0);
  let fired = 0;
  scheduler.in('weather.cycle', 2, 2, () => fired++);
  assert.equal(world.get('schedule.weather.cycle'), 2 * HOUR_MS);

  clock.now = 2 * HOUR_MS - 1;
  scheduler.tick(clock.now);
  assert.equal(fired, 0, 'not due yet');

  clock.now = 2 * HOUR_MS;
  scheduler.tick(clock.now);
  assert.equal(fired, 1);
  assert.equal(world.get('schedule.weather.cycle'), 4 * HOUR_MS, 'rescheduled from the firing time');
});

test('the next deadline is in place before the callback runs, so the callback can read it', () => {
  // modules/weather depends on this: it gives its axis ramps an end time
  // taken from the deadline it is now heading toward, not the expired one.
  const { clock, scheduler } = build(0);
  let seen = null;
  scheduler.in('weather.cycle', 2, 2, () => {
    seen = scheduler.nextAt('weather.cycle');
  });

  clock.now = 2 * HOUR_MS;
  scheduler.tick(clock.now);
  assert.equal(seen, 4 * HOUR_MS);
});

test('a jump spanning many intervals fires once, not once per interval crossed', () => {
  const { clock, scheduler } = build(0);
  let fired = 0;
  scheduler.in('weather.cycle', 2, 2, () => fired++);

  clock.now = 30 * 24 * HOUR_MS; // a month
  scheduler.tick(clock.now);
  assert.equal(fired, 1, 'a GM skipping three days wants one weather change, not seventy');
});

test('a restored deadline is adopted rather than rerolled -- restore needs no deserialize()', () => {
  // Dotted keys nest, same as every other world-state path, so the saved
  // shape is schedule -> weather -> cycle.
  const saved = { schedule: { weather: { cycle: 12345 } } };
  const { world, scheduler } = build(0, saved);
  scheduler.in('weather.cycle', 2, 2, () => {});

  assert.equal(world.get('schedule.weather.cycle'), 12345);
});

test('a time jump needs no repair: an overdue deadline simply fires on the next tick', () => {
  const { world, clock, scheduler } = build(0);
  let fired = 0;
  scheduler.in('weather.cycle', 5, 5, () => fired++);

  // The GM jumps a day forward, straight past the deadline. Nothing had to
  // listen for clock-timeJumped to fix anything up.
  clock.now = 24 * HOUR_MS;
  scheduler.tick(clock.now);
  assert.equal(fired, 1);
  assert.ok(world.get('schedule.weather.cycle') > clock.now);
});

test('at() is one-shot: it fires once and clears its deadline', () => {
  const { world, clock, scheduler } = build(0);
  let fired = 0;
  scheduler.at('battle.reminder', 500, () => fired++);

  clock.now = 500;
  scheduler.tick(clock.now);
  assert.equal(fired, 1);
  assert.equal(world.get('schedule.battle.reminder'), null);

  clock.now = 900;
  scheduler.tick(clock.now);
  assert.equal(fired, 1, 'a one-shot must not re-fire on a later tick');
});

test('reroll() throws the pending deadline away and draws a fresh one', () => {
  const { world, clock, scheduler } = build(0);
  scheduler.in('encounter.roll', 2, 2, () => {});
  assert.equal(world.get('schedule.encounter.roll'), 2 * HOUR_MS);

  clock.now = HOUR_MS;
  scheduler.reroll('encounter.roll', clock.now);
  assert.equal(world.get('schedule.encounter.roll'), 3 * HOUR_MS);
});

test('cancel() removes the job and clears its deadline', () => {
  const { world, clock, scheduler } = build(0);
  let fired = 0;
  scheduler.in('weather.cycle', 2, 2, () => fired++);
  scheduler.cancel('weather.cycle');

  clock.now = 10 * HOUR_MS;
  scheduler.tick(clock.now);
  assert.equal(fired, 0);
  assert.equal(world.get('schedule.weather.cycle'), null);
});

test('a saved deadline further out than the job could ever produce is rerolled, not adopted', () => {
  // Persisting deadlines is what buys automatic restore, but it also means
  // a bad one persists. A deadline centuries away never fires and freezes
  // whatever it drives, with no error -- so anything beyond this job's own
  // maximum interval is treated as garbage rather than trusted.
  const saved = { schedule: { weather: { cycle: 5e12 } } };
  const { world, scheduler } = build(0, saved);
  scheduler.in('weather.cycle', 3, 18, () => {});

  assert.equal(world.get('schedule.weather.cycle'), 10.5 * HOUR_MS, 'rerolled from now, not the bogus saved value');
});

test('an overdue saved deadline is still adopted -- it simply fires on the next tick', () => {
  const saved = { schedule: { weather: { cycle: -999 } } };
  const { world, clock, scheduler } = build(0, saved);
  let fired = 0;
  scheduler.in('weather.cycle', 3, 18, () => fired++);
  assert.equal(world.get('schedule.weather.cycle'), -999, 'the past is a legitimate deadline');

  scheduler.tick(clock.now);
  assert.equal(fired, 1);
});
