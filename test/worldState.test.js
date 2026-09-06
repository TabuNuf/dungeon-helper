const test = require('node:test');
const assert = require('node:assert/strict');
const { WorldState, UnknownPathError, OwnershipError } = require('../engine/worldState');

function build() {
  const world = new WorldState();
  world.own('weather', 'environment.weather.temperatureC', 12);
  world.own('food', 'party.foodUnits', 20, { min: 0 });
  return world;
}

test('own() declares an initial value that get() reads back', () => {
  const world = build();
  assert.equal(world.get('environment.weather.temperatureC'), 12);
});

test('two modules cannot own the same path -- that is a startup error, not a convention', () => {
  const world = build();
  assert.throws(
    () => world.own('season', 'environment.weather.temperatureC', 0),
    OwnershipError,
    'the second own() must name both claimants'
  );
});

test('set() is owner-only; a non-owner reading or adding is fine', () => {
  const world = build();
  world.set('weather', 'environment.weather.temperatureC', -3);
  assert.equal(world.get('environment.weather.temperatureC'), -3);

  assert.throws(() => world.set('sound', 'environment.weather.temperatureC', 40), OwnershipError);
  assert.equal(world.get('environment.weather.temperatureC'), -3, 'the rejected write must not have landed');
});

test('add() is open to anyone, because relative writes cannot collide', () => {
  const world = build();
  world.add('treasure', 'party.foodUnits', 5);
  world.add('food', 'party.foodUnits', -2);
  assert.equal(world.get('party.foodUnits'), 23);
});

test('add() ignores non-numeric deltas rather than poisoning the path with NaN', () => {
  const world = build();
  world.add('food', 'party.foodUnits', 'lots');
  assert.equal(world.get('party.foodUnits'), 20);
});

test('constraints live with the field, so every writer gets them for free', () => {
  const world = build();
  world.add('treasure', 'party.foodUnits', -500);
  assert.equal(world.get('party.foodUnits'), 0, 'the { min: 0 } floor applies to a module that never declared it');

  world.set('food', 'party.foodUnits', -12);
  assert.equal(world.get('party.foodUnits'), 0, 'and to set() as well as add()');
});

test('reading or writing a path nobody owns throws, rather than quietly yielding undefined', () => {
  const world = build();
  assert.throws(() => world.get('environment.weather.temperatureF'), UnknownPathError);
  assert.throws(() => world.set('weather', 'environment.weather.temperatureF', 1), UnknownPathError);
});

test('verifyDeclarations() turns a renamed path into a startup crash naming both sides', () => {
  const world = new WorldState();
  world.own('weather', 'environment.weather.temperatureC', 12);
  world.reads('sound', 'environment.weather.temperatureC');
  assert.doesNotThrow(() => world.verifyDeclarations());

  world.reads('theme', 'environment.weather.temperatureF'); // the rename nobody followed
  assert.throws(() => world.verifyDeclarations(), (err) => {
    assert.ok(err instanceof UnknownPathError);
    assert.match(err.message, /environment\.weather\.temperatureF/);
    assert.match(err.message, /'theme'/, 'the error should name who is reading it');
    return true;
  });
});

test('snapshot() nests by path segment and holds only declared paths', () => {
  const world = build();
  assert.deepEqual(world.snapshot(), {
    environment: { weather: { temperatureC: 12 } },
    party: { foodUnits: 20 }
  });
});

test('a restored value wins over the initial passed to own()', () => {
  const world = new WorldState();
  world.loadSnapshot({ environment: { weather: { temperatureC: -8 } } });
  world.own('weather', 'environment.weather.temperatureC', 12);
  world.own('weather', 'environment.weather.cloudCover', 0.4);

  assert.equal(world.get('environment.weather.temperatureC'), -8, 'restored');
  assert.equal(world.get('environment.weather.cloudCover'), 0.4, 'absent from the save, so the initial stands');
});

test('the forModule facade bakes in the caller, so a module cannot claim to be another', () => {
  const world = build();
  const sound = world.forModule('sound');
  assert.equal(sound.get('environment.weather.temperatureC'), 12);
  assert.throws(() => sound.set('environment.weather.temperatureC', 40), OwnershipError);
});

test('dependencyGraph() derives the module map from the declarations themselves', () => {
  const world = build();
  world.reads('weather', 'party.foodUnits');
  world.reads('sound', 'environment.weather.temperatureC');

  const graph = world.dependencyGraph();
  assert.deepEqual(graph.weather, {
    owns: ['environment.weather.temperatureC'],
    reads: ['party.foodUnits'],
    dependsOn: ['food']
  });
  assert.deepEqual(graph.sound.dependsOn, ['weather']);
  assert.deepEqual(graph.food.dependsOn, [], 'food reads nothing, so it depends on nothing');
});
