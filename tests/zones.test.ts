import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TUNING } from '../src/config/tuning';
import { COUNTERWEIGHT_SHAFTS as Z3, SHAFT_SEESAW } from '../src/data/counterweightShafts';
import { INTAKE_HALL } from '../src/data/intakeHall';
import type { LevelData } from '../src/data/level';
import type { PistonDef, VentDef } from '../src/data/machine';
import { PUMP_GALLERIES as Z2, PUMP_VENTS } from '../src/data/pumpGalleries';
import { resumeTarget, slotWhere, ZONE_IDS } from '../src/game/progress';
import type { SaveSlot } from '../src/game/saves';
import { counterRect, machineBodies } from '../src/machines/bodies';
import { cyclePhase } from '../src/machines/phase';
import { MachineSystem } from '../src/machines/system';
import { WaterRatchet, waterTarget } from '../src/world/water';
import { World } from '../src/world/world';
import { at, DT, FakeInput, play, type Move } from './route';

const CRUSH = TUNING.body.height + TUNING.machines.crushMargin;
const jump = (dir: 'left' | 'right', until: Move['until'], name: string, extra: Move['hold'] = []): Move => ({
  hold: [dir, 'jump', ...extra],
  press: ['jump'],
  until,
  name,
  for: 1.5,
});
const ok = (r: ReturnType<typeof play>): void => assert.ok(r.ok, r.failed);
const fails = (r: ReturnType<typeof play>, why: string): void => assert.ok(!r.ok, `should fail: ${why}`);

// ------------------------------------------------------------------ new machine kinds

test('a pump piston is a solid column to its base, its top a pure function of phase', () => {
  const p = Z2.machines!.find((m) => m.id === 'pump-1') as PistonDef;
  for (const phase of [0, 0.3, 1]) {
    const b = machineBodies(p, phase, CRUSH);
    assert.equal(b.solids.length, 1);
    assert.equal(b.solids[0]!.bottom, p.baseY);
    assert.ok(Math.abs(b.solids[0]!.top - (p.from + (p.to - p.from) * phase)) < 1e-12);
    assert.equal(b.hazards.length, 0);
  }
});

test('a steam vent is harmless below its minimum jet and lethal above it, never solid', () => {
  const v: VentDef = { ...(PUMP_VENTS[0] as VentDef), steady: false };
  assert.equal(machineBodies(v, 0, CRUSH).hazards.length, 0);
  assert.equal(machineBodies(v, TUNING.machines.minJet / v.length / 2, CRUSH).hazards.length, 0);
  const full = machineBodies(v, 1, CRUSH);
  assert.equal(full.solids.length, 0);
  assert.equal(full.hazards.length, 1);
  assert.ok(Math.abs(full.hazards[0]!.top - (v.y + v.length)) < 1e-12);
});

test('a standing counterweight moves opposite to its deck, by the same amount', () => {
  const a = machineBodies(SHAFT_SEESAW, 0.2, CRUSH);
  const b = machineBodies(SHAFT_SEESAW, 0.7, CRUSH);
  assert.equal(a.solids.length, 2);
  const deck = b.solids[0]!.top - a.solids[0]!.top;
  const counter = b.solids[1]!.top - a.solids[1]!.top;
  assert.ok(deck > 0 && Math.abs(deck + counter) < 1e-9, `deck ${deck} counter ${counter}`);
  assert.deepEqual(counterRect(SHAFT_SEESAW, 0.7), b.solids[1]);
});

test('a timed vent: on, then off, ramping at each switch, the same at the same time', () => {
  const c = { on: 1.6, off: 1.5, ramp: 0.25 };
  assert.equal(cyclePhase(c, 0), 0);
  assert.equal(cyclePhase(c, 0.8), 1);
  assert.equal(cyclePhase(c, 2.0), 0);
  assert.ok(cyclePhase(c, 0.1) > 0 && cyclePhase(c, 0.1) < 1);
  assert.equal(cyclePhase(c, 0.8 + 3.1 * 7), cyclePhase(c, 0.8));
});

// ------------------------------------------------------------------ zone 2: the pump galleries

const VENT2 = PUMP_VENTS.find((v) => v.id === 'vent-2')!;
/** The pit vent has just gone quiet (the most time to cross). */
const pitQuiet = (w: World): boolean => {
  const c = VENT2.cycle!;
  const k = (w.time + (c.offset ?? 0)) % (c.on + c.off);
  return k > c.on + 0.05 && k < c.on + 0.25;
};
const crank = (stops: string): Move => ({ hold: [], press: ['interact'], until: (w) => w.machines.states.find((m) => m.def.id === stops)!.phase === 0 && w.controller.mode === 'ground', name: `crank ${stops}`, for: 6 });

