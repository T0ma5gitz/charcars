// The Playground: pick one of your cars and go and play with it. This is the conductor: it loads the physics and
// the island behind the splash, borrows the car from the garage (and gives it back as it was), runs the steps,
// the camera, the drag strip, the lap timer and the stunt scores. main.js hands it the frame while it's open.
import * as THREE from 'three';
import { Ride, tuneFor, statsOf, shapeOf, GRAVITY } from './play-ride.js';
import { PlayWorld, PLACES, DRAG, CANNON, SEA, HALF } from './play-world.js';
import { Damage } from './play-damage.js';
import { FX, makeSky, makeEnv, HORIZON } from './play-fx.js';
import { PlaySound } from './play-sound.js';
import { PlayUI, el } from './play-ui.js';
import { loadMeet } from './fuji-meet.js';
import { Pace } from './pace.js';

export const RAPIER_URL = '../vendor/rapier/rapier-0.14.0.js';
const KEY = 'charcars.play', DT = 1 / 60, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt)), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const UP = V(0, 1, 0), TAU = Math.PI * 2, time = (s) => s >= 60 ? `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}` : s.toFixed(2);
const RIVALS = [['Speedy Sid', 1.02, 'hatch', 0x3585e0], ['Turbo Tina', 0.93, 'coupe', 0xff6fa8], ['Nitro Nick', 0.85, 'saloon', 0x23b5a5], ['Captain Clutch', 0.78, 'badger', 0xffc928], ['The Boss', 0.725, 'saloon', 0x1a1b1f]];

