import assert from 'node:assert/strict';
import { test } from 'node:test';
import { INTAKE_HALL } from '../src/data/intakeHall';
import { HintTracker } from '../src/game/hints';
import { AutoSaves, MAX_AUTOSAVES, type KeyValueStore, type SaveSlot } from '../src/game/saves';
import { DEFAULT_SETTINGS, loadSettings, sanitizeSettings, saveSettings } from '../src/game/settings';
import type { ControlAction, ControlInput } from '../src/runner/controller';
import { LampTrail } from '../src/world/story';
import { World } from '../src/world/world';

const DT = 1 / 60;

class MemoryStore implements KeyValueStore {
  data = new Map<string, string>();
  getItem(k: string): string | null {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.data.set(k, v);
  }
  removeItem(k: string): void {
    this.data.delete(k);
  }
}

class FakeInput implements ControlInput {
  heldSet = new Set<ControlAction>();
  pressedSet = new Set<ControlAction>();
  held(a: ControlAction): boolean {
    return this.heldSet.has(a);
  }
  pressed(a: ControlAction): boolean {
    return this.pressedSet.has(a);
  }
}

function slot(i: number, world: World): SaveSlot {
  return { zone: 'intake', zoneName: 'The Intake Hall', checkpointIndex: i, complete: false, savedAt: 1000 + i, world: world.snapshot() };
}

// ------------------------------------------------------------------ autosaves

test('autosaves keep the five newest, newest first', () => {
  const saves = new AutoSaves(new MemoryStore());
  const w = new World(INTAKE_HALL);
  for (let i = 0; i < 8; i++) saves.push(slot(i, w));
  const list = saves.list();
  assert.equal(list.length, MAX_AUTOSAVES);
  assert.deepEqual(
    list.map((s) => s.checkpointIndex),
    [7, 6, 5, 4, 3],
  );
  assert.equal(saves.latest()!.checkpointIndex, 7);
});

test('broken or foreign save data is ignored, never trusted', () => {
  const store = new MemoryStore();
  const saves = new AutoSaves(store);
  store.setItem('pendulum.autosaves.v1', '{not json');
  assert.deepEqual(saves.list(), []);
  store.setItem('pendulum.autosaves.v1', JSON.stringify([{ zone: 'intake' }, 42, null]));
  assert.deepEqual(saves.list(), []);
  assert.deepEqual(new AutoSaves(null).list(), []);
});

test('a save round-trips the world: checkpoint, water, gates, lamps, time, deaths', () => {
  const a = new World(INTAKE_HALL);
  a.teleport(58.6, 0);
  const input = new FakeInput();
  for (let i = 0; i < 30; i++) a.step(DT, input); // stands on checkpoint 58.5
  a.gates.open('sluice');
  for (let i = 0; i < 240; i++) a.step(DT, input);
  a.deaths = 3;
  const snap = JSON.parse(JSON.stringify(a.snapshot()));
  const b = new World(INTAKE_HALL);
  b.restore(snap);
  assert.equal(b.controller.checkpoint.x, 58.5);
  assert.equal(b.controller.x, 58.5);
  assert.ok(b.gates.isOpen('sluice') && b.gates.states[0]!.t === 1);
  assert.ok(b.lamps.isLit('lamp-1'), 'the first lamp is lit');
  assert.equal(b.deaths, 3);
  assert.ok(b.water!.level >= snap.water - 1e-9 && b.water!.furthest >= 58.5);
});

// ------------------------------------------------------------------ settings

test('settings are clamped and defaulted on load', () => {
  assert.deepEqual(sanitizeSettings(null), DEFAULT_SETTINGS);
  const s = sanitizeSettings({ volume: 5, brightness: -9, hints: 'yes', sway: false });
  assert.equal(s.volume, 1);
  assert.equal(s.brightness, -1);
  assert.equal(s.hints, DEFAULT_SETTINGS.hints);
  assert.equal(s.sway, false);
  const store = new MemoryStore();
  saveSettings(store, { ...DEFAULT_SETTINGS, volume: 0.25 });
  assert.equal(loadSettings(store).volume, 0.25);
});

// ------------------------------------------------------------------ death, exit

test('death counts, then the runner is back at the last checkpoint after the dark beat', () => {
  const w = new World(INTAKE_HALL);
  w.teleport(10.6, 0);
  const input = new FakeInput();
  input.heldSet.add('right');
  let died = false;
  for (let i = 0; i < 240 && !(died && w.controller.mode !== 'dead'); i++) {
    w.step(DT, input);
    if (w.controller.mode === 'dead') died = true;
  }
  assert.ok(died);
  assert.equal(w.deaths, 1);
  assert.equal(w.controller.x, w.controller.checkpoint.x);
});

test('stepping into the lift at the end of the ledge carries the runner up and finishes the zone', () => {
  const w = new World(INTAKE_HALL);
  const out = INTAKE_HALL.lifts!.departure!;
  w.teleport(115.4, 3.6);
  const input = new FakeInput();
  input.heldSet.add('right');
  for (let i = 0; i < 600 && !w.finished; i++) w.step(DT, input);
  assert.ok(w.finished);
  assert.equal(w.ride?.kind, 'depart');
  assert.ok(w.controller.y > out.y + 0.1, 'rising');
  const x = w.controller.x;
  input.heldSet = new Set(['left', 'jump']);
  for (let i = 0; i < 60; i++) w.step(DT, input);
  assert.equal(w.controller.x, x, 'no input during the ride');
});

