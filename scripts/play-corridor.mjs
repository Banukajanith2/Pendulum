// Usage: npm run play -- [outDir] [prefix]   e.g. npm run play -- screenshots/step-4 r3-
// Drives the corridor with real key presses. Each moment is detected inside the page on
// every animation frame; the game loop is paused right then, screenshotted, and resumed.
import { createServer } from 'vite';
import { chromium } from 'playwright';
const out = process.argv[2] ?? 'screenshots/step-4';
const prefix = process.argv[3] ?? '';
const server = await createServer({ server: { port: 5198, strictPort: false }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${url}?scene=corridor`);
await page.waitForFunction(() => window.pendulum?.corridor);
await page.waitForTimeout(800);

/** Waits (per frame, in page) until cond(c) holds, then pauses the loop. */
const freezeWhen = async (cond, label) => {
  try {
    await page.waitForFunction((src) => {
      const c = window.pendulum.corridor.controller;
      if (new Function('c', `return (${src});`)(c)) { window.pendulum.loop.stop(); return true; }
      return false;
    }, cond, { polling: 'raf', timeout: 30000 });
  } catch (e) { throw new Error(`timeout waiting for ${label}: ${cond}`); }
};
const resume = () => page.evaluate(() => window.pendulum.loop.start());
const shot = async (name) => {
  // Render one frame while paused isn't possible, but the last frame is on screen.
  const s = await page.evaluate(() => { const c = window.pendulum.corridor.controller; return `${c.mode} x=${c.x.toFixed(2)} y=${c.y.toFixed(2)} vx=${c.vx.toFixed(2)} vy=${c.vy.toFixed(2)}`; });
  await page.screenshot({ path: `${out}/${prefix}${name}.png` });
  console.log(name.padEnd(11), s);
};
const moment = async (cond, name) => { await freezeWhen(cond, name); await shot(name); await resume(); };
const tp = (x, y) => page.evaluate(([x, y]) => window.pendulum.corridor.teleport(x, y), [x, y]);
const k = page.keyboard;

await k.down('KeyD');
await moment('c.x > 1.5', 'walk');
await k.down('ShiftLeft');
await moment('c.vx > 4.3', 'run');
await freezeWhen('c.x > 6.9', 'edge'); await k.down('Space'); await resume();
await moment("c.mode === 'air' && c.vy > 3", 'jump-rise');
await moment("c.mode === 'air' && c.vy < -2", 'jump-fall');
await k.up('Space');
await moment("c.mode === 'ground' && c.landTime > 0.03", 'land');
await k.up('ShiftLeft'); await k.up('KeyD');
await freezeWhen('Math.abs(c.vx) < 0.01', 'stop'); await resume(); await page.waitForTimeout(600);
await moment('true', 'idle');

await tp(23.8, 0.4); await page.waitForTimeout(300);
await k.down('KeyW');
await moment("c.mode === 'climb' && c.y > 1.6", 'climb');
await freezeWhen("c.mode === 'ground' && c.y > 3.9", 'top'); await k.up('KeyW'); await resume(); await page.waitForTimeout(400);
await moment('true', 'ledge-top');

// Interactions, each started from the WRONG side: the runner walks to the object's
// anchor first, then plays its one authored animation.
const use = async (x, y, name, midT) => {
  await tp(x, y); await page.waitForTimeout(300);
  await k.press('KeyE');
  await moment("c.mode === 'interact' && c.interaction.phase === 'approach'", `${name}-approach`);
  await moment(`c.mode === 'interact' && c.interaction.phase === 'act' && c.interaction.t > ${midT}`, `${name}-mid`);
};
await use(12.5, 0, 'crank', 1.0);           // crank at 11.6 is used from its left
await freezeWhen("c.mode === 'ground'", 'crank done'); await resume();
await use(20.9, 0.4, 'valve', 0.9);         // valve at 21.6 is used from its right
await freezeWhen("c.mode === 'ground'", 'valve done'); await resume();
await use(29.3, 4.0, 'lever', 0.8);         // lever at 28.4 is used from its left
await k.press('KeyE');

await tp(5, 0); await page.waitForTimeout(300);
await k.press('KeyK');
await moment("c.mode === 'dead' && c.deathTime > 0.55", 'death');
await freezeWhen("c.mode !== 'dead'", 'respawn'); await resume(); await page.waitForTimeout(300);
await moment('true', 'respawned');
console.log('errors:', errors);
await browser.close(); await server.close();
