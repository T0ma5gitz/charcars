// Home scene props: the family's bikes lying on the turning head, and the barbecue corner on the
// back patio (offset smoker, dome pizza oven on its trolley, chiminea, half-barrel planter, patio
// gas bottle). Everything is built from simple solids; `add(key, geometry)` collects them per
// material (PROP_MATS) so each key is one draw call. Brand names are left off.
import * as THREE from 'three';
import { tube } from './scenekit.js';

export const PROP_MATS = {
  bkGrey: { color: 0x2c2f33, roughness: 0.42, metalness: 0.55 },
  bkGrey2: { color: 0x4b5055, roughness: 0.4, metalness: 0.6 },
  bkLime: { color: 0xb9e82a, roughness: 0.35, metalness: 0.25 },
  bkBlack: { color: 0x141414, roughness: 0.5, metalness: 0.3 },
  bkSilver: { color: 0xb9bdc2, roughness: 0.28, metalness: 0.9 },
  bkTyre: { color: 0x181818, roughness: 0.92 },
  bkYellow: { color: 0xe6cf1c, roughness: 0.4 },
  bkOrange: { color: 0xff7417, roughness: 0.35, emissive: 0x3a1200 },
  bkRed: { color: 0xc0141a, roughness: 0.35, emissive: 0x200000 },
  bkSaddle: { color: 0x0f0f10, roughness: 0.6 },
  bbqBlack: { color: 0x1b1b1c, roughness: 0.6, metalness: 0.35 },
  slat: { color: 0x8c5b38, roughness: 0.7 },
  ovenCream: { color: 0xd9d1c0, roughness: 0.55 },
  ovenSteel: { color: 0xc4c7ca, roughness: 0.25, metalness: 0.9 },
  gasGreen: { color: 0x1e8a5c, roughness: 0.35, metalness: 0.2 },
  gasRed: { color: 0xc8261e, roughness: 0.4 },
  barrel: { color: 0x6f4b2e, roughness: 0.85 },
  hoop: { color: 0x2b2b2b, roughness: 0.5, metalness: 0.6 },
};

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
// a cylinder from a to b
function rod(a, b, r0, r1 = r0, sides = 8) {
  const d = new THREE.Vector3().subVectors(b, a), len = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, sides, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}
// a disc facing z (a wheel's plane is x-y)
function disc(c, r, th, sides = 24) { const g = new THREE.CylinderGeometry(r, r, th, sides); g.rotateX(Math.PI / 2); g.translate(c.x, c.y, c.z); return g; }
const box = (c, sx, sy, sz) => new THREE.BoxGeometry(sx, sy, sz).translate(c.x, c.y, c.z);

// a knobbly tyre: a torus in the x-y plane with blocks pushed out round its tread
function tyre(R, t, knob) {
  const g = new THREE.TorusGeometry(R - t, t, 10, 140), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), u = Math.atan2(y, x), rr = Math.hypot(x, y), d = rr - (R - t), v = Math.atan2(z, d);
    const tread = Math.cos(v) > 0.25 ? 1 : 0, row = Math.abs(Math.sin(v * 2.2)) > 0.45 ? 1 : 0;
    const k = tread * (Math.sin(u * 46 + row * 1.6) > 0.1 ? knob : 0);
    const f = (t + k) / t, nd = d * f, nz = z * f;
    p.setXYZ(i, Math.cos(u) * (R - t + nd), Math.sin(u) * (R - t + nd), nz);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * One bike, built upright (rear axle at x 0, front at x wb, ground y 0, drive side +z), then laid
 * down on its non-drive side at (x, z) turned by `yaw`, with the bars turned by `steer`.
 */
