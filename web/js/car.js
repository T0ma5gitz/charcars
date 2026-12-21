// Loads the CharCars GLB and exposes slot switching, hinges, wheels and paint.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from '../vendor/three/addons/libs/meshopt_decoder.module.js';
import { makeMaterials, applyFinish, setRimFinish, plateTexture, PANEL_KEYS } from './materials.js';

export const SLOTS = [
  ['fbumper', 'Front bumper'], ['splitter', 'Splitter'], ['grille', 'Grille'], ['headlight', 'Headlights'], ['bonnet', 'Bonnet'],
  ['arches', 'Wings & arches'], ['skirts', 'Side skirts'], ['rbumper', 'Rear bumper'], ['taillight', 'Taillights'], ['exhaust', 'Exhaust tips'],
  ['spoiler', 'Spoiler'], ['alloy', 'Alloys'],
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
    this.pop = { t: 0, target: 0, wink: false };
    this.lightsOn = false;
    this.onChange = () => {};
  }

  async load(url, onProgress) {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const gltf = await new Promise((res, rej) => loader.load(url, res, (e) => {
      if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total);
    }, rej));
    const root = gltf.scene.getObjectByName('CharCar') || gltf.scene;
    this.root = root;
    this._setupMaterials(root);
    this._setupSlots(root);
    this._setupWheels(root);
    for (const [k, [node, axis]] of Object.entries(HINGE_NODES)) {
      const obj = root.getObjectByName(node);
      if (!obj) continue;
      const angle = THREE.MathUtils.degToRad(this.spec.open[k] ?? 0);
      this.hinge[k] = { obj, axis, angle, t: 0, target: 0, base: obj.rotation[axis] };
    }
    this.hasRearDoors = !!this.hinge.rdoor_l;
    this.plateF = root.getObjectByName('Plate_F');
    this.plateFOffset = this.plateF.position.clone();
    this._setupPlates();
    // every slot starts on its first design (a build then picks its own)
    for (const [slot, list] of Object.entries(this.labels)) if (list.length && slot !== 'alloy') this.select(slot, list[0].code);
    // the body rides on its springs: everything but the wheels goes in a group that can roll and
    // pitch (engine torque, braking), while the wheels stay planted on the ground
    this.body = new THREE.Group(); this.body.name = 'Body';
    for (const c of [...root.children]) if (!/^Wheel_/.test(c.name)) this.body.add(c);
    root.add(this.body);
    root.traverse((o) => { if (o.isMesh) { o.frustumCulled = true; } });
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
    for (const [code, obj] of Object.entries(this.slots.headlight || {})) {
      const list = [];
      obj.traverse((c) => { if (c.name.startsWith('PopUp_')) list.push({ obj: c, base: c.quaternion.clone(), open: c.userData.open || 1.2 }); });
      if (list.length) this.popups[code] = list;
    }
    // flames
    for (const [code, obj] of Object.entries(this.slots.exhaust || {})) {
      const list = [];
      obj.traverse((c) => { if (c.name.startsWith('Flame__')) list.push({ obj: c, radius: c.userData.radius || 0.035 }); });
      this.flames[code] = list;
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
      for (const pn of ['Tyre', 'BrakeDisc', 'Caliper']) {
        const src = lib.getObjectByName(pn);
        const c = src.clone(); (pn === 'Caliper' ? holder : spin).add(c);
      }
      m.add(holder);
      if (n[1] === 'L') m.scale.x = -1;
      this.wheelMounts[n] = { mount: m, holder, spin, alloy: null };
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
    for (const [c, obj] of Object.entries(parts)) obj.visible = c === code;
    this.sel[slot] = code;
    if (slot === 'headlight') this._popTarget();
    if (slot === 'fbumper') {
      const pm = parts[code].getObjectByName('PlateMount__' + code);
      if (pm) { pm.add(this.plateF); this.plateF.position.copy(this.plateFOffset); }
    }
    if (slot === 'arches') {
      this.trackOffset = parts[code].userData.track || 0;
      for (const w of Object.values(this.wheelMounts)) w.mount.position.x = w.mount.userData.baseX + Math.sign(w.mount.userData.baseX) * this.trackOffset;
    }
  }

  setAlloy(code) {
    const src = this.alloys[code];
    if (!src) return;
    for (const w of Object.values(this.wheelMounts)) {
      if (w.alloy) w.spin.remove(w.alloy);
      w.alloy = src.clone(); w.spin.add(w.alloy);
    }
    this.sel.alloy = code;
  }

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
  setBodyAttitude(pitch = 0, roll = 0, lift = 0) {
    const h = 0.36, b = this.body;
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
    this.pop.target = this.popups[this.sel.headlight] && (this.lightsOn || this.pop.wink) ? 1 : 0;
  }
  wink() {
    if (!this.popups[this.sel.headlight] || this.lightsOn) return;
    this.pop.wink = true; this._popTarget();
  }
  _popPose(e) {
    const q = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0);
    for (const list of Object.values(this.popups)) for (const p of list) p.obj.quaternion.copy(p.base).multiply(q.setFromAxisAngle(X, p.open * e));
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
      P.t += Math.sign(P.target - P.t) * Math.min(dt * 2.6, Math.abs(P.target - P.t));
      // a little overshoot as the pod reaches the top, like the real motor's linkage
      const t = P.t, e = P.target > 0.5 ? 1 - (1 - t) ** 3 + Math.sin(t * Math.PI) * 0.06 * t : t * t * (3 - 2 * t);
      this._popPose(e);
      moving = true;
    } else if (P.wink) { P.wink = false; this._popTarget(); moving = true; }
    return moving;
  }

  applyPaint(paint) {
    for (const k of PANEL_KEYS) {
      const p = paint.mode === 'all' ? paint.all : (paint.panels[k] || paint.all);
      // roof follows its own colour when in "all" mode only if contrast roof is set
      const src = (paint.mode === 'all' && k === 'roof' && paint.roof) ? paint.roof : p;
      applyFinish(this.M['paint_' + k], src.color, src.finish);
    }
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
  }

  setLights(on, tail = on) {
    this.lightsOn = on; this.pop.wink = false; this._popTarget();
    this.M.lamp_led.emissiveIntensity = on ? 3.2 : 0.6;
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
