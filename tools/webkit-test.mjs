// WebKit (WebKitGTK MiniBrowser) smoke test over WebDriver: node tools/webkit-test.mjs <outdir> [url]
// Needs: Xvfb on DISPLAY and WebKitWebDriver listening on :4444
import fs from 'fs';
const [out, url = 'http://localhost:8099/web/'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const W = 'http://127.0.0.1:4444';
const req = async (method, path, body) => {
  const r = await fetch(W + path, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json(); if (j.value && j.value.error) throw new Error(j.value.error + ': ' + j.value.message); return j.value;
};
const s = await req('POST', '/session', { capabilities: { alwaysMatch: { 'webkitgtk:browserOptions': { binary: '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser', args: ['--automation', '--enable-webgl=true'] } } } });
const sid = s.sessionId; console.log('engine', s.capabilities.browserName, s.capabilities.browserVersion);
const S = (m, p, b) => req(m, `/session/${sid}${p}`, b);
const js = (script, args = []) => S('POST', '/execute/sync', { script, args });
const jsa = (script, args = []) => S('POST', '/execute/async', { script, args });
const shot = async (name) => fs.writeFileSync(`${out}/${name}.png`, Buffer.from(await S('GET', '/screenshot'), 'base64'));
try {
  await S('POST', '/timeouts', { script: 120000 });   // software GL in CI is slow; the roof animations run on frames
  await S('POST', '/window/rect', { width: 420, height: 912 });
  await S('POST', '/url', { url });
  // launch splash: wait for the animated logo, then tap it like a player would
  await new Promise((r) => setTimeout(r, 2600));
  await shot('wk-00-splash');
  const sp = await S('POST', '/element', { using: 'css selector', value: '.splash-start' });
  await S('POST', `/element/${Object.values(sp)[0]}/click`, {});
  // mid-sequence: the logo drawing in, then the needle revving
  await new Promise((r) => setTimeout(r, 750)); await shot('wk-00-draw');
  await new Promise((r) => setTimeout(r, 1250)); await shot('wk-00-rev');
  await new Promise((r) => setTimeout(r, 650)); await shot('wk-00-ripple');
  console.log('needle', await js('return document.querySelector(".em-needle").getAttribute("transform")'));
  console.log('splash tap', await js('return document.getElementById("splash").className'));
  const t0 = Date.now();
  while (Date.now() - t0 < 420000) { if (await js('return document.documentElement.dataset.ready === "1"')) break; await new Promise((r) => setTimeout(r, 1000)); }
  console.log('ready', await js('return document.documentElement.dataset.ready'), 'after', Date.now() - t0, 'ms');
  console.log('after splash', JSON.stringify(await js('const c=__charcars;return {splashGone:getComputedStyle(document.getElementById("splash")).display==="none", ctx:c.audio.ctx&&c.audio.ctx.state, fx:!!c.sfx.fxOut}')));
  console.log('ua', await js('return navigator.userAgent'));
  console.log('webgl', await js('const g=document.createElement("canvas").getContext("webgl2");return g?g.getParameter(g.VERSION)+" / "+(g.getExtension("WEBGL_debug_renderer_info")?g.getParameter(g.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL):""):"none"'));
  await new Promise((r) => setTimeout(r, 2500));
  await shot('wk-00-ready');
  const r = await jsa(`const done = arguments[arguments.length-1]; (async () => {
    const c = __charcars, res = {};
    res.counts = Object.fromEntries(Object.entries(c.car.labels).map(([k, v]) => [k, v.length]));
    const b = c.build;
    b.paint.mode = 'panels';
    for (const k of ['body','roof','bonnet','door_l','door_r','boot','fbumper','rbumper','mirrors','skirts','arches','spoiler','splitter']) b.paint.panels[k] = { color: '#FF842B', finish: 'gloss' };
    b.paint.panels.door_r = { color: '#2F7DE1', finish: 'pearl' };
    b.parts.fbumper = 'fb05'; b.parts.spoiler = 'sp08'; b.parts.alloy = 'al04'; b.parts.exhaust = 'ex03'; b.parts.diffuser = 'df08';
    c.applyBuild(false);
    res.paint = { door_r: c.car.M.paint_door_r.color.getHexString(), door_l: c.car.M.paint_door_l.color.getHexString() };
    for (const k of ['door_r','bonnet','boot']) c.car.setHinge(k, true);
    await new Promise(r => setTimeout(r, 3000));
    res.hinge = Object.fromEntries(Object.entries(c.car.hinge).map(([k, h]) => [k, +(h.obj.rotation[h.axis] * 180 / Math.PI).toFixed(1)]));
    c.garage.save(b);
    // photo capture
    const blob = await c.capture(1600);
    res.photo = blob ? { type: blob.type, kb: Math.round(blob.size / 1024) } : null;
    res.share = !!(navigator.canShare);
    res.storage = Object.keys(localStorage).filter(k => k.startsWith('charcars'));
    done(res);
  })().catch(e => done({ error: String(e) }));`);
  console.log(JSON.stringify(r));
  await new Promise((r2) => setTimeout(r2, 1500));
  await shot('wk-01-modded-open');
  // v3: fixed sheet (lower third), no side buttons, no helper text; tab clicks are user gestures for audio
  console.log('sheet', JSON.stringify(await js('const s=document.getElementById("sheet").getBoundingClientRect();return {h:Math.round(s.height),H:innerHeight,quick:!!document.getElementById("quick"),grab:!!document.getElementById("grab"),notes:document.querySelectorAll(".note").length,tabsFit:[...document.querySelectorAll("#tabs button span")].every(e=>e.scrollWidth<=e.clientWidth+0.5)}')));
  const snd0 = await S('POST', '/element', { using: 'css selector', value: '#tabs button[data-tab=sound]' });
  await S('POST', `/element/${Object.values(snd0)[0]}/click`, {});
  await new Promise((r2) => setTimeout(r2, 1200));
  await shot('wk-01b-sound-tab');
  const snd = await jsa(`const done = arguments[arguments.length-1]; (async () => {
    const c = __charcars, a = c.audio, s = c.sfx, r = {};
    r.ctx = a.ctx && a.ctx.state; r.music = !!(s.music && s.music.timer); r.amb = s.amb && s.amb.scene;
    for (const f of ['spray','wheelGun','decal','plate','tint','trim','lights','whoosh','shutter','click']) s[f]();
    s.part('fbumper', 6); s.part('exhaust', 7); s.hinge(true); s.hinge(false, true);
    a.setEngine(c.build.engine); const t0 = performance.now(); await a.start(); r.caught = Math.round(performance.now() - t0);
    a.throttle(true); await new Promise(r2 => setTimeout(r2, 900)); r.rpm = Math.round(a.rpm); a.throttle(false);
    r.faders = document.querySelectorAll('.deck .fader').length;
    const car = c.car; car.select('headlight', 'hl06'); car.setLights(true, true); car.setSignature(false);
    await new Promise(r2 => setTimeout(r2, 1500));
    r.popup = car.popups.hl06.map(x => +(x.obj.quaternion.angleTo(x.base) / x.open).toFixed(2)); r.sig = car.M.lamp_sig.emissiveIntensity;
    car.setLights(false, false); car.setSignature(true); car.select('headlight', c.build.parts.headlight);
    await new Promise(r2 => setTimeout(r2, 800)); a.stop();
    r.fx = c.build.fx; done(r);
  })().catch(e => done({ error: String(e) }));`);
  console.log('sound', JSON.stringify(snd));
  // v4 photo mode: the full effects stack (DoF, motion, filter, particles, Fuji night, lamps) in WebKit
  await js("document.querySelector('#btnMenu').click()"); await new Promise((r2) => setTimeout(r2, 500));
  const pb = await S('POST', '/element', { using: 'css selector', value: '#btnPhoto' });
  await S('POST', `/element/${Object.values(pb)[0]}/click`, {});
  await new Promise((r2) => setTimeout(r2, 1500));
  const ph = await jsa(`const done = arguments[arguments.length-1]; (async () => {
    const c = __charcars, P = c.photo, r = {};
    r.open = document.body.classList.contains('photo') && !document.getElementById('photoUI').hidden;
    Object.assign(P.ph, { dof: 0.6, motion: 0.5, filter: 'teal', particles: 'embers', pAmount: 0.7, roll: 0.06 });
    P.particles.set('embers', 0.7, 1);
    P.light.time = 21.5; c.backdrops.light = P.light;
    c.build.scene = 'fuji'; if (c.backdrops.id !== 'fuji') c.backdrops.set('fuji');
    c.backdrops.applyLight(P.light, true);
    c.build.fx.lights = true; c.car.setLights(true, true);
    c.frame('hero_fuji', 1, true); P.renderPhotoPanel(); P.requestRender();
    await new Promise(r2 => setTimeout(r2, 2500));
    const blob = await c.capture(1600);
    r.capture = blob ? Math.round(blob.size / 1024) + ' KB' : null;
    done(r);
  })().catch(e => done({ error: String(e) }));`);
  console.log('photo', JSON.stringify(ph));
  // v4.6: in Safari's engine too, the FX (with particles) and Light panels stay above the tool tabs
  const pan = await jsa(`const done = arguments[arguments.length-1]; (async () => {
    const c = __charcars, P = c.photo, r = {}, wait = (ms) => new Promise(r2 => setTimeout(r2, ms));
    for (const t of ['fx', 'light']) {
      P.ph.tool = t; if (t === 'fx') { P.ph.particles = 'dust'; } P.renderPhotoPanel(); await wait(700);
      const a = document.getElementById('phPanel').getBoundingClientRect(), b = document.getElementById('phTools').getBoundingClientRect();
      r[t] = { panelBottom: Math.round(a.bottom), tabsTop: Math.round(b.top), ok: a.bottom <= b.top + 0.5 };
    }
    P.ph.tool = null; P.renderPhotoPanel(); done(r);
  })().catch(e => done({ error: String(e) }));`);
  console.log('panels', JSON.stringify(pan));
  // v4.7: the welcome tour in Safari's engine: the car step lets drags through to the car, and
  // nothing outside the spotlight takes a tap
  const tour = await jsa(`const done = arguments[arguments.length-1]; (async () => {
    const wait = (ms) => new Promise(r2 => setTimeout(r2, ms));
    if (document.body.classList.contains('photo')) { __charcars.photo.exitPhoto(); await wait(1200); }
    __charcars.tour(); await wait(1800);
    if (!document.querySelector('.tw-card')) return done({ error: 'tour did not start', photo: document.body.classList.contains('photo') });
    const card = document.querySelector('.tw-card').getBoundingClientRect();
    document.querySelector('.tw-go').click(); await wait(1500);
    const h = document.querySelector('.tc-hole').getBoundingClientRect();
    const mid = document.elementFromPoint(h.left + h.width / 2, h.top + h.height / 2);
    const pb = document.getElementById('btnMenu').getBoundingClientRect();
    const onPhoto = document.elementFromPoint(pb.left + pb.width / 2, pb.top + pb.height / 2);
    const r = { card: card.bottom <= innerHeight && card.top > 0, step: document.querySelector('.tc').dataset.step, carGetsDrag: mid && mid.id === 'view', photoBlocked: !!onPhoto && !onPhoto.closest('#btnMenu') };
    document.querySelector('.tc-skip').click(); await wait(700);
    r.closed = !document.getElementById('tour'); done(r);
  })().catch(e => done({ error: String(e) }));`);
  console.log('tour', JSON.stringify(tour));
  await shot('wk-02-photo-fuji-night');
  // the result viewer fits the screen and can be dismissed
  const clickEl = async (sel) => { const e = await S('POST', '/element', { using: 'css selector', value: sel }); await S('POST', `/element/${Object.values(e)[0]}/click`, {}); };
  await clickEl('#photoShutter'); await new Promise((r2) => setTimeout(r2, 4000));
  await clickEl('#photoLast'); await new Promise((r2) => setTimeout(r2, 800));
  console.log('result', JSON.stringify(await js('const r=(s)=>document.querySelector(s).getBoundingClientRect();const H=innerHeight;return {H,img:Math.round(r("#photoImg").bottom),done:Math.round(r("#photoClose").bottom),x:Math.round(r("#photoResultX").top),fits:r("#photoClose").bottom<=H&&r("#photoImg").top>=0}')));
  for (let i = 0; i < 40 && !(await js('return document.getElementById("photoImg").classList.contains("is-card")')); i++) await new Promise((r2) => setTimeout(r2, 500));
  console.log('share card', JSON.stringify(await js('const i=document.getElementById("photoImg");return {card:i.classList.contains("is-card"),w:i.naturalWidth,h:i.naturalHeight,seg:document.querySelector("#photoSeg .on").dataset.v,fonts:document.fonts.check("800 64px Unbounded")}')));
  await shot('wk-03-result');
  await clickEl('#photoClose'); await new Promise((r2) => setTimeout(r2, 400));
  console.log('result closed', await js('return document.getElementById("photoResult").hidden && document.body.classList.contains("photo")'));
  // reload: saved build restored?
  await S('POST', '/refresh', {});
  await new Promise((r2) => setTimeout(r2, 2600));
  const sp2 = await S('POST', '/element', { using: 'css selector', value: '.splash-start' });
  await S('POST', `/element/${Object.values(sp2)[0]}/click`, {});
  const t1 = Date.now();
  while (Date.now() - t1 < 420000) { if (await js('return document.documentElement.dataset.ready === "1"')) break; await new Promise((r2) => setTimeout(r2, 1000)); }
  console.log('after reload', JSON.stringify(await js('const b=__charcars.build;return {name:b.name, fb:b.parts.fbumper, sp:b.parts.spoiler, door_r:__charcars.car.M.paint_door_r.color.getHexString()}')));
  await new Promise((r2) => setTimeout(r2, 2000));
  await shot('wk-02-reloaded');
  // the car picker: drive each car into the bay through the Garage
  for (const id of ['saloon', 'coupe', 'muscle', 'razor', 'badger', 'hatch']) {
    await js("document.querySelector('#btnGarage').click()"); await new Promise((r2) => setTimeout(r2, 600));
    await clickEl(`.car-card[data-car="${id}"]`);
    const t2 = Date.now();
    await new Promise((r2) => setTimeout(r2, 1500));
    if (id === 'saloon') await shot('wk-04-swap');
    while (Date.now() - t2 < 90000) { if (await js('return !__charcars.switching')) break; await new Promise((r2) => setTimeout(r2, 500)); }
    console.log('car', id, Date.now() - t2, 'ms', JSON.stringify(await js('const c=__charcars;return {car:c.car.id, build:c.build.car, pill:document.querySelector("#btnGarage").getAttribute("aria-label"), hinges:Object.keys(c.car.hinge).length}')));
    await new Promise((r2) => setTimeout(r2, 1800));
    await shot(`wk-05-${id}`);
    if (id !== 'coupe') continue;
    // v4.3 on the Kitsune: stance, underglow, a body kit, then the targa and soft top animating
    const v43 = await jsa(`const done = arguments[arguments.length-1]; (async () => {
      const c = __charcars, car = c.car, b = c.build, r = {};
      const wait = (ms) => new Promise(r2 => setTimeout(r2, ms));
      // the garage draws fastest under software GL, and these checks are about the car
      if (c.backdrops.id !== 'workshop') { b.scene = 'workshop'; c.backdrops.set('workshop'); }
      Object.assign(b.stance, { height: 1, rake: 0.5, camber: 1, size: 20 }); car.setStance(b.stance);
      Object.assign(b.glow, { on: true, front: true, sides: true, rear: true, color: '#00E5FF', power: 1 }); car.glow.set(b.glow);
      r.kits = car.kits.length; car.setKit('k1'); b.kit = 'k1'; car.setStance(b.stance);
      r.kitHidden = [...car.hidden].length; r.body = car.root.getObjectByName('Body').visible;
      c.frame('overview', 1, true); c.requestRender(); await wait(2500);
      car.setKit(null); b.kit = null; car.setStance(b.stance);
      for (const code of ['rf09', 'rf08']) {
        car.select('roof', code); b.parts.roof = code; car.tops.fit(code, false);
        car.tops.toggle(); const t0 = performance.now();
        while (car.tops.t < 1 && performance.now() - t0 < 15000) await wait(100);
        r[code] = { t: car.tops.t, secs: +((performance.now() - t0) / 1000).toFixed(1) };
      }
      c.renderer.localClippingEnabled && (r.clip = true);
      // frame rate on each scene (software GL here: compare runs, not phones)
      for (const id of ['workshop', 'fuji']) {
        b.scene = id; c.backdrops.set(id); c.frame(id === 'fuji' ? 'hero_fuji' : 'overview', 1, true); await wait(1500);
        const t1 = performance.now(); for (let i = 0; i < 5; i++) { c.renderer.render(c.scene, c.camera); c.renderer.getContext().finish(); }
        r['ms_' + id] = Math.round((performance.now() - t1) / 5);
      }
      done(r);
    })().catch(e => done({ error: String(e) }));`);
    console.log('v4.3', JSON.stringify(v43));
    await new Promise((r2) => setTimeout(r2, 1500));
    await shot('wk-06-coupe-softtop-down');
  }
  const logs = await js('return (window.__errs||[]).slice(0,10)');
  console.log('page errors', JSON.stringify(logs));
} finally {
  await req('DELETE', `/session/${sid}`).catch(() => {});
}