function bike(add, L, o) {
  const k = o.k, R = o.R, wb = o.wb, parts = [];
  const put = (key, g, front = false) => { parts.push([key, g, front]); };
  const A = V(0, R, 0), F = V(wb, R, 0), BB = V(0.43 * k, R - 0.05 * k, 0);
  const sdir = V(-0.33, 0.944, 0).normalize(), S = BB.clone().addScaledVector(sdir, 0.46 * k);
  const hdir = V(-0.375, 0.927, 0).normalize(), Hb = F.clone().addScaledVector(hdir, 0.5 * k), H1 = Hb.clone().addScaledVector(hdir, 0.14 * k);
  const fr = o.frame;
  // frame
  put(fr, rod(BB, Hb.clone().addScaledVector(hdir, 0.02), 0.026 * k, 0.022 * k));
  put(fr, rod(S.clone().addScaledVector(sdir, -0.04), H1.clone().addScaledVector(hdir, -0.02), 0.018 * k));
  put(fr, rod(BB, S, 0.017 * k));
  put(fr, rod(Hb.clone().addScaledVector(hdir, -0.01), H1.clone().addScaledVector(hdir, 0.01), 0.026 * k, 0.026 * k, 10));
  const st = o.stays || fr;
  for (const s of [-1, 1]) {
    put(st, rod(V(0, R, 0.055 * s), V(BB.x, BB.y, 0.028 * s), 0.011 * k));
    put(st, rod(V(0, R, 0.05 * s), S.clone().addScaledVector(sdir, -0.07).setZ(0.012 * s), 0.009 * k));
  }
  if (o.shock) put('bkBlack', rod(BB.clone().addScaledVector(sdir, 0.18 * k).setZ(0.03), BB.clone().lerp(Hb, 0.45).setZ(0.03), 0.018 * k, 0.014 * k));
  if (o.decal) { // a lime band along the down tube and a flash on the top tube
    put(o.decal, rod(BB.clone().lerp(Hb, 0.35), BB.clone().lerp(Hb, 0.7), 0.0275 * k, 0.0245 * k));
    put(o.decal, rod(S.clone().lerp(H1, 0.55), S.clone().lerp(H1, 0.75), 0.0195 * k));
  }
  // wheels
  for (const [c, front] of [[A, false], [F, true]]) {
    put('bkTyre', tyre(R, o.t, o.t * 0.22).translate(c.x, c.y, 0), front);
    put(o.rim || 'bkBlack', new THREE.TorusGeometry(R - o.t * 1.9, 0.011, 6, 72).translate(c.x, c.y, 0), front);
    if (o.rimDecal) put(o.rimDecal, new THREE.TorusGeometry(R - o.t * 1.9 - 0.004, 0.0115, 4, 72, 1.2).rotateZ(1).translate(c.x, c.y, 0), front);
    put('bkSilver', rod(V(c.x, c.y, -0.05), V(c.x, c.y, 0.05), 0.02, 0.02, 10), front);
    const n = 28, rr = R - o.t * 1.9 - 0.008;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, side = i % 2 ? 1 : -1, b = a + side * 0.35;
      put('bkSilver', rod(V(c.x + Math.cos(b) * 0.022, c.y + Math.sin(b) * 0.022, 0.035 * side), V(c.x + Math.cos(a) * rr, c.y + Math.sin(a) * rr, 0.004 * side), 0.0018, 0.0018, 3), front);
    }
    put('bkSilver', disc(V(c.x, c.y, -0.062), 0.078 * Math.min(1, k + 0.1), 0.003, 24), front);
    put('bkBlack', box(V(c.x + (front ? -0.06 : 0.02), c.y + 0.07, -0.07), 0.06, 0.035, 0.03), front);
  }
  if (o.spokeReflector) put('bkOrange', box(V(A.x - R * 0.45, A.y + 0.05, 0.02), 0.07, 0.03, 0.008));
  // fork, bars, stem
  for (const s of [-1, 1]) {
    const low = V(F.x, F.y, 0.055 * s), mid = low.clone().addScaledVector(hdir, 0.26 * k), top = Hb.clone().setZ(0.055 * s);
    put(o.fork || 'bkBlack', rod(low, mid, 0.017 * k, 0.019 * k), true);
    put(o.stanchion || 'bkSilver', rod(mid, top, 0.015 * k), true);
  }
  put(o.fork || 'bkBlack', box(Hb, 0.06 * k, 0.04, 0.15), true);
  const stem = H1.clone().addScaledVector(hdir, 0.04), sx = stem.clone().add(V(0.07 * k, 0.01, 0));
  put('bkBlack', rod(H1, stem, 0.016), true); put('bkBlack', rod(stem, sx, 0.016), true);
  const bw = o.bar, bar = [];
  for (let i = 0; i <= 8; i++) { const zz = -bw + (i / 8) * bw * 2, f = Math.abs(zz) / bw; bar.push([sx.x - f * f * 0.04, sx.y + f * 0.02, zz, 0.011]); }
  put('bkBlack', tube(bar, 8), true);
  for (const s of [-1, 1]) {
    put(o.grip || 'bkBlack', rod(V(sx.x - 0.04, sx.y + 0.02, s * (bw - 0.13)), V(sx.x - 0.04, sx.y + 0.02, s * (bw + 0.005)), 0.016), true);
    put('bkBlack', rod(V(sx.x - 0.035, sx.y + 0.02, s * (bw - 0.17)), V(sx.x + 0.07, sx.y - 0.02, s * (bw - 0.1)), 0.006), true);
  }
  // seatpost and saddle
  const sp = S.clone().addScaledVector(sdir, 0.13 * k);
  put('bkSilver', rod(S.clone().addScaledVector(sdir, -0.03), sp, 0.014 * k));
  const sad = new THREE.SphereGeometry(1, 14, 8); sad.scale(0.13 * k, 0.03, 0.065 * k); sad.translate(sp.x + 0.02, sp.y + 0.03, 0);
  put('bkSaddle', sad);
  const nose = new THREE.SphereGeometry(1, 10, 6); nose.scale(0.09 * k, 0.025, 0.03); nose.translate(sp.x + 0.12 * k, sp.y + 0.028, 0); put('bkSaddle', nose);
  if (o.tailReflector) put('bkRed', box(S.clone().addScaledVector(sdir, 0.02).add(V(-0.035, 0, 0)), 0.01, 0.05, 0.035));
  // drivetrain: chainring, cranks, pedals, cassette, mech, chain
  put('bkBlack', disc(V(BB.x, BB.y, 0.072), 0.085 * k, 0.005, 32));
  put('bkSilver', disc(V(BB.x, BB.y, 0.07), 0.04 * k, 0.012, 16));
  const ca = o.crank ?? 0.9;
  for (const s of [-1, 1]) {
    const e = V(BB.x + Math.cos(ca) * s * 0.165 * k, BB.y + Math.sin(ca) * s * 0.165 * k, 0.09 * s);
    put('bkBlack', rod(V(BB.x, BB.y, 0.085 * s), e, 0.012));
    put('bkBlack', box(e.clone().add(V(0, 0, 0.055 * s)), 0.09, 0.025, 0.095));
    put(o.pedalRefl || 'bkYellow', box(e.clone().add(V(0.046, 0, 0.055 * s)), 0.004, 0.018, 0.05));
  }
  for (let i = 0; i < 6; i++) put('bkSilver', disc(V(0, R, 0.03 + i * 0.006), 0.055 - i * 0.006, 0.003, 20));
  put('bkBlack', box(V(0.01, R - 0.08, 0.06), 0.04, 0.09, 0.02));
  const cz = 0.068;
  put('bkBlack', tube([[BB.x, BB.y + 0.085 * k, cz, 0.004], [0, R + 0.055, cz, 0.004]], 4));
  put('bkBlack', tube([[BB.x, BB.y - 0.085 * k, cz, 0.004], [0.03, R - 0.12, cz, 0.004], [0.0, R - 0.055, cz, 0.004]], 4));
  // a coiled cable lock round the top tube, black with yellow ends
  if (o.lock) {
    const a = S.clone().lerp(H1, 0.45), b = S.clone().lerp(H1, 0.95), pts = [];
    const d = new THREE.Vector3().subVectors(b, a), n1 = V(-d.y, d.x, 0).normalize(), n2 = V(0, 0, 1);
    for (let i = 0; i <= 200; i++) { const t = i / 200, ang = t * Math.PI * 2 * 4.5, r = 0.055 + 0.015 * Math.sin(t * 9); const p = a.clone().addScaledVector(d, t).addScaledVector(n1, Math.cos(ang) * r).addScaledVector(n2, Math.sin(ang) * r); pts.push([p.x, p.y, p.z, 0.009]); }
    put('bkBlack', tube(pts, 6));
    for (const t of [0, 1]) { const p = pts[t ? pts.length - 1 : 0]; put('bkYellow', box(V(p[0], p[1], p[2]), 0.05, 0.025, 0.025)); }
  }
  // turn the bars, then lay the bike down
  const st2 = new THREE.Matrix4().makeTranslation(-Hb.x, -Hb.y, 0).premultiply(new THREE.Matrix4().makeRotationAxis(hdir, o.steer)).premultiply(new THREE.Matrix4().makeTranslation(Hb.x, Hb.y, 0));
  const lay = new THREE.Matrix4().makeRotationY(o.yaw).multiply(new THREE.Matrix4().makeRotationX(-o.lean)).multiply(new THREE.Matrix4().makeTranslation(-wb / 2, 0, 0));
  let minY = Infinity;
  for (const p of parts) { if (p[2]) p[1].applyMatrix4(st2); p[1].applyMatrix4(lay); p[1].computeBoundingBox(); minY = Math.min(minY, p[1].boundingBox.min.y); }
  const y = L.H(o.x, o.z) - minY + 0.003;
  for (const [key, g] of parts) add(key, g.translate(o.x, y, o.z));
}

