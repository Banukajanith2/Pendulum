// Usage: npm run play:zones -- [outDir] [prefix] [pumps|shafts|both]
// Plays zones 2 and 3 with real key presses: the vents, the pump row (and stepping back
// on the sinking pump), the press well, the spillway (far lamp, sluice, rush), the lift
// out of zone 2 and up into zone 3 (one continuous lift), the lift, the counterweight, the cranes, the chase (the water surging)
// and the top. Moments are detected in the page every frame and the loop paused there.
import { createServer } from 'vite';
import { chromium } from 'playwright';
const out = process.argv[2] ?? 'screenshots/step-8';
const prefix = process.argv[3] ?? '';
const which = process.argv[4] ?? 'both';
const server = await createServer({ server: { port: 5196, strictPort: false }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${url}?scene=${which === 'shafts' ? 'shafts' : 'pumps'}`);
await page.waitForFunction(() => window.pendulum?.intake);
await page.waitForTimeout(800);

const state = () =>
  page.evaluate(() => {
    const g = window.pendulum.game;
    const s = g.play;
    if (!s) return `${g.state}`;
    const c = s.controller;
    const w = s.world.water;
    return `${g.state} z${g.zone} ${c.mode}${c.riding ? '/' + c.riding : ''} x=${c.x.toFixed(2)} y=${c.y.toFixed(2)} water=${w.level.toFixed(2)} deaths=${s.world.deaths}`;
  });
const freezeWhen = async (cond, label, timeout = 60000) => {
  try {
    await page.waitForFunction((src) => {
      const g = window.pendulum.game;
      const s = g.play;
      const c = s?.controller;
      if (new Function('c', 's', 'g', `return (${src});`)(c, s, g)) { window.pendulum.loop.stop(); return true; }
      return false;
    }, cond, { polling: 'raf', timeout });
  } catch { throw new Error(`timeout waiting for ${label}: ${cond} (${await state()})`); }
};
const resume = () => page.evaluate(() => window.pendulum.loop.start());
const shot = async (name) => {
  await page.screenshot({ path: `${out}/${prefix}${name}.png` });
  console.log(name.padEnd(18), await state());
};
const moment = async (cond, name, timeout) => { await freezeWhen(cond, name, timeout); await shot(name); await resume(); };
const tp = (x, y) => page.evaluate(([x, y]) => window.pendulum.game.play.teleport(x, y ?? undefined), [x, y ?? null]);
const settle = (n = 20) => page.evaluate((n) => new Promise((done) => {
  const w = window.pendulum.game.play.world;
  const start = w.time;
  const tick = () => (w.time - start > n / 60 ? done() : requestAnimationFrame(tick));
  tick();
}), n);
const k = page.keyboard;
/** Hold keys until a condition, then release them. */
const holdUntil = async (keys, cond, label) => {
  for (const key of keys) await k.down(key);
  await freezeWhen(cond, label);
  for (const key of keys) await k.up(key);
  await resume();
};

if (which !== 'shafts') {
  // ---- Zone 2.
  await moment('true', 'z2-arrival');
  // The vent hall: the iron vent blows; the crank before it shuts it off.
  await tp(10.6, 0); await settle(30);
  await moment('true', 'z2-vent-live');
  await holdUntil(['KeyD'], 'c.x > 12.2', 'to the crank');
  await k.press('KeyE');
  await moment("c.interaction && c.interaction.phase === 'act' && c.interaction.t > 1.0", 'z2-crank');
  await moment("s.world.machines.stopped.has('vent-1') && s.world.time - s.world.machines.stopped.get('vent-1') > 0.6", 'z2-vent-dying');
  // The pit vent blows on a timer: wait at the edge for it to go quiet, then jump.
  await tp(22.15, 0); await settle(10);
  await moment("s.machines.states.find((m) => m.def.id === 'vent-2').phase > 0.95", 'z2-pit-blowing');
  await freezeWhen("(() => { const c = s.machines.states.find((m) => m.def.id === 'vent-2').def.cycle; const k = s.world.time % (c.on + c.off); return k > c.on + 0.03 && k < c.on + 0.5; })()", 'pit quiet');
  await k.down('KeyD'); await k.down('Space'); await resume();
  await moment("c.mode === 'air' && c.x > 22.7", 'z2-pit-jump');
  await freezeWhen("c.mode === 'ground' && c.x > 23.6", 'landed'); await k.up('Space'); await k.up('KeyD'); await resume();
  // The second crank, for the second iron vent.
  await tp(24.4, 0); await settle(10);
  await moment('true', 'z2-crank2');
  await k.press('KeyE');
  await freezeWhen("s.world.machines.stopped.has('vent-3')", 'crank 2'); await resume();
  // The valve opens the bulkhead.
  await tp(29.4, 0); await settle(20);
  await k.press('KeyE');
  await moment("s.world.gates.states[0].t > 0.6", 'z2-bulkhead');
  // The pump row.
  await tp(38.6, 0); await settle(20);
  await moment('true', 'z2-row');
  await k.down('KeyD');
  await freezeWhen('c.x > 39.85', 'pump-1 edge'); await k.down('Space'); await resume();
  await freezeWhen("c.riding === 'pump-1'", 'on pump-1'); await k.up('Space'); await resume();
  await moment('c.x > 41.6', 'z2-pump1-sinking');
  await freezeWhen('c.x > 41.75', 'pump-1 end'); await k.down('Space'); await resume();
  await freezeWhen("c.riding === 'pump-2'", 'on pump-2'); await k.up('Space'); await resume();
  await freezeWhen('c.x > 44.35', 'pump-2 end'); await k.down('Space'); await resume();
  await freezeWhen("c.riding === 'pump-3'", 'on pump-3'); await k.up('Space'); await resume();
  await moment('c.x > 46.7', 'z2-pump3-sunk');
  await k.up('KeyD');
  await holdUntil(['KeyA'], 'c.x < 46.1', 'step back');
  await settle(10);
  await moment('true', 'z2-pump3-back');
  await k.down('KeyD'); await k.down('Space');
  await freezeWhen("c.riding === 'pump-4'", 'on pump-4'); await k.up('Space'); await resume();
  await freezeWhen('c.x > 48.7', 'pump-4 end'); await k.down('Space'); await resume();
  await moment("c.mode === 'ground' && c.x > 50.0", 'z2-row-done');
  await k.up('Space'); await k.up('KeyD');
  // The great gear through the haze.
  await tp(55, 2.0); await settle(40);
  await moment('true', 'z2-gear');
  // The press well: up the pump, onto the press, walk it back, up to the ledge.
  await tp(68.6, 2.0); await settle(20);
  await k.down('KeyD');
  await freezeWhen('c.x > 71.5', 'pump top'); await k.down('Space'); await resume();
  await freezeWhen("c.riding === 'well-press'", 'on press'); await k.up('Space'); await resume();
  await moment('c.x > 74.4', 'z2-press-low');
  await k.up('KeyD');
  await holdUntil(['KeyA'], 'c.x < 72.5', 'walk press back');
  await moment('true', 'z2-press-high');
  await k.down('KeyA'); await k.down('Space');
  await moment("c.mode === 'ground' && c.y > 4.5", 'z2-ledge');
  await k.up('Space'); await k.up('KeyA');
  // The spillway: hold the lever; far off the lamp lights, the sluice lifts.
  await tp(87.7, 8.4); await settle(20);
  await k.down('KeyE');
  await moment("c.interaction && c.interaction.t > 0.6", 'z2-lever');
  await moment("s.world.lamps.isLit('lamp-2') && s.world.time - s.world.lamps.litAt.get('lamp-2') > 2.4", 'z2-released');
  await k.up('KeyE'); // the runner lets go of the lever on their own
  await k.down('KeyD');
  await moment("s.world.ride && s.world.ride.kind === 'depart' && s.world.ride.t > 0.7", 'z2-lift-out');
  await k.up('KeyD');
  if (which === 'both') {
    await moment("g.zone === 2 && s.world.ride && s.world.ride.kind === 'arrive' && s.world.ride.t > 1.4", 'z3-lift-in', 30000);
  }
}
if (which !== 'pumps') {
  // ---- Zone 3: the lift brings us up into it.
  if (which === 'shafts') await moment("s.world.ride && s.world.ride.kind === 'arrive' && s.world.ride.t > 1.4", 'z3-lift-in');
  await page.waitForFunction(() => !window.pendulum.game.play.world.ride, null, { timeout: 30000 });
  await settle(20);
  await moment('true', 'z3-arrival');
  await tp(7.6, 0); await settle(20);
  await holdUntil(['KeyD'], 'c.x > 11.0', 'ride lift');
  await moment('true', 'z3-lift');
  await tp(17.4, 3.6); await settle(20);
  await k.down('KeyD');
  await moment("c.riding === 'seesaw-1' && c.x > 20.1", 'z3-counterweight');
  await freezeWhen('c.x > 20.2', 'counterweight end'); await k.down('Space'); await resume();
  await freezeWhen("c.riding === 'seesaw-1' && c.x > 21.3", 'on deck'); await k.up('Space'); await resume();
  await moment('c.x > 23.0', 'z3-deck-up');
  await freezeWhen('c.x > 25', 'ledge'); await k.up('KeyD'); await resume();
  await tp(26.8, 5.4); await settle(20);
  await k.press('KeyE');
  await moment("s.world.gates.states.find((g) => g.def.id === 'crane-gate').t > 0.6", 'z3-crane-gate');
  await freezeWhen("c.mode === 'ground' && s.world.gates.states.find((g) => g.def.id === 'crane-gate').t >= 1", 'gate open'); await resume();
  await holdUntil(['KeyD'], "c.riding === 'crane-1' && c.x > 32.6", 'crane-1');
  await moment('true', 'z3-crane1');
  await tp(26.0, 12.0); await settle(20);
  await holdUntil(['KeyA'], "c.riding === 'crane-2' && c.x < 20.2", 'crane-2');
  await moment('true', 'z3-crane2');
  // The chase: onto the high ledge, the water surges.
  await holdUntil(['KeyA'], 'c.x < 18.0', 'E3');
  await moment('s.world.water.level > 8', 'z3-surge');
  await holdUntil(['KeyA'], 'c.x < 12.5', 'ladder');
  await holdUntil(['KeyW'], "c.mode === 'ground' && c.y > 19.1", 'climb');
  await k.down('KeyD'); await k.down('ShiftLeft');
  await moment("c.riding === 'seesaw-2' && c.x > 31.6", 'z3-chase-counterweight');
  await freezeWhen('c.x > 31.8', 'cw2 end'); await k.up('ShiftLeft'); await k.down('Space'); await resume();
  await freezeWhen("c.riding === 'seesaw-2' && c.x > 33", 'deck 2'); await k.up('Space'); await resume();
  await moment('c.x > 34.6', 'z3-chase-deck');
  await freezeWhen('c.x > 41.3', 'ladder 2'); await k.up('KeyD'); await resume();
  await holdUntil(['KeyW'], "c.mode === 'ground' && c.y > 24.9", 'climb out');
  await moment('true', 'z3-top');
  await tp(45.4, 25); await settle(20);
  await k.down('KeyE');
  await moment("s.world.lamps.isLit('lamp-3') && s.world.time - s.world.lamps.litAt.get('lamp-3') > 2.4", 'z3-released');
  await k.up('KeyE'); // the runner lets go of the lever on their own
  await holdUntil(['KeyD'], 's.world.finished', 'into the lift');
  await page.waitForFunction(() => window.pendulum.game.state === 'ending', null, { timeout: 30000 });
  await page.waitForTimeout(600);
  await shot('z3-ending');
}
console.log('errors:', errors);
await browser.close(); await server.close();
if (errors.length) process.exit(1);