test('zone 2 S1: crank each iron vent off, time the jump over the pit vent, open the bulkhead', () => {
  ok(
    play(Z2, { x: 10, y: 0 }, [
      { hold: ['right'], until: at.xAbove(12.3), name: 'to the first crank' },
      crank('vent-1'),
      { hold: ['right'], until: at.xAbove(21.4), name: 'through the dead vent, to the pit' },
      { hold: [], until: pitQuiet, name: 'wait for the pit vent to go quiet', for: 5 },
      { hold: ['right'], until: at.xAbove(22.2), name: 'to the edge' },
      jump('right', at.xAbove(23.7), 'pit'),
      { hold: ['right'], until: at.xAbove(24.7), name: 'to the second crank' },
      crank('vent-3'),
      { hold: ['right'], until: at.xAbove(29.4), name: 'to the valve' },
      { hold: [], press: ['interact'], until: (w) => w.gates.isOpen('bulkhead') && w.gates.states[0]!.t >= 1, name: 'valve', for: 6 },
      { hold: ['right'], until: at.xAbove(34.3), name: 'through' },
    ]),
  );
});

test('zone 2 S1: walking into a live iron vent kills; the pit vent kills a jump made while it blows', () => {
  const r = play(Z2, { x: 13.5, y: 0 }, [{ hold: ['right'], until: at.xAbove(17), for: 3 }]);
  assert.ok(!r.ok && r.failed!.includes('steam'), `steam kills: ${r.failed}`);
  const blowing = (w: World): boolean => {
    const c = VENT2.cycle!;
    const k = (w.time + (c.offset ?? 0)) % (c.on + c.off);
    return k > 0.3 && k < 0.5;
  };
  const j = play(Z2, { x: 21.6, y: 0 }, [
    { hold: [], until: blowing, for: 5 },
    { hold: ['right'], until: at.xAbove(22.2) },
    jump('right', at.xAbove(23.7), 'pit while blowing'),
  ]);
  assert.ok(!j.ok, 'jumping into the blowing vent fails');
});

test('a shut vent stays shut: through deaths and in the save', () => {
  const r = play(Z2, { x: 12.4, y: 0 }, [crank('vent-1')]);
  ok(r);
  const w = r.world;
  w.controller.die('debug');
  const input = new FakeInput();
  for (let i = 0; i < 90; i++) w.step(DT, input);
  assert.ok(w.machines.stopped.has('vent-1'));
  const again = new World(Z2);
  again.restore(w.snapshot());
  again.step(DT, input);
  assert.equal(again.machines.states.find((m) => m.def.id === 'vent-1')!.phase, 0);
});

test('zone 2 S2: pumps sink and rise as you walk them; the sunk end of pump 3 is a dead end', () => {
  const row: Move[] = [
    { hold: ['right'], until: at.xAbove(40.1), name: 'edge' },
    jump('right', at.on('pump-1'), 'onto pump 1'),
    { hold: ['right'], until: at.xAbove(41.7), name: 'pump 1 sinks', for: 4 },
    jump('right', at.on('pump-2'), 'to pump 2'),
    { hold: ['right'], until: at.xAbove(44.3), name: 'pump 2 rises', for: 4 },
    jump('right', at.on('pump-3'), 'to pump 3'),
    { hold: ['right'], until: at.xAbove(46.75), name: 'pump 3 sinks to the end', for: 4 },
  ];
  // From the sunk end the next pump is out of reach (but it doesn't drown you).
  const stuck = play(Z2, { x: 38.5, y: 0 }, [...row, jump('right', at.on('pump-4'), 'to pump 4 from the sunk end')]);
  fails(stuck, 'pump 4 from the sunk end');
  // Step back along pump 3 (it rises again) and jump from there.
  ok(
    play(Z2, { x: 38.5, y: 0 }, [
      ...row,
      { hold: ['left'], until: at.xBelow(46.0), name: 'step back: pump 3 rises', for: 4 },
      { hold: [], for: 0.3 },
      jump('right', at.on('pump-4'), 'to pump 4'),
      { hold: ['right'], until: at.xAbove(48.7), name: 'pump 4 rises', for: 4 },
      jump('right', at.landedAbove(2.0), 'to the far ledge'),
    ]),
  );
});

