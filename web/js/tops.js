// Convertible tops (roof variants whose userData.top is 'soft' or 'targa', built by
// blender/cc_tops.py). Both run a timeline t = 0 (top up) .. 1 (top down) using the same formulas
// that the Blender fitment checks sampled, so what plays here is what was checked for clipping.
//
// Car space here is the car body's rest frame (three axes). Blender (x, y, z) is three (x, z, -y).
import * as THREE from 'three';

const clamp01 = (u) => Math.min(1, Math.max(0, u));
const smooth = (u) => { u = clamp01(u); return u * u * (3 - 2 * u); };
const lerp = (a, b, t) => a + (b - a) * t;
const DEG = Math.PI / 180;

// how long each top takes to go up or down (seconds)
export const TOP_TIME = { soft: 3.6, targa: 5.4 };

function keysOf(flat, n) { const k = []; for (let i = 0; i < flat.length; i += n) k.push(flat.slice(i, i + n)); return k; }

// [y, z, angle] (Blender) along keyframes [t, y, z, angle], eased between keys
function pathAt(keys, t) {
  if (t <= keys[0][0]) return keys[0].slice(1);
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1], b = keys[i];
    if (t <= b[0]) { const u = smooth((t - a[0]) / Math.max(b[0] - a[0], 1e-9)); return [1, 2, 3].map((j) => lerp(a[j], b[j], u)); }
  }
  return keys[keys.length - 1].slice(1);
}

// door windows: share of the way down at t
function winDrop(kind, t) {
  if (kind === 'soft') return smooth(t / 0.16);
  if (kind === 'targa') return Math.min(smooth(t / 0.12), 1 - smooth((t - 0.86) / 0.14));
  return 0;
}

// the soft top's fold (blender/cc_tops.py SoftFold.at), in Blender coordinates
class SoftFold {
  constructor(d) {
    [this.yp, this.zp] = d.pivot; [this.yF, this.yR] = d.rows;
    this.phiF = d.phi[0] * DEG; this.phiR = d.phi[1] * DEG;
    this.stagger = d.stagger; this.puff = d.puff; this.fold = d.fold;
    this.deck = keysOf(d.deck, 2);
  }
  deckZ(y) {
    const d = this.deck;
    if (y >= d[0][0]) return d[0][1];
    for (let i = 1; i < d.length; i++) {
      const [ya, za] = d[i - 1], [yb, zb] = d[i];
      if (y >= yb) return lerp(za, zb, (y - ya) / (yb - ya));
    }
    return d[d.length - 1][1];
  }
  // writes the folded position of Blender point (x, y, z) into out[0..2]
  at(x, y, z, t, out) {
    const e = clamp01((t - this.fold[0]) / (this.fold[1] - this.fold[0]));
    const u = clamp01((this.yF - y) / (this.yF - this.yR));
    const er = smooth((e - this.stagger * u) / (1 - this.stagger));
    if (er <= 0) { out[0] = x; out[1] = y; out[2] = z; return; }
    const ry = y - this.yp, rz = z - this.zp, r = Math.hypot(ry, rz);
    let phi0 = Math.atan2(rz, ry);
    if (phi0 < -Math.PI / 2) phi0 += 2 * Math.PI;
    const a = phi0 + (lerp(this.phiF, this.phiR, u) - phi0) * er;
    const y2 = this.yp + r * Math.cos(a);
    let z2 = this.zp + r * Math.sin(a) + this.puff * Math.sin(Math.PI * u) * er;
    const floor = this.deckZ(y2) + 0.014;
    if (z2 < floor) z2 = lerp(z2, floor, Math.min(1, er * 3));
    out[0] = x; out[1] = y2; out[2] = z2;
  }
}

// pose of a moving part at t: car-space matrix from its rest pose (Blender pose_matrix in three axes)
const _T1 = new THREE.Matrix4(), _R = new THREE.Matrix4(), _T2 = new THREE.Matrix4();
function poseMatrix(keys, rest, t, out) {
  const [y, z, a] = pathAt(keys, t);
  _T1.makeTranslation(0, z, -y); _R.makeRotationX(a * DEG); _T2.makeTranslation(0, -rest[1], rest[0]);
  return out.copy(_T1).multiply(_R).multiply(_T2);
}

