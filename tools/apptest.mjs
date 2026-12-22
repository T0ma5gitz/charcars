// node tools/apptest.mjs <outdir> [script.js]  — loads the app in an iPhone-sized viewport, runs an optional script
import { createRequire } from 'module'; import fs from 'fs';
const { chromium, webkit } = createRequire(import.meta.url)('playwright');
const [out, script, engine = 'chromium', url = 'http://localhost:8099/web/'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const be = engine === 'webkit' ? webkit : chromium;
const b = await be.launch(engine === 'webkit' ? {} : { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: +(process.env.VW || 390), height: +(process.env.VH || 844) }, deviceScaleFactor: +(process.env.DPR || 1), isMobile: engine !== 'webkit', hasTouch: true, userAgent: undefined });
const p = await ctx.newPage();
const errs = [];
p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') { errs.push(m.type() + ': ' + m.text()); } });
p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
const t0 = Date.now();
await p.goto(url);
// launch splash: a single Start button; its tap (which unlocks sound) plays the logo reveal
await p.waitForSelector('.splash-start', { state: 'visible', timeout: 15000 }); await p.waitForTimeout(700);
await p.screenshot({ path: `${out}/00-splash-start.png` });
await p.tap('.splash-start');
await p.waitForTimeout(600); await p.screenshot({ path: `${out}/00-splash-intro.png` });
await p.waitForTimeout(550); await p.screenshot({ path: `${out}/00-splash-reveal.png` });
await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 300000 });
console.log('ready in', Date.now() - t0, 'ms');
await p.waitForTimeout(1500);
await p.screenshot({ path: `${out}/00-ready.png` });
if (script) { const mod = await import(new URL(script, 'file://' + process.cwd() + '/').href); await mod.default(p, out); }
console.log(errs.slice(0, 30).join('\n'));
await b.close();
