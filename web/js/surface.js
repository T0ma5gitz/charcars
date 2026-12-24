// The car's skin as plain triangle lists, for stickers: fast enough to cast rays at and to wrap a sticker
// over on every frame of a drag. Everything is measured in "rest space": the body's own space with every
// door, lid and lamp shut, so a sticker can run from a wing onto a door and still split when it opens.
import * as THREE from 'three';

const CHUNK = 48;      // triangles to a box (neighbours in the file are neighbours on the car)
const NOT_SKIN = new Set(['paint_mirrors', 'paint_hardtop']);
export const isSkin = (m) => m.name.startsWith('paint_') && !NOT_SKIN.has(m.name);

export class Surface {
  constructor(car) { this.car = car; this.cache = new WeakMap(); this._rest = null; }
  forget() { this.cache = new WeakMap(); }

  // an object's matrix into rest space
  rest(obj) {
    if (!this._rest) {
      this._rest = new Map();
      for (const h of Object.values(this.car.hinge)) {
        const r = h.obj.rotation.clone(); r[h.axis] = h.base;
        this._rest.set(h.obj, new THREE.Matrix4().compose(h.obj.position, new THREE.Quaternion().setFromEuler(r), h.obj.scale));
      }
      for (const l of Object.values(this.car.popups)) for (const p of l) this._rest.set(p.obj, new THREE.Matrix4().compose(p.pos, p.base, p.obj.scale));
    }
    const m = new THREE.Matrix4(), t = new THREE.Matrix4();
    for (let o = obj; o && o !== this.car.body; o = o.parent) m.premultiply(this._rest.get(o) || t.compose(o.position, o.quaternion, o.scale));
    return m;
  }
  // rest space <-> where a panel's pivot is right now
  toWorld(pivot) { return new THREE.Matrix4().multiplyMatrices(pivot.matrixWorld, this.rest(pivot).invert()); }

  _build(mesh, skin) {
    const key = skin ? mesh : mesh.geometry;      // (glass, wheels and so on only block the view: their own space will do)
    let c = this.cache.get(key); if (c) return c;
    const g = mesh.geometry, P = g.attributes.position, N = skin && g.attributes.normal, nv = P.count, n = ((g.index ? g.index.count : nv) / 3) | 0;
    const pos = new Float32Array(nv * 3), nor = N ? new Float32Array(nv * 3) : null, idx = new Uint32Array(n * 3), v = new THREE.Vector3();
    const rest = skin ? this.rest(mesh) : new THREE.Matrix4(), nm = new THREE.Matrix3().getNormalMatrix(rest);
    for (let i = 0; i < nv; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(rest).toArray(pos, i * 3);
      if (nor) v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize().toArray(nor, i * 3);
    }
    for (let i = 0; i < n * 3; i++) idx[i] = g.index ? g.index.getX(i) : i;
    const k = Math.ceil(n / CHUNK), box = new Float32Array((k + 1) * 6);      // the last box holds the lot
    for (let b = 0; b <= k; b++) for (let a = 0; a < 3; a++) { box[b * 6 + a] = Infinity; box[b * 6 + 3 + a] = -Infinity; }
    for (let i = 0; i < n * 3; i++) {
      const b = ((i / 3 / CHUNK) | 0) * 6, q = idx[i] * 3;
      for (let a = 0; a < 3; a++) {
        const x = pos[q + a];
        if (x < box[b + a]) box[b + a] = x; if (x > box[b + 3 + a]) box[b + 3 + a] = x;
        if (x < box[k * 6 + a]) box[k * 6 + a] = x; if (x > box[k * 6 + 3 + a]) box[k * 6 + 3 + a] = x;
      }
    }
    c = { pos, nor, idx, n, k, box, rest, inv: rest.clone().invert() };
    this.cache.set(key, c);
    return c;
  }

  // what is on show: [{mesh, skin, c}]
  list(skinOnly = false) {
    const out = [];
    this.car.root.traverseVisible((o) => {
      if (!o.isMesh || o.userData.decal || o.userData.fx || Array.isArray(o.material) || o.material.visible === false || o.material.blending !== THREE.NormalBlending) return;
      const skin = isSkin(o.material);
      if (skin || !skinOnly) out.push({ mesh: o, skin, c: this._build(o, skin) });
    });
    return out;
  }