// ------------------------------------------------------------------ story

test('the lamp trail: the first lamp starts lit, released lamps stay lit, saves restore them', () => {
  const t = new LampTrail([
    { id: 'a', x: 0, y: 0, z: 0, litAtStart: true },
    { id: 'b', x: 0, y: 0, z: 0 },
  ]);
  assert.ok(t.isLit('a') && !t.isLit('b'));
  t.light('b', 12);
  t.light('b', 50);
  assert.equal(t.litAt.get('b'), 12, 'lighting twice keeps the first time');
  t.light('nope', 1);
  assert.deepEqual(t.lit().sort(), ['a', 'b']);
  const u = new LampTrail(t.slots);
  u.restore(['b']);
  assert.ok(u.isLit('b') && u.litAt.get('b') === -Infinity, 'restored lamps are already burning');
});

test('hints show near their spot and stay gone once the action is done', () => {
  const h = new HintTracker([{ id: 'jump', x: 5, y: 0, range: 2, keys: ['Space'], label: 'Jump', action: 'jump' }]);
  for (let i = 0; i < 60; i++) h.update(5, 0, () => false, DT, true);
  assert.equal(h.alpha.get('jump'), 1);
  h.update(5, 0, (a) => a === 'jump', DT, true);
  for (let i = 0; i < 60; i++) h.update(5, 0, () => false, DT, true);
  assert.equal(h.alpha.get('jump'), 0);
  const off = new HintTracker(h.hints);
  for (let i = 0; i < 60; i++) off.update(5, 0, () => false, DT, false);
  assert.equal(off.alpha.get('jump'), 0, 'hints can be turned off');
});

// ------------------------------------------------------------------ sound levelling

test('sound files are levelled to the same loudness, quiet or loud, with silence ignored', async () => {
  const { levelGain, TARGET_RMS } = await import('../src/audio/level');
  const tone = (amp: number, silence: number): Float32Array => {
    const a = new Float32Array(4800 + silence);
    for (let i = 0; i < 4800; i++) a[i] = amp * Math.sin(i * 0.2);
    return a;
  };
  const rms = (a: Float32Array, g: number): number => {
    let s = 0;
    let n = 0;
    for (const v of a) if (Math.abs(v) > 1e-9) (s += (v * g) ** 2), n++;
    return Math.sqrt(s / n);
  };
  const quiet = tone(0.05, 0);
  const loud = tone(0.6, 0);
  const padded = tone(0.05, 48000); // the same quiet sound with a second of silence after it
  for (const a of [quiet, loud]) assert.ok(Math.abs(rms(a, levelGain([a])) - TARGET_RMS) < 0.01);
  assert.ok(Math.abs(levelGain([padded]) - levelGain([quiet])) < 1e-6, 'silence does not change the level');
  assert.ok(0.6 * levelGain([loud]) <= 0.95 + 1e-9, 'never pushed past the peak limit');
  assert.equal(levelGain([new Float32Array(100)]), 1, 'silent file left alone');
});

test('a cue sound: leading silence is skipped and the lamp flashes on its bursts, then settles', async () => {
  const { envelopeOf } = await import('../src/audio/level');
  const { lampLevelFromSound } = await import('../src/props/lampCurves');
  const sr = 1000;
  const a = new Float32Array(1000);
  // 40 ms of silence, a burst at 40–80 ms, quiet, a burst at 300–340 ms.
  for (let i = 40; i < 80; i++) a[i] = Math.sin(i);
  for (let i = 300; i < 340; i++) a[i] = 0.8 * Math.sin(i);
  const env = envelopeOf([a], sr, 0.02);
  assert.ok(Math.abs(env.onset - 0.04) < 0.003, `onset ${env.onset}`);
  assert.ok(lampLevelFromSound(0.01, 0, env.values, env.step) > 0.8, 'first burst flashes at once');
  assert.ok(lampLevelFromSound(0.15, 0, env.values, env.step) < 0.2, 'dark between bursts');
  assert.ok(lampLevelFromSound(0.27, 0, env.values, env.step) > 0.6, 'second burst');
  assert.ok(lampLevelFromSound(2, 0, env.values, env.step) > 0.9, 'steady glow after the sound');
});

test('a freeze tip holds the runner once, for its time, then is done for good', () => {
  const h = new HintTracker([{ id: 'gap', x: 9.45, y: 0, range: 0.35, keys: [], label: 'Gaps hide under the water.', freeze: 4 }]);
  h.update(5, 0, () => false, DT, true);
  assert.equal(h.holding, 0, 'not yet near');
  h.update(9.4, 0, () => false, DT, true);
  assert.equal(h.holding, 4);
  for (let i = 0; i < 60; i++) h.update(9.4, 0, () => false, DT, true);
  assert.ok(h.holding > 2.9 && h.alpha.get('gap')! > 0.9, 'held, and the tip shows');
  for (let i = 0; i < 4 * 60; i++) h.update(9.4, 0, () => false, DT, true);
  assert.equal(h.holding, 0);
  assert.ok(h.done.has('gap'));
  for (let i = 0; i < 60; i++) h.update(9.4, 0, () => false, DT, true);
  assert.equal(h.holding, 0, 'never again');
  assert.equal(h.alpha.get('gap'), 0);
  const off = new HintTracker(h.hints);
  off.update(9.4, 0, () => false, DT, false);
  assert.equal(off.holding, 0, 'hints off: no stop');
});
