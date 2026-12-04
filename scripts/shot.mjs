// Starts the Vite dev server, opens the game in headless Chromium, waits,
// and saves a screenshot. Exits non-zero if the page throws or logs errors.
//
// Usage: npm run shot [-- --out screenshots/name.png --wait 2000 --width 1920 --height 1080
//                        --query "scene=gallery&x=20"]
import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const { values } = parseArgs({
  options: {
    out: { type: 'string', default: 'screenshots/latest.png' },
    wait: { type: 'string', default: '2000' },
    width: { type: 'string', default: '1920' },
    height: { type: 'string', default: '1080' },
    query: { type: 'string', default: '' },
  },
});

const outPath = resolve(values.out);
const server = await createServer({ server: { port: 5199, strictPort: false }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls?.local[0];
if (!url) throw new Error('Vite did not report a local URL');

const browser = await chromium.launch({
  // Software WebGL so this works on machines and CI without a usable GPU.
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const errors = [];
try {
  const page = await browser.newPage({
    viewport: { width: Number(values.width), height: Number(values.height) },
  });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });

  await page.goto(values.query ? `${url}?${values.query}` : url, { waitUntil: 'load' });
  await page.waitForTimeout(Number(values.wait));

  await mkdir(dirname(outPath), { recursive: true });
  await page.screenshot({ path: outPath });
  console.log(`saved ${outPath}`);
} finally {
  await browser.close();
  await server.close();
}

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
