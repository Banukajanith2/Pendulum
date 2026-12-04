// Usage: npm run play:machines -- [outDir] [prefix]   e.g. npm run play:machines -- screenshots/step-5 r2-
// Machine test room. 1) Each machine at phase 0, 0.5 and 1 (runner placed at the x that
// gives that phase, F3 overlay on). 2) Real key presses: ride the lift up, walk under the
// press (crush), ride the press head back over from the far side. Moments are detected in
// the page every frame and the loop is paused there for the screenshot (see play-corridor).
import { createServer } from 'vite';
import { chromium } from 'playwright';
const out = process.argv[2] ?? 'screenshots/step-5';
const prefix = process.argv[3] ?? '';
const server = await createServer({ server: { port: 5197, strictPort: false }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${url}?scene=machines`);
await page.waitForFunction(() => window.pendulum?.machines);
await page.waitForTimeout(800);

const state = () =>
  page.evaluate(() => {
    const s = window.pendulum.machines;
    const c = s.controller;
    const m = s.machines.states.map((m) => `${m.def.id} ${m.phase.toFixed(2)}`).join('  ');
    return `${c.mode}${c.riding ? '/' + c.riding : ''} x=${c.x.toFixed(2)} y=${c.y.toFixed(2)}  ${m}`;
  });
const freezeWhen = async (cond, label) => {
  try {
    await page.waitForFunction((src) => {
      const s = window.pendulum.machines;
      if (new Function('c', 's', `return (${src});`)(s.controller, s)) { window.pendulum.loop.stop(); return true; }
      return false;
    }, cond, { polling: 'raf', timeout: 30000 });
  } catch { throw new Error(`timeout waiting for ${label}: ${cond}`); }
};
const resume = () => page.evaluate(() => window.pendulum.loop.start());
const shot = async (name) => {
  await page.screenshot({ path: `${out}/${prefix}${name}.png` });
  console.log(name.padEnd(16), await state());
};
const moment = async (cond, name) => { await freezeWhen(cond, name); await shot(name); await resume(); };
const tp = (x) => page.evaluate((x) => window.pendulum.machines.teleport(x), x);
const xAt = (id, p) => page.evaluate(([id, p]) => window.pendulum.machines.xForPhase(id, p), [id, p]);
/** Waits ~n fixed steps of game time (per frame, in page). */
const settle = (n = 20) => page.evaluate((n) => new Promise((done) => {
  const start = window.pendulum.machines.controller.landTime;
  const tick = () => (window.pendulum.machines.controller.landTime - start > n / 60 ? done() : requestAnimationFrame(tick));
  tick();
}), n);
const k = page.keyboard;

// 1) Phases, with the F3 overlay and gizmos.
await k.press('F3');
for (const id of ['lift', 'press']) {
  for (const p of [0, 0.5, 1]) {
    await tp(await xAt(id, p));
    await settle(p === 0.5 && id === 'press' ? 24 : 40);
    await page.evaluate(() => window.pendulum.loop.stop());
    await shot(`${id}-phase-${p}`);
    await resume();
  }
}
await k.press('F3');

// 2) Real key presses.
await tp(3.5); await settle();
await k.down('KeyD');
await moment("c.riding === 'lift' && s.machines.states[0].phase > 0.45", 'lift-ride');
await moment("c.x > 9.2", 'lift-top');
await k.up('KeyD');
await tp(14); await settle();
await k.down('KeyD');
await moment("c.mode === 'dead' && c.deathTime > 0.3", 'press-crush');
await k.up('KeyD');
await freezeWhen("c.mode !== 'dead'", 'respawn'); await resume();
await tp(19.4); await settle();
await k.down('KeyA'); await k.down('Space');
await moment("c.riding === 'press' && c.x < 17.6", 'press-ride');
await k.up('Space');
await moment("c.x < 16.2 && c.mode === 'ground'", 'press-over');
await k.up('KeyA');
console.log('errors:', errors);
await browser.close(); await server.close();
if (errors.length) process.exit(1);
