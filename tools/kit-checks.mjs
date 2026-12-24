// Body kits: node tools/apptest.mjs <out> tools/kit-checks.mjs
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const waitSwap = (p) => p.waitForFunction(() => window.__charcars && !window.__charcars.switching && document.documentElement.dataset.ready === '1', null, { timeout: 90000 });
export default async function (p, out) {
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  const shot = (n) => p.screenshot({ path: `${out}/k-${n}.png` });
  const view = async (v) => { await p.evaluate((x) => window.__charcars.frame(x), v); await p.waitForTimeout(1300); };
  for (const id of (process.env.CARS || 'hatch saloon coupe muscle razor').split(' ')) {
    if (id !== (await p.evaluate(() => window.__charcars.car.id))) { await p.evaluate((i) => window.__charcars.switchCar(i), id); await waitSwap(p); await p.waitForTimeout(400); }
    const kits = await p.evaluate(() => window.__charcars.car.kits.map((k) => [k.code, k.label]));
    ok(kits.length === 3, `${id}: three body kits ${JSON.stringify(kits)}`);
    await view('overview'); await shot(`${id}-stock`);
    for (const [code] of kits) {
      const r = await p.evaluate((c) => {
        const C = window.__charcars, car = C.car; C.build.kit = c; C.applyBuild(false);
        const vis = (n) => { let o = car.kitHide[n]; if (!o) return null; for (; o; o = o.parent) if (!o.visible) return false; return true; };
        return { kit: car.kit, hidden: [...car.hidden].length, body: vis('Body'), bumper: car.slots.fbumper[C.build.parts.fbumper].visible,
          plate: !!car.plateF.parent && car.plateF.parent.name, track: car.trackOffset, drop: car.dropLimit(0) };
      }, code);
      ok(r.kit === code && r.hidden === 12 && r.body === false && !r.bumper && r.plate === 'PlateMount__' + code && r.track > 0 && r.drop > 0.005,
        `${id} ${code}: kit fitted, stock panels hidden, plates and wheels follow ${JSON.stringify(r)}`);
      for (const v of ['overview', 'rear', 'side']) { await view(v); await shot(`${id}-${code}-${v}`); }
      if (code === 'k1') {
        await p.evaluate(() => { const c = window.__charcars.car; for (const k of Object.keys(c.hinge)) c.setHinge(k, true); });
        await view('overview'); await p.waitForTimeout(1200); await shot(`${id}-${code}-open`);
        await p.evaluate(() => { const c = window.__charcars.car; for (const k of Object.keys(c.hinge)) c.setHinge(k, false); });
        await p.waitForTimeout(1200);
      }
    }
    // the menu: fit a kit by tapping its card, locked chips, then Undo
    await p.evaluate(() => { const C = window.__charcars; C.build.kit = null; C.applyBuild(false); });
    await p.tap('#tabs button[data-tab="parts"]'); await p.waitForTimeout(400);
    const lastChip = await p.evaluate(() => { const c = [...document.querySelectorAll('#panel .hscroll[data-key="slots"] .chip')]; return c[c.length - 1].textContent; });
    ok(lastChip === 'Body kit', `${id}: Body kit is the last Parts chip (${lastChip})`);
    await p.evaluate(() => [...document.querySelectorAll('#panel .chip')].find((b) => b.textContent === 'Body kit').click());
    await p.waitForTimeout(500);
    await p.evaluate(() => document.querySelectorAll('#panel .opt')[2].click());
    await p.waitForTimeout(600);
    const ui = await p.evaluate(() => ({ kit: window.__charcars.build.kit, locked: document.querySelectorAll('#panel .chip.locked').length, toast: document.querySelector('#toast').textContent }));
    await shot(`${id}-menu`);
    ok(ui.kit === 'k2' && ui.locked === 12 && /Undo/.test(ui.toast), `${id}: kit card fits it, 12 menus lock, Undo offered ${JSON.stringify(ui)}`);
    await p.evaluate(() => document.querySelector('#toast button').click());
    await p.waitForTimeout(500);
    const back = await p.evaluate(() => ({ kit: window.__charcars.build.kit, carKit: window.__charcars.car.kit, locked: document.querySelectorAll('#panel .chip.locked').length }));
    ok(back.kit === null && back.carKit === null && back.locked === 0, `${id}: Undo takes it off again ${JSON.stringify(back)}`);
  }
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
}