export function bikes(add, L) {
  // the big hardtail: dark grey with lime, a cable lock round the top tube, its back wheel just over
  // the corner of the gravel drive
  bike(add, L, { x: 2.45, z: -3.15, yaw: -0.5, lean: 1.28, steer: -0.55, k: 1, R: 0.37, t: 0.03, wb: 1.14, bar: 0.37, frame: 'bkGrey', decal: 'bkLime', grip: 'bkLime', rimDecal: 'bkLime', lock: true, tailReflector: true, crank: 2.4 });
  // the neon-lime kids' bike with black rear end and fork
  bike(add, L, { x: 3.6, z: -4.85, yaw: 2.75, lean: 1.3, steer: 0.6, k: 0.78, R: 0.31, t: 0.029, wb: 0.92, bar: 0.31, frame: 'bkLime', stays: 'bkBlack', shock: true, pedalRefl: 'bkOrange', spokeReflector: true, crank: 0.4 });
  // two dark grey bikes beside it, the last one up on the verge by the bed
  bike(add, L, { x: 4.4, z: -2.5, yaw: -0.2, lean: 1.3, steer: 0.4, k: 0.85, R: 0.33, t: 0.028, wb: 1.0, bar: 0.33, frame: 'bkGrey2', grip: 'bkBlack', crank: 1.6 });
  bike(add, L, { x: 4.05, z: -1.0, yaw: -0.05, lean: 1.3, steer: -0.5, k: 0.85, R: 0.33, t: 0.028, wb: 1.0, bar: 0.33, frame: 'bkGrey', decal: 'bkLime', crank: 0.2 });
}

