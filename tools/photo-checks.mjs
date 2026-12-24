// Photo Mode: tools, effects and lighting (run via apptest.mjs). Screenshots go to <out>/p-*.png
export default async function (p, out) {
  const ok = (c, m) => console.log(`${c ? 'PASS' : 'FAIL'} ${m}`);
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const shot = (n) => p.screenshot({ path: `${out}/p-${n}.png` });
  const set = (o) => p.evaluate((o2) => { const P = window.__charcars.photo; Object.assign(P.ph, o2); P.renderPhotoPanel(); P.requestRender(); }, o);
  const tool = async (t) => { await p.tap(`#phTools button[data-tool="${t}"]`); await p.waitForTimeout(250); };
  await p.waitForTimeout(5000);      // the opening camera move ends first
  const camWas = await p.evaluate(() => window.__charcars.camera.position.toArray());
  await p.evaluate(() => document.querySelector('#btnPhoto').click()); await p.waitForTimeout(900);
  ok(await p.evaluate(() => document.body.classList.contains('photo') && !document.getElementById('photoUI').hidden), 'photo mode opens');
  await shot('01-open');
  ok(await p.evaluate((q) => Math.hypot(...window.__charcars.camera.position.toArray().map((v, i) => v - q[i])) < 0.05, camWas), 'the camera stays where it was');
  for (const t of ['lens', 'focus', 'motion', 'filter', 'fx', 'light']) {
    await tool(t);
    const n = await p.evaluate(() => document.querySelectorAll('#phPanel .ph-row, #phPanel .ph-chips, #phPanel .ph-swatches').length);
    ok(n > 0, `${t} tool has controls (${n})`);
  }
  // fisheye: the slider bends the picture, a tap still finds what is under the finger, and Off is untouched
  await tool('lens');
  ok(await p.evaluate(() => { const i = document.querySelector('#phPanel input[aria-label="Fisheye"]'); if (!i) return false; i.value = 1; i.dispatchEvent(new Event('input', { bubbles: true })); return window.__charcars.photo.ph.fish === 1; }), 'the Lens tool has a Fisheye slider');
  await tool('lens'); await p.waitForTimeout(500); await shot('01b-fisheye');
  const hub = await p.evaluate(async () => {
    const { fishScale } = await import(new URL('js/photofx.js', location.href).href), C = window.__charcars, cam = C.camera, V = new C.THREE.Vector3();
    const before = [...cam.position.toArray(), cam.fov];
    let best = null;
    C.photo.fishEye(() => { for (const w of Object.values(C.car.wheelMounts)) { w.mount.getWorldPosition(V); const at = V.toArray(), d = V.distanceTo(cam.position); if (best && best.d < d) continue; V.project(cam); const k = fishScale(V.x, V.y, cam.aspect, 1, true); best = { d, at, x: (V.x * k + 1) / 2 * innerWidth, y: (1 - V.y * k) / 2 * innerHeight }; } });
    return { ...best, still: [...cam.position.toArray(), cam.fov].every((v, i) => v === before[i]) };
  });
  await p.touchscreen.tap(hub.x, hub.y); await p.waitForTimeout(400);
  const off = await p.evaluate((at) => window.__charcars.photo.focusPoint.distanceTo(new window.__charcars.THREE.Vector3(...at)), hub.at);
  ok(off < 0.3 && hub.still, `fisheye: a tap on a wheel focuses on that wheel (${off.toFixed(2)} m from its hub), the camera itself stays put`);
  await set({ fish: 0, focusMode: 'car' });
  // effects
  await set({ dof: 0.8, bokeh: 1, shape: 1 }); await tool('focus'); await p.waitForTimeout(400); await shot('02-dof');
  await set({ dof: 0.35, motion: 0.8 }); await tool('motion'); await p.waitForTimeout(400); await shot('03-motion');
  await set({ motion: 0, filter: 'noir' }); await tool('filter'); await p.waitForTimeout(300); await shot('04-noir');
  await set({ filter: 'teal', roll: 12 }); await p.waitForTimeout(300); await shot('05-teal-tilt');
  await p.evaluate(() => { const P = window.__charcars.photo; Object.assign(P.ph, { roll: 0, filter: 'natural', particles: 'embers', dof: 0.7, bokeh: 1 }); P.particles.set('embers', 0.6, 1.4); P.renderPhotoPanel(); });
  await tool('fx'); await p.waitForTimeout(600); await shot('06-embers-bokeh');
  // lights: workshop colour, then Fuji at several times of day
  await p.evaluate(() => { const C = window.__charcars, L = C.photo.light; Object.assign(L, { colour: 'purple', amount: 0.8, temp: 6500, bright: 1 }); C.backdrops.applyLight(L, true); C.photo.ph.particles = 'none'; C.photo.particles.set('none'); C.photo.ph.dof = 0.35; });
  await tool('light'); await p.waitForTimeout(600); await shot('07-workshop-purple');
  await p.evaluate(() => { const C = window.__charcars, L = C.photo.light; Object.assign(L, { colour: 'none', temp: 2700 }); C.backdrops.applyLight(L, true); });
  await p.waitForTimeout(500); await shot('08-workshop-2700k');
  await p.evaluate(() => { const C = window.__charcars, L = C.photo.light; Object.assign(L, { temp: 6500, colour: 'none', bright: 1 }); C.backdrops.applyLight(L, true); });
  await p.tap('#phPanel .ph-chips .ph-chip:nth-child(2)'); await p.waitForTimeout(1500);
  ok(await p.evaluate(() => window.__charcars.backdrops.id === 'fuji'), 'scene switches to Fuji from the Light tool');
  for (const [n, t] of [['09-fuji-noon', 12.5], ['10-fuji-golden', 17.3], ['11-fuji-sunset', 17.95], ['12-fuji-bluehour', 18.35], ['13-fuji-night', 22]]) {
    await p.evaluate((tt) => { const C = window.__charcars, L = C.photo.light; L.time = tt; C.backdrops.applyLight(L, true); C.photo.renderPhotoPanel(); }, t);
    await p.waitForTimeout(700); await shot(n);
  }
  // headlights and taillights at night
  // taillights follow the headlights until set on their own
  await p.tap('#phPanel .ph-toggles .ph-toggle:nth-child(1)'); await p.waitForTimeout(700);
  const lamps = await p.evaluate(() => { const c = window.__charcars.car; return { head: c.lampLights.head.map((l) => l.intensity), tail: c.lampLights.tail.map((l) => l.intensity), on: [...document.querySelectorAll('#phPanel .ph-layer:not(.ghost) .ph-toggle.on')].length }; });
  ok(lamps.head.length === 2 && lamps.head.every((x) => x > 0) && lamps.tail.every((x) => x > 0) && lamps.on === 3, `headlights (and the signature) and taillights switch on: ${JSON.stringify(lamps)}`);
  await shot('13b-fuji-night-lamps');
  await p.evaluate(() => { const C = window.__charcars; C.build.fx.lights = false; C.build.fx.tail = false; C.car.setLights(false, false); });
  // capture with effects
  await p.evaluate(() => { const C = window.__charcars; C.photo.ph.filter = 'film'; });
  await p.tap('#photoShutter'); await p.waitForTimeout(2500);
  ok(await p.evaluate(() => document.getElementById('photoLast').classList.contains('has')), 'shutter makes a photo (thumbnail shows)');
  await p.tap('#photoLast'); await p.waitForTimeout(500);
  // the viewer opens on the share card (v4.4); the plain photo is one tap away
  await p.tap('#photoSeg button[data-v="photo"]'); await p.waitForTimeout(500);
  const dims = await p.evaluate(() => { const i = document.getElementById('photoImg'); return [i.naturalWidth, i.naturalHeight]; });
  ok(dims[1] >= 2000, `photo is full resolution: ${dims.join('×')}`);
  await shot('14-result');
  await p.tap('#photoClose');
  // put things back as they were for the other tests
  await p.evaluate(() => { const C = window.__charcars, L = C.photo.light; L.time = 16.75; C.backdrops.applyLight(L, true); Object.assign(C.photo.ph, { filter: 'natural', dof: 0.35, motion: 0 }); localStorage.removeItem('charcars.photo'); localStorage.removeItem('charcars.light'); });
  await p.tap('#photoExit'); await p.waitForTimeout(300);
  ok(errs.length === 0, `no page errors ${errs.join(' | ')}`);
}