test('zone 2 S2: walking pump 3 to its end puts you chest deep, but never under', () => {
  const r = play(Z2, { x: 45.6 }, [{ hold: ['right'], until: at.xAbove(46.95), for: 4 }]);
  ok(r);
  const c = r.world.controller;
  const depth = r.world.water!.level - c.y;
  assert.ok(depth > TUNING.water.wadeDepth && depth < TUNING.water.drownDepth, `depth ${depth.toFixed(2)}`);
});

test('zone 2 S3: up the pump, onto the press, walk it back (it rises), up to the ledge', () => {
  ok(
    play(Z2, { x: 68.5, y: 2.0 }, [
      { hold: ['right'], until: at.xAbove(71.5), name: 'pump rises', for: 4 },
      jump('right', at.on('well-press'), 'onto the press'),
      { hold: ['right'], until: at.xAbove(74.6), name: 'press sinks walking right', for: 3 },
      { hold: ['left'], until: at.xBelow(72.4), name: 'press rises walking left', for: 3 },
      jump('left', at.landedAbove(4.6), 'to the ledge'),
    ]),
  );
});

test('zone 2 S3: no way to the ledge but the press (not from the pump, not from the low press)', () => {
  fails(play(Z2, { x: 69.0, y: 2.0 }, [{ hold: ['right'], until: at.xAbove(71.55), for: 3 }, jump('left', at.landedAbove(4.6), 'pump to ledge')]), 'pump to ledge');
  fails(play(Z2, { x: 69.0, y: 2.0 }, [{ hold: ['right', 'run'], until: at.xAbove(71.3), for: 3 }, jump('left', at.landedAbove(4.6), 'running pump to ledge')]), 'running');
  fails(play(Z2, { x: 74.6, y: 2.45 }, [jump('left', at.landedAbove(4.6), 'low press to ledge')]), 'from the low end');
});

test('zone 2 S4: holding the spillway lever lights the far lamp and opens the lift; the lift ends the zone', () => {
  const r = play(Z2, { x: 87.7, y: 8.4 }, [
    { hold: ['right'], until: at.xAbove(91.8), name: 'the cage is shut', for: 3 },
  ]);
  ok(r);
  assert.ok(r.world.controller.x < 92.5 && !r.world.finished, 'blocked by the cage door');
  const w = play(Z2, { x: 87.7, y: 8.4 }, [
    { hold: [], press: ['interact'], for: 0.6 },
    { hold: [], press: ['interact'], for: 0.1 }, // let go before the release time
  ]).world;
  assert.ok(!w.lamps.isLit('lamp-2'), 'a quick pull is not a release');
  const done = play(Z2, { x: 87.7, y: 8.4 }, [
    { hold: [], press: ['interact'], until: (x) => x.lamps.isLit('lamp-2'), name: 'hold', for: 4 },
    { hold: [], press: ['interact'], for: 0.2 },
    { hold: ['right'], until: (x) => x.finished, name: 'into the lift', for: 6 },
  ]);
  ok(done);
  assert.ok(done.world.gates.isOpen('cage-2'));
});

// ------------------------------------------------------------------ zone 3: the counterweight shafts

test('zone 3 S1: ride the lift, then the counterweight down to send its deck up', () => {
  ok(
    play(Z3, { x: 7, y: 0 }, [
      { hold: ['right'], until: at.xAbove(13.2), name: 'lift to the first ledge', for: 6 },
      { hold: ['right'], until: at.xAbove(20.2), name: 'the counterweight sinks', for: 6 },
      jump('right', at.on('seesaw-1'), 'to the deck'),
      { hold: ['right'], until: at.xAbove(25), name: 'the deck rises to the ledge', for: 4 },
    ]),
  );
});

test('zone 3 S2: the crane landing is gated until its valve is turned', () => {
  const shut = play(Z3, { x: 29.5, y: 5.4 }, [{ hold: ['right'], for: 3 }]);
  ok(shut);
  assert.ok(shut.world.controller.x < 30.6 && !shut.world.controller.riding, 'stopped at the gate');
  const over = play(Z3, { x: 29.0, y: 5.4 }, [{ hold: ['right', 'run'], until: at.xAbove(30.2), for: 2 }, jump('right', at.xAbove(30.9), 'over the gate')]);
  assert.ok(!over.ok, 'the gate is too tall to jump');
});

test('zone 3 S2: valve, crane up, ladder, back left on the gantry, the second crane up', () => {
  ok(
    play(Z3, { x: 26.8, y: 5.4 }, [
      { hold: [], press: ['interact'], until: (w) => w.gates.isOpen('crane-gate') && w.gates.states.find((g) => g.def.id === 'crane-gate')!.t >= 1, name: 'valve', for: 6 },
      { hold: ['right'], until: at.xAbove(37.5), name: 'crane 1', for: 8 },
      { hold: ['up'], until: (w) => w.controller.mode === 'ground' && w.controller.y > 11.99, name: 'ladder', for: 4 },
      { hold: ['left'], until: at.xBelow(18.5), name: 'crane 2 to the high ledge', for: 12 },
    ]),
  );
});

