// Usage: npm run play:intake -- [outDir] [prefix]   e.g. npm run play:intake -- screenshots/step-6 r6-
// Plays the Intake Hall's key moments with real key presses (teleporting between them):
// wading ripples, the channel jump, the valve and sluice, the gantry and the far runner,
// the fenced gallery floor, wading under the press, riding it back up, the lamp, and a
// death fade. Moments are detected in the page every frame, and the loop is paused there.
import { createServer } from 'vite';
import { chromium } from 'playwright';
const out = process.argv[2] ?? 'screenshots/step-6';
const prefix = process.argv[3] ?? '';
const server = await createServer({ server: { port: 5195, strictPort: false }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${url}?scene=intake`);
await page.waitForFunction(() => window.pendulum?.intake);
await page.waitForTimeout(800);

const state = () =>
  page.evaluate(() => {
    const s = window.pendulum.intake;
    const c = s.controller;
    const w = s.world.water;
    const m = s.machines.states.map((m) => `${m.def.id} ${m.phase.toFixed(2)}`).join(' ');
    return `${c.mode}${c.riding ? '/' + c.riding : ''} x=${c.x.toFixed(2)} y=${c.y.toFixed(2)} water=${w.level.toFixed(2)} fade=${s.fade().toFixed(2)} ${m}`;
  });
const freezeWhen = async (cond, label) => {
  try {
    await page.waitForFunction((src) => {
      const s = window.pendulum.intake;
      if (new Function('c', 's', `return (${src});`)(s.controller, s)) { window.pendulum.loop.stop(); return true; }
      return false;
    }, cond, { polling: 'raf', timeout: 40000 });
  } catch { throw new Error(`timeout waiting for ${label}: ${cond}`); }
};
const resume = () => page.evaluate(() => window.pendulum.loop.start());
const shot = async (name) => {
  await page.screenshot({ path: `${out}/${prefix}${name}.png` });
  console.log(name.padEnd(15), await state());
};
const moment = async (cond, name) => { await freezeWhen(cond, name); await shot(name); await resume(); };
const tp = (x, y) => page.evaluate(([x, y]) => window.pendulum.intake.teleport(x, y ?? undefined), [x, y ?? null]);
/** Waits n fixed steps of game time. */
const settle = (n = 20) => page.evaluate((n) => new Promise((done) => {
  const c = window.pendulum.intake.controller;
  const start = c.landTime;
  const tick = () => (c.landTime - start > n / 60 || c.landTime < start ? done() : requestAnimationFrame(tick));
  tick();
}), n);
const k = page.keyboard;

// Wading in the entry tunnel: ripples trail the steps.
await k.down('KeyD');
await moment('c.x > 4.6', 'wade');
await freezeWhen('c.x > 5.0', 'block'); await k.down('Space'); await resume();
await moment("c.mode === 'air' && c.vy < 0 && c.x > 5.8", 'hop-block');
await k.up('Space');
await freezeWhen('c.x > 10.9', 'channel edge'); await k.down('Space'); await resume();
await moment("c.mode === 'air' && c.x > 11.4", 'channel-jump');
await k.up('Space'); await k.up('KeyD');

// The valve with its brass tag, then the sluice lifting.
await tp(27.2, 0); await settle();
await k.press('KeyE');
await moment("c.mode === 'interact' && c.interaction.phase === 'act' && c.interaction.t > 1.0", 'valve');
await moment("s.world.gates.states[0].t > 0.5", 'sluice-opening');

// The gallery: the broken gantry over the pit, and the far runner crossing.
await tp(47.5, 2.4); await settle(40);
await moment('true', 'gantry');
await tp(61.5, 0); await settle(40);
await k.down('KeyD');
await moment('c.x > 63.5', 'gallery-floor');
await k.up('KeyD');

// The press: wade under it (it comes down above you), then ride it back up.
await tp(82.6, 0); await settle();
await k.down('KeyD');
await moment('c.x > 85.6', 'under-press');
await freezeWhen('c.x > 87.28', 'trench wall'); await k.down('Space'); await resume();
await freezeWhen("c.mode === 'ground' && c.x > 88.2", 'dead end'); await k.up('KeyD'); await k.up('Space'); await resume();
await settle(30);
await moment('true', 'dead-end');
await k.down('KeyA');
await freezeWhen('c.x < 87.65', 'board'); await k.down('Space'); await resume();
await moment("c.riding === 'press' && c.x < 86.0 && c.y > 1.4", 'ride-press');
await k.up('Space');
await moment("c.x < 83.2 && c.mode === 'ground'", 'ledge');
await k.up('KeyA');

// The first lamp.
await tp(113.2, 3.6); await settle(40);
await moment('true', 'lamp');

// Death: fall into the channel, the screen goes dark, respawn, fade back.
await tp(10.4, 0); await settle();
await k.down('KeyD');
await moment("c.mode === 'dead' && c.deathTime > 0.3", 'death-fading');
await k.up('KeyD');
await moment("c.mode === 'dead' && c.deathTime > 0.7", 'death-dark');
await moment("c.mode !== 'dead' && s.fade() < 0.5 && s.fade() > 0.05", 'respawn-fade');
console.log('errors:', errors);
await browser.close(); await server.close();
if (errors.length) process.exit(1);
