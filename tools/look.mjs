// node tools/look.mjs <glb url> <out.png> [extra query] [views]
// Renders a 2x2 sheet of a car GLB through preview.html: side, front 3/4, rear 3/4 and a chosen view.
import { createRequire } from 'module'; import fs from 'fs'; import { execFileSync } from 'child_process';
const { chromium } = createRequire(import.meta.url)('playwright');
const [glb, out, extra = '', viewsS = ''] = process.argv.slice(2);
const VIEWS = {
  side: [8.2, 0.95, 0, 0, 0.62, 0], f34: [4.6, 1.7, -5.6, 0, 0.6, -0.1], r34: [-4.6, 1.8, 5.6, 0, 0.6, 0.1],
  front: [0, 0.95, -7.2, 0, 0.62, 0], rear: [0, 1.0, 7.2, 0, 0.62, 0], top: [0.01, 9, 0, 0, 0, 0],
  f34low: [3.2, 0.6, -4.2, 0, 0.55, -1.2], r34low: [-3.0, 0.65, 4.4, 0, 0.55, 1.4], under: [2.2, -1.2, 2.2, 0, 0.2, 0],
  flamp: [1.6, 0.85, -4.2, 0.55, 0.62, -1.9], rlamp: [-1.6, 0.95, 4.0, -0.55, 0.7, 1.9],
  cabin: [1.8, 1.9, 0.6, 0, 0.75, 0.0], bay: [1.6, 2.6, -3.6, 0, 0.6, -1.6], baylow: [1.2, 1.5, -3.4, 0, 0.5, -1.6],
};
const views = (viewsS || 'side,f34,r34,front').split(',');
const W = +(process.env.W||900), H = +(process.env.H||560);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: W, height: H } });
p.on('pageerror', (e) => console.log('pageerror', e.message));
await p.goto(`http://localhost:8099/tools/preview.html?fov=24&glb=${encodeURIComponent(glb)}&${extra}`);
await p.waitForFunction(() => document.title === 'ready', null, { timeout: 60000 });
const files = [];
for (const [i, v] of views.entries()) {
  await p.evaluate(([c]) => window.view('', c), [VIEWS[v] || v.slice(2).split('/').map(Number)]);   // or c:x/y/z/tx/ty/tz
  const f = `/tmp/claude-0/s/918480415911/scratchpad/look-${process.pid}-${i}.png`; fs.writeFileSync(f, await p.screenshot()); files.push(f);
}
await b.close();
execFileSync('python3', ['-c', `
from PIL import Image
fs=${JSON.stringify(files)}; ims=[Image.open(f) for f in fs]; w,h=ims[0].size; c=2; r=(len(ims)+1)//2
o=Image.new('RGB',(w*c,h*r))
for i,im in enumerate(ims): o.paste(im,((i%c)*w,(i//c)*h))
o.save('${out}')`]);
console.log('wrote', out);
