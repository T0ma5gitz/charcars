// Headlights and taillights: node tools/apptest.mjs <out> tools/lamp-checks.mjs
// Both lamp slots on every car, the pop-up pods (wink on select, up with the lights), the light
// signature switch in Photo Mode and close-ups of the Skyline- and roadster-style designs.
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const waitSwap = (p) => p.waitForFunction(() => window.__charcars && !window.__charcars.switching && document.documentElement.dataset.ready === '1', null, { timeout: 90000 });

export default async function (p, out) {
  const warns = [], errs = [];
  p.on('console', (m) => { if (/unmapped material|404/i.test(m.text())) warns.push(m.text()); });
  p.on('pageerror', (e) => errs.push(e.message));
  const shot = (n) => p.screenshot({ path: `${out}/l-${n}.png` });
  const pick = async (slot, code) => {
    await p.evaluate((s) => { const C = window.__charcars; C.renderPanel?.(); }, slot);
    const chip = await p.$(`#panel .hscroll[data-key="slots"] .chip:text-is("${slot === 'headlight' ? 'Headlights' : 'Taillights'}")`);
    if (chip) { await chip.tap(); await p.waitForTimeout(250); }
    const card = await p.$(`#panel .opt:has(.no span:text-is("${code.toUpperCase()}"))`);
    await card.scrollIntoViewIfNeeded(); await card.tap(); await p.waitForTimeout(300);
  };

  await p.tap('#tabs button[data-tab="parts"]').catch(() => {});
  await p.waitForTimeout(300);
  const chips = await p.$$eval('#panel .hscroll[data-key="slots"] .chip', (l) => l.map((e) => e.textContent));
  ok(chips.includes('Headlights') && chips.includes('Taillights'), 'lamp slots in the parts menu: ' + chips.join(', '));

  for (const id of ['hatch', 'saloon', 'coupe']) {
    if (id !== 'hatch') { await p.evaluate((i) => window.__charcars.switchCar(i), id); await waitSwap(p); await p.waitForTimeout(400); }
    const n = await p.evaluate(() => { const c = window.__charcars.car; return { hl: c.labels.headlight?.length, tl: c.labels.taillight?.length, pop: Object.keys(c.popups), sel: [c.sel.headlight, c.sel.taillight], vis: ['headlight', 'taillight'].map((s) => Object.values(c.slots[s]).filter((o) => o.visible).length) }; });
    ok(n.hl === 10 && n.tl === 10 && n.pop.join() === 'hl06' && n.vis.join() === '1,1', `${id}: 10 + 10 lamp designs, one of each shown, pop-ups on hl06: ${JSON.stringify(n)}`);
    const b = await p.evaluate(() => window.__charcars.build.parts);
    ok(b.headlight && b.taillight, `${id}: the build carries its lamps: ${b.headlight} ${b.taillight}`);

    // GT twin eyes and the quad round tails
    await pick('headlight', 'hl05'); await p.waitForTimeout(900); await shot(`${id}-hl05`);
    await pick('taillight', 'tl01'); await p.waitForTimeout(900); await shot(`${id}-tl01`);
    await pick('taillight', 'tl02'); await p.waitForTimeout(500); await shot(`${id}-tl02`);
    // pop-ups: picking them winks them up and back down
    await pick('headlight', 'hl06');
    const wink = await p.evaluate(async () => { const c = window.__charcars.car; const q0 = c.popups.hl06[0].base.clone(); let mx = 0;
      for (let i = 0; i < 16; i++) { await new Promise((r) => setTimeout(r, 70)); mx = Math.max(mx, c.popups.hl06[0].obj.quaternion.angleTo(q0)); }
      await new Promise((r) => setTimeout(r, 1500)); return { mx, end: c.popups.hl06[0].obj.quaternion.angleTo(q0) }; });
    ok(wink.mx > 0.6 && wink.end < 0.02, `${id}: pop-ups wink when picked: ${JSON.stringify(wink)}`);
    await shot(`${id}-hl06-down`);
    // lights on: they stand up and stay up
    await p.evaluate(() => { const C = window.__charcars; C.build.fx.lights = true; C.car.setLights(true, true); C.photo.requestRender(); });
    await p.waitForTimeout(1400);
    // the raise runs on frames: under software GL allow it to finish
    await p.waitForFunction(() => window.__charcars.car.popups.hl06.every((x) => Math.abs(x.obj.quaternion.angleTo(x.base) / x.open - 1) < 0.03), null, { timeout: 12000 }).catch(() => {});
    const up = await p.evaluate(() => { const c = window.__charcars.car; return c.popups.hl06.map((x) => x.obj.quaternion.angleTo(x.base) / x.open); });
    ok(up.every((x) => Math.abs(x - 1) < 0.03), `${id}: pop-ups up with the headlights on: ${up.map((x) => x.toFixed(2))}`);
    await shot(`${id}-hl06-up`);
    await p.evaluate(() => { const C = window.__charcars; C.build.fx.lights = false; C.car.setLights(false, false); });
    await p.waitForFunction(() => window.__charcars.car.popups.hl06.every((x) => x.obj.quaternion.angleTo(x.base) < 0.02), null, { timeout: 5000 }).catch(() => {});
    const down = await p.evaluate(() => window.__charcars.car.popups.hl06.map((x) => x.obj.quaternion.angleTo(x.base)));
    ok(down.every((x) => x < 0.02), `${id}: and back down with them off: ${down.map((x) => x.toFixed(3))}`);
    // every design selects cleanly
    const all = await p.evaluate(() => { const c = window.__charcars.car; const bad = [];
      for (const s of ['headlight', 'taillight']) for (const { code } of c.labels[s]) { c.select(s, code); const v = Object.entries(c.slots[s]).filter(([, o]) => o.visible).map(([k]) => k); if (v.join() !== code) bad.push(code); }
      c.select('headlight', window.__charcars.build.parts.headlight); c.select('taillight', window.__charcars.build.parts.taillight); return bad; });
    ok(!all.length, `${id}: all 20 lamp designs select: ${all.join() || 'ok'}`);
  }

  // signature switch in Photo Mode, at night by Fuji so it shows
  await p.evaluate(() => { const C = window.__charcars; C.car.select('headlight', 'hl04'); C.car.select('taillight', 'tl07'); C.build.parts.headlight = 'hl04'; C.build.parts.taillight = 'tl07'; });
  await p.tap('#btnPhoto'); await p.waitForTimeout(900);
  await p.tap('#phTools button[data-tool="light"]'); await p.waitForTimeout(300);
  const sigBtn = await p.$('.ph-toggle[data-lamp="sig"]');
  ok(!!sigBtn && await sigBtn.evaluate((e) => e.classList.contains('on')), 'Photo Mode has a Signature toggle, on by default');
  const e0 = await p.evaluate(() => window.__charcars.car.M.lamp_sig.emissiveIntensity);
  await shot('photo-sig-on');
  await sigBtn.tap(); await p.waitForTimeout(400);
  const e1 = await p.evaluate(() => ({ w: window.__charcars.car.M.lamp_sig.emissiveIntensity, r: window.__charcars.car.M.lamp_sig_red.emissiveIntensity, fx: window.__charcars.build.fx.sig, on: document.querySelector('.ph-toggle[data-lamp="sig"]').classList.contains('on') }));
  ok(e0 > 1 && e1.w < 0.2 && e1.r < 0.5 && e1.fx === false && !e1.on, `signature switches off: ${e0} -> ${JSON.stringify(e1)}`);
  await shot('photo-sig-off');
  await p.tap('.ph-toggle[data-lamp="sig"]'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => window.__charcars.car.M.lamp_sig.emissiveIntensity > 1), 'and back on');

  ok(!warns.length, 'no unmapped materials or missing files: ' + warns.slice(0, 3).join(' | '));
  ok(!errs.length, 'no page errors: ' + errs.slice(0, 3).join(' | '));
}
