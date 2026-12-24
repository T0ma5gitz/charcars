// node tools/variants.mjs <slot> "<cam x,y,z,tx,ty,tz>" <out.png> [extra sel e.g. "grille:gr03"] [fov] [codes]
// Renders every variant of a slot from one camera and tiles them 5 x 2 with labels.
import { createRequire } from 'module'; import fs from 'fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const [slot, camS, out, extra = '', fov = '24', codesS = ''] = process.argv.slice(2);
const prefix = { fbumper: 'fb', rbumper: 'rb', diffuser: 'df', grille: 'gr', bonnet: 'bn', arches: 'ar', skirts: 'sk', splitter: 'fs', spoiler: 'sp', exhaust: 'ex', alloy: 'al' }[slot];
const codes = codesS ? codesS.split(',') : [...Array(10)].map((_, i) => prefix + String(i).padStart(2, '0'));
const W = 560, H = 380;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: W, height: H } });
p.on('pageerror', (e) => console.log('pageerror', e.message));
await p.goto(`http://localhost:8099/tools/preview.html?fov=${fov}&cam=${camS}`);
await p.waitForFunction(() => document.title === 'ready', null, { timeout: 90000 });
const shots = [];
for (const c of codes) {
  await p.evaluate(([s]) => window.view(s), [[`${slot}:${c}`, extra].filter(Boolean).join(',')]);
  shots.push(await p.screenshot({ type: 'png' }));
}
await b.close();
fs.mkdirSync('/tmp/claude-0/s/918480415911/scratchpad/vs', { recursive: true });
shots.forEach((s, i) => fs.writeFileSync(`/tmp/claude-0/s/918480415911/scratchpad/vs/${i}.png`, s));
const { execFileSync } = await import('child_process');
execFileSync('python3', ['-c', `
from PIL import Image, ImageDraw
codes=${JSON.stringify(codes)}
ims=[Image.open('/tmp/claude-0/s/918480415911/scratchpad/vs/%d.png'%i) for i in range(len(codes))]
cols=5; rows=(len(ims)+cols-1)//cols; w,h=ims[0].size; s=0.5
o=Image.new('RGB',(int(w*s)*cols,int(h*s)*rows),'black'); d=ImageDraw.Draw(o)
for i,im in enumerate(ims):
    x=(i%cols)*int(w*s); y=(i//cols)*int(h*s); o.paste(im.resize((int(w*s),int(h*s))),(x,y)); d.text((x+6,y+4),codes[i],fill='white')
o.save('${out}')`]);
console.log('wrote', out);
