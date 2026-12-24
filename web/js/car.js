// Loads the CharCars GLB and exposes slot switching, hinges, wheels and paint.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from '../vendor/three/addons/libs/meshopt_decoder.module.js';
import { makeMaterials, applyFinish, setRimFinish, plateTexture, PANEL_KEYS } from './materials.js';
import { Tops } from './tops.js';

export const SLOTS = [
  ['fbumper', 'Front bumper'], ['splitter', 'Splitter'], ['grille', 'Grille'], ['headlight', 'Headlights'], ['bonnet', 'Bonnet'],
  ['arches', 'Wings & arches'], ['skirts', 'Side skirts'], ['rbumper', 'Rear bumper'], ['diffuser', 'Diffuser'], ['taillight', 'Taillights'], ['exhaust', 'Exhaust tips'],
  ['spoiler', 'Spoiler'], ['roof', 'Roof'], ['alloy', 'Alloys'],
];

// Hinge nodes in the GLB; opening angles come from the car's spec in cars.js (same signs as the
// angles blender/build_car.py checks fitment at; Blender Z -> three Y)
const HINGE_NODES = {
  door_l: ['Hinge_Door_L', 'y'], door_r: ['Hinge_Door_R', 'y'], rdoor_l: ['Hinge_RDoor_L', 'y'], rdoor_r: ['Hinge_RDoor_R', 'y'],
  bonnet: ['Hinge_Bonnet', 'x'], boot: ['Hinge_Boot', 'x'],
};

// Which pivot a decal on each panel rides with
export const PANEL_FRAME = { door_l: 'door_l', door_r: 'door_r', rdoor_l: 'rdoor_l', rdoor_r: 'rdoor_r', bonnet: 'bonnet', boot: 'boot', spoiler: 'boot', mirrors: null };

export class Car {
  constructor(spec) {
    this.spec = spec;
    this.id = spec.id;
    this.root = null;
    this.M = makeMaterials();
    this.slots = {};     // slot -> {code: Object3D}
    this.labels = {};    // slot -> [{code,label}]
    this.sel = {};
    this.hinge = {};     // key -> {obj, axis, angle, t, target}
    this.wheelMounts = {};
    this.trackOffset = 0;
    this.flames = {};    // exhaust code -> [{obj, radius}]
    this.popups = {};    // headlight code -> [{obj, base, open}] (pop-up pods)
    this.pop = { t: 0, target: 0, wink: false, manual: null };   // manual: Photo Mode's own position (0..1)
    this.lightsOn = false;
    this.stance = { pitch: 0, lift: 0, frac: 0, camber: 0, size: 18, drop: 0 };
    this.hidden = new Set();   // slots a body kit stands in for
    this.kit = null;           // body kit fitted (code), or null for the stock panels
    this.topDown = false;      // convertible tops: fitted down rather than up
    this.tops = null;
    this.onChange = () => {};
  }

