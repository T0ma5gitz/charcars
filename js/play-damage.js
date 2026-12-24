// Bumps and dents in the Playground. While a car plays, its body wears copies of its own materials with a dent
// shader (up to eight dents, in body space), its doors, bonnet and boot can be knocked loose and flap, and with
// the bumpers and spoiler can come right off and roll away. repair() puts everything back; free() hands the car
// back to the garage exactly as it came.
import * as THREE from 'three';

const N = 8, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const VERT = `
uniform mat4 uBody, uBodyInv; uniform vec4 uDentP[${N}], uDentD[${N}];
vec3 dentAt(vec3 p, vec3 n, out vec3 nn) {
  vec3 off = vec3(0.0); nn = n;
  for (int i = 0; i < ${N}; i++) {
    float dep = uDentD[i].w; if (dep < 0.002) continue;
    vec3 d = p - uDentP[i].xyz; float r = uDentP[i].w, q = dot(d, d) / (r * r); if (q > 1.0) continue;
    float f = (1.0 - q) * (1.0 - q);
    vec3 w = vec3(sin(p.y * 19.0 + p.z * 11.0), sin(p.z * 17.0 + p.x * 13.0), sin(p.x * 23.0 + p.y * 15.0));
    off += uDentD[i].xyz * dep * f * (1.0 + 0.3 * w.x) + w * dep * 0.13 * f;
    nn += (d * (4.0 * (1.0 - q) / (r * r)) * dep * dot(uDentD[i].xyz, n) + w.yzx * min(1.0, dep * 5.0) * 0.42 * f);
  }
  nn = normalize(nn); return off;
}`;

