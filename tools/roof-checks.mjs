// Roof parts and the Kitsune's convertible tops: node tools/apptest.mjs <out> tools/roof-checks.mjs
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const waitSwap = (p) => p.waitForFunction(() => window.__charcars && !window.__charcars.switching && document.documentElement.dataset.ready === '1', null, { timeout: 90000 });
const swap = async (p, id) => {
  if (id !== (await p.evaluate(() => window.__charcars.car.id))) { await p.evaluate((i) => window.__charcars.switchCar(i), id); await waitSwap(p); await p.waitForTimeout(400); }
};
export default async function (p, out) {
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  const shot = (n) => p.screenshot({ path: `${out}/r-${n}.png` });
  const only = process.env.ROOFS || '';
  for (const id of (process.env.CARS || 'hatch saloon coupe muscle razor').split(' ')) {
    await swap(p, id);
    const codes = await p.evaluate(() => window.__charcars.car.labels.roof.map((o) => o.code));
    ok(codes.length === (id === 'coupe' ? 10 : 8) && codes[0] === 'rf00', `${id}: roof designs ${codes.join(' ')}`);
    await p.evaluate(() => window.__charcars.frame('roof')); await p.waitForTimeout(1300);
    for (const code of codes.slice(0, 8)) {
      if (only && !only.includes(code)) continue;
      await p.evaluate((c) => { const C = window.__charcars; C.build.parts.roof = c; C.applyBuild(false); }, code);
      await p.waitForTimeout(250); await shot(`${id}-${code}`);
    }
  }
  // convertible tops
  await swap(p, 'coupe');
  for (const [code, kind] of [['rf08', 'soft'], ['rf09', 'targa']]) {
    const r = await p.evaluate((c) => {
      const C = window.__charcars; C.build.parts.roof = c; C.build.topDown = false; C.applyBuild(false);
      const T = C.car.tops, can = C.car.root.getObjectByName('Canopy');
      return { kind: T.kind, canopy: can.visible, wins: T.windows.length };
    }, code);
    ok(r.kind === kind && !r.canopy && r.wins === 2, `coupe ${code}: ${kind} top fitted, greenhouse hidden, both windows ${JSON.stringify(r)}`);
    for (const view of ['side', 'roof']) {
      await p.evaluate((v) => window.__charcars.frame(v), view); await p.waitForTimeout(1300);
      for (const t of [0, 0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1]) {
        await p.evaluate((tt) => { const T = window.__charcars.car.tops; T.t = T.target = tt; T._pose(); window.__charcars.requestRender(); }, t);
        await p.waitForTimeout(120); await shot(`top-${code}-${view}-${String(Math.round(t * 100)).padStart(3, '0')}`);
      }
    }
    // a real tap on the top plays the whole animation down, and is remembered in the build
    await p.evaluate(() => { const C = window.__charcars, T = C.car.tops; T.t = T.target = 0; T._pose(); for (const h of Object.values(C.car.hinge)) { h.t = h.target = 0; h.obj.rotation[h.axis] = h.base; } C.frame('roof'); });
    await p.waitForTimeout(1300);
    const pt = await p.evaluate(() => {
      const C = window.__charcars, T = C.car.tops, v = T.variants[T.code];
      const o = v.soft ? v.soft[0].mesh : v.segs.find((s) => s.obj.name === 'TopSeg_roof').obj;
      const THREE = C.THREE, box = new THREE.Box3().setFromObject(o), c = box.getCenter(new THREE.Vector3());
      c.y = box.max.y - 0.03;
      c.project(C.camera);
      const r = document.querySelector('#c, canvas').getBoundingClientRect();
      return [r.left + (c.x + 1) / 2 * r.width, r.top + (1 - c.y) / 2 * r.height];
    });
    await p.mouse.click(pt[0], pt[1]);
    await p.waitForTimeout(300);
    const mid = await p.evaluate(() => ({ t: window.__charcars.car.tops.t, target: window.__charcars.car.tops.target, down: window.__charcars.build.topDown }));
    await p.waitForFunction(() => window.__charcars.car.tops.t === 1, null, { timeout: 60000 }).catch(() => {});
    const end = await p.evaluate(() => window.__charcars.car.tops.t);
    ok(mid.target === 1 && mid.t > 0 && mid.t < 1 && mid.down && end === 1, `coupe ${code}: tap animates the top down ${JSON.stringify(mid)} -> ${end}`);
    await shot(`top-${code}-tapped`);
  }
  // paint the tops
  const col = await p.evaluate(() => {
    const C = window.__charcars, pt = C.build.paint;
    pt.softtop = '#5b1620'; pt.hardtop = { match: false, color: '#E8E6E1', finish: 'gloss' }; C.applyBuild(false);
    const M = C.car.M;
    return ['#' + M.top_fabric.color.getHexString(), '#' + M.paint_hardtop.color.getHexString()];
  });
  ok(col[0] === '#5b1620' && col[1] !== '#111214', 'top colours apply ' + col.join(' '));
  await p.evaluate(() => { const C = window.__charcars; C.build.topDown = false; C.applyBuild(false); C.frame('overview'); });
  await p.tap('#tabs button[data-tab="paint"]'); await p.waitForTimeout(900);
  const secs = await p.$$eval('#panel .sec-label', (l) => l.map((e) => e.textContent));
  await shot('paint-tab');
  ok(secs.some((s) => /SOFT TOP/.test(s)) && secs.some((s) => /HARD TOP/.test(s)), 'paint tab has soft and hard top sections ' + JSON.stringify(secs));
  await p.evaluate(() => { const C = window.__charcars; C.build.parts.roof = 'rf00'; C.applyBuild(false); });
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
}