export class Play {
  // X: { renderer, audio, sfx, builds(), current(), level(build, slot), take(id) -> car, giveBack(), make(), spec(id), flames() }
  constructor(X) {
    this.X = X; this.state = 'off'; this.paused = false; this.moon = false; this.camMode = 0;
    try { this.save = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { this.save = {}; } this.save.stars ||= []; this.save.best ||= {}; this.save.drag ||= 0;
    this.ui = new PlayUI({ leave: () => this.leave(), make: () => this.leave(true), drive: (id) => this.drive(id), pause: (v = true) => this.pause(v), mapped: (v) => { this.mapped = v; if (!v) this.last = 0; }, camera: () => { this.camMode = (this.camMode + 1) % 3; this.cut = true; X.sfx.click(); }, reset: () => this.unstick(), goto: (p) => this.goto(p), where: () => this.ride.pos, repair: () => { this.dmg.repair(); this.snd.fix(); this.pause(false); }, tidy: () => { this.W.tidy(); this.pause(false); }, moon: () => { this.moon = !this.moon; this.W.w.gravity = { x: 0, y: this.moon ? -3.6 : -GRAVITY, z: 0 }; this.pause(false); this.ui.pop(this.moon ? 'MOON GRAVITY' : 'BACK TO EARTH', '', 'cool'); }, swap: () => this.swap(), horn: (v) => this.snd && this.snd.horn(v) });
    this.vis = () => { if (document.hidden && this.state === 'drive') this.pause(true); }; document.addEventListener('visibilitychange', this.vis);
    this.fit = () => this.resize(); addEventListener('resize', this.fit);
  }
  /** Splash, load, then the cars. */
  async open() {
    const t0 = performance.now(); this.state = 'load'; await this.ui.showSplash(); this.X.sfx.whoosh();
    if (!this.W) {
      const [R, cars] = await Promise.all([import(RAPIER_URL).then(async (m) => { await m.default.init(); return m.default; }), Promise.race([loadMeet(), wait(6000)]), wait(700)]);
      this.R = R; this.cars = cars || null; await wait(60); this.W = new PlayWorld(R, { draw: true, cars: this.cars }); await wait(30); this._scene(); this.ui.buildMap(this.W);
    }
    await wait(Math.max(0, 2300 - (performance.now() - t0))); this.choose(); this.ui.hideSplash();
  }
  choose() {
    this.state = 'pick'; const list = this.X.builds(); if (!list.length) { this.ui.show('none'); return; }
    this.ui.show('pick'); this.ui.showPick(list.map((b) => ({ id: b.id, name: b.name, car: this.X.spec(b.car).name, pic: b.thumb || this.X.spec(b.car).thumb, stats: statsOf(tuneFor(b, (s) => this.X.level(b, s))) })), this.X.current());
  }
  _scene() {
    const S = this.scene = new THREE.Scene(); S.background = new THREE.Color(HORIZON); S.fog = new THREE.Fog(0x9fd2ea, 170, 760); this.sky = makeSky(); S.add(this.sky.group, this.W.group);
    this.envRT = makeEnv(this.X.renderer); S.environment = this.envRT.texture; S.environmentIntensity = 0.7;
    S.add(new THREE.HemisphereLight(0xe6f4ff, 0x9fb27a, 1.5)); const sun = this.sun = new THREE.DirectionalLight(0xfff1d6, 2.7); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); const c = sun.shadow.camera; c.left = c.bottom = -42; c.right = c.top = 42; c.near = 1; c.far = 190; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05; S.add(sun, sun.target);
    this.cam = new THREE.PerspectiveCamera(60, 1, 0.15, 2600); this.fx = new FX(); S.add(this.fx.group); this.pace = new Pace();
    const D = this.saveStars(); void D;
    // the car in the other lane, and the ghost of the best lap
    const body = (id, mat) => { const m = new THREE.Mesh(this.cars ? this.W.wreckGeo(id) : new THREE.BoxGeometry(1.8, 1.2, 4).translate(0, 0.7, 0), mat); m.visible = false; m.castShadow = !mat.transparent; S.add(m); return m; };
    this.rivals = RIVALS.map(([, , id, c2]) => body(id, new THREE.MeshLambertMaterial({ vertexColors: !!this.cars, color: c2 }))); this.ghost = body('hatch', new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.32, depthWrite: false }));
    const W = this.W; W.on = (n, d) => this._event(n, d); W.stars.forEach((s, i) => { s.got = this.save.stars.includes(i); });
  }
  saveStars() { try { localStorage.setItem(KEY, JSON.stringify(this.save)); } catch { /* full */ } }

  // ------------------------------------------------------------------ in and out of the car
  async drive(id) {
    if (this.state !== 'pick') return; this.state = 'load'; this.X.sfx.click(); await this.ui.showSplash('Warming up the engine'); await wait(420); this.ui.show('none'); this.ui.none.hidden = true;
    const t0 = performance.now();
    try {
      this.car = await this.X.take(id); this._borrow(); await wait(30);
      this.renderer = this.X.renderer; this.X.renderer.toneMappingExposure = 1; this.resize(); this._cam(1, true); this.X.renderer.shadowMap.needsUpdate = true;
      if (this.X.renderer.compileAsync) await Promise.race([this.X.renderer.compileAsync(this.scene, this.cam), wait(9000)]);
      this.W.sync(0, true); this._pose(1, 0); this.X.renderer.render(this.scene, this.cam); await wait(Math.max(60, 1500 - (performance.now() - t0)));
    } catch (e) { console.error(e); if (this.dmg) { this._return(); } this.X.giveBack(); this.ui.hideSplash(); this.choose(); return; }
    this.snd ||= new PlaySound(this.X.audio); this.snd.start(); const a = this.X.audio; this._pop = a.onPop; a.onPop = (big, ms) => { this.flash = performance.now() + (ms || (big ? 150 : 90)); };
    a.start({ crank: false }).then(() => { if (a.running) a.place(0, 0.62); }); this.ui.show('drive'); this.ui.hint.hidden = !!this.save.drove; this.state = 'drive'; this.paused = false; this.acc = 0; this.score = 0; this.last = 0; this.ui.hideSplash(); this.ui.shout('GO PLAY!', 'gold'); this.save.drove = 1; this.saveStars();
  }
  _borrow() {
    const { car, W, R } = this, b = this.X.build(); this.tune = tuneFor(b, (s) => this.X.level(b, s)); this.keep = { lights: [], cast: [], y: {} };
    car.root.position.set(0, 0, 0); car.root.quaternion.identity(); this.scene.add(car.root); car.root.updateMatrixWorld(true);
    const s = V(); car.root.traverse((o) => { if (o.isLight && o.visible) { o.visible = false; this.keep.lights.push(o); } if (o.isMesh && o.castShadow) { const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox(); g.boundingBox.getSize(s); s.applyMatrix3(new THREE.Matrix3().setFromMatrix4(o.matrixWorld)); if (Math.max(Math.abs(s.x), Math.abs(s.y), Math.abs(s.z)) < 0.55) { o.castShadow = false; this.keep.cast.push(o); } } });
    for (const [k, w] of Object.entries(car.wheelMounts)) this.keep.y[k] = w.mount.position.y;
    const ride = this.ride = new Ride(R, W.w, this.tune, shapeOf(car)); ride.rough = (x, z, c) => W.surface(x, z, c); ride.endless = this.save.stars.length >= W.stars.length; W.rideBody = ride.body;
    this.dmg = new Damage(R, W.w, this.scene, car, ride); this.place(PLACES[0]); this.floor = car.root.getObjectByName('UnderglowFloor'); this.floorOn = this.floor && this.floor.visible; const pw = this.floor && this.floor.material.uniforms.uPower; if (pw) { this.keep.pw = pw.value; pw.value *= 0.4; }      // (neon is gentler in daylight, and from behind the tubes themselves would hang in mid-air)
    this.tubes = car.root.getObjectByName('UnderglowStrips'); if (this.tubes) this.tubes.visible = false;
    this.lap = null; this.race = null; this.air = null; this.dr = null; this.chain = null; this.slow = 1; this.shake = 0; this.stage = 0; this.sunk = 0; this.fx.clear(); this.best = this.save.best;
  }
  _return() {
    const { car, W } = this; this.dmg.free(); this.dmg = null; W.rideBody = null; W.inLoop = null; if (W.shot) W.shot.st = 0; this.ride.free(); for (const o of this.keep.lights) o.visible = true; for (const o of this.keep.cast) o.castShadow = true;
    for (const [k, w] of Object.entries(car.wheelMounts)) { w.mount.position.y = this.keep.y[k]; w.mount.rotation.y = 0; w.spin.rotation.x = 0; } if (this.tubes) this.tubes.visible = true; if (this.floor) { this.floor.visible = this.floorOn; if (this.keep.pw !== undefined) this.floor.material.uniforms.uPower.value = this.keep.pw; }
    for (const f of this.X.flames()) f.visible = false; this.scene.remove(car.root); car.root.position.set(0, 0, 0); car.root.quaternion.identity(); this.rivals.forEach((r) => { r.visible = false; }); this.ghost.visible = false; W.lamps('off'); W.tidy(); this.fx.clear();
  }
  _hush() { if (!this.snd) return; this.snd.horn(false); this.snd.stop(); const a = this.X.audio; if (this._pop) { a.onPop = this._pop; this._pop = null; } a.stop(); }
  async swap() { if (this.state !== 'drive') return; this.state = 'load'; await this.ui.showSplash('Swapping cars'); await wait(300); this._hush(); this._return(); this.X.giveBack(); this.ui.openPause(false); await wait(500); this.choose(); this.ui.hideSplash(); }
  async leave(make) {
    if (this.state === 'load' || this.state === 'off') return; const was = this.state; this.state = 'load';
    if (was === 'drive') { await this.ui.showSplash('Back to the garage'); await wait(320); this._hush(); this._return(); this.X.giveBack(); this.ui.openPause(false); this.ui.show(''); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    this.ui.show(''); this.state = 'off'; this.X.closed(!!make); if (was === 'drive') { await wait(700); this.ui.hideSplash(); }
  }

  // ------------------------------------------------------------------ getting about
  place(p, y = 0.12) { const W = this.W, r = this.ride; W.inLoop = null; if (W.shot) W.shot.st = 0; r.held = false; r.place(p.x, y, p.z, p.yaw || 0); this.safe = { x: p.x, y, z: p.z, yaw: p.yaw || 0 }; this.cut = true; this.air = null; this.dr = null; }
  goto(p) { this.ui.blink(); this.X.sfx.whoosh(); this.endRace(); this.endLap(); setTimeout(() => { if (this.ride) this.place(p); }, 230); }
  unstick() { const r = this.ride; if (this.state !== 'drive' || r.held) return; if (r.pos.y < SEA || r.Y.y > 0.8 && r.speed < 1) { this.ui.blink(); setTimeout(() => this.ride && this.place(this.safe, this.safe.y + 0.3), 230); } else r.recover(); }
  pause(v) { if (this.state !== 'drive' || v === this.paused) return; this.paused = v; const b = this.best, D = b.drag && Object.values(b.drag).length ? Math.min(...Object.values(b.drag)) : 0; this.ui.openPause(v, [['Best lap', b.lap ? time(b.lap) : '–'], ['Drag strip', D ? D.toFixed(2) + ' s' : '–'], ['Biggest air', b.air ? b.air.toFixed(1) + ' s' : '–'], ['Best drift', b.drift ? b.drift.toLocaleString('en-GB') : '–'], ['Cannon', b.shot ? b.shot + ' m off' : '–'], ['Stars', `${this.save.stars.length}/${this.W.stars.length}`]], this.moon); this.last = 0; if (v) { this.snd.horn(false); this.snd.out.gain.setTargetAtTime(0, this.snd.ctx.currentTime, 0.05); this.X.audio.place(0, 0); } else { this.snd.out?.gain.setTargetAtTime(1, this.snd.ctx.currentTime, 0.05); this.X.audio.place(0, 0.62); } }
  resize() {
    if (this.state === 'off' || !this.cam) return; const w = innerWidth, h = innerHeight, r = this.X.renderer; r.setPixelRatio(Math.min(devicePixelRatio || 1, 1.6) * (this.pace ? this.pace.scale : 1)); r.setSize(w, h, false); this.cam.aspect = w / h; this.tall = w < h; this.cam.updateProjectionMatrix(); this.ui.remeasure();
    // in portrait the thumbs cover the bottom third, so the car sits a little higher
    if (this.tall) this.cam.setViewOffset(w, h * 1.14, 0, h * 0.14, w, h); else this.cam.clearViewOffset();
  }

  // ------------------------------------------------------------------ every frame
  frame(raw) {
    if (this.state !== 'drive') return; if (this.paused || this.mapped) { this.snd.horn(false); return; }
    let dt = Math.min(raw, 0.05); if (Math.abs(dt - DT) < 0.0022) dt = DT; if (this.last) { const was = this.pace.scale; this.pace.frame(raw * 1000); if (was !== this.pace.scale) this.resize(); } this.last = 1;
    this.slow = damp(this.slow, this.slowT > 0 ? 0.28 : 1, this.slowT > 0 ? 20 : 5, dt); this.slowT = Math.max(0, (this.slowT || 0) - dt); this.acc += dt; let n = 0; while (this.acc >= DT - 1e-4 && n++ < 3 && this.state === 'drive') { this.acc -= DT; this._step(DT * this.slow); } if (n > 3) this.acc = 0;
    const g = dt * this.slow; this.now = (this.now || 0) + g; this._modes(g); this._pose(clamp(this.acc / DT, 0, 1), g); this._cam(dt); this._effects(g); this.fx.tick(g); this.sky.tick(g); this.W.sync(this.now);
    const a = this.X.audio, r = this.ride; if (a.running && !a.cranking) { a.target = a.V.idle + (a.V.max - a.V.idle) * Math.min(1, r.rpm); if (r.shifted === 1) { if (a.turbo) a.flutter(); if (a.pops) a.bang(true); this.snd.shift(); } r.shifted = 0; } this.snd.heat = damp(this.snd.heat || 0, clamp(r.speed / 50, 0, 1), 0.7, dt); this.snd.drive(r, dt);
    this.ui.tick(r, { score: this.score, stars: this.save.stars.length, of: this.W.stars.length, endless: r.endless }); if ((this.mt = (this.mt || 0) + 1) % 3 === 0) this.ui.drawMini(r, this.cy || 0, this.W.stars, this.ghost.visible ? this.ghost.position : null);
    const R = this.X.renderer; R.shadowMap.needsUpdate = true; R.render(this.scene, this.cam);
  }
  _step(dt) {
    const { W, ride: r } = this, I = this.ui.input(); W.w.timestep = dt;
    // on the start line the car waits for the lights
    if (r.held) { r.prevPos.copy(r.pos); r.prevQuat.copy(r.quat); r.read(); } else r.step(I, dt);
    const held = r.held; W.step(dt, r); if (!held && W.v0) this._knocks(dt); this._tricks(dt);
    if (r.recovered) { r.recovered = false; }
    // somewhere to come back to
    if (r.ground === 4 && r.Y.y > 0.95 && r.pos.y < 0.2 && Math.abs(r.pos.x) < HALF - 14 && Math.abs(r.pos.z) < HALF - 14 && (this.st = (this.st || 0) + dt) > 0.6) { this.st = 0; this.safe = { x: r.pos.x, y: 0.12, z: r.pos.z, yaw: Math.atan2(r.Z.x, r.Z.z) }; }
    if (!this.sunk && (r.pos.y < SEA - 0.5 || r.pos.y < SEA + 0.2 && r.speed > 3)) { this.sunk = 0.95; this.fx.splash(r.pos); this.snd.splash(); this.ui.pop('SPLASH!', '', 'cool'); this.endRace(); this.endLap(); }
    if (this.sunk) { r.body.setLinearDamping(3); if ((this.sunk -= dt) < 0.45 && !this.dry) { this.dry = true; this.ui.blink(); } if (this.sunk <= 0.12) { this.sunk = 0; this.dry = false; r.body.setLinearDamping(0.02); this.place(this.safe, 0.5); } }
  }
  // what hit the car, where, and how hard
  _knocks(dt) {
    const { W, ride: r, R } = this, a = W.v0, b = W.v1, d = V(b.x - a.x, b.y - a.y - W.w.gravity.y * dt, b.z - a.z), dv = d.length(); if (dv < 1.6) return;
    const p = V(), q = V(); let n = 0; for (const c of r.cols) W.w.contactPairsWith(c, (o) => W.w.contactPair(c, o, (m) => { for (let i = 0; i < m.numSolverContacts(); i++) { const s = m.solverContactPoint(i); if (s) { p.add(s); n++; } } }));
    const inv = r.quat.clone().invert(); d.normalize(); if (n) p.divideScalar(n); else p.copy(r.pos).add(V(0, 0.6, 0)).addScaledVector(d, -1.6); q.copy(p).sub(r.pos).applyQuaternion(inv); const ld = d.clone().applyQuaternion(inv);
    if (dv > 2.2) { this.fx.sparks(p, Math.min(26, 3 + dv * 1.6), r.vel); this.snd.crash(dv); this.shake = Math.min(1.2, this.shake + dv * 0.045); }
    const out = this.dmg.hit(dv, q, ld); if (out.length) { this.fx.chips(p, 10, r.vel, [0xd9dce1, 0x2b2d33, 0xff842b], 0.1); if (out.some((k) => k !== 'loose')) this.snd.knock('metal', 1); }
    if (dv > 15 && (this.now || 0) - (this.bigT || -9) > 5) { this.bigT = this.now; this.slowT = 0.75; this.ui.pop(['CRUNCH!', 'KA-POW!', 'WALLOP!', 'OUCH!'][Math.floor(Math.random() * 4)], '', 'hot'); this.add(500); }
  }
  add(n) { this.score = (this.score || 0) + Math.round(n); }
  // a trick: chained tricks within a few seconds multiply
  trick(name, pts, cls) { const c = this.chain; if (c && this.now - c.t < 4) { c.n = Math.min(9, c.n + 1); c.t = this.now; } else this.chain = { n: 1, t: this.now }; const k = this.chain.n, p = Math.round(pts * k / 10) * 10; this.add(p); this.ui.pop(name, `+${p.toLocaleString('en-GB')}${k > 1 ? `  ×${k}` : ''}`, cls); }
  record(k, v, low) { const b = this.best; if (b[k] === undefined || (low ? v < b[k] : v > b[k])) { const had = b[k] !== undefined; b[k] = v; this.saveStars(); return had; } return false; }
  _tricks(dt) {
    const r = this.ride, A = this.air;
    if (!r.held && r.ground === 0 && !this.sunk) { const a = A || (this.air = { x: 0, y: 0, z: 0, t: 0, h: r.pos.y }); a.x += r.ang.dot(r.X) * dt; a.y += r.ang.dot(r.Y) * dt; a.z += r.ang.dot(r.Z) * dt; a.t += dt; a.g = 0; }
    else if (A) {
      A.g += dt; if (r.held || A.g > 0.12) {
        this.air = null; if (!r.held && A.t > 0.45 && r.Y.y > 0.5) {
          const turns = (v) => Math.floor((Math.abs(v) + 1.1) / TAU), f = turns(A.x), b = turns(A.z), s = Math.floor((Math.abs(A.y) + 0.7) / Math.PI), N = ['', '', 'DOUBLE ', 'TRIPLE ', 'QUAD '], nm = [];
          if (f) nm.push(`${N[Math.min(4, f)]}${A.x < 0 ? 'FRONT' : 'BACK'} FLIP`); if (b) nm.push(`${N[Math.min(4, b)]}BARREL ROLL`); if (s) nm.push(`${s * 180} SPIN`);
          const pts = f * 900 + b * 1000 + s * 350 + A.t * 220; if (nm.length) { this.trick(nm.join(' + '), pts, 'hot'); this.snd.star(); } else if (A.t > 1.1) this.trick('BIG AIR', pts, 'cool'); if (A.t > 1) this.record('air', A.t);
        } else if (!r.held && A.t > 0.8 && r.Y.y < 0.2) this.ui.pop('WIPEOUT!', '', 'hot');
      }
    }
    // drifts
    if (r.drifting) { const D = this.dr || (this.dr = { p: 0, off: 0 }); D.off = 0; D.p += r.speed * Math.abs(r.beta) * dt * 14; } else if (this.dr && (this.dr.off += dt) > 0.45) { const p = Math.round(this.dr.p / 10) * 10; this.dr = null; if (p > 200) { this.trick(p > 2500 ? 'EPIC DRIFT' : p > 1000 ? 'GREAT DRIFT' : 'DRIFT', p); this.record('drift', p); } }
  }
  _event(n, d) {
    const { fx, ui, snd } = this, r = this.ride; if (!snd || this.state !== 'drive') return;
    if (n === 'knock') { const l = Math.hypot(d.p.x - r.pos.x, d.p.z - r.pos.z); snd.knock(d.snd, d.k * clamp(1.15 - l / 70, 0, 1)); if (d.k > 0.35 && l < 30) this.add(10); }
    else if (n === 'boom') { fx.boom(d); const l = r.pos.distanceTo(d); snd.boom(); this.shake = Math.min(1.6, this.shake + clamp(1.4 - l / 40, 0, 1.2)); if (l < 9) this.dmg.hit(13 - l, d.clone().sub(r.pos).applyQuaternion(r.quat.clone().invert()), r.pos.clone().sub(d).normalize().applyQuaternion(r.quat.clone().invert())); this.add(100); }
    else if (n === 'pad') { snd.pad(); this.shake += 0.15; } else if (n === 'bounce') { snd.bounce(); fx.chips(V(d.x, 1, d.z), 10, V(), [0xffffff, 0xff6fa8, 0x23b5a5], 0.14, 9); }
    else if (n === 'hoop') { this.trick('THROUGH THE HOOP', 600, 'gold'); fx.confetti(d.p, 40); snd.win(); } else if (n === 'loop') this.trick('LOOP THE LOOP', 1000, 'gold');
    else if (n === 'glass') { fx.chips(V(d.x, 2, d.z), 46, V(r.vel.x, 0, r.vel.z), [0xd8f6ff, 0xa9e4f5, 0xffffff], 0.2, 7); snd.glass(); this.W.drawPanes(); this.add(100); } else if (n === 'pane') this.W.drawPanes();
    else if (n === 'repair') { if (this.dmg.hurt) { this.dmg.repair(); snd.fix(); ui.pop('GOOD AS NEW', '', 'cool'); } fx.confetti(V(d.x, 3, d.z), 24, 3); r.boost = 1; }
    else if (n === 'star') { if (!this.save.stars.includes(d)) this.save.stars.push(d); this.saveStars(); snd.star(); const s = this.W.stars[d]; fx.chips(V(s.x, s.y, s.z), 16, V(), [0xffd23a, 0xfff2b0], 0.16, 8); const c = this.save.stars.length, t = this.W.stars.length; if (c >= t) { r.endless = true; ui.shout('ALL STARS!', 'gold'); ui.pop('ENDLESS BOOST', '', 'gold'); snd.win(true); fx.confetti(r.pos, 120, 10); } else ui.pop('STAR!', `${c}/${t}`, 'gold'); }
    else if (n === 'goal') { ui.shout('GOAL!', 'gold'); snd.win(true); fx.confetti(V(d.x, 2, d.z), 110, 8); this.add(1500); }
    else if (n === 'pins') { if (d === 10) { ui.shout('STRIKE!', 'gold'); snd.win(true); fx.confetti(V(-45, 2, 255), 110, 7); this.add(2000); } else { ui.pop(`${d} PIN${d > 1 ? 'S' : ''}`, `+${d * 100}`, 'cool'); this.add(d * 100); } }
    else if (n === 'load') { snd.fuse(); } else if (n === 'fire') { snd.fire(); fx.boom(d); this.shake = 1.4; this.cut = false; }
    else if (n === 'target') { const m = Math.round(d); if (m < 60) { this.trick(m < 3 ? 'BULLSEYE' : m < 17 ? 'ON TARGET' : 'LANDED', m < 3 ? 3000 : m < 17 ? 1200 : 300, m < 17 ? 'gold' : ''); this.record('shot', m, true); if (m < 17) { snd.win(m < 3); fx.confetti(r.pos, 60, 5); } } }
    else if (n === 'lift' && d) snd.pad();
  }

  // ------------------------------------------------------------------ the drag strip and the circuit
  _modes(dt) {
    const r = this.ride, P = r.pos, W = this.W, ui = this.ui; let panel = null;
    // ---- drag: stop in the box and the lights begin
    const Q = this.race, D = DRAG;
    if (!Q) {
      const inBox = Math.abs(P.x - D.x) < 3.2 && P.z > D.z0 && P.z < D.z0 + 9 && r.speed < 1.2 && r.F.z < -0.9 && r.ground === 4; this.stage = inBox ? this.stage + dt : 0;
      if (this.stage > 0.45) { this.stage = 0; const lv = Math.min(4, this.save.drag), R = RIVALS[lv]; this.race = { t: -3.1, lv, name: R[0], z: 0, v: 0, y: 0, m: this.rivals[lv], T: this._et() * R[1], beep: 0 }; this.race.m.visible = true; this.race.m.position.set(D.rx, 0, D.z0 + 3); this.race.k = 0; ui.pop('VS ' + R[0].toUpperCase(), '', 'hot'); W.lamps('red'); }
    } else {
      const was = Q.t; Q.t += dt; for (const [i, at] of [[1, -1.5], [2, -1], [3, -0.5]]) if (was < at && Q.t >= at) { W.lamps(i); this.snd.beep(); } if (was < 0 && Q.t >= 0) { W.lamps('go'); this.snd.beep(true); ui.shout('GO!', 'go'); }
      if (Q.t < 0 && P.z < D.z0 - 0.2 && !Q.foul) { Q.foul = true; ui.shout('TOO SOON!', 'bad'); this.snd.sad(); }
      // the rival's run: quick away, then stretching out, over the line at its time
      if (Q.t > 0) { const L = D.z0 + 3 - D.z1, u = Math.min(1.12, Math.max(0, Q.t - 0.12) / Q.T); Q.m.position.z = D.z0 + 3 - L * (u < 1 ? u ** 1.62 : 1 + (u - 1) * 1.5); Q.m.rotation.x = 0; if (Math.random() < 0.6 && u < 0.25) this.fx.smoke(V(D.rx + (Math.random() - 0.5) * 1.6, 0.2, Q.m.position.z + 1.6), V(), 0.7); }
      const go = P.z < D.z0; if (go && !Q.go) { Q.go = true; Q.re = Math.max(0, Q.t); }
      if (P.z < D.z1 && !Q.done && Q.go) { Q.done = true; const et = Q.t, mph = Math.round(r.speed * 2.237), win = !Q.foul && et < Q.T + 0.12; Q.end = 4; Q.res = [win ? 'YOU WIN!' : Q.foul ? 'FALSE START' : `${Q.name} wins`, `${et.toFixed(2)} s  ·  ${mph} mph`]; ui.shout(win ? 'YOU WIN!' : 'SO CLOSE!', win ? 'gold' : 'bad');
        if (win) { this.snd.win(true); this.fx.confetti(P, 90, 8); this.add(2000); if (this.save.drag <= Q.lv) { this.save.drag = Math.min(5, Q.lv + 1); if (Q.lv === 4) ui.pop('STRIP CHAMPION', '', 'gold'); } } else this.snd.sad(); if (!Q.foul) { const b = this.best.drag || (this.best.drag = {}), c = this.car.id; if (!b[c] || et < b[c]) b[c] = +et.toFixed(2); } this.saveStars(); }
      if (Q.done) { Q.end -= dt; panel = [el('b', {}, Q.res[0]), Q.res[1]]; if (Q.end < 0) this.endRace(); } else panel = [el('b', {}, Math.max(0, Q.t).toFixed(2)), Q.name]; if (Q.t > 40 || Math.abs(P.x - D.x) > 22 || P.z > D.z0 + 22) { this.endRace(); panel = null; }
    }
    // ---- laps: over the line and away; the ghost is the best one so far
    if (!Q) {
      const T = W.track, n = T.length, s = T[W.startIdx].p, L = this.lap, over = this.pz !== undefined && this.pz > s.z && P.z <= s.z && Math.abs(P.x - s.x) < 9 && r.vel.z < -2;
      if (L) {
        L.t += dt; let b = L.i, bd = 1e9; for (let k = -3; k < 12; k++) { const j = (L.i + k + n) % n, d = Math.hypot(T[j].p.x - P.x, T[j].p.z - P.z); if (d < bd) { bd = d; b = j; } } L.prog += ((b - L.i + n + n / 2) % n) - n / 2; L.i = b; L.off = bd > 24 ? L.off + dt : 0; if ((L.rt -= dt) <= 0) { L.rt += 0.1; L.rec.push(+P.x.toFixed(1), +P.y.toFixed(1), +P.z.toFixed(1), +Math.atan2(r.Z.x, r.Z.z).toFixed(2)); }
        if (over && L.prog > n * 0.9) { const t = +L.t.toFixed(2), had = this.best.lap; if (this.record('lap', t, true) || !had) { this.save.ghost = L.rec; this.saveStars(); ui.shout(had ? 'BEST LAP!' : 'NICE LAP!', 'gold'); this.snd.win(true); this.fx.confetti(P, 70, 7); } else ui.pop('LAP ' + time(t), `+${(t - had).toFixed(2)}`, 'cool'); this.add(1500); this.startLap(); } else if (L.off > 3 || L.t > 240) this.endLap();
        if (this.lap) { panel = [el('b', {}, time(this.lap.t)), this.best.lap ? 'Best ' + time(this.best.lap) : 'Lap']; const G = this.save.ghost, i = this.lap.t * 10, k = Math.floor(i), f = i - k; if (G && (k + 1) * 4 + 3 < G.length) { const g = this.ghost, a = k * 4, dy = Math.atan2(Math.sin(G[a + 7] - G[a + 3]), Math.cos(G[a + 7] - G[a + 3])); g.visible = true; g.position.set(G[a] + (G[a + 4] - G[a]) * f, G[a + 1] + (G[a + 5] - G[a + 1]) * f, G[a + 2] + (G[a + 6] - G[a + 2]) * f); g.rotation.y = G[a + 3] + dy * f; } else this.ghost.visible = false; }
      } else if (over) { this.startLap(); ui.pop('LAP STARTED', '', 'cool'); }
      this.pz = P.z;
    }
    const key = panel ? panel.map((x) => x.textContent ?? x).join('|') : ''; if (key !== this.pkey) { this.pkey = key; ui.setPanel(panel); }
  }
  startLap() { this.lap = { t: 0, i: this.W.startIdx, prog: 0, off: 0, rt: 0, rec: [] }; }
  endLap() { this.lap = null; this.ghost.visible = false; }
  endRace() { if (!this.race) return; this.race.m.visible = false; this.race = null; this.W.lamps('off'); }
  // this car's own quarter mile, flat out without boost: rivals are set against it, so every car gets a race
  _et() { const T = this.tune; let v = 0, x = 0, t = 0; while (x < 405 && t < 30) { v += T.acc * Math.max(0, 1 - Math.pow(v / T.top, 2.6)) * 0.93 * 0.02; x += v * 0.02; t += 0.02; } return t; }

  // ------------------------------------------------------------------ drawing
  _pose(k, dt) {
    const { car, ride: r } = this, root = car.root, p = this.vp || (this.vp = V()); p.lerpVectors(r.prevPos, r.pos, k); root.position.copy(p); root.quaternion.slerpQuaternions(r.prevQuat, r.quat, k);
    for (const w of r.w) { const m = car.wheelMounts[w.k]; m.mount.position.y = damp(m.mount.position.y, this.keep.y[w.k] - clamp(w.drop, -r.T.travel, 0.2), 30, dt || 1); if (w.front) m.mount.rotation.y = -r.steer; m.spin.rotation.x = -w.spin; }
    if (this.floor && this.floorOn) this.floor.visible = r.ground > 2; car.update(dt || 0.001);
    const v = r.vel, a = this.va || (this.va = V()), o = this.vo || (this.vo = V().copy(v)); if (dt > 0) { const n = V((v.x - o.x) / dt, (v.y - o.y) / dt, (v.z - o.z) / dt).clampLength(0, 60).applyQuaternion(r.quat.clone().invert()); a.lerp(n, 0.3); o.copy(v); } this.dmg.update(dt, a);
  }
  _effects(dt) {
    const r = this.ride, fx = this.fx, p = V(), v = r.vel; this.em = (this.em || 0) + dt; const emit = this.em > 0.028; if (emit) this.em = 0;
    r.w.forEach((w, i) => { const tar = w.hit ? 1 - this.W.surface(w.p.x, w.p.z, w.col) : 1, ice = tar < -0.5; fx.mark(i, w, r.X, ice ? (r.speed > 3 ? 0.35 : 0) : tar > 0.5 ? (w.slip > 0.25 ? w.slip : 0) : r.speed > 2 ? 0.55 : 0, ice ? 0xffffff : tar > 0.5 ? 0x101114 : tar > 0.1 && tar < 0.5 ? 0xa98d5a : 0x5c4a2c);
      if (!emit || !w.hit) return; if (!ice && tar > 0.5 && w.slip > 0.42 && r.speed + Math.abs(w.vel) > 6) fx.smoke(w.p, v, 0.55 + w.slip * 0.6); else if (tar <= 0.5 && r.speed > 6 && Math.random() < 0.3 + (w.slip > 0.3 ? 0.4 : 0)) fx.smoke(w.p, v, 0.75, ice ? 0xffffff : this.W.kindAt(w.p.x, w.p.z) === 0 ? 0xb9c48a : 0xc99a62); });
    const F = this.X.flames(), now = performance.now(), on = r.boosting || now < (this.flash || 0); for (const f of F) { f.visible = on; if (on) { const q = f.userData.r * (r.boosting ? 1.9 : 1.4) * (0.9 + Math.random() * 0.3); f.scale.set(q, q, (r.boosting ? 1.15 : 0.4) * (0.75 + Math.random() * 0.5)); } }
    if (r.boosting && emit) { const list = F.length ? F.map((f) => f.getWorldPosition(V())) : [V(0, 0.4, 2).applyQuaternion(r.quat).add(r.pos)]; for (const q of list) fx.add('glow', q, V(v.x * 0.55 - r.F.x * 5, v.y * 0.5, v.z * 0.55 - r.F.z * 5), { color: Math.random() < 0.5 ? 0x5ab8ff : 0xff9a3a, a: 0.9, size: 0.26, grow: 1.2, life: 0.22, drag: 0 }); }
    // sparks off the tarmac while it slides along on its roof or doors
    if (emit && r.ground < 2 && r.Y.y < 0.5 && r.pos.y < 1.6 && r.pos.y > -0.5 && r.speed > 4) fx.sparks(p.copy(r.pos), 2, v);
    if (emit && this.dmg.total > 0.45 && Math.random() < this.dmg.total * 0.6) { p.set(0, 0.95, r.zf).applyQuaternion(r.quat).add(r.pos); fx.smoke(p, v, 0.7, this.dmg.total > 0.8 ? 0x3a3a3c : 0xb5b7bb); }
    if (r.landed > 0.5) for (const w of r.w) if (w.hit) for (let i = 0; i < 3; i++) fx.smoke(w.p, V(), 0.8, r.surface < 0.5 ? 0xc99a62 : 0xe8e8e8);
  }
  _cam(dt, cut) {
    const r = this.ride, c = this.cam, p = this.vp || r.pos, W = this.W, d = this.cd || (this.cd = V(0, 0, -1)); cut = cut || this.cut; this.cut = false;
    const want = V().copy(r.F); if (r.held && !W.inLoop) want.copy(CANNON.dir); else if (r.air > 0.12 || r.Y.y < 0.4) want.set(r.vel.x, 0, r.vel.z).normalize(); else if (r.speed > 6 && r.fwd > 0) want.multiplyScalar(0.62).addScaledVector(V(r.vel.x, 0, r.vel.z).normalize(), 0.38);
    want.y = 0; if (want.lengthSq() < 0.05) want.copy(d); want.normalize(); const rate = r.air > 0.12 ? 2.2 : 3.4 + Math.min(4, r.speed * 0.12), a0 = Math.atan2(-d.x, -d.z), a1 = Math.atan2(-want.x, -want.z), da = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)), a = cut ? a1 : a0 + da * (1 - Math.exp(-rate * dt)); d.set(-Math.sin(a), 0, -Math.cos(a)); this.cy = -a;
    const len = this.car.length || 4, far = this.camMode === 1, fast = clamp(r.speed / 70, 0, 1), kick = this.kick = cut ? 0 : damp(this.kick || 0, r.boosting ? 1 : 0, 4, dt); let fov = (this.tall ? 74 : 55) + fast * 13 + kick * 8; const pos = V(), at = V(), up = this.up || (this.up = V(0, 1, 0));
    if (W.inLoop) { up.lerp(r.Y, cut ? 1 : 1 - Math.exp(-9 * dt)).normalize(); pos.copy(p).addScaledVector(r.F, -4.9).addScaledVector(r.Y, 3.3); at.copy(p).addScaledVector(r.Y, 0.9).addScaledVector(r.F, 1.6); fov += 8; }
    else { up.lerp(UP, cut ? 1 : 1 - Math.exp(-7 * dt)).normalize(); if (this.camMode === 2 && !r.held) { pos.copy(p).addScaledVector(r.F, len * 0.5 + 0.15).addScaledVector(r.Y, 0.8); at.copy(pos).addScaledVector(r.F, 10); up.copy(r.Y); fov += 8; } else {
      const D = (far ? 10.5 : 6.1) + (len - 4) * 0.8 + (this.tall ? 0.7 : 0) + fast * 1.6 + kick * 0.7 + Math.min(4, r.air * 1.6), H = (far ? 4.6 : 2.25) + Math.min(1.5, r.air * 0.5); pos.copy(p).addScaledVector(d, -D); pos.y += H; at.copy(p).addScaledVector(d, 2.6); at.y += 1.05;
      // never through a wall, or under the ground
      const o = V(p.x, p.y + 1.3, p.z), dir = pos.clone().sub(o), l = dir.length(); dir.divideScalar(l); this.ray ||= new this.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }); this.ray.origin = o; this.ray.dir = dir; const h = W.w.castRay(this.ray, l + 0.4, true, this.R.QueryFilterFlags.ONLY_FIXED); if (h) { const q = h.timeOfImpact ?? h.toi; if (q > 0.4) pos.copy(o).addScaledVector(dir, Math.max(1.6, q - 0.4)); } pos.y = Math.max(pos.y, p.y > -1 ? 0.5 : SEA + 0.8, SEA + 0.8); } }
    const hard = cut || this.camMode === 2; if (hard) { c.position.copy(pos); this.at = (this.at || V()).copy(at); } else { const k = W.inLoop ? 30 : 16; c.position.x = damp(c.position.x, pos.x, k + r.speed * 0.25, dt); c.position.z = damp(c.position.z, pos.z, k + r.speed * 0.25, dt); c.position.y = damp(c.position.y, pos.y, W.inLoop ? 38 : 7.5, dt); this.at.lerp(at, 1 - Math.exp(-(k + 8 + r.speed * 0.3) * dt)); }
    c.up.copy(up); c.lookAt(this.at); this.shake = Math.max(0, (this.shake || 0) - dt * 2.4); const s = this.shake * this.shake * 0.16 + fast * fast * 0.006; if (s > 0.001) { c.rotateX((Math.random() - 0.5) * s); c.rotateY((Math.random() - 0.5) * s); c.rotateZ((Math.random() - 0.5) * s); }
    c.fov = cut ? fov : damp(c.fov, fov, 5, dt); c.updateProjectionMatrix(); this.sky.group.position.set(c.position.x, 0, c.position.z);
    // the sun's shadow map travels with the car, in whole texels so it doesn't shimmer
    const g = 84 / 2048 * 8, sx = Math.round((p.x + d.x * 20) / g) * g, sz = Math.round((p.z + d.z * 20) / g) * g; this.sun.target.position.set(sx, 0, sz); this.sun.position.set(sx + 45, 78, sz + 35);
  }
}
