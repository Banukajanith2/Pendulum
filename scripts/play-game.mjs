// Usage: npm run play:game -- [outDir] [prefix]   e.g. npm run play:game -- screenshots/step-7 r1-
// The whole game shell with real key presses: title sequence (prompt, lamp in the dark,
// fade up), main menu, settings, controls, new game with control hints, an autosave,
// pause, load game, the chapter end, back to the menu. Waits on game state in the page.
import { createServer } from 'vite';
import { chromium } from 'playwright';
const out = process.argv[2] ?? 'screenshots/step-7';
const prefix = process.argv[3] ?? '';
const server = await createServer({ server: { port: 5194, strictPort: false }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(url);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForFunction(() => window.pendulum?.game);
await page.waitForTimeout(1000);

const k = page.keyboard;
const g = (expr) => page.evaluate((e) => new Function('g', 'p', `return (${e});`)(window.pendulum.game, window.pendulum.game.play), expr);
const until = async (expr, label, timeout = 60000) => {
  try {
    await page.waitForFunction((e) => {
      const game = window.pendulum.game;
      if (new Function('g', 'p', `return (${e});`)(game, game.play)) { window.pendulum.loop.stop(); return true; }
      return false;
    }, expr, { polling: 'raf', timeout });
  } catch { throw new Error(`timeout: ${label} (${expr})`); }
};
const resume = () => page.evaluate(() => window.pendulum.loop.start());
const shot = async (name) => {
  await page.screenshot({ path: `${out}/${prefix}${name}.png` });
  console.log(name.padEnd(16), await g("g.state + ' t=' + g.stateTime.toFixed(2) + (p ? ' x=' + p.controller.x.toFixed(2) : '')"));
};
const moment = async (expr, name) => { await until(expr, name); await shot(name); await resume(); };
const settleMenu = () => page.waitForTimeout(900); // CSS fade of the menu screens (wall time)
/** Moves the keyboard focus to the item with this label, then presses Enter. */
const choose = async (label) => {
  for (let i = 0; i < 8; i++) {
    const on = await page.evaluate(() => document.querySelector('#ui .screen.shown .item.on .label')?.textContent);
    if (on === label) break;
    await k.press('ArrowDown');
  }
  await k.press('Enter');
  await settleMenu();
};

await shot('prompt');
await k.press('Enter');
await moment("g.state === 'intro' && g.stateTime > 2.4", 'intro-lamp');
await moment("g.state === 'intro' && g.stateTime > 4.4", 'intro-fade-up');
await until("g.state === 'menu'", 'menu'); await resume(); await settleMenu();
await shot('menu');

await choose('Settings');
await k.press('ArrowRight'); // volume up a step (keyboard sliders)
await shot('settings');
await k.press('Escape'); await settleMenu();
await choose('Controls');
await shot('controls');
await k.press('Escape'); await settleMenu();
await choose('New Game');

await moment("g.state === 'playing' && g.stateTime > 1.6", 'new-game-hint');
await k.down('KeyD');
await moment('p.controller.x > 4.2', 'jump-hint');
await k.up('KeyD');

// Reach a checkpoint (autosave), pause, back to the menu, load.
await page.evaluate(() => window.pendulum.intake.teleport(58.7, 0));
await page.waitForTimeout(1200);
await k.press('Escape'); await settleMenu();
await shot('pause');
await choose('Main Menu');
await shot('menu-continue');
await choose('Load Game');
await shot('load');
await k.press('Enter'); // load the newest
await moment("g.state === 'playing' && g.stateTime > 1.2", 'loaded');

// The way on: walk into the lift; it carries the runner up into zone 2, arriving.
await page.evaluate(() => window.pendulum.intake.teleport(115.4, 3.6));
await k.down('KeyD');
await until("g.play && g.play.world.ride && g.play.world.ride.kind === 'depart' && g.play.world.ride.t > 0.8", 'lift out'); await shot('lift-out'); await resume();
await k.up('KeyD');
await until("g.zone === 1 && g.play.world.ride && g.play.world.ride.kind === 'arrive' && g.play.world.ride.t > 1.6", 'lift in'); await shot('lift-in'); await resume();
// The chapter's end after the last zone (dev: jump to it and finish it).
await page.evaluate(() => { window.pendulum.game.dev.zone(2); window.pendulum.game.dev.finish(); });
await until("g.state === 'ending'", 'ending'); await resume(); await settleMenu();
await shot('ending');
await choose('Main Menu');
const items = await page.evaluate(() => [...document.querySelectorAll('#ui .screen.shown .item .label')].map((e) => e.textContent));
console.log('menu items:', items.join(' | '));
console.log('errors:', errors);
await browser.close(); await server.close();
if (errors.length) process.exit(1);