export class Damage {
  constructor(R, world, scene, car, ride) {
    this.R = R; this.w = world; this.scene = scene; this.car = car; this.ride = ride;
    this.U = { uBody: { value: new THREE.Matrix4() }, uBodyInv: { value: new THREE.Matrix4() }, uDentP: { value: Array.from({ length: N }, () => new THREE.Vector4(0, 0, 0, 1)) }, uDentD: { value: Array.from({ length: N }, () => new THREE.Vector4(0, 1, 0, 0)) } };
    this.kept = []; this.mats = new Map(); this.loose = {}; this.off = []; this.hp = {}; this.total = 0; this.fix = 0;
    car.body.traverse((o) => { if (!o.isMesh || !o.material || Array.isArray(o.material) || o.userData.fx) return; const m = o.material; if (!(m.isMeshStandardMaterial)) return; this.kept.push([o, m]); o.material = this._mat(m); });
    const box = new THREE.Box3(), inv = car.root.matrixWorld.clone().invert(); car.root.updateMatrixWorld(true); inv.copy(car.root.matrixWorld).invert();
    // what can come off, where it sits, and how much it takes
    const vis = (o) => { for (let p = o; p && p !== car.root; p = p.parent) if (!p.visible) return false; return true; }, slot = (s) => { const o = car.slots[s] && car.slots[s][car.sel[s]]; return o && vis(o) ? o : null; };
    this.parts = {}; const add = (k, objs, hinge) => { objs = objs.filter(Boolean); if (!objs.length) return; box.makeEmpty(); for (const o of objs) o.traverseVisible((m) => { if (m.isMesh) { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld).applyMatrix4(inv)); } }); if (box.isEmpty()) return; this.parts[k] = { k, objs, hinge, c: box.getCenter(V()), s: box.getSize(V()), hp: 1, swing: 0, sv: 0 }; };
    for (const [k, h] of Object.entries(car.hinge)) add(k, [h.obj], h);
    add('fbumper', [slot('fbumper'), slot('splitter')]); add('rbumper', [slot('rbumper'), slot('diffuser')]); add('spoiler', [slot('spoiler')]); add('skirts', [slot('skirts')]);
    this.half = V((car.width || 1.8) / 2, 0.6, (car.length || 4) / 2);
  }
  _mat(m) {
    let c = this.mats.get(m); if (c) return c; c = m.clone(); c.clippingPlanes = m.clippingPlanes; const own = m.onBeforeCompile, key = m.customProgramCacheKey;
    c.onBeforeCompile = (s, r) => {
      if (own) own.call(m, s, r); Object.assign(s.uniforms, this.U);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT)
        .replace('#include <defaultnormal_vertex>', `#include <defaultnormal_vertex>
  vec3 bodyP = (uBodyInv * modelMatrix * vec4(position, 1.0)).xyz, dentN;
  vec3 bodyN = normalize((transpose(viewMatrix * uBody) * vec4(transformedNormal, 0.0)).xyz);
  vec3 dentO = dentAt(bodyP, bodyN, dentN); transformedNormal = (viewMatrix * uBody * vec4(dentN, 0.0)).xyz;`)
        .replace('#include <project_vertex>', '#include <project_vertex>\n  mvPosition.xyz += (viewMatrix * uBody * vec4(dentO, 0.0)).xyz; gl_Position = projectionMatrix * mvPosition;');
    };
    c.customProgramCacheKey = () => 'dent' + (key ? key.call(m) : ''); c.name = m.name; this.mats.set(m, c); return c;
  }
  /** A knock of dv m/s at p, pushing along d (both in the car's own space). Returns what broke. */
  hit(dv, p, d) {
    const k = Math.max(0, dv - 4) * (1.25 - 0.65 * this.ride.T.tough), out = []; if (k <= 0) return out; this.total = Math.min(1, this.total + k * 0.012); this.fix = 0;
    p.set(clamp(p.x, -this.half.x, this.half.x), clamp(p.y, 0.25, 1.35), clamp(p.z, -this.half.z - 0.2, this.half.z + 0.2));
    // into a dent that's already there, or a new one over the shallowest
    const P = this.U.uDentP.value, D = this.U.uDentD.value, dep = clamp(k * 0.017, 0.02, 0.24), max = 0.34; let best = -1, low = 9;
    for (let i = 0; i < N; i++) { if (D[i].w > 0.002 && Math.hypot(P[i].x - p.x, P[i].y - p.y, P[i].z - p.z) < P[i].w * 0.5) { best = i; low = -1; } else if (D[i].w < low) { low = D[i].w; best = i; } }
    if (low < 0) { D[best].w = Math.min(max, D[best].w + dep * 0.6); P[best].w = Math.min(1.15, P[best].w + 0.05); } else if (dep > low) { P[best].set(p.x, p.y, p.z, clamp(0.42 + k * 0.022, 0.42, 0.95)); D[best].set(d.x, d.y * 0.6, d.z, dep); }
    for (const q of Object.values(this.parts)) {
      if (q.gone) continue; const dx = Math.max(0, Math.abs(p.x - q.c.x) - q.s.x / 2), dy = Math.max(0, Math.abs(p.y - q.c.y) - q.s.y / 2), dz = Math.max(0, Math.abs(p.z - q.c.z) - q.s.z / 2), l = Math.hypot(dx, dy * 0.7, dz); if (l > 0.75) continue;
      q.hp -= k * 0.045 * (1 - l) * (q.hinge ? 1 : 0.9); if (q.hp < 0) { this.drop(q); out.push(q.k); } else if (q.hp < 0.55 && q.hinge && !q.loose) { q.loose = true; out.push('loose'); }
    }
    return out;
  }
  drop(q) {
    if (q.gone || this.off.length > 9) return; const { car, R, ride } = this; q.gone = true; car.root.updateMatrixWorld(true);
    const g = new THREE.Group(), c = q.c.clone().applyMatrix4(car.root.matrixWorld), rq = car.root.quaternion.clone(), M = new THREE.Matrix4().compose(c, rq, V(1, 1, 1)).invert(); q.was = q.objs.map((o) => o.visible);
    for (const o of q.objs) { const k = o.clone(true); k.traverse((m) => { if (m.isMesh) { for (const [a, b] of this.mats) if (b === m.material) { m.material = a; break; } } if (m.isLight) m.visible = false; }); k.applyMatrix4(M.clone().multiply(o.parent.matrixWorld)); g.add(k); o.visible = false; }
    this.scene.add(g); const side = V(q.c.x, 0.3, q.c.z).normalize().applyQuaternion(rq);
    const b = this.w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(c.x, c.y + 0.1, c.z).setRotation(rq).setLinvel(ride.vel.x * 0.75 + side.x * 4, ride.vel.y + 3.5, ride.vel.z * 0.75 + side.z * 4).setAngvel({ x: (Math.random() - 0.5) * 9, y: (Math.random() - 0.5) * 7, z: (Math.random() - 0.5) * 9 }).setAngularDamping(0.5));
    this.w.createCollider(R.ColliderDesc.cuboid(Math.max(0.05, q.s.x * 0.42), Math.max(0.05, q.s.y * 0.36), Math.max(0.05, q.s.z * 0.42)).setMass(22).setFriction(0.5).setRestitution(0.35).setCollisionGroups(0x0008fffd), b); this.off.push({ g, b, q });
  }
  /** Every frame, after the car has been posed: loose panels flap, fallen ones follow their bodies. a: the car's acceleration in its own space */
  update(dt, a) {
    const B = this.car.root; B.updateMatrixWorld(true); this.U.uBody.value.copy(B.matrixWorld); this.U.uBodyInv.value.copy(B.matrixWorld).invert();
    for (const q of Object.values(this.parts)) if (q.loose && !q.gone) {
      const h = q.hinge, wind = Math.max(0, this.ride.fwd), door = q.k.includes('door'), s = q.k.endsWith('_l') ? -1 : 1;
      const push = door ? a.x * -s * 0.9 - wind * 0.35 + Math.sin(performance.now() * 0.013 + s) * wind * 0.25 : q.k === 'bonnet' ? wind * 0.32 - 9 - a.y * 0.8 + Math.sin(performance.now() * 0.02) * wind * 0.5 : -7 - a.y * 0.9 + a.z * -0.5 + Math.sin(performance.now() * 0.017) * wind * 0.35;
      q.sv += (clamp(push, -30, 30) * 0.9 - q.sv * 2.2) * dt; q.swing += q.sv * dt; if (q.swing < 0.03) { q.swing = 0.03; q.sv = Math.abs(q.sv) * 0.35; } else if (q.swing > 0.95) { q.swing = 0.95; q.sv = -Math.abs(q.sv) * 0.4; } h.obj.rotation[h.axis] = h.base + h.angle * q.swing;
    }
    for (const o of this.off) { o.g.position.copy(o.b.translation()); o.g.quaternion.copy(o.b.rotation()); }
    if (this.fix > 0) { this.fix = Math.max(0, this.fix - dt * 2.5); for (const d of this.U.uDentD.value) d.w *= Math.exp(-dt * 9); if (!this.fix) for (const d of this.U.uDentD.value) d.w = 0; }
  }
  get hurt() { return this.total > 0.02 || this.off.length > 0; }
  repair(now) {
    for (const o of this.off) { this.scene.remove(o.g); this.w.removeRigidBody(o.b); o.q.objs.forEach((m, i) => { m.visible = o.q.was[i]; }); } this.off = [];
    for (const q of Object.values(this.parts)) { q.gone = q.loose = false; q.hp = 1; q.swing = q.sv = 0; if (q.hinge) q.hinge.obj.rotation[q.hinge.axis] = q.hinge.base; }
    this.total = 0; if (now) for (const d of this.U.uDentD.value) d.w = 0; else this.fix = 1;
  }
  free() { this.repair(true); for (const [o, m] of this.kept) o.material = m; for (const c of this.mats.values()) c.dispose(); this.kept = []; this.mats.clear(); }
}