export class Tops {
  // call once the car is loaded and its body group is at rest
  constructor(car) {
    this.car = car;
    this.variants = {};      // roof code -> {kind, space, soft?: [...], segs?: [...]}
    this.kind = null;        // top fitted now ('soft' | 'targa' | null)
    this.code = null;
    this.t = 0; this.target = 0;
    this.windows = [];
    this.pairs = [];         // [shared material, clipped clone] for the door glass and frames
    const root = car.root;
    root.updateMatrixWorld(true);
    const rootInv = root.matrixWorld.clone().invert();
    const rel = (o) => rootInv.clone().multiply(o.matrixWorld);
    for (const [code, obj] of Object.entries(car.slots.roof || {})) {
      const kind = obj.userData.top;
      if (!kind) continue;
      // a frame inside the variant that sits exactly on car space
      const space = new THREE.Group(); space.name = 'TopSpace__' + code;
      space.matrixAutoUpdate = false;
      space.matrix.copy(rel(obj)).invert();
      obj.add(space);
      const v = { kind, space };
      if (kind === 'soft') {
        const st = obj.getObjectByName('SoftTop');
        v.fold = new SoftFold(st.userData);
        v.soft = [];
        const meshes = []; st.traverse((o) => { if (o.isMesh) meshes.push(o); });
        for (const m of meshes) {
          const M = rel(m), N = new THREE.Matrix3().getNormalMatrix(M);
          const g = m.geometry.clone();
          const p = g.attributes.position, n = g.attributes.normal;
          const rest = new Float32Array(p.count * 3), restN = new Float32Array(p.count * 3);
          const q = new THREE.Vector3();
          for (let i = 0; i < p.count; i++) {
            q.fromBufferAttribute(p, i).applyMatrix4(M); rest.set([q.x, q.y, q.z], i * 3);
            if (n) { q.fromBufferAttribute(n, i).applyMatrix3(N).normalize(); restN.set([q.x, q.y, q.z], i * 3); }
          }
          g.setAttribute('position', new THREE.BufferAttribute(rest.slice(), 3));
          g.setAttribute('normal', new THREE.BufferAttribute(restN.slice(), 3));
          m.geometry = g;
          space.add(m);
          m.position.set(0, 0, 0); m.quaternion.identity(); m.scale.set(1, 1, 1);
          m.frustumCulled = false;
          v.soft.push({ mesh: m, rest, restN });
        }
      } else {
        v.segs = [];
        for (const seg of [...obj.children]) {
          if (!seg.name.startsWith('TopSeg_')) continue;
          const restM = rel(seg);
          space.add(seg);
          seg.matrixAutoUpdate = false;
          seg.matrix.copy(restM);
          seg.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
          v.segs.push({ obj: seg, restM, keys: keysOf(seg.userData.path, 4), rest: seg.userData.rest });
        }
      }
      this.variants[code] = v;
    }
    this.has = Object.keys(this.variants).length > 0;
    if (!this.has) return;
    // door windows: slide along their slope, clipped at the belt by a plane that rides on the door
    for (const side of ['L', 'R']) {
      const w = root.getObjectByName('DoorWin_' + side);
      if (!w) continue;
      const hinge = w.parent, d = w.userData;
      const sx = side === 'L' ? -1 : 1;
      const hingeInv = rel(hinge).invert();
      const dirCar = new THREE.Vector3(sx * d.win_dir[0], d.win_dir[1], 0);
      const dir = dirCar.clone().transformDirection(hingeInv).multiplyScalar(dirCar.length());
      const [a, b] = d.win_clip;
      const nrm = new THREE.Vector3(0, 1, b), len = nrm.length();
      const planeCar = new THREE.Plane(nrm.divideScalar(len), -a / len);
      const planeLocal = planeCar.clone().applyMatrix4(hingeInv);
      const plane = new THREE.Plane();
      w.traverse((o) => {
        if (!o.isMesh) return;
        const shared = o.material, clip = shared.clone();
        clip.clippingPlanes = [plane];
        o.material = clip;
        this.pairs.push([shared, clip]);
      });
      this.windows.push({ obj: w, hinge, base: w.position.clone(), dir, dist: d.win_dist, planeLocal, plane });
    }
  }

  // clipped clones follow the shared materials (call after paint or glass changes)
  sync() {
    for (const [m, c] of this.pairs) { const pl = c.clippingPlanes; c.copy(m); c.clippingPlanes = pl; }
  }

  // the roof slot changed: which top (if any) is fitted now; it starts up or down as asked
  fit(code, down) {
    const v = this.variants[code];
    this.code = v ? code : null; this.kind = v ? v.kind : null;
    this.t = this.target = v && down ? 1 : 0;
    this._pose();
  }

  isTop(obj) {
    for (let o = obj; o; o = o.parent) if (o.userData && o.userData.top && this.variants[o.name.split('__')[1]]) return true;
    return false;
  }

  get down() { return this.target > 0.5; }
  toggle() { if (!this.kind) return false; this.target = this.target > 0.5 ? 0 : 1; return this.down; }
  get duration() { return TOP_TIME[this.kind] || 4; }

  update(dt) {
    if (!this.kind) { this._clip(); return false; }
    let moving = false;
    if (this.t !== this.target) {
      const step = dt / this.duration;
      this.t = Math.abs(this.target - this.t) <= step ? this.target : this.t + Math.sign(this.target - this.t) * step;
      this._pose();
      moving = true;
    }
    this._clip();
    return moving;
  }

  _clip() {
    for (const w of this.windows) { w.hinge.updateWorldMatrix(true, false); w.plane.copy(w.planeLocal).applyMatrix4(w.hinge.matrixWorld); }
  }

  _pose() {
    const t = this.t, v = this.variants[this.code];
    const drop = winDrop(this.kind, t);
    for (const w of this.windows) w.obj.position.copy(w.base).addScaledVector(w.dir, w.dist * drop);
    if (!v) return;
    if (v.soft) {
      const out = [0, 0, 0];
      for (const s of v.soft) {
        const g = s.mesh.geometry, P = g.attributes.position.array, R = s.rest;
        for (let i = 0; i < R.length; i += 3) {
          v.fold.at(R[i], -R[i + 2], R[i + 1], t, out);     // three -> Blender, fold, and back
          P[i] = out[0]; P[i + 1] = out[2]; P[i + 2] = -out[1];
        }
        g.attributes.position.needsUpdate = true;
        if (t <= v.fold.fold[0]) { g.attributes.normal.array.set(s.restN); g.attributes.normal.needsUpdate = true; }
        else g.computeVertexNormals();
      }
    } else {
      for (const s of v.segs) {
        poseMatrix(s.keys, s.rest, t, s.obj.matrix).multiply(s.restM);
        s.obj.matrixWorldNeedsUpdate = true;
      }
    }
  }
}