  // first thing a world-space ray meets: { t, mesh, skin, p, n } with p and n in rest space (skin only)
  cast(ray, list = this.list()) {
    const inv = new THREE.Matrix4(), o = new THREE.Vector3(), d = new THREE.Vector3();
    let best = null, lim = Infinity;
    for (const it of list) {
      inv.copy(it.mesh.matrixWorld).invert(); if (it.skin) inv.premultiply(it.c.rest);
      o.copy(ray.origin).applyMatrix4(inv); d.copy(ray.origin).add(ray.direction).applyMatrix4(inv).sub(o);   // (not normalised, so t means the same for every mesh)
      const h = this._ray(it.c, o, d, lim, it.skin); if (h) { lim = h.t; best = { ...h, mesh: it.mesh, skin: it.skin }; }
    }
    return best;
  }
  // the same in rest space, against the skin alone
  castRest(o, d, list, lim) {
    let best = null;
    for (const it of list) if (it.skin) { const h = this._ray(it.c, o, d, lim, true); if (h) { lim = h.t; best = { ...h, mesh: it.mesh, skin: true }; } }
    return best;
  }
  _ray(c, o, d, lim, front) {
    const { pos, nor, idx, box, k } = c, O = [o.x, o.y, o.z], I = [1 / d.x, 1 / d.y, 1 / d.z];
    const miss = (b) => {
      let t0 = 0, t1 = lim;
      for (let a = 0; a < 3; a++) {
        let u = (box[b + a] - 1e-4 - O[a]) * I[a], w = (box[b + 3 + a] + 1e-4 - O[a]) * I[a];
        if (u > w) { const s = u; u = w; w = s; }
        if (u > t0) t0 = u; if (w < t1) t1 = w;
      }
      return !(t0 <= t1);
    };
    if (miss(k * 6)) return null;
    let hit = null;
    for (let b = 0; b < k; b++) {
      if (miss(b * 6)) continue;
      for (let i = b * CHUNK, e = Math.min(c.n, i + CHUNK); i < e; i++) {
        const A = idx[i * 3] * 3, B = idx[i * 3 + 1] * 3, C = idx[i * 3 + 2] * 3;
        const ax = pos[A], ay = pos[A + 1], az = pos[A + 2], e1x = pos[B] - ax, e1y = pos[B + 1] - ay, e1z = pos[B + 2] - az, e2x = pos[C] - ax, e2y = pos[C + 1] - ay, e2z = pos[C + 2] - az;
        const px = d.y * e2z - d.z * e2y, py = d.z * e2x - d.x * e2z, pz = d.x * e2y - d.y * e2x, det = e1x * px + e1y * py + e1z * pz;
        if (front ? det < 1e-14 : Math.abs(det) < 1e-14) continue;
        const f = 1 / det, sx = o.x - ax, sy = o.y - ay, sz = o.z - az, u = f * (sx * px + sy * py + sz * pz); if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = f * (d.x * qx + d.y * qy + d.z * qz); if (v < 0 || u + v > 1) continue;
        const t = f * (e2x * qx + e2y * qy + e2z * qz); if (t <= 0 || t >= lim) continue;
        lim = t; hit = { t, A, B, C, u, v };
      }
    }
    if (!hit) return null;
    const r = { t: hit.t };
    if (nor) {
      const w = 1 - hit.u - hit.v, mix = (q, a) => q[hit.A + a] * w + q[hit.B + a] * hit.u + q[hit.C + a] * hit.v;
      r.p = new THREE.Vector3(mix(pos, 0), mix(pos, 1), mix(pos, 2)); r.n = new THREE.Vector3(mix(nor, 0), mix(nor, 1), mix(nor, 2)).normalize();
    }
    return r;
  }

