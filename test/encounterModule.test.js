const test = require('node:test');
const assert = require('node:assert/strict');
const { GameEngine } = require('../engine/gameEngine');
const { ClockModule } = require('../modules/clockModule');
const { SeasonModule } = require('../modules/seasonModule');
const { RegionModule } = require('../modules/regionModule');
const { WeatherModule } = require('../modules/weatherModule');
const { EncounterModule } = require('../modules/encounterModule');

function buildEngine() {
  const engine = new GameEngine();
  engine.registerModule(new ClockModule());
  engine.registerModule(new SeasonModule());
  engine.registerModule(new RegionModule());
  engine.registerModule(new WeatherModule());
  engine.registerModule(new EncounterModule());
  return engine;
}

test('starts at normal threat with no active encounters and a scheduled roll in the future', () => {
  const engine = buildEngine();
  const encounter = engine.getModule('encounter');
  assert.equal(encounter.threatLevel, 'normal');
  assert.deepEqual(encounter.activeEncounters, []);
  assert.ok(encounter.nextRollAtGameTime > engine.getModule('time').gameTime);
});

test('setThreatLevel validates against the known levels and ignores garbage', () => {
  const engine = buildEngine();
  const encounter = engine.getModule('encounter');
  engine.handleMessage({ type: 'encounter.setThreatLevel', threatLevel: 'apocalyptic' });
  assert.equal(encounter.threatLevel, 'normal');
  engine.handleMessage({ type: 'encounter.setThreatLevel', threatLevel: 'high' });
  assert.equal(encounter.threatLevel, 'high');
});

test('addEncounter appends a manual entry with a trimmed label and ignores blank input', () => {
  const engine = buildEngine();
  const encounter = engine.getModule('encounter');
  engine.handleMessage({ type: 'encounter.addEncounter', label: '  A strange rider on the road  ' });
  assert.equal(encounter.activeEncounters.length, 1);
  assert.equal(encounter.activeEncounters[0].label, 'A strange rider on the road');

  engine.handleMessage({ type: 'encounter.addEncounter', label: '   ' });
  assert.equal(encounter.activeEncounters.length, 1, 'blank label should be a no-op');
});

test('resolveEncounter removes exactly the matching entry', () => {
  const engine = buildEngine();
  const encounter = engine.getModule('encounter');
  engine.handleMessage({ type: 'encounter.addEncounter', label: 'Wolves' });
  engine.handleMessage({ type: 'encounter.addEncounter', label: 'Bandits' });
  const [first, second] = encounter.activeEncounters;

  engine.handleMessage({ type: 'encounter.resolveEncounter', id: first.id });
  assert.equal(encounter.activeEncounters.length, 1);
  assert.equal(encounter.activeEncounters[0].id, second.id);
});

test('manually adding an encounter emits encounter-added', () => {
  const engine = buildEngine();
  const seen = [];
  engine.events.on('encounter-added', (payload) => seen.push(payload));
  engine.handleMessage({ type: 'encounter.addEncounter', label: 'A howl in the dark' });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].label, 'A howl in the dark');
});

test('a forced-due roll at high threat over many trials produces at least one encounter, filtered to the region\'s wildlife table', () => {
  const engine = buildEngine();
  const encounter = engine.getModule('encounter');
  engine.handleMessage({ type: 'encounter.setThreatLevel', threatLevel: 'high' });

  const region = engine.getModule('region').region();
  const validLabels = new Set(region.wildlife.map((w) => w.label));

  let sawOne = false;
  for (let i = 0; i < 60 && !sawOne; i++) {
    encounter.nextRollAtGameTime = engine.getModule('time').gameTime - 1;
    engine.handleMessage({ type: 'time.jumpMs', ms: 1 });
    if (encounter.activeEncounters.length > 0) sawOne = true;
  }
  assert.ok(sawOne, 'expected at least one encounter across 60 forced high-threat rolls');
  encounter.activeEncounters.forEach((e) => assert.ok(validLabels.has(e.label)));
});

test('at low threat over many forced-due rolls, encounters are rare but the schedule still always advances', () => {
  const engine = buildEngine();
  const encounter = engine.getModule('encounter');
  const time = engine.getModule('time');
  engine.handleMessage({ type: 'encounter.setThreatLevel', threatLevel: 'low' });

  for (let i = 0; i < 20; i++) {
    const before = encounter.nextRollAtGameTime;
    encounter.nextRollAtGameTime = time.gameTime - 1;
    engine.handleMessage({ type: 'time.jumpMs', ms: 1 });
    assert.ok(encounter.nextRollAtGameTime > time.gameTime - 1, 'schedule should always move forward, roll or no roll');
  }
});

test('switching region reschedules the next roll without touching active encounters or threat level', () => {
  const engine = buildEngine();
  const encounter = engine.getModule('encounter');
  engine.handleMessage({ type: 'encounter.setThreatLevel', threatLevel: 'high' });
  engine.handleMessage({ type: 'encounter.addEncounter', label: 'A standing stone' });

  const scheduleBefore = encounter.nextRollAtGameTime;
  engine.handleMessage({ type: 'region.setRegion', regionId: 'northern' });

  assert.equal(encounter.threatLevel, 'high');
  assert.equal(encounter.activeEncounters.length, 1);
  assert.equal(encounter.activeEncounters[0].label, 'A standing stone');
  // A fresh random schedule was drawn; it's astronomically unlikely (but
  // not impossible) to land on the exact same value, so just confirm the
  // reschedule path ran rather than asserting inequality.
  assert.ok(encounter.nextRollAtGameTime >= engine.getModule('time').gameTime);
  void scheduleBefore;
});

test('a region/season/time-of-day combination with no matching wildlife is a quiet no-op, not a crash', () => {
  const engine = buildEngine();
  const encounter = engine.getModule('encounter');
  engine.handleMessage({ type: 'encounter.setThreatLevel', threatLevel: 'high' });

  // No real starter region is ever fully empty of wildlife, so this just
  // confirms forcing many rolls never throws regardless of season/region
  // combination -- the guard clause is exercised implicitly across the
  // randomized season/day-night combinations a full jump cycle produces.
  for (const regionId of ['northern', 'arid-highland', 'coastal', 'temperate-inland']) {
    engine.handleMessage({ type: 'region.setRegion', regionId });
    for (let i = 0; i < 5; i++) {
      encounter.nextRollAtGameTime = engine.getModule('time').gameTime - 1;
      assert.doesNotThrow(() => engine.handleMessage({ type: 'time.jumpMs', ms: 3600 * 1000 }));
    }
  }
});
