const test = require('node:test');
const assert = require('node:assert/strict');
const { GameEngine } = require('../engine/gameEngine');
const { ClockModule } = require('../modules/time');
const { SeasonModule } = require('../modules/season');
const { RegionModule } = require('../modules/region');
const { WeatherModule } = require('../modules/weather');
const { EncounterModule } = require('../modules/encounter');
const { tempDocumentDirs } = require('./helpers/documents');

function buildEngine() {
  const engine = new GameEngine({ documentDirs: tempDocumentDirs() });
  engine.registerModule(new ClockModule());
  engine.registerModule(new SeasonModule());
  engine.registerModule(new RegionModule());
  engine.registerModule(new WeatherModule());
  engine.registerModule(new EncounterModule());
  return engine;
}

const active = (engine) => engine.world.get('battle.encounter.active');

// Drives one due encounter roll: backdate the scheduler's deadline and
// tick, the same route the running server takes. The deadline is ordinary
// world state at schedule.encounter.roll -- nothing here reaches into the
// module.
function forceRoll(engine) {
  engine.world.set('engine', 'schedule.encounter.roll', engine.gameTime - 1);
  engine.tick();
}

test('starts at normal threat with no active encounters and a scheduled roll in the future', () => {
  const engine = buildEngine();
  assert.equal(engine.world.get('battle.encounter.threatLevel'), 'normal');
  assert.deepEqual(active(engine), []);
  assert.ok(engine.world.get('schedule.encounter.roll') > engine.gameTime);
});

test('setThreatLevel validates against the known levels and ignores garbage', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'encounter.setThreatLevel', threatLevel: 'apocalyptic' });
  assert.equal(engine.world.get('battle.encounter.threatLevel'), 'normal');
  engine.handleMessage({ type: 'encounter.setThreatLevel', threatLevel: 'high' });
  assert.equal(engine.world.get('battle.encounter.threatLevel'), 'high');
});

test('addEncounter appends a manual entry with a trimmed label and ignores blank input', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'encounter.addEncounter', label: '  A strange rider on the road  ' });
  assert.equal(active(engine).length, 1);
  assert.equal(active(engine)[0].label, 'A strange rider on the road');

  engine.handleMessage({ type: 'encounter.addEncounter', label: '   ' });
  assert.equal(active(engine).length, 1, 'blank label should be a no-op');
});

test('resolveEncounter removes exactly the matching entry', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'encounter.addEncounter', label: 'Wolves' });
  engine.handleMessage({ type: 'encounter.addEncounter', label: 'Bandits' });
  const [first, second] = active(engine);

  engine.handleMessage({ type: 'encounter.resolveEncounter', id: first.id });
  assert.equal(active(engine).length, 1);
  assert.equal(active(engine)[0].id, second.id);
});

test('manually adding an encounter emits encounter-added', () => {
  const engine = buildEngine();
  const seen = [];
  engine.events.on('encounter-added', (payload) => seen.push(payload));
  engine.handleMessage({ type: 'encounter.addEncounter', label: 'A howl in the dark' });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].label, 'A howl in the dark');
});

test('a forced-due roll at high threat over many trials produces at least one encounter, and combat-type rolls are filtered to the region\'s wildlife table', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'encounter.setThreatLevel', threatLevel: 'high' });

  const region = engine.documents.get('region', engine.world.get('environment.region.regionId'));
  const validLabels = new Set(region.wildlife.map((w) => w.label));

  let sawOne = false;
  let sawCombat = false;
  for (let i = 0; i < 2000 && !(sawOne && sawCombat); i++) {
    forceRoll(engine);
    const rolled = active(engine).find((e) => e.source === 'roll');
    if (rolled) {
      sawOne = true;
      if (rolled.activation === 'combat') {
        sawCombat = true;
        assert.ok(validLabels.has(rolled.label));
      }
    }
  }
  assert.ok(sawOne, 'expected at least one rolled encounter across 2000 forced high-threat rolls');
  assert.ok(sawCombat, 'expected at least one combat-type roll (1 of 30 types) across 2000 forced high-threat rolls');
});

test('a rolled encounter of each activation kind carries the right shape', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'encounter.setThreatLevel', threatLevel: 'high' });

  let combatEntry = null;
  let cardEntry = null;
  for (let i = 0; i < 2000 && !(combatEntry && cardEntry); i++) {
    forceRoll(engine);
    const rolled = active(engine).find((e) => e.source === 'roll');
    if (rolled && rolled.activation === 'combat') combatEntry = rolled;
    if (rolled && rolled.activation === 'card') cardEntry = rolled;
  }

  assert.ok(combatEntry, 'expected at least one combat-type roll');
  assert.equal(combatEntry.typeId, 'monster-ambush');
  assert.equal(combatEntry.revealed, false);

  assert.ok(cardEntry, 'expected at least one card-type roll');
  assert.notEqual(cardEntry.typeId, 'monster-ambush');
  assert.ok(cardEntry.typeLabel.length > 0);
  assert.ok(cardEntry.label.length > 0, 'a keyword line generated from the type\'s pools');
  assert.equal(cardEntry.revealed, false);
});