  // Lay a picture on the skin. F: { c (centre), x, y, z (its axes, z out of the car), w, h, front, back (how
  // far it reaches off and into the surface) }, all in rest space. Returns [{ mesh, geometry }], each
  // geometry in its mesh's own space (add it as the mesh's child). minZ: how far a face may turn away.
  wrap(F, list, { flip = false, minZ = 0.25 } = {}) {
    const { c, x, y, z } = F, hw = F.w / 2, hh = F.h / 2;
    const ext = [0, 1, 2].map((a) => Math.abs(x.getComponent(a)) * hw + Math.abs(y.getComponent(a)) * hh);
    const lo = [0, 1, 2].map((a) => c.getComponent(a) - ext[a] - Math.abs(z.getComponent(a)) * Math.max(F.front, F.back));
    const hi = [0, 1, 2].map((a) => c.getComponent(a) + ext[a] + Math.abs(z.getComponent(a)) * Math.max(F.front, F.back));
    const polys = [];
    const PL = [[0, 1, hw], [0, -1, hw], [1, 1, hh], [1, -1, hh], [2, 1, F.front], [2, -1, F.back]];
    list.forEach((it, m) => {
      if (!it.skin) return;
      const { pos, nor, idx, box, k, n } = it.c;
      const out = (b) => box[b] > hi[0] || box[b + 1] > hi[1] || box[b + 2] > hi[2] || box[b + 3] < lo[0] || box[b + 4] < lo[1] || box[b + 5] < lo[2];
      if (out(k * 6)) return;
      for (let b = 0; b < k; b++) {
        if (out(b * 6)) continue;
        for (let i = b * CHUNK, e = Math.min(n, i + CHUNK); i < e; i++) {
          let P = [];
          for (let j = 0; j < 3; j++) {
            const q = idx[i * 3 + j] * 3, dx = pos[q] - c.x, dy = pos[q + 1] - c.y, dz = pos[q + 2] - c.z;
            P.push([dx * x.x + dy * x.y + dz * x.z, dx * y.x + dy * y.y + dz * y.z, dx * z.x + dy * z.y + dz * z.z, nor[q], nor[q + 1], nor[q + 2]]);
          }
          // which way the face looks, in the sticker's own axes
          const ux = P[1][0] - P[0][0], uy = P[1][1] - P[0][1], uz = P[1][2] - P[0][2], vx = P[2][0] - P[0][0], vy = P[2][1] - P[0][1], vz = P[2][2] - P[0][2];
          const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, len = Math.hypot(nx, ny, nz);
          if (!(len > 1e-12) || nz < minZ * len) continue;
          for (const [a, s, l] of PL) {
            if (P.every((p) => p[a] * s <= l)) continue;
            const Q = [];
            for (let j = 0; j < P.length; j++) {
              const p = P[j], r = P[(j + 1) % P.length], dp = l - p[a] * s, dr = l - r[a] * s;
              if (dp >= 0) Q.push(p);
              if ((dp >= 0) !== (dr >= 0)) { const t = dp / (dp - dr); Q.push(p.map((v0, o) => v0 + (r[o] - v0) * t)); }
            }
            P = Q; if (P.length < 3) break;
          }
          if (P.length > 2) polys.push({ m, P, sx: nx / nz, sy: ny / nz });
        }
      }
    });
    // drop what lies under something else (door shuts, the sill behind a door): a small depth map, looking
    // straight at the sticker. Each face's depth at a cell is worked out from its own plane.
    const G = 48, D = new Float32Array(G * G).fill(-Infinity);
    const cells = (q, fn) => {
      const P = q.P; let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, any = false;
      for (const p of P) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
      const at = (X, Y) => P[0][2] - (X - P[0][0]) * q.sx - (Y - P[0][1]) * q.sy;
      const ci = (v0, h) => Math.max(0, Math.min(G - 1, Math.floor((v0 + h) / (2 * h) * G)));
      for (let j = ci(y0, hh); j <= ci(y1, hh); j++) for (let i = ci(x0, hw); i <= ci(x1, hw); i++) {
        const X = ((i + 0.5) / G * 2 - 1) * hw, Y = ((j + 0.5) / G * 2 - 1) * hh; let inside = true;
        for (let a = 0; a < P.length && inside; a++) { const p = P[a], r = P[(a + 1) % P.length]; if ((r[0] - p[0]) * (Y - p[1]) - (r[1] - p[1]) * (X - p[0]) < 0) inside = false; }
        if (inside) { any = true; fn(j * G + i, at(X, Y)); }
      }
      if (!any) { const X = P.reduce((s, p) => s + p[0], 0) / P.length, Y = P.reduce((s, p) => s + p[1], 0) / P.length, i = ci(X, hw), j = ci(Y, hh); fn(j * G + i, at(((i + 0.5) / G * 2 - 1) * hw, ((j + 0.5) / G * 2 - 1) * hh), true); }
    };
    for (const q of polys) cells(q, (i, d, tiny) => { if (!tiny && d > D[i]) D[i] = d; });
    const by = new Map();
    for (const q of polys) {
      let seen = false; cells(q, (i, d) => { if (d > D[i] - 0.012) seen = true; });
      if (seen) { if (!by.has(q.m)) by.set(q.m, []); by.get(q.m).push(q.P); }
    }
    const res = [], v = new THREE.Vector3();
    for (const [m, Ps] of by) {
      const it = list[m], cnt = Ps.reduce((s, P) => s + (P.length - 2) * 3, 0), p = new Float32Array(cnt * 3), nn = new Float32Array(cnt * 3), uv = new Float32Array(cnt * 2);
      const back = new THREE.Matrix3().setFromMatrix4(it.c.rest).transpose(); let i = 0;
      for (const P of Ps) for (let j = 1; j < P.length - 1; j++) for (const s of [P[0], P[j], P[j + 1]]) {
        v.copy(c).addScaledVector(x, s[0]).addScaledVector(y, s[1]).addScaledVector(z, s[2]).applyMatrix4(it.c.inv).toArray(p, i * 3);
        v.set(s[3], s[4], s[5]).applyMatrix3(back).normalize().toArray(nn, i * 3);
        uv[i * 2] = flip ? 0.5 - s[0] / F.w : 0.5 + s[0] / F.w; uv[i * 2 + 1] = 0.5 + s[1] / F.h; i++;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      res.push({ mesh: it.mesh, geometry: g });
    }
    return res;
  }
}