test('zone 3 checkpoints are reached in order up the switchback', () => {
  const r = play(Z3, { x: 26.8, y: 5.4 }, [
    { hold: [], press: ['interact'], until: (w) => w.gates.states.find((g) => g.def.id === 'crane-gate')!.t >= 1, for: 6 },
    { hold: ['right'], until: at.xAbove(37.5), for: 8 },
    { hold: ['up'], until: (w) => w.controller.mode === 'ground' && w.controller.y > 11.99, for: 4 },
    { hold: ['left'], until: at.xBelow(17.5), for: 12 },
  ]);
  ok(r);
  assert.equal(Z3.checkpoints.indexOf(r.world.controller.checkpoint), 4);
});

const CHASE: Move[] = [
  { hold: ['left'], until: at.xBelow(18.5), name: 'crane 2 to the chase', for: 6 },
  { hold: ['left'], until: at.xBelow(12.5), name: 'to the ladder', for: 4 },
  { hold: ['up'], until: (w) => w.controller.mode === 'ground' && w.controller.y > 19.19, name: 'climb', for: 4 },
  { hold: ['right'], until: at.xAbove(31.8), name: 'along, onto the counterweight', for: 12 },
  jump('right', at.on('seesaw-2'), 'to the deck'),
  { hold: ['right'], until: at.xAbove(41.3), name: 'deck up', for: 6 },
  { hold: ['up'], until: (w) => w.controller.mode === 'ground' && w.controller.y > 24.99, name: 'climb out', for: 4 },
];

test('zone 3 S3: the chase can be climbed at a walk without stopping, with the water close behind', () => {
  const r = play(Z3, { x: 23.5, y: 12.0 }, CHASE);
  ok(r);
  const w = r.world;
  assert.ok(w.water!.level > 19, `the water came up the shaft (${w.water!.level.toFixed(2)})`);
});

test('zone 3 S3: waiting in the chase drowns you; the retry starts with the water back down', () => {
  const r = play(Z3, { x: 23.5, y: 12.0 }, [CHASE[0]!, { hold: [], for: 20, name: 'wait' }]);
  assert.ok(!r.ok && r.failed!.includes('drown'), r.failed);
  const w = r.world;
  const input = new FakeInput();
  for (let i = 0; i < 80 && w.controller.mode === 'dead'; i++) w.step(DT, input);
  assert.notEqual(w.controller.mode, 'dead');
  assert.equal(Z3.checkpoints.indexOf(w.controller.checkpoint), 4, 'back at the chase checkpoint');
  assert.ok(w.water!.level < w.controller.y - 3, `water reset to ${w.water!.level.toFixed(2)}`);
});

test('the chase water only climbs inside its section and up to its top', () => {
  const def = Z3.water!;
  const r = new WaterRatchet(def, 30);
  for (let i = 0; i < 600; i++) r.update(30, DT, 0.06, 8.8); // below the chase: ratchet only
  assert.ok(Math.abs(r.level - waterTarget(def, 30)) < 1e-9);
  for (let i = 0; i < 6000; i++) r.update(30, DT, 0.06, 20); // in the chase, a long time
  assert.equal(r.level, def.creep![0]!.upTo);
});

test('zone 3 S4: the spillway lever lights the far lamp and the lift ends the zone', () => {
  ok(
    play(Z3, { x: 45.3, y: 25 }, [
      { hold: [], press: ['interact'], until: (w) => w.lamps.isLit('lamp-3'), name: 'hold', for: 4 },
      { hold: [], press: ['interact'], for: 0.2 },
      { hold: ['right'], until: (w) => w.finished, name: 'into the lift', for: 6 },
    ]),
  );
});

// ------------------------------------------------------------------ every zone

const ZONES: [string, LevelData][] = [
  ['intake', INTAKE_HALL],
  ['pumps', Z2],
  ['shafts', Z3],
];

test('every checkpoint stays above the water that can reach it before the next one', () => {
  for (const [id, level] of ZONES) {
    const def = level.water;
    if (!def) continue;
    level.checkpoints.forEach((cp, i) => {
      const next = level.checkpoints[i + 1];
      const furthest = Math.max(cp.x, next ? next.x : Math.max(...def.keys.map((k) => k[0])));
      const water = waterTarget(def, furthest);
      assert.ok(water - cp.y < TUNING.water.drownDepth - 0.5, `${id} checkpoint ${i} (y ${cp.y}) vs water ${water.toFixed(2)}`);
    });
  }
});

