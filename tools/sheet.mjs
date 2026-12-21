// node tools/sheet.mjs <glb url> <slot> <prefix> <view> <out.png> [extra sel] [extra query]
// Contact sheet: every variant of one slot (codes prefix00..prefix09) from one view, 5 x 2.
import { createRequire } from 'module'; import fs from 'fs'; import { execFileSync } from 'child_process';
const { chromium } = createRequire(import.meta.url)('playwright');
const [glb, slot, prefix, view, out, extraSel = '', extra = ''] = process.argv.slice(2);
const VIEWS = {
  front: [0, 0.9, -7.6, 0, 0.5, 0], f34: [3.6, 1.2, -6.2, 0, 0.5, -1.2], f34low: [3.0, 0.55, -5.4, 0, 0.45, -1.6],
  rear: [0, 1.0, 7.6, 0, 0.55, 0], r34: [-3.6, 1.4, 6.2, 0, 0.55, 1.2], r34low: [-3.0, 0.6, 5.4, 0, 0.45, 1.6],
  bonnet: [2.6, 3.2, -4.6, 0, 0.7, -1.3], deck: [-2.8, 2.4, 5.2, 0, 0.9, 1.4], side: [8.4, 0.9, 0, 0, 0.6, 0],
  grille: [0.9, 0.85, -4.6, 0, 0.66, -1.9],
};
const W = 640, H = 400;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: W, height: H } });
p.on('pageerror', (e) => console.log('pageerror', e.message));
await p.goto(`http://localhost:8099/tools/preview.html?fov=24&glb=${encodeURIComponent(glb)}&${extra}`);
await p.waitForFunction(() => document.title === 'ready', null, { timeout: 120000 });
const files = [];
for (let i = 0; i < 10; i++) {
  const code = prefix + String(i).padStart(2, '0');
  await p.evaluate(([s, c]) => window.view(s, c), [`${slot}:${code}${extraSel ? "," + extraSel : ""}`, VIEWS[view] || view.slice(2).split("/").map(Number)]);
  const f = `/tmp/claude-0/s/918480415911/scratchpad/sheet-${i}.png`; fs.writeFileSync(f, await p.screenshot()); files.push(f);
}
await b.close();
execFileSync('python3', ['-c', `
from PIL import Image, ImageDraw
fs=${JSON.stringify(files)}; ims=[Image.open(f) for f in fs]; w,h=ims[0].size
o=Image.new('RGB',(w*5,h*2))
for i,im in enumerate(ims):
    ImageDraw.Draw(im).text((10,8), '${prefix}%02d' % i, fill=(255,255,255)); o.paste(im,((i%5)*w,(i//5)*h))
o.save('${out}')`]);
console.log('wrote', out);