// ------------------------------------------------------------------ the barbecue corner
function place(add, list, x, z, yaw, y) { const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z); for (const [k, g] of list) add(k, g.applyMatrix4(m)); }

function smoker() {
  const P = [], put = (k, g) => P.push([k, g]);
  // the cart: legs, a mesh shelf, wheels on the firebox end
  for (const [x, z] of [[-0.42, -0.2], [0.42, -0.2], [-0.42, 0.2], [0.42, 0.2]]) put('bbqBlack', rod(V(x, 0, z), V(x, 0.66, z), 0.016));
  put('bbqBlack', box(V(0, 0.2, 0), 0.86, 0.015, 0.4));
  for (const z of [-0.2, 0.2]) put('bbqBlack', rod(V(-0.42, 0.66, z), V(0.42, 0.66, z), 0.014));
  for (const z of [-0.24, 0.24]) { put('bkTyre', disc(V(0.42, 0.09, z), 0.09, 0.04, 20)); put('bkSilver', disc(V(0.42, 0.09, z * 1.12), 0.03, 0.01, 10)); }
  // the barrel cooking chamber and its lid, the firebox at the side, the chimney
  const barrel = new THREE.CylinderGeometry(0.25, 0.25, 0.9, 28); barrel.rotateZ(Math.PI / 2); barrel.translate(0, 0.9, 0); put('bbqBlack', barrel);
  for (const x of [-0.45, 0.45]) put('bbqBlack', disc(V(0, 0, 0), 0.252, 0.012, 28).rotateY(Math.PI / 2).translate(x, 0.9, 0));
  put('bbqBlack', box(V(0, 0.9, -0.252), 0.88, 0.012, 0.012));
  put('slat', rod(V(-0.16, 1.0, -0.3), V(0.16, 1.0, -0.3), 0.017));
  for (const x of [-0.18, 0.18]) put('bkSilver', rod(V(x, 1.0, -0.25), V(x, 1.0, -0.3), 0.006));
  put('bkSilver', disc(V(0, 0, 0), 0.032, 0.01, 16).rotateX(-0.6).translate(0, 1.13, -0.16));
  const fb = new THREE.CylinderGeometry(0.17, 0.17, 0.36, 24); fb.rotateZ(Math.PI / 2); fb.translate(0.63, 0.82, 0); put('bbqBlack', fb);
  put('bbqBlack', disc(V(0, 0, 0), 0.172, 0.012, 24).rotateY(Math.PI / 2).translate(0.81, 0.82, 0));
  put('slat', rod(V(0.56, 0.9, -0.19), V(0.72, 0.9, -0.19), 0.013));
  put('bbqBlack', rod(V(-0.4, 1.1, 0), V(-0.4, 1.42, 0), 0.045, 0.045, 14));
  // the front shelf and the slatted side shelf
  put('slat', box(V(0, 0.72, -0.33), 0.92, 0.025, 0.16));
  for (let i = 0; i < 4; i++) put('slat', box(V(-0.58 - i * 0.09, 0.74, 0), 0.075, 0.022, 0.42));
  put('bbqBlack', box(V(-0.72, 0.725, 0), 0.32, 0.015, 0.03));
  return P;
}
function pizzaOven() {
  const P = [], put = (k, g) => P.push([k, g]);
  // the trolley: black legs, two slatted shelves, fold-out side tables, casters
  for (const [x, z] of [[-0.3, -0.25], [0.3, -0.25], [-0.3, 0.25], [0.3, 0.25]]) { put('bbqBlack', rod(V(x * 1.15, 0.06, z * 1.15), V(x * 0.85, 0.82, z * 0.85), 0.017)); put('bkTyre', disc(V(x * 1.15, 0.04, z * 1.15), 0.035, 0.025, 12)); }
  for (const [y, s] of [[0.2, 1.08], [0.52, 0.98]]) for (let i = 0; i < 7; i++) put('slat', box(V(-0.3 * s + i * 0.1 * s, y, 0), 0.08 * s, 0.018, 0.55 * s));
  put('bbqBlack', box(V(0, 0.83, 0), 0.58, 0.04, 0.5));
  for (const s of [-1, 1]) { for (let i = 0; i < 4; i++) put('slat', box(V(s * (0.46 + i * 0.002), 0.86, -0.12 + i * 0.08), 0.28, 0.02, 0.065)); put('bbqBlack', rod(V(s * 0.3, 0.8, 0), V(s * 0.38, 0.85, 0), 0.01)); }
  // the oven: a black base, the cream dome, a black band with the mouth, a steel side panel
  put('bbqBlack', new THREE.CylinderGeometry(0.34, 0.36, 0.14, 32).translate(0, 0.92, 0));
  put('ovenCream', new THREE.CylinderGeometry(0.4, 0.4, 0.07, 32).translate(0, 1.025, 0));
  const dome = new THREE.SphereGeometry(0.4, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2); dome.scale(1, 0.46, 1); dome.translate(0, 1.2, 0); put('ovenCream', dome);
  put('bbqBlack', new THREE.CylinderGeometry(0.405, 0.405, 0.14, 32, 1, true).translate(0, 1.13, 0));
  put('bbqBlack', box(V(0, 1.13, -0.4), 0.42, 0.12, 0.03));
  put('ovenSteel', box(V(0.28, 1.13, -0.3), 0.18, 0.125, 0.012).rotateY(0.55).translate(0, 0, 0));
  put('bkOrange', box(V(0.02, 1.1, -0.38), 0.2, 0.04, 0.01));
  put('bbqBlack', rod(V(0, 1.36, 0), V(0, 1.52, 0), 0.065, 0.065, 16));
  put('bkSilver', disc(V(0.33, 0.92, -0.18), 0.022, 0.02, 12).rotateY(0));
  return P;
}
function chiminea() {
  const P = [], put = (k, g) => P.push([k, g]);
  for (let i = 0; i < 3; i++) { const a = i * 2.094; put('bbqBlack', rod(V(Math.cos(a) * 0.17, 0, Math.sin(a) * 0.17), V(Math.cos(a) * 0.09, 0.16, Math.sin(a) * 0.09), 0.015)); }
  const b = new THREE.SphereGeometry(0.19, 20, 12); b.scale(1, 0.95, 1); b.translate(0, 0.33, 0); put('bbqBlack', b);
  put('bkTyre', box(V(0, 0.33, -0.17), 0.18, 0.14, 0.05));
  put('bbqBlack', new THREE.CylinderGeometry(0.06, 0.12, 0.32, 16).translate(0, 0.62, 0));
  put('bbqBlack', new THREE.ConeGeometry(0.11, 0.1, 16).translate(0, 0.84, 0));
  put('bbqBlack', rod(V(0, 0.78, 0), V(0, 0.8, 0), 0.07, 0.07, 16));
  return P;
}
function planter() {
  const P = [], put = (k, g) => P.push([k, g]);
  put('barrel', new THREE.CylinderGeometry(0.31, 0.27, 0.36, 24).translate(0, 0.18, 0));
  for (const y of [0.07, 0.29]) put('hoop', new THREE.CylinderGeometry(0.31 - (0.29 - y) * 0.11 + 0.006, 0.31 - (0.29 - y) * 0.11 + 0.006, 0.035, 24, 1, true).translate(0, y, 0));
  put('slat', new THREE.CylinderGeometry(0.29, 0.29, 0.02, 24).translate(0, 0.33, 0));
  return P;
}
function gasBottle() {
  const P = [], put = (k, g) => P.push([k, g]);
  put('gasGreen', new THREE.CylinderGeometry(0.15, 0.15, 0.4, 24).translate(0, 0.24, 0));
  const top = new THREE.SphereGeometry(0.15, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2); top.scale(1, 0.5, 1); top.translate(0, 0.44, 0); put('gasGreen', top);
  put('gasGreen', new THREE.CylinderGeometry(0.14, 0.15, 0.05, 24).translate(0, 0.025, 0));
  put('gasRed', new THREE.TorusGeometry(0.075, 0.016, 8, 20).rotateX(Math.PI / 2).translate(0, 0.56, 0));
  for (const a of [0, Math.PI]) put('gasRed', rod(V(Math.cos(a) * 0.075, 0.5, Math.sin(a) * 0.075), V(Math.cos(a) * 0.075, 0.56, Math.sin(a) * 0.075), 0.014));
  put('bkSilver', rod(V(0, 0.5, 0), V(0, 0.56, 0), 0.02));
  put('ovenCream', new THREE.CylinderGeometry(0.151, 0.151, 0.06, 24, 1, true).translate(0, 0.3, 0));
  return P;
}

export function barbecue(add, L) {
  const y = (x, z) => L.H(x, z);
  place(add, smoker(), 10.1, 21.35, 0, y(10.1, 21.35));
  place(add, chiminea(), 11.35, 21.45, 0.4, y(11.35, 21.45));
  place(add, planter(), 11.95, 21.5, 0, y(11.95, 21.5));
  place(add, pizzaOven(), 13.0, 21.2, -0.15, y(13.0, 21.2));
  place(add, gasBottle(), 13.85, 21.3, 0.8, y(13.85, 21.3));
}