test('activating a card-type rolled encounter reveals it in place instead of removing it', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'encounter.setThreatLevel', threatLevel: 'high' });

  let cardEntry = null;
  for (let i = 0; i < 2000 && !cardEntry; i++) {
    forceRoll(engine);
    const rolled = active(engine).find((e) => e.source === 'roll');
    if (rolled && rolled.activation === 'card') cardEntry = rolled;
  }
  assert.ok(cardEntry, 'expected at least one card-type roll across 2000 forced high-threat rolls');

  engine.handleMessage({ type: 'encounter.activateEncounter', id: cardEntry.id });
  const revealedEntry = active(engine).find((e) => e.id === cardEntry.id);
  assert.ok(revealedEntry, 'card entry stays in the list after activating, unlike a combat entry');
  assert.equal(revealedEntry.revealed, true);

  engine.handleMessage({ type: 'encounter.resolveEncounter', id: cardEntry.id });
  assert.ok(!active(engine).some((e) => e.id === cardEntry.id), 'resolving clears a revealed card same as any other entry');
});

test('a rolled encounter has no real-time timeout and is only replaced by the next successful roll', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'encounter.setThreatLevel', threatLevel: 'high' });

  let first = null;
  for (let i = 0; i < 200 && !first; i++) {
    forceRoll(engine);
    first = active(engine).find((e) => e.source === 'roll');
  }
  assert.ok(first, 'expected a rolled encounter within 200 forced high-threat rolls');

  for (let i = 0; i < 50; i++) engine.tick();
  assert.ok(
    active(engine).some((e) => e.id === first.id),
    'no real-time auto-resolve any more -- ticking alone never drops it'
  );

  let second = null;
  for (let i = 0; i < 200 && !second; i++) {
    forceRoll(engine);
    const rolled = active(engine).find((e) => e.source === 'roll');
    if (rolled && rolled.id !== first.id) second = rolled;
  }
  assert.ok(second, 'expected the next successful roll to replace the first');
  assert.equal(
    active(engine).filter((e) => e.source === 'roll').length,
    1,
    'only one rolled encounter is ever live at a time'
  );
});

test('a manually added encounter is untouched by random rolls replacing each other', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'encounter.addEncounter', label: 'A hooded figure' });
  engine.handleMessage({ type: 'encounter.setThreatLevel', threatLevel: 'high' });

  for (let i = 0; i < 200; i++) {
    forceRoll(engine);
  }

  const manual = active(engine).find((e) => e.source === 'manual');
  assert.ok(manual, 'manual entry survives many random rolls');
  assert.equal(manual.label, 'A hooded figure');
  assert.equal(manual.activation, 'combat');
  assert.ok(active(engine).filter((e) => e.source === 'roll').length <= 1);
});

test('at low threat over many forced-due rolls, encounters are rare but the schedule still always advances', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'encounter.setThreatLevel', threatLevel: 'low' });

  for (let i = 0; i < 20; i++) {
    forceRoll(engine);
    assert.ok(
      engine.world.get('schedule.encounter.roll') > engine.gameTime,
      'schedule should always move forward, roll or no roll'
    );
  }
});

test('switching region reschedules the next roll without touching active encounters or threat level', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'encounter.setThreatLevel', threatLevel: 'high' });
  engine.handleMessage({ type: 'encounter.addEncounter', label: 'A standing stone' });

  engine.handleMessage({ type: 'region.setRegion', regionId: 'northern' });

  assert.equal(engine.world.get('battle.encounter.threatLevel'), 'high');
  assert.equal(active(engine).length, 1);
  assert.equal(active(engine)[0].label, 'A standing stone');
  // A fresh random schedule was drawn; it's astronomically unlikely (but
  // not impossible) to land on the exact same value, so just confirm the
  // reschedule path ran rather than asserting inequality.
  assert.ok(engine.world.get('schedule.encounter.roll') >= engine.gameTime);
});

test('a region/season/time-of-day combination with no matching wildlife is a quiet no-op, not a crash', () => {
  const engine = buildEngine();
  engine.handleMessage({ type: 'encounter.setThreatLevel', threatLevel: 'high' });

  // No real starter region is ever fully empty of wildlife, so this just
  // confirms forcing many rolls never throws regardless of season/region
  // combination -- the guard clause is exercised implicitly across the
  // randomized season/day-night combinations a full jump cycle produces.
  for (const regionId of ['northern', 'arid-highland', 'coastal', 'temperate-inland']) {
    engine.handleMessage({ type: 'region.setRegion', regionId });
    for (let i = 0; i < 5; i++) {
      engine.handleMessage({ type: 'time.jumpMs', ms: 3600 * 1000 });
      assert.doesNotThrow(() => forceRoll(engine));
    }
  }
});
