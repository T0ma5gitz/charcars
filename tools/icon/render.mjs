import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const out = process.argv[2];
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 512, height: 512 } });
await p.goto('file://' + new URL('./icon.html', import.meta.url).pathname);
for (const [name, size] of [['icon-512.png', 512], ['icon-192.png', 192], ['apple-touch-icon.png', 180], ['icon-maskable-512.png', 512]]) {
  await p.setViewportSize({ width: size, height: size });
  await p.evaluate((s) => { const sv = document.getElementById('ic'); sv.setAttribute('width', s); sv.setAttribute('height', s); }, size);
  if (name.includes('maskable')) await p.evaluate(() => { const g = document.querySelector('#ic'); g.setAttribute('viewBox', '-56 -56 624 624'); const r = g.querySelector('rect'); r.setAttribute('x', -56); r.setAttribute('y', -56); r.setAttribute('width', 624); r.setAttribute('height', 624); });
  await p.screenshot({ path: `${out}/${name}`, omitBackground: false });
}
await b.close();
