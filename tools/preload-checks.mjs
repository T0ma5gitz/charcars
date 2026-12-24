// node tools/apptest.mjs <outdir> tools/preload-checks.mjs [engine] [url]
// The launch preloads everything (preloadAll in main.js). Afterwards nothing the player does should
// load a car or build a scene, or compile a shader: the GPU program count must not grow through
// scene switches, car swaps, Photo Mode (every effect and particle), paint finishes, wheel finishes,
// kits, roofs, decals, lamps, underglow and flames.
const ok = (c, m, d) => console.log(`${c ? 'PASS' : 'FAIL'} ${m}${d !== undefined ? ' ' + JSON.stringify(d) : ''}`);

export default async function (p) {
  const st = await p.evaluate(() => {
    const C = window.__charcars;
    return { cars: C.CARS.map((c) => c.id), cached: Object.keys(C.backdrops.cache), programs: C.renderer.info.programs.length };
  });
  ok(st.cached.includes('workshop') && st.cached.includes('fuji'), 'both scenes are built before the app opens', st.cached);
  const progs = () => p.evaluate(() => window.__charcars.renderer.info.programs.length);
  const settle = (ms = 2500) => p.waitForTimeout(ms);
  const base = await progs();
  const step = async (name, fn, ms) => {
    const a = await progs();
    await p.evaluate(fn); await settle(ms);
    const b = await progs();
    ok(b === a, `${name}: no new shaders`, { before: a, after: b });
  };
  const wait = (f) => p.waitForFunction(f, null, { timeout: 120000 });

  await step('switch to the Fuji pass', () => { const C = window.__charcars; C.backdrops.set('fuji', 1.4); C.requestRender(); }, 5000);
  await wait(() => !window.__charcars.backdrops.fade);
  await step('night on the pass', () => { const C = window.__charcars; C.photo.light.time = 23; C.backdrops.applyLight(C.photo.light); C.requestRender(); });
  await step('back to the workshop', () => { const C = window.__charcars; C.backdrops.set('workshop', 1.4); C.requestRender(); }, 5000);
  // (a phone finishes the 1.4 s cross-fade long before the next tap; software rendering here does not)
  await wait(() => !window.__charcars.backdrops.fade);

  // car swaps: no download, no set-up
  for (const id of ['saloon', 'coupe', 'muscle', 'razor', 'badger', 'hatch']) {
    const a = await progs(), t0 = Date.now();
    await p.evaluate((id) => window.__charcars.switchCar(id), id);
    await wait(() => !window.__charcars.switching);
    ok(await progs() === a, `swap to ${id}: no new shaders`, { before: a, after: await progs(), secs: (Date.now() - t0) / 1000 });
  }

  // paint and wheel finishes
  await step('every paint finish', async () => {
    const C = window.__charcars, F = ['gloss', 'metallic', 'pearl', 'candy', 'satin', 'matte', 'chrome', 'carbon', 'forged'];
    const paint = JSON.parse(JSON.stringify(C.build.paint));
    for (const f of F) { paint.all.finish = f; C.car.applyPaint(paint); C.requestRender(); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); }
    C.car.applyPaint(C.build.paint);
  }, 1500);
  await step('every wheel finish', async () => {
    const C = window.__charcars, W = JSON.parse(JSON.stringify(C.build.wheels || {}));
    for (const f of ['metallic', 'painted', 'satin', 'matte', 'polished']) { C.car.applyWheels({ ...W, finish: f }); C.requestRender(); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); }
    if (C.build.wheels) C.car.applyWheels(C.build.wheels);
  }, 1500);

  // parts, kits and roofs on every car
  for (const id of ['hatch', 'saloon', 'coupe', 'muscle', 'razor', 'badger']) {
    if (await p.evaluate(() => window.__charcars.car.id) !== id) { await p.evaluate((id) => window.__charcars.switchCar(id), id); await wait(() => !window.__charcars.switching); }
    await step(`${id}: every part, kit and roof`, async () => {
      const C = window.__charcars, car = C.car, nf = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      for (const [slot, list] of Object.entries(car.slots)) {
        if (slot === 'kit' || slot.startsWith('kit')) continue;
        for (const code of Object.keys(list)) { car.select(slot, code); C.requestRender(); }
        await nf();
      }
      for (const k of car.kits || []) { car.setKit(k.code); C.requestRender(); await nf(); }
      car.setKit(null);
      C.applyBuild(true); C.requestRender();
    }, 3000);
  }

  // lamps, underglow, flames, a decal
  await step('lamps, underglow and a decal', async () => {
    const C = window.__charcars, b = C.build;
    b.fx.lights = true; b.fx.flames = true; b.glow.on = true; b.glow.front = b.glow.sides = b.glow.rear = true;
    b.decals.push({ id: 'pre1', kind: 'text', text: 'CHARLIE', font: 'Unbounded', color: '#FFFFFF', outline: null, panel: 'door_r', p: [0.05, -0.12, 0.7], n: [1, 0, 0], size: 0.3, rot: 0 });
    C.applyBuild(true); C.requestRender();
  }, 3000);

  // Photo Mode, every effect and particle
  await step('Photo Mode with every effect and particle', async () => {
    const C = window.__charcars, P = C.photo, nf = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    P.enterPhoto(); await nf();
    Object.assign(P.ph, { motion: 0.8, dof: 0.7, glow: 0.7, bokeh: 0.6, filter: 'noir', filterAmt: 1, grain: 0.5, vignette: 0.5 });
    P.requestRender(); await nf();
    for (const pt of ['dust', 'embers', 'petals', 'snow', 'rain', 'confetti', 'fireflies', 'sparks']) { try { P.particles.set(pt, 0.6, 1); } catch (e) { /* not this one */ } P.requestRender(); await nf(); }
    P.particles.set('none'); P.exitPhoto();
  }, 3000);

  const end = await progs();
  ok(end === base, 'overall: the shader count never grew after launch', { base, end });
}
