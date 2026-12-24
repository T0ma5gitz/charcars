// Multi-car checks: node tools/apptest.mjs <out> tools/car-checks.mjs
// The Garage car picker, the swap, each car's own builds, rear doors, per-car paint panels, every part
// on every car, persistence across a reload and the migration of builds saved before there were cars.
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const waitSwap = (p) => p.waitForFunction(() => window.__charcars && !window.__charcars.switching && document.documentElement.dataset.ready === '1', null, { timeout: 90000 });
const S = (p) => p.evaluate(() => { const c = window.__charcars; return { car: c.car.id, bcar: c.build.car, build: c.build.name, bid: c.build.id, pill: document.querySelector('#btnGarage').getAttribute('aria-label') }; });

export default async function (p, out) {
  const warns = [];
  p.on('console', (m) => { if (/unmapped material|404/i.test(m.text())) warns.push(m.text()); });

  // the picker
  await p.evaluate(() => document.querySelector('#btnGarage').click()); await p.waitForTimeout(350);
  const cards = await p.$$eval('.car-card', (els) => els.map((e) => ({ id: e.dataset.car, on: e.classList.contains('on'), img: e.querySelector('img').naturalWidth })));
  ok(cards.length === 5 && cards.map((c) => c.id).join() === 'hatch,saloon,coupe,muscle,razor', 'five cars in the Garage: ' + cards.map((c) => c.id).join());
  ok(cards.find((c) => c.on)?.id === 'hatch', 'the hatch is marked as in the bay');
  ok(cards.every((c) => c.img > 0), 'every car card has its picture');
  ok((await p.textContent('#libSec')) === 'ROCKET BUILDS', 'builds are headed with the car name');
  const hatchBuilds = await p.$$eval('#libList .lib-item', (l) => l.length);
  await p.screenshot({ path: `${out}/c-01-picker.png` });

  // hatch: remember a change so we can see it survive a round trip
  await p.tap('.car-card[data-car="saloon"]');
  await p.waitForTimeout(700); await p.screenshot({ path: `${out}/c-02-swap-out.png` });
  await p.waitForTimeout(1300); await p.screenshot({ path: `${out}/c-03-swap-in.png` });
  ok(await p.evaluate(() => document.querySelector('#library').hidden), 'the Garage closes when a car is picked');
  await waitSwap(p);
  let s = await S(p);
  ok(s.car === 'saloon' && s.bcar === 'saloon', 'switched to the saloon with a saloon build: ' + JSON.stringify(s));
  ok(s.pill === 'RONIN', 'the top pill names the car: ' + s.pill);
  const sal1 = s.bid;
  await p.waitForTimeout(800); await p.screenshot({ path: `${out}/c-04-saloon.png` });

  // rear doors open and close
  const rd = await p.evaluate(async () => { const c = window.__charcars.car; const h = c.hinge.rdoor_r; const a0 = h.obj.rotation.y; c.toggleHinge('rdoor_r'); c.toggleHinge('rdoor_l'); const t0 = performance.now(); await new Promise((r) => setTimeout(r, 1300)); while (Math.abs(h.obj.rotation.y - a0) < 0.9 && performance.now() - t0 < 12000) await new Promise((r) => setTimeout(r, 200));   /* frame-rate bound under software GL */ return { a0, a1: h.obj.rotation.y, l: c.hinge.rdoor_l.obj.rotation.y }; });
  ok(Math.abs(rd.a1 - rd.a0) > 0.9 && rd.l < rd.a0 - 0.9 + 1e-6 + 2, 'rear doors swing open: ' + JSON.stringify(rd));
  await p.evaluate(() => window.__charcars.frame('side', -1)); await p.waitForTimeout(1300);
  await p.screenshot({ path: `${out}/c-05-saloon-rear-doors.png` });
  await p.evaluate(() => { const c = window.__charcars.car; c.toggleHinge('rdoor_r'); c.toggleHinge('rdoor_l'); window.__charcars.frame('overview', 1); });
  await p.waitForTimeout(1300);

  // paint: each panel, rear doors included, in per-panel mode
  await p.tap('#tabs button[data-tab="paint"]'); await p.waitForTimeout(400);
  const seg = await p.$$('#panel .seg button');
  for (const b of seg) if (/panel/i.test(await b.textContent())) { await b.tap(); break; }
  await p.waitForTimeout(400);
  let chips = await p.$$eval('#panel .hscroll .chip', (l) => l.map((e) => e.textContent.trim()));
  ok(chips.includes('Rear left door') && chips.includes('Rear right door'), 'saloon paint panels include the rear doors');
  const rchip = await p.$$('#panel .hscroll .chip');
  for (const c of rchip) if ((await c.textContent()).trim() === 'Rear right door') { await c.tap(); break; }
  await p.waitForTimeout(300);
  await p.$$eval('#panel .swatches .sw', (l) => l[3] && l[3].click());
  await p.waitForTimeout(1200);
  const rp = await p.evaluate(() => { const c = window.__charcars; return { panel: c.build.paint.panels.rdoor_r && c.build.paint.panels.rdoor_r.color, mat: '#' + c.car.M.paint_rdoor_r.color.getHexString(), body: '#' + c.car.M.paint_body.color.getHexString() }; });
  ok(rp.panel && rp.mat !== rp.body, 'the rear right door takes its own colour: ' + JSON.stringify(rp));
  await p.screenshot({ path: `${out}/c-06-saloon-rear-door-paint.png` });
  await p.tap('#tabs button[data-tab="parts"]'); await p.waitForTimeout(400);

  // every part on every car, then each car's own build back
  const parts = await p.evaluate(() => {
    const c = window.__charcars.car, bad = [];
    // body kit pieces are fitted together (kit-checks.mjs); the saloon has 8 roof parts
    const L = Object.entries(c.labels).filter(([slot]) => !slot.startsWith('kit'));
    for (const [slot, list] of L) {
      for (const o of list) { c.select(slot, o.code); if (slot !== 'alloy' && !c.slots[slot][o.code].visible) bad.push(slot + ':' + o.code); }
      if (list.length !== (slot === 'roof' ? 8 : 10)) bad.push(slot + ' has ' + list.length);
    }
    window.__charcars.applyBuild(false);
    return { slots: L.length, bad };
  });
  ok(parts.slots === 13 && !parts.bad.length, `saloon: 13 slots (10 parts each, 8 roofs) select cleanly ${JSON.stringify(parts.bad)}`);

  // a second saloon build, then away to the coupe and back: the saloon reopens on it
  await p.evaluate(() => document.querySelector('#btnGarage').click()); await p.waitForTimeout(350);
  await p.tap('#libNew'); await p.waitForTimeout(500);
  s = await S(p);
  ok(s.bcar === 'saloon' && s.bid !== sal1, 'a new build on the saloon is a saloon build: ' + s.build);
  const sal2 = s.bid;
  await p.screenshot({ path: `${out}/c-07-saloon-builds.png` });
  await p.tap('.car-card[data-car="coupe"]');
  await waitSwap(p);
  s = await S(p);
  ok(s.car === 'coupe' && s.bcar === 'coupe' && s.pill === 'KITSUNE', 'switched to the coupe: ' + JSON.stringify(s));
  const cp = await p.evaluate(() => { const c = window.__charcars.car; return { rear: c.hasRearDoors, hinges: Object.keys(c.hinge) }; });
  ok(!cp.rear && cp.hinges.join() === 'door_l,door_r,bonnet,boot', 'the coupe has two doors: ' + cp.hinges.join());
  await p.tap('#tabs button[data-tab="paint"]'); await p.waitForTimeout(400);
  chips = await p.$$eval('#panel .hscroll .chip', (l) => l.map((e) => e.textContent.trim()));
  ok(chips.length === 0 || !chips.some((c) => /Rear (left|right) door/.test(c)), 'coupe paint panels have no rear doors');
  await p.tap('#tabs button[data-tab="parts"]'); await p.waitForTimeout(300);
  const parts2 = await p.evaluate(() => {
    const c = window.__charcars.car, bad = [];
    for (const [slot, list] of Object.entries(c.labels)) { if (slot.startsWith('kit')) continue; for (const o of list) { c.select(slot, o.code); if (slot !== 'alloy' && !c.slots[slot][o.code].visible) bad.push(slot + ':' + o.code); } if (list.length !== 10) bad.push(slot + ' has ' + list.length); }
    window.__charcars.applyBuild(false);
    return bad;
  });
  ok(!parts2.length, 'coupe: 13 slots x 10 parts select cleanly ' + JSON.stringify(parts2));
  // a part on the coupe
  await p.evaluate(() => { const c = window.__charcars; c.build.parts.spoiler = 'sp04'; c.car.select('spoiler', 'sp04'); });
  await p.evaluate(() => window.__charcars.frame('spoiler')); await p.waitForTimeout(1200);
  await p.screenshot({ path: `${out}/c-08-coupe-spoiler.png` });
  await p.evaluate(() => window.__charcars.frame('overview', 1)); await p.waitForTimeout(1100);

  await p.evaluate(() => document.querySelector('#btnGarage').click()); await p.waitForTimeout(350);
  const counts = await p.$$eval('.car-card .cc-n', (l) => l.map((e) => e.textContent));
  ok(counts[1] === '2 builds' && counts[2] === 'In the bay', 'cards show build counts: ' + counts.join(' / '));
  await p.tap('.car-card[data-car="saloon"]');
  await waitSwap(p);
  s = await S(p);
  ok(s.car === 'saloon' && s.bid === sal2, 'back on the saloon, its last build reopens');
  await p.evaluate(() => document.querySelector('#btnGarage').click()); await p.waitForTimeout(350);
  await p.tap('.car-card[data-car="hatch"]');
  await waitSwap(p);
  s = await S(p);
  await p.evaluate(() => document.querySelector('#btnGarage').click()); await p.waitForTimeout(350);
  ok(s.car === 'hatch' && (await p.$$eval('#libList .lib-item', (l) => l.length)) === hatchBuilds, 'back on the hatch with its builds untouched');
  await p.tap('#libClose'); await p.waitForTimeout(300);

  // reload on the coupe: the app opens on the car that was last on show
  await p.evaluate(() => document.querySelector('#btnGarage').click()); await p.waitForTimeout(350);
  await p.tap('.car-card[data-car="coupe"]');
  await waitSwap(p);
  const coupeSpoiler = await p.evaluate(() => window.__charcars.build.parts.spoiler);
  await p.reload();
  await p.waitForSelector('.splash-start', { state: 'visible', timeout: 15000 }); await p.waitForTimeout(400);
  await p.tap('.splash-start');
  await waitSwap(p); await p.waitForTimeout(1200);
  s = await S(p);
  ok(s.car === 'coupe' && s.pill === 'KITSUNE', 'after a reload the coupe is still in the bay');
  ok(coupeSpoiler === 'sp04' && (await p.evaluate(() => window.__charcars.build.parts.spoiler)) === 'sp04', 'the coupe build kept its spoiler');
  await p.screenshot({ path: `${out}/c-09-reload-coupe.png` });

  // builds saved before there were cars (v2) become the hatch's
  // (from a same-origin page without the app, which would save over it as it unloads)
  const appUrl = p.url();
  await p.goto(new URL('manifest.webmanifest', appUrl).href);
  await p.evaluate(() => {
    const b = JSON.parse(localStorage.getItem('charcars.v1.builds'));
    const old = b.filter((x) => x.car === 'hatch').map((x) => { const y = { ...x, v: 2 }; delete y.car; return y; });
    localStorage.setItem('charcars.v1.builds', JSON.stringify(old));
    localStorage.setItem('charcars.v1.current', old[0].id);
    localStorage.removeItem('charcars.v1.currentByCar');
  });
  await p.goto(appUrl);
  await p.waitForSelector('.splash-start', { state: 'visible', timeout: 15000 }); await p.waitForTimeout(400);
  await p.tap('.splash-start');
  await waitSwap(p);
  const mig = await p.evaluate(() => { const c = window.__charcars; return { car: c.car.id, all: c.garage.builds.every((b) => b.car === 'hatch' && b.v === 4 && b.engine && b.engine.preset === 'hatch'), n: c.garage.builds.length }; });
  ok(mig.car === 'hatch' && mig.all, 'old builds migrate to the hatch: ' + JSON.stringify(mig));

  ok(!warns.length, 'no unmapped materials or missing files: ' + warns.slice(0, 5).join(' | '));
}
