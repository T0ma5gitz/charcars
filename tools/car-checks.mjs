// Multi-car checks: node tools/apptest.mjs <out> tools/car-checks.mjs [engine] [url]
// Every part on every car, car swaps and each car's own builds, rear doors, per-car paint panels, the
// Garage's cards, persistence across a reload and the migration of builds saved before there were cars.
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const ready = (p) => p.waitForFunction(() => window.__charcars && !window.__charcars.switching && document.documentElement.dataset.ready === '1', null, { timeout: 120000 });
const IDS = ['hatch', 'saloon', 'coupe', 'muscle', 'razor', 'badger'];
const start = async (p) => { await p.waitForSelector('.splash-start', { state: 'visible', timeout: 20000 }); await p.waitForTimeout(500); await p.tap('.splash-start'); await ready(p); await p.waitForTimeout(800); };

export default async function (p, out) {
  const warns = [];
  p.on('console', (m) => { if (/unmapped material|404/i.test(m.text())) warns.push(m.text()); });
  p.on('pageerror', (e) => warns.push(e.message));
  ok((await p.evaluate(() => window.__charcars.CARS.map((c) => c.id))).join() === IDS.join(), 'six cars: ' + IDS.join());

  for (const id of IDS) {
    if (id !== 'hatch') { await p.evaluate((id) => { window.__charcars.switchCar(id, { fast: true }); }, id); await p.waitForFunction((id) => window.__charcars.car.id === id && !window.__charcars.switching, id, { timeout: 120000 }); }
    const r = await p.evaluate(() => {
      const C = window.__charcars, c = C.car, bad = [];
      const L = Object.entries(c.labels).filter(([slot]) => !slot.startsWith('kit'));     // (kits: kit-checks.mjs)
      for (const [slot, list] of L) {
        for (const o of list) {
          c.select(slot, o.code);
          if (slot === 'alloy' || slot === 'popup') continue;
          const on = Object.entries(c.slots[slot]).filter(([, v]) => v.visible).map(([k]) => k);
          if (on.join() !== o.code) bad.push(`${slot}:${o.code} shows ${on.join()}`);
        }
        if (list.length < 8 && slot !== 'popup') bad.push(`${slot} has ${list.length}`);
      }
      C.applyBuild(false);
      return { slots: L.length, parts: L.reduce((n, [, l]) => n + l.length, 0), bad, rear: !!c.hasRearDoors, hinges: Object.keys(c.hinge).length, own: C.build.car };
    });
    ok(!r.bad.length && r.slots >= 14 && r.own === id, `${id}: ${r.parts} parts in ${r.slots} slots, one of each shown at a time ${r.bad.slice(0, 5).join(' | ')}`);
    ok(r.rear === (id === 'saloon'), `${id}: ${r.rear ? 'four' : 'two'} doors, ${r.hinges} hinges`);
    await p.evaluate((sp) => { const C = window.__charcars; C.build.parts.spoiler = sp; C.car.select('spoiler', sp); C.garage.save(C.build); }, 'sp0' + (IDS.indexOf(id) + 1));
    await p.tap('#tabs button[data-tab="paint"]'); await p.waitForTimeout(250);
    await p.evaluate(() => { const b = [...document.querySelectorAll('#panel .seg button')].find((x) => /panel/i.test(x.textContent)); if (b) b.click(); }); await p.waitForTimeout(250);
    const chips = await p.$$eval('#panel .chip', (l) => l.map((e) => e.textContent.trim()));
    ok(chips.some((c) => /Rear left door/.test(c)) === (id === 'saloon'), `${id}: paint panels match its doors`);
    await p.tap('#tabs button[data-tab="parts"]'); await p.waitForTimeout(200);
  }

  await p.evaluate(() => document.querySelector('#btnGarage').click()); await p.waitForTimeout(1200);
  const cards = await p.$$eval('.gar-list img[data-bid]', (l) => l.length);
  ok(cards === 6, `the Garage has a card for each build: ${cards}`);
  await p.screenshot({ path: `${out}/c-garage.png` });

  // reload: the last car on show comes back with its part, and so do the others
  await p.reload(); await start(p);
  const s = await p.evaluate(() => { const C = window.__charcars; return { car: C.car.id, sp: C.build.parts.spoiler, all: C.garage.builds.map((b) => b.car + b.parts.spoiler).sort().join() }; });
  ok(s.car === 'badger' && s.sp === 'sp06', `after a reload the last car is in the bay with its spoiler: ${s.car} ${s.sp}`);
  ok(s.all === IDS.map((c, i) => c + 'sp0' + (i + 1)).sort().join(), 'every build kept its own part: ' + s.all);

  // builds saved before there were cars (v2) become the hatch's
  // (from a same-origin page without the app, which would save over it as it unloads)
  const url = p.url();
  await p.goto(new URL('manifest.webmanifest', url).href);
  await p.evaluate(() => {
    const old = JSON.parse(localStorage.getItem('charcars.v1.builds')).filter((x) => x.car === 'hatch').map((x) => { const y = { ...x, v: 2 }; delete y.car; return y; });
    localStorage.setItem('charcars.v1.builds', JSON.stringify(old)); localStorage.setItem('charcars.v1.current', old[0].id); localStorage.removeItem('charcars.v1.currentByCar');
  });
  await p.goto(url); await start(p);
  const m = await p.evaluate(() => { const C = window.__charcars; return { car: C.car.id, n: C.garage.builds.length, all: C.garage.builds.every((b) => b.car === 'hatch' && b.engine) }; });
  ok(m.car === 'hatch' && m.n > 0 && m.all, 'old builds migrate to the hatch: ' + JSON.stringify(m));
  ok(!warns.length, 'no errors, unmapped materials or missing files: ' + warns.slice(0, 5).join(' | '));
}