test('zone ids, names and machine ids are unique and every gate/lamp reference resolves', () => {
  assert.deepEqual([...ZONE_IDS], ZONES.map(([id]) => id));
  for (const [id, level] of ZONES) {
    const machines = (level.machines ?? []).map((m) => m.id);
    assert.equal(new Set(machines).size, machines.length, `${id} machine ids`);
    for (const o of level.interactables) {
      if (o.opens) assert.ok(level.gates?.some((g) => g.id === o.opens), `${id}: ${o.id} opens ${o.opens}`);
      if (o.releases) assert.ok(level.lamps?.some((l) => l.id === o.releases), `${id}: ${o.id} releases ${o.releases}`);
    }
    assert.ok(level.name && level.lifts?.departure, `${id} has a name and a lift out`);
  }
});

// ------------------------------------------------------------------ the climb across zones

const slot = (zone: string, complete: boolean, lamps: string[] = ['lamp-1']): SaveSlot => ({
  zone,
  zoneName: zone,
  checkpointIndex: 2,
  complete,
  savedAt: 1,
  world: { checkpoint: { x: 0, y: 0 }, furthestX: 0, water: 0, gates: [], lamps, playTime: 300, deaths: 4 },
});

test('loading: mid-zone resumes there; a zone-end save starts the next zone with the climb carried', () => {
  assert.deepEqual(resumeTarget(slot('pumps', false)), { kind: 'zone', index: 1, restore: true, carry: null });
  assert.deepEqual(resumeTarget(slot('intake', true)), { kind: 'zone', index: 1, restore: false, carry: { lamps: ['lamp-1'], playTime: 300, deaths: 4 } });
  assert.deepEqual(resumeTarget(slot('shafts', true)), { kind: 'ending' });
  assert.deepEqual(resumeTarget(slot('somewhere', false)), { kind: 'zone', index: 0, restore: false, carry: null });
  assert.equal(slotWhere(slot('intake', true)), 'At the lift');
  assert.equal(slotWhere(slot('shafts', true)), 'Chapter complete');
  assert.equal(slotWhere(slot('pumps', false)), 'Checkpoint 2');
});

test('lamps carry up the climb: earlier lamps show lit in later zones and stay in their saves', () => {
  const w = new World(Z3);
  w.carryIn({ lamps: ['lamp-1', 'lamp-2', 'lamp-x'], playTime: 120, deaths: 2 });
  assert.ok(w.lamps.isLit('lamp-2') && w.lamps.isLit('lamp-x'));
  assert.ok(!w.lamps.isLit('lamp-3'));
  assert.equal(w.time, 120);
  assert.equal(w.deaths, 2);
  const snap = w.snapshot();
  assert.ok(snap.lamps.includes('lamp-x'), 'a lamp from elsewhere is kept in the save');
  const again = new World(Z3);
  again.restore(snap);
  assert.deepEqual(new Set(again.snapshot().lamps), new Set(snap.lamps));
});

test('arriving from below: the cage rises into place with the runner, then play resumes there', () => {
  for (const level of [Z2, Z3]) {
    const w = new World(level);
    w.carryIn({ lamps: ['lamp-1'], playTime: 60, deaths: 0 });
    const stop = level.lifts!.arrival!;
    assert.equal(w.ride?.kind, 'arrive');
    assert.ok(w.controller.y < stop.y - 1, 'starts below the landing');
    const input = new FakeInput();
    input.heldSet = new Set(['right']);
    let prev = w.controller.y;
    while (w.ride) {
      w.step(DT, input);
      assert.ok(w.controller.y >= prev - 1e-9, 'only rises');
      prev = w.controller.y;
    }
    assert.equal(w.controller.y, stop.y);
    assert.equal(w.controller.x, level.spawn.x, 'held still on the way up');
    for (let i = 0; i < 30; i++) w.step(DT, input);
    assert.ok(w.controller.x > level.spawn.x + 0.3, 'walks off once it has stopped');
  }
});

test('checkpoints with dir −1 are reached walking left, within their reach only', () => {
  const w = new World(Z3);
  w.teleport(34.5, 12.0); // on the gantry, right of the dir −1 checkpoint at x 30
  const input = new FakeInput();
  input.heldSet = new Set(['left']);
  for (let i = 0; i < 200 && w.controller.x > 29.5; i++) w.step(DT, input);
  assert.equal(Z3.checkpoints.indexOf(w.controller.checkpoint), 3);
});
