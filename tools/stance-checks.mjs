// Stance and underglow: node tools/apptest.mjs <out> tools/stance-checks.mjs
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const waitSwap = (p) => p.waitForFunction(() => window.__charcars && !window.__charcars.switching && document.documentElement.dataset.ready === '1', null, { timeout: 90000 });
export default async function (p, out) {
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  const shot = (n) => p.screenshot({ path: `${out}/s-${n}.png` });
  const tabs = await p.$$eval('#tabs button', (l) => l.map((b) => [b.dataset.tab, b.getBoundingClientRect().width, b.scrollWidth <= b.clientWidth + 1]));
  ok(tabs.length === 8 && tabs.every((t) => t[2]), 'eight tabs, labels fit: ' + JSON.stringify(tabs.map((t) => t[0] + ':' + Math.round(t[1]))));
  for (const id of (process.env.CARS || 'hatch saloon coupe muscle razor').split(' ')) {
    if (id !== (await p.evaluate(() => window.__charcars.car.id))) { await p.evaluate((i) => window.__charcars.switchCar(i), id); await waitSwap(p); await p.waitForTimeout(400); }
    await p.tap('#tabs button[data-tab="stance"]'); await p.waitForTimeout(1200);
    await shot(`${id}-stock`);
    const r = await p.evaluate(async () => {
      const C = window.__charcars, c = C.car, b = C.build;
      Object.assign(b.stance, { height: 1, rake: 0, camber: 1, size: 22 }); C.applyBuild(false);
      await new Promise((r) => setTimeout(r, 300));
      return { st: c.stance, lim0: c.dropLimit(0), limMax: c.dropLimit(7) };
    });
    ok(r.st.max > 0.005 && Math.abs(r.st.drop - r.st.max) < 1e-6, `${id}: slammed to the parts' limit ${JSON.stringify(r)}`);
    await p.evaluate(() => window.__charcars.frame('stance')); await p.waitForTimeout(1300);
    await shot(`${id}-slammed`);
    await p.evaluate(() => window.__charcars.frame('alloy')); await p.waitForTimeout(1300);
    await shot(`${id}-wheel`);
    await p.evaluate(() => { const C = window.__charcars; C.build.stance.rake = 1; C.applyBuild(false); C.frame('side'); });
    await p.waitForTimeout(1300); await shot(`${id}-rake`);
    await p.evaluate(() => { const C = window.__charcars; Object.assign(C.build.glow, { on: true, front: true, sides: true, rear: true, color: '#B026FF', power: 1 }); C.applyBuild(false); C.frame('glow'); });
    await p.waitForTimeout(1300); await shot(`${id}-glow`);
    await p.evaluate(() => { const C = window.__charcars; Object.assign(C.build.stance, { height: 0, rake: 0, camber: 0, size: 18 }); C.build.glow.on = false; C.applyBuild(false); });
  }
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
}