  async load(url, onProgress) {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    // a URL, or the GLB's bytes already fetched (the launch preloads every car)
    const gltf = url instanceof ArrayBuffer ? await loader.parseAsync(url, '') : await new Promise((res, rej) => loader.load(url, res, (e) => {
      if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total);
    }, rej));
    const root = gltf.scene.getObjectByName('CharCar') || gltf.scene;
    this.root = root;
    root.userData.isCar = true;   // puddles find the car by this
    this._setupMaterials(root);
    this._setupSlots(root);
    this._setupWheels(root);
    for (const [k, [node, ax]] of Object.entries(HINGE_NODES)) {
      const obj = root.getObjectByName(node);
      if (!obj) continue;
      const axis = k.includes('door') ? this.spec.doorAxis || ax : k === 'boot' ? this.spec.bootAxis || ax : ax;
      const angle = THREE.MathUtils.degToRad(this.spec.open[k] ?? 0);
      this.hinge[k] = { obj, axis, angle, t: 0, target: 0, base: obj.rotation[axis] };
    }
    this.hasRearDoors = !!this.hinge.rdoor_l;
    this.plateF = root.getObjectByName('Plate_F');
    this.plateFOffset = this.plateF.position.clone();
    this._setupPlates();
    // body kits: one piece per hinge (slots kit, kitdoor_l, ... kitboot); the fixed parts they stand
    // in for are found now, while every name is still unique (the body group added below is 'Body')
    this.kitHide = {};
    for (const o of Object.values(this.slots.kit || {})) for (const n of (o.userData.hide || '').split(',').filter(Boolean)) {
      const f = root.getObjectByName(n);
      if (f) this.kitHide[n] = f;
    }
    this.plateR = root.getObjectByName('Plate_R');
    this.plateRHome = this.plateR && { parent: this.plateR.parent, pos: this.plateR.position.clone() };
    // every slot starts on its first design (a build then picks its own); no kit fitted
    for (const [slot, list] of Object.entries(this.labels)) if (list.length && slot !== 'alloy' && !slot.startsWith('kit')) this.select(slot, list[0].code);
    this.setKit(null);
    // the body rides on its springs: everything but the wheels goes in a group that can roll and
    // pitch (engine torque, braking), while the wheels stay planted on the ground
    this.body = new THREE.Group(); this.body.name = 'Body';
    // (and live axles, which stay down with their wheels; the springs between stretch as the body lifts)
    for (const c of [...root.children]) if (!/^(Wheel_|LiveAxles|Springs)/.test(c.name)) this.body.add(c);
    this.springs = root.getObjectByName('Springs') || null;
    root.add(this.body);
    root.traverse((o) => { if (o.isMesh) { o.frustumCulled = true; } });
    this.stanceInfo = root.userData.stance || null;
    this.tops = new Tops(this);
    if (this.sel.roof) this.select('roof', this.sel.roof);
    return this;
  }

  _setupMaterials(root) {
    const M = this.M;
    root.traverse((o) => {
      if (!o.isMesh) return;
      const n = o.material.name;
      let m = M[n];
      if (n === 'plate_front' || n === 'plate_rear') {
        m = M[n] || (M[n] = new THREE.MeshStandardMaterial({ name: n, roughness: 0.35, side: THREE.DoubleSide }));
        this._plateUV(o, n === 'plate_front');
      }
      if (!m) { m = o.material; console.warn('unmapped material', n); }
      o.material = m;
    });
  }

  // Plate quads get UVs from their world-space extents so the text reads correctly from outside
  _plateUV(mesh, front) {
    mesh.updateWorldMatrix(true, false);
    const g = mesh.geometry, pos = g.attributes.position, v = new THREE.Vector3();
    const P = [];
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld); P.push(v.clone());
      x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
    }
    const uv = new Float32Array(pos.count * 2);
    P.forEach((p, i) => {
      const u = (p.x - x0) / (x1 - x0);
      uv[i * 2] = front ? 1 - u : u;
      uv[i * 2 + 1] = (p.y - y0) / (y1 - y0);
    });
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }

  _setupSlots(root) {
    root.traverse((o) => {
      if (!o.name.startsWith('Slot_')) return;
      const slot = o.name.slice(5);
      this.slots[slot] = {}; this.labels[slot] = [];
      for (const c of o.children) {
        const [, code] = c.name.split('__');
        if (!code) continue;
        this.slots[slot][code] = c;
        this.labels[slot].push({ code, label: c.userData.label || code, data: c.userData });
      }
      this.labels[slot].sort((a, b) => a.code.localeCompare(b.code));
    });
    // pop-up headlight pods: hinge empties whose local X is the hinge axis, `open` = raised angle
    // (the ones that rise out of the bonnet hang on its hinge, in a slot of their own: popup)
    for (const [code, obj] of [...Object.entries(this.slots.headlight || {}), ...Object.entries(this.slots.popup || {})]) {
      const list = this.popups[code] || [];
      obj.traverse((c) => { if (c.name.startsWith('PopUp_')) {
        // lids and doors turn by `open`; a shutter draws back, then slides
        const u = c.userData, V = (a) => new THREE.Vector3(...a);
        list.push({ obj: c, base: c.quaternion.clone(), pos: c.position.clone(), open: u.open || 0, back: u.slide && V(u.back), slide: u.slide && V(u.slide) });
      } });
      if (list.length) this.popups[code] = list;
    }
    // flames
    for (const [code, obj] of Object.entries(this.slots.exhaust || {})) {
      const list = [];
      obj.traverse((c) => { if (c.name.startsWith('Flame__')) list.push({ obj: c, radius: c.userData.radius || 0.035 }); });
      this.flames[code] = list;
    }
    for (const [code, obj] of Object.entries(this.slots.kit || {})) {
      const list = [];
      obj.traverse((c) => { if (c.name.startsWith('Flame__')) list.push({ obj: c, radius: c.userData.radius || 0.035 }); });
      this.flames['kit:' + code] = list;
    }
  }

  _setupWheels(root) {
    const lib = root.getObjectByName('WheelLib');
    this.wheelLib = lib; lib.visible = false;
    this.labels.alloy = [];
    this.alloys = {};
    for (const c of lib.children) {
      if (c.name.startsWith('Alloy__')) {
        const code = c.name.split('__')[1];
        this.alloys[code] = c;
        this.labels.alloy.push({ code, label: c.userData.label || code, data: c.userData });
      }
    }
    this.labels.alloy.sort((a, b) => a.code.localeCompare(b.code));
    for (const n of ['FL', 'FR', 'RL', 'RR']) {
      const m = root.getObjectByName('Wheel_' + n);
      m.userData.baseX = m.position.x;
      const holder = new THREE.Group(); holder.name = 'WheelHolder_' + n;
      // spin: what turns when the car rolls (tyre, disc, alloy); the caliper stays put
      const spin = new THREE.Group(); spin.name = 'WheelSpin_' + n; holder.add(spin);
      // plus-sizing scales the rim and brakes about the axle (the nodes carry meshopt's own
      // quantisation scale and offset, so they go in groups that scale instead)
      const sizeSpin = new THREE.Group(), sizeFixed = new THREE.Group();
      spin.add(sizeSpin); holder.add(sizeFixed);
      const parts = {};
      for (const pn of ['Tyre', 'BrakeDisc', 'Caliper']) {
        const src = lib.getObjectByName(pn);
        const c = src.clone(); (pn === 'Caliper' ? sizeFixed : pn === 'Tyre' ? spin : sizeSpin).add(c);
        parts[pn] = c;
      }
      m.add(holder);
      if (n[1] === 'L') m.scale.x = -1;
      this.wheelMounts[n] = { mount: m, holder, spin, alloy: null, parts, sizeSpin, sizeFixed };
    }
    // the tyres on offer: Tyre, TyreRear (a car with wider rears), and Tyre__<alloy> / TyreRear__<alloy>
    // (an alloy that brings its own). matrix: geometry -> wheel space (metres)
    this.tyres = {};
    this.tyreR = root.userData.tyre_r || 0.3158;
    for (const c of lib.children) if (c.name.startsWith('Tyre')) {
      c.updateMatrix();
      const meshes = c.isMesh ? [c] : c.children.filter((m) => m.isMesh);     // a redline tyre has two materials
      this.tyres[c.name] = { node: c, matrix: c.matrix.clone(), geo: { 18: meshes.map((m) => m.geometry) } };
    }
  }

  _setupPlates() {
    this.plateText = { front: '', rear: '' };
  }

  setPlate(which, text) {
    if (this.plateText[which] === text) return;
    this.plateText[which] = text;
    const m = this.M[which === 'front' ? 'plate_front' : 'plate_rear'];
    if (!m) return;
    if (m.map) m.map.dispose();
    m.map = plateTexture(text, which === 'rear');
    m.color.set(0xffffff);
    m.needsUpdate = true;
  }

  select(slot, code) {
    if (slot === 'alloy') return this.setAlloy(code);
    const parts = this.slots[slot];
    if (!parts || !parts[code]) return;
    this.sel[slot] = code;
    // a fitted body kit stands in for this slot: remember the choice, show nothing
    const off = this.hidden.has(slot);
    for (const [c, obj] of Object.entries(parts)) obj.visible = !off && c === code;
    if (slot === 'headlight') for (const [c, obj] of Object.entries(this.slots.popup || {})) obj.visible = !off && c === code;
    if (off) return;
    if (slot === 'headlight') this._popTarget();
    if (slot === 'roof') {
      // a convertible top stands in for the greenhouse (Canopy, Glass_Canopy)
      const hide = (parts[code].userData.hide || '').split(',').filter(Boolean);
      for (const v of Object.values(parts)) for (const n of (v.userData.hide || '').split(',').filter(Boolean)) {
        const o = this.root.getObjectByName(n);
        if (o) o.visible = !hide.includes(n);
      }
      if (this.tops) this.tops.fit(code, this.topDown);
    }
    if (slot === 'fbumper') {
      const pm = parts[code].getObjectByName('PlateMount__' + code);
      if (pm) { pm.add(this.plateF); this.plateF.position.copy(this.plateFOffset); }
    }
    if (slot === 'exhaust' || slot === 'diffuser') this._fillOutlets();
    if (slot === 'arches') {
      this.trackOffset = parts[code].userData.track || 0;
      for (const w of Object.values(this.wheelMounts)) w.mount.position.x = w.mount.userData.baseX + Math.sign(w.mount.userData.baseX) * this.trackOffset;
    }
  }

  // A diffuser has three outlets (left, centre, right): close the ones the exhaust doesn't use
  _fillOutlets() {
    const ex = (this.slots.exhaust || {})[this.sel.exhaust], df = (this.slots.diffuser || {})[this.sel.diffuser];
    const lanes = (ex && ex.userData.lanes) || '';
    if (df) df.traverse((o) => { if (o.name.startsWith('Fill_')) o.visible = !lanes.includes(o.name[5]); });
  }

  // Fit a body kit (code) or go back to the stock panels (null). The kit's pieces replace the body
  // shell, doors, bonnet and boot, and every slot it lists; the player's choices in those slots are
  // kept, so taking the kit off brings them straight back.
  get kits() { return this.labels.kit || []; }
  setKit(code) {
    const main = code && this.slots.kit && this.slots.kit[code];
    if (!main) code = null;
    this.kit = code;
    for (const [slot, parts] of Object.entries(this.slots)) {
      if (slot.startsWith('kit')) for (const [c, o] of Object.entries(parts)) o.visible = c === code;
    }
    const hide = new Set(main ? main.userData.hide.split(',') : []);
    for (const [n, o] of Object.entries(this.kitHide)) o.visible = !hide.has(n);
    this.hidden = new Set(main ? main.userData.slots.split(',') : []);
    for (const slot of Object.keys(this.slots)) if (!slot.startsWith('kit') && this.sel[slot]) this.select(slot, this.sel[slot]);
    // plates ride on the kit's own mounts
    if (main) {
      const pm = main.getObjectByName('PlateMount__' + code);
      if (pm) { pm.add(this.plateF); this.plateF.position.copy(this.plateFOffset); }
      const pr = this.slots.kitboot && this.slots.kitboot[code] && this.slots.kitboot[code].getObjectByName('PlateMountR__' + code);
      if (pr && this.plateR) { pr.add(this.plateR); this.plateR.position.copy(this.plateRHome.pos); }
    } else if (this.plateR && this.plateRHome) {
      this.plateRHome.parent.add(this.plateR); this.plateR.position.copy(this.plateRHome.pos);
    }
    // the kit's arches set how far out the wheels sit
    const arch = this.slots.arches && this.slots.arches[this.sel.arches];
    this.trackOffset = main ? (main.userData.track || 0) : ((arch && arch.userData.track) || 0);
    for (const w of Object.values(this.wheelMounts)) w.mount.position.x = w.mount.userData.baseX + Math.sign(w.mount.userData.baseX) * this.trackOffset;
  }
  get exhaustKey() { return this.kit ? 'kit:' + this.kit : this.sel.exhaust; }

  setAlloy(code) {
    const src = this.alloys[code];
    if (!src) return;
    for (const w of Object.values(this.wheelMounts)) {
      if (w.alloy) w.sizeSpin.remove(w.alloy);
      w.alloy = src.clone(); w.sizeSpin.add(w.alloy);
    }
    this.sel.alloy = code;
    if (this.stance) this._fitTyres(this.stance.size);
  }
  _tyreKey(wheel) {
    const own = '__' + this.sel.alloy, T = this.tyres;
    return (wheel[0] === 'R' ? ['TyreRear' + own, 'Tyre' + own, 'TyreRear', 'Tyre'] : ['Tyre' + own, 'Tyre']).find((k) => T[k]);
  }
  _fitTyres(size) {
    for (const [n, w] of Object.entries(this.wheelMounts)) {
      const key = this._tyreKey(n);
      if (w.tyre !== key) {
        w.spin.remove(w.parts.Tyre);
        w.parts.Tyre = this.tyres[key].node.clone(); w.spin.add(w.parts.Tyre); w.tyre = key;
      }
      const t = w.parts.Tyre, geo = this._tyreFor(key, size);
      (t.isMesh ? [t] : t.children.filter((m) => m.isMesh)).forEach((m, i) => { m.geometry = geo[i]; });
    }
  }

  // ---------------------------------------------------------------- stance
  // Plus-sizing: the tyre keeps its outside diameter, the alloy (with the brakes behind it) grows
  // and the sidewall gets thinner. The tyre's inner radius is remapped so its bead meets the rim.
  _tyreFor(key, size) {
    const T = this.tyres[key];
    if (T.geo[size]) return T.geo[size];
    const M = T.matrix, Mi = M.clone().invert(), v = new THREE.Vector3();
    const R0 = this.tyreR, RIN = 0.2285, k = size / 18, s = (R0 - RIN * k) / (R0 - RIN);
    return (T.geo[size] = T.geo[18].map((g0) => {
      const g = g0.clone(), pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(M);
        const r = Math.hypot(v.y, v.z);
        if (r < 1e-6) continue;
        const r2 = R0 - (R0 - Math.min(r, R0)) * s;
        v.y *= r2 / r; v.z *= r2 / r;
        v.applyMatrix4(Mi); pos.setXYZ(i, v.x, v.y, v.z);
      }
      g.computeVertexNormals();
      return g;
    }));
  }
  // how far a wheel cambered by `rad` rises so its lowest point stays on the ground (as cc_stance.py)
  _camberLift(key, rad) {
    const T = this.tyres[key], pos = T.geo[18][0].attributes.position, v = new THREE.Vector3();
    let m0 = 1e9, m1 = 1e9;
    const sn = Math.sin(rad), cs = Math.cos(rad);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(T.matrix);
      const x = v.x, y = v.y;
      m0 = Math.min(m0, y); m1 = Math.min(m1, x * sn + y * cs);
    }
    return m0 - m1;
  }
  // the deepest drop every fitted part allows at a camber (degrees); Blender measured each part at a
  // few camber angles (cc_stance.py)
  dropLimit(camberDeg) {
    const info = this.stanceInfo;
    if (!info) return 0;
    const C = info.cambers;
    let lim = Infinity;
    const take = (d) => {
      if (!Array.isArray(d)) return;
      let v = d[d.length - 1];
      for (let i = 0; i < C.length - 1; i++) {
        if (camberDeg <= C[i + 1]) { const t = (camberDeg - C[i]) / (C[i + 1] - C[i]); v = d[i] + (d[i + 1] - d[i]) * Math.max(0, t); break; }
      }
      lim = Math.min(lim, v);
    };
    for (const [slot, code] of Object.entries(this.sel)) {
      if (slot === 'alloy' || this.hidden.has(slot)) continue;
      const o = this.slots[slot] && this.slots[slot][code];
      if (o) take(o.userData.drop);
    }
    if (this.kit) for (const [slot, parts] of Object.entries(this.slots)) if (slot.startsWith('kit') && parts[this.kit]) take(parts[this.kit].userData.drop);
    return Math.max(0, Number.isFinite(lim) ? lim : 0);
  }
  // s = {height 0..1 (share of the deepest drop the parts allow), rake -1..1 (+ leans forward: the
  // rear rises), camber 0..1, size (inches)}. A car with `lift` in its spec goes up instead: height is
  // the share of that lift
  setStance(s = {}) {
    const info = this.stanceInfo;
    const CMAX = info ? info.cambers[info.cambers.length - 1] : 0;
    const cam = Math.max(0, Math.min(1, s.camber || 0)) * CMAX;
    const D = this.dropLimit(cam);
    const hgt = Math.max(0, Math.min(1, s.height || 0)), rk = Math.max(-1, Math.min(1, s.rake || 0));
    const K = info ? info.rake : 0;
    const L = this.spec.lift || 0, h0 = L ? -hgt * L : hgt * D;
    let df = h0, dr = h0;
    if (rk > 0) dr -= rk * K; else df += rk * K;
    const yf = info ? info.yf : 1.2, yr = info ? info.yr : -1.2;
    const pitch = (dr - df) / (yf - yr);
    this.stance = { pitch, lift: -df - yf * pitch, frac: hgt, camber: cam, size: s.size || 18, drop: (df + dr) / 2, max: L || D };
    if (this.springs) this.springs.scale.y = 1 - (df + dr) / 2 / 0.2;
    // wheels
    const rad = THREE.MathUtils.degToRad(cam), k = this.stance.size / 18, lifts = {};
    this._fitTyres(this.stance.size);
    for (const w of Object.values(this.wheelMounts)) {
      w.holder.rotation.z = rad; w.holder.position.y = cam ? (lifts[w.tyre] ??= this._camberLift(w.tyre, rad)) : 0;
      w.sizeSpin.scale.set(1, k, k); w.sizeFixed.scale.set(1, k, k);
    }
    this.setBodyAttitude(0, 0, 0);
  }
  // how much of the engine's rocking a lowered car keeps (cc_stance.py allows for a little)
  get rock() { return this.spec.lift ? 1 + 0.6 * this.stance.frac : 1 - 0.75 * this.stance.frac; }

  // Meshes currently visible that carry a given material name
  meshesWith(matName) {
    const out = [];
    this.root.traverseVisible((o) => { if (o.isMesh && o.material.name === matName) out.push(o); });
    return out;
  }

  framePivot(panel) {
    const k = PANEL_FRAME[panel];
    return k ? this.hinge[k].obj : this.body;
  }

  // The body's attitude on its springs: pitch (nose up +), roll (radians) and lift (metres), about
  // a point on the centre line at roll-centre height
  // on top of the stance set with setStance
  setBodyAttitude(pitch = 0, roll = 0, lift = 0) {
    const h = 0.36, b = this.body;
    this.moving = !!(pitch || roll || lift);
    pitch += this.stance.pitch; lift += this.stance.lift;
    b.rotation.set(pitch, 0, roll);
    b.updateMatrix();
    const p = new THREE.Vector3(0, h, 0), q = p.clone().applyQuaternion(b.quaternion);
    b.position.set(p.x - q.x, p.y - q.y + lift, p.z - q.z);
  }

  // Roll the wheels by a distance travelled (metres, + = forwards)
  roll(dist) {
    const a = -dist / (this.wheelRadius || 0.3);
    for (const w of Object.values(this.wheelMounts)) w.spin.rotation.x = a;
  }

  // Pop-ups stand up while the headlights are on; wink() flips them up and back down once
  _popTarget() {
    this.pop.target = !this.popups[this.sel.headlight] ? 0 : this.pop.manual ?? (this.lightsOn || this.pop.wink ? 1 : 0);
  }
  // the moving headlights fitted, by name ('Pop-Up', 'Shutters', 'Hideaway'), or null
  get movingLamps() {
    const code = this.sel.headlight;
    if (!this.popups[code] || this.hidden.has('headlight')) return null;
    return this.labels.headlight.find((l) => l.code === code)?.label || 'Pop-Up';
  }
  // hold them anywhere from shut (0) to open (1); null lets them follow the headlights again
  setPop(v) { this.pop.manual = v; this.pop.wink = false; this._popTarget(); }
  wink() {
    if (!this.popups[this.sel.headlight] || this.lightsOn) return;
    this.pop.wink = true; this._popTarget();
  }
  _popPose(e) {
    const q = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0);
    for (const list of Object.values(this.popups)) for (const p of list) {
      if (p.slide) p.obj.position.copy(p.pos).addScaledVector(p.back, Math.min(1, e * 6)).addScaledVector(p.slide, Math.max(0, (e - 0.12) / 0.88));
      else p.obj.quaternion.copy(p.base).multiply(q.setFromAxisAngle(X, p.open * e));
    }
  }

  setHinge(key, open) { this.hinge[key].target = open ? 1 : 0; }
  toggleHinge(key) { const h = this.hinge[key]; h.target = h.target > 0.5 ? 0 : 1; return h.target > 0.5; }

  // Advance hinge animations; returns true while anything is moving
  update(dt) {
    let moving = false;
    for (const h of Object.values(this.hinge)) {
      if (Math.abs(h.t - h.target) < 1e-4) continue;
      const sp = dt * 1.6;
      h.t += Math.sign(h.target - h.t) * Math.min(sp, Math.abs(h.target - h.t));
      const e = h.t < 0.5 ? 4 * h.t ** 3 : 1 - (-2 * h.t + 2) ** 3 / 2;
      h.obj.rotation[h.axis] = h.base + h.angle * e;
      moving = true;
    }
    const P = this.pop;
    if (Math.abs(P.t - P.target) > 1e-4) {
      P.t += Math.sign(P.target - P.t) * Math.min(dt * 1.7, Math.abs(P.target - P.t));
      // one steady sweep of the motor, easing off its stops at each end
      const t = P.t, e = t * t * (3 - 2 * t);
      this._popPose(e);
      moving = true;
    } else if (P.wink) { P.wink = false; this._popTarget(); moving = true; }
    if (this.tops && this.tops.update(dt)) moving = true;
    return moving;
  }

  applyPaint(paint) {
    for (const k of PANEL_KEYS) {
      const p = paint.mode === 'all' ? paint.all : (paint.panels[k] || paint.all);
      // roof follows its own colour when in "all" mode only if contrast roof is set
      const src = (paint.mode === 'all' && k === 'roof' && paint.roof) ? paint.roof : p;
      applyFinish(this.M['paint_' + k], src.color, src.finish);
    }
    // convertible tops: the hard top matches the roof unless given its own paint; cloth has a colour
    const roof = paint.mode === 'all' ? (paint.roof || paint.all) : (paint.panels.roof || paint.all);
    const ht = paint.hardtop && paint.hardtop.match === false ? paint.hardtop : roof;
    applyFinish(this.M.paint_hardtop, ht.color, ht.finish);
    this.M.top_fabric.color.set(paint.softtop || '#1b1b1d');
    if (this.tops) this.tops.sync();
  }

  applyWheels(w) {
    setRimFinish(this.M, w.color, w.finish);
    const lip = this.M.rim_lip;
    if (w.lip === 'match') { lip.color.set(w.color); lip.metalness = this.M.rim.metalness; lip.roughness = this.M.rim.roughness; }
    else { lip.color.set(0xe4e4e4); lip.metalness = 1; lip.roughness = 0.1; }
    this.M.caliper.color.set(w.caliper);
  }

  applyCabin(c) {
    const M = this.M;
    const t = c.tint; // 0 clear .. 1 limo
    M.glass.opacity = 0.28 + t * 0.68;
    M.glass.color.setRGB(0.10 * (1 - t) + 0.01, 0.13 * (1 - t) + 0.012, 0.15 * (1 - t) + 0.014);
    M.interior_main.color.set(c.main);
    M.interior_trim.color.set(c.trim);
    M.interior_accent.color.set(c.accent);
    M.carpet.color.set(new THREE.Color(c.trim).multiplyScalar(0.7));
    if (this.tops) this.tops.sync();
  }

  setLights(on, tail = on) {
    this.lightsOn = on; this.pop.wink = false; this._popTarget();
    this.M.lamp_led.emissiveIntensity = on ? 3.2 : 0.6;
    this.M.lens_beam.emissiveIntensity = on ? 1.5 : 0; this.M.lens_beam.opacity = on ? 0.72 : 0.18;
    this.M.lens_yellow.emissiveIntensity = on ? 14 : 1; this.M.lens_yellow.opacity = on ? 0.8 : 0.5;
    this.M.lamp_amber.emissiveIntensity = on ? 0.6 : 0.25;
    this.M.lamp_red.emissiveIntensity = tail ? 2.2 : 0.5;
    // real light from the lamps: beams onto the ground ahead, a red glow behind
    if (this.lampLights) {
      for (const l of this.lampLights.head) l.intensity = on ? 26 : 0;
      for (const l of this.lampLights.tail) l.intensity = tail ? 0.9 : 0;
    }
  }
  // The lamps' light signatures (DRL strips, halos, LED outlines), switched on their own
  setSignature(on) {
    this.M.lamp_sig.emissiveIntensity = on ? 2.6 : 0.08;
    this.M.lamp_sig_red.emissiveIntensity = on ? 1.9 : 0.25;
  }

  // Lights that sit in the lamp units. Created once, always present (at zero when off) so switching
  // them never recompiles the shaders.
  setupLampLights() {
    this.root.updateMatrixWorld(true);
    const at = (n) => { const o = this.root.getObjectByName(n); return o ? o.getWorldPosition(new THREE.Vector3()) : null; };
    const head = ['LampPos_Head_L', 'LampPos_Head_R'].map(at).filter(Boolean);
    const tail = ['LampPos_Tail_L', 'LampPos_Tail_R'].map(at).filter(Boolean);
    if (!head.length) return;
    const c = new THREE.Box3().setFromObject(this.root).getCenter(new THREE.Vector3());
    const fwd = head[0].clone().add(head[head.length - 1]).multiplyScalar(0.5).sub(c); fwd.y = 0; fwd.normalize();
    this.lampLights = { head: [], tail: [] };
    for (const p of head) {
      const l = new THREE.SpotLight(0xeaf3ff, 0, 30, 0.42, 0.65, 1.4);
      l.position.copy(this.root.worldToLocal(p.clone()));
      l.target.position.copy(this.root.worldToLocal(p.clone().addScaledVector(fwd, 8).add(new THREE.Vector3(0, -0.55, 0))));
      this.body.add(l, l.target); this.lampLights.head.push(l);
    }
    for (const p of tail) {
      const l = new THREE.PointLight(0xff2010, 0, 3.2, 2);
      l.position.copy(this.root.worldToLocal(p.clone().addScaledVector(fwd, -0.15)));
      this.body.add(l); this.lampLights.tail.push(l);
    }
  }
}
