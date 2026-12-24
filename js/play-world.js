// The Playground: a toy island. Everything solid is one physics world (Rapier) and a few draws: the painted
// ground, still things merged by area, and one instanced draw per kind of loose toy. No DOM in the building of
// it, so tools/play-world-checks.mjs can drive the whole island in node.
// North is -Z. The map (metres):
//   drag strip x -268..-248 · smash zone x -225..-75, z -70..95 · dirt x -235..-85, z 120..280
//   stunts north: half-pipe x -120, loop x -62, bus jump x -20, trampolines x 15, sky ramp x 45, cannon at 50,-268
//   plaza in the middle · football z 62..122 · bowling x -45 · ice rink x -15..60, z 150..275 · circuit in the east
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GRAVITY } from './play-ride.js';

export const HALF = 300, CORNER = 90, SEA = -2.4;
const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), sm = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const seeded = (s) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
export const C = { grass: 0x7fbf57, tar: 0x43464e, line: 0xf4f1ec, acc: 0xff842b, sand: 0xe9d5a0, dirt: 0xb27a47, ice: 0xcdeefa, dark: 0x2b2d33, steel: 0x9aa0a8, wood: 0xb98248, red: 0xe04434, blue: 0x3585e0, yel: 0xffc928, teal: 0x23b5a5, pink: 0xff6fa8, vio: 0x8256d0, white: 0xf6f4ef };
const FUN = [C.acc, C.blue, C.yel, C.teal, C.pink, C.red, C.vio];
export const GRASS = 0, TAR = 1, SAND = 2, DIRT = 3, ICE = 4, OUT = 5;
const LOOSE = [0.22, 0, 0.85, 1, 2, 1];

// where Charlie can jump to, from the map
export const PLACES = [
  { id: 'plaza', name: 'Plaza', x: 0, z: 30, yaw: 0 }, { id: 'drag', name: 'Drag strip', x: -254, z: 268, yaw: 0 }, { id: 'lap', name: 'Circuit', x: 262, z: 112, yaw: 0 },
  { id: 'jump', name: 'Bus jump', x: -20, z: -46, yaw: 0 }, { id: 'loop', name: 'Loop', x: -62, z: -40, yaw: 0 }, { id: 'sky', name: 'Sky ramp', x: 45, z: -22, yaw: 0 },
  { id: 'cannon', name: 'Cannon', x: 78, z: -268, yaw: Math.PI / 2 }, { id: 'pipe', name: 'Half-pipe', x: -120, z: -96, yaw: 0 }, { id: 'smash', name: 'Smash zone', x: -92, z: 14, yaw: Math.PI / 2 },
  { id: 'dirt', name: 'Dirt hills', x: -80, z: 200, yaw: Math.PI / 2 }, { id: 'ball', name: 'Football', x: 34, z: 92, yaw: Math.PI / 2 }, { id: 'bowl', name: 'Bowling', x: -45, z: 146, yaw: Math.PI }, { id: 'ice', name: 'Ice rink', x: 22, z: 142, yaw: Math.PI },
];
export const DRAG = { x: -254, rx: -262, z0: 250, z1: -152, pre: 2.2 };
export const CANNON = { x: 50, z: -268, dir: V(-Math.cos(0.72), Math.sin(0.72), 0), v: 39.5, target: [-70, -266] };
export const LOOP = { x: -62, z: -118, r: 9, off: 9, w: 7.5 };
export const LIFT = { x: 45, z: -44, top: 24, s: 5 };
const DIRT_BOX = { x0: -235, x1: -85, z0: 120, z1: 280 };

const TRACK = [[262, 170], [262, 60], [262, -60], [262, -165], [238, -243], [172, -262], [122, -226], [128, -168], [168, -122], [160, -72], [107, -50], [87, 0], [120, 44], [176, 54], [192, 98], [152, 134], [98, 140], [78, 190], [110, 244], [180, 264], [240, 238]];
/** The circuit, sampled: { p, t (along), r (to its right), y, bank, w } every ~4 m, going north up the start straight. */
export function trackLine() {
  const c = new THREE.CatmullRomCurve3(TRACK.map(([x, z]) => V(x, 0, z)), true, 'centripetal'), L = c.getLength(), n = Math.round(L / 4), out = [];
  for (let i = 0; i < n; i++) {
    const p = c.getPointAt(i / n), t = c.getTangentAt(i / n).setY(0).normalize(), r = V(-t.z, 0, t.x);
    out.push({ p, t, r, bank: 0, y: 0, w: 7.5 });
  }
  // the north-east corner is banked; one rise to leap over in the infield
  const near = (x, z, a, b) => (q) => 1 - sm(a, b, Math.hypot(q.p.x - x, q.p.z - z));
  const nb = near(226, -236, 42, 78), hump = near(174, -92, 2, 26);
  for (const q of out) { q.bank = nb(q) * 4.2; q.y = hump(q) * 2.4; }
  out.length_ = L; return out;
}

// ------------------------------------------------------------------ building tools
const colour = (g, hex) => { if (g.index) g = g.toNonIndexed(); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); const n = g.attributes.position.count, c = new THREE.Color(hex), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const cyl = (r0, r1, h, y = 0, n = 14) => new THREE.CylinderGeometry(r1, r0, h, n).translate(0, y, 0);
const parts = (...l) => mergeGeometries(l.map(([g, c]) => colour(g, c)));
const lathe = (pts, n = 16) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), n);

// paint on the flat ground, in order: later over earlier. Also fills the mask the tyres and the map read
class Flats {
  constructor() { this.P = []; this.K = []; this.mask = new Uint8Array(600 * 600).fill(GRASS); }
  tri(a, b, c, hex) { const k = new THREE.Color(hex); for (const q of [a, b, c]) { this.P.push(q[0], 0, q[1]); this.K.push(k.r, k.g, k.b); } }
  quad(a, b, c, d, hex) { this.tri(a, b, c, hex); this.tri(a, c, d, hex); }
  // corners in any order round the shape; wound here to face up
  poly(pts, hex, kind) {
    let A = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; A += p[0] * q[1] - q[0] * p[1]; }
    const l = A > 0 ? [...pts].reverse() : pts; for (let i = 1; i < l.length - 1; i++) this.tri(l[0], l[i], l[i + 1], hex);
    if (kind !== undefined) this.fill(pts, kind);
  }
  fill(pts, kind) {
    const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]), x0 = Math.max(-300, Math.floor(Math.min(...xs))), x1 = Math.min(299, Math.ceil(Math.max(...xs))), z0 = Math.max(-300, Math.floor(Math.min(...zs))), z1 = Math.min(299, Math.ceil(Math.max(...zs)));
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const X = x + 0.5, Z = z + 0.5; let s = 0, ok = true; for (let i = 0; i < pts.length && ok; i++) { const p = pts[i], q = pts[(i + 1) % pts.length], c = (q[0] - p[0]) * (Z - p[1]) - (q[1] - p[1]) * (X - p[0]); if (c) { if (s && Math.sign(c) !== s) ok = false; s = Math.sign(c); } } if (ok) this.mask[(z + 300) * 600 + x + 300] = kind; }
  }
  rect(x0, z0, x1, z1, hex, kind) { this.poly([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], hex, kind); }
  disc(x, z, r, hex, kind, n = 40) { this.poly(Array.from({ length: n }, (_, i) => [x + Math.cos(i / n * 6.2832) * r, z + Math.sin(i / n * 6.2832) * r]), hex, kind); }
  ring(x, z, r, w, hex, n = 48) { for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832, q = (t, d) => [x + Math.cos(t) * d, z + Math.sin(t) * d]; this.poly([q(a, r), q(a, r - w), q(b, r - w), q(b, r)], hex); } }
  road(x0, z0, x1, z1, w, hex = C.tar, kind = TAR) { const d = Math.hypot(x1 - x0, z1 - z0), nx = -(z1 - z0) / d * w / 2, nz = (x1 - x0) / d * w / 2; this.poly([[x0 + nx, z0 + nz], [x1 + nx, z1 + nz], [x1 - nx, z1 - nz], [x0 - nx, z0 - nz]], hex, kind); }
  dash(x0, z0, x1, z1, w, hex, on = 3, off = 5) { const d = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / d, uz = (z1 - z0) / d; for (let s = off / 2; s < d - on; s += on + off) this.road(x0 + ux * s, z0 + uz * s, x0 + ux * (s + on), z0 + uz * (s + on), w, hex); }
  chevrons(x, z, yaw, hex = C.acc) { const s = Math.sin(yaw), c = Math.cos(yaw), T = (a, b) => [x + a * c - b * s, z - a * s - b * c]; for (let k = 0; k < 3; k++) { const b = 2.4 - k * 2.4; for (const m of [-1, 1]) this.poly([T(0, b - 1.4), T(m * 2.4, b + 0.5), T(m * 2.4, b + 1.5), T(0, b - 0.4)], hex); } }
  mesh() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.K, 3)); const n = new Float32Array(this.P.length); for (let i = 1; i < n.length; i += 3) n[i] = 1; g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); return g; }
}

// the loose toys: how each kind looks (built once, instanced), its shape and how it behaves
// (d: density-ish mass in kg; fr friction; re bounce; loud: makes a sound of its own when struck)
const ngon = (r, h, n) => { const p = []; for (let i = 0; i < n; i++) { const a = i / n * 6.2832; p.push(Math.cos(a) * r, -h / 2, Math.sin(a) * r, Math.cos(a) * r, h / 2, Math.sin(a) * r); } return p; };
const KINDS = {
  crate: { m: 26, n: 90, snd: 'box', geo: () => parts([box(1.3, 1.3, 1.3), 0xd3a266], [box(1.32, 0.16, 1.32), 0xb98146], [box(0.2, 1.32, 1.32), 0xc39154]), col: (R) => R.cuboid(0.65, 0.65, 0.65) },
  foam: { m: 34, n: 80, snd: 'soft', tint: true, geo: () => parts([box(2.4, 1.2, 1.2), 0xffffff]), col: (R) => R.cuboid(1.2, 0.6, 0.6), re: 0.35 },
  domino: { m: 130, n: 34, snd: 'wood', tint: true, geo: () => parts([box(2.6, 5, 0.6), 0xffffff], [box(2.2, 0.12, 0.64), 0x30333a], ...[[-0.6, 1.4], [0.6, 1.4], [0, -1.2], [-0.6, -1.9], [0.6, -0.5]].flatMap(([x, y]) => [[new THREE.CylinderGeometry(0.24, 0.24, 0.64, 12).rotateX(Math.PI / 2).translate(x, y, 0), 0x30333a]])), col: (R) => R.cuboid(1.3, 2.5, 0.3) },
  pin: { m: 55, n: 10, snd: 'pin', geo: () => { const g = lathe([[0, -2.2], [0.5, -2.2], [0.62, -1.9], [0.86, -0.7], [0.78, 0.1], [0.42, 0.95], [0.38, 1.25], [0.52, 1.75], [0.4, 2.1], [0, 2.25]]); return parts([g, 0xfbf8f2], [cyl(0.44, 0.42, 0.14, 0.98), C.red], [cyl(0.42, 0.4, 0.1, 1.24), C.red]); }, col: (R) => R.convexHull(new Float32Array([...ngon(0.5, 0.01, 8).map((v, i) => i % 3 === 1 ? -2.2 : v), ...ngon(0.86, 0.3, 8).map((v, i) => i % 3 === 1 ? v - 0.7 : v), ...ngon(0.45, 0.5, 8).map((v, i) => i % 3 === 1 ? v + 1.9 : v)])), com: -0.75 },
  barrel: { m: 60, n: 22, snd: 'metal', boom: true, geo: () => parts([cyl(0.62, 0.62, 1.7), C.red], [cyl(0.66, 0.66, 0.1, 0.5), 0x8f2018], [cyl(0.66, 0.66, 0.1, -0.5), 0x8f2018], [cyl(0.64, 0.64, 0.42), C.yel], [cyl(0.5, 0.5, 0.06, 0.85), 0x511], ...[0, 2.1, 4.2].map((a) => [box(0.16, 0.3, 0.05, 0, 0, 0.64).rotateY(a), 0x222222])), col: (R) => R.cylinder(0.85, 0.63) },
  cone: { m: 5, n: 70, snd: 'soft', geo: () => parts([cyl(0.36, 0.07, 0.95, 0.06, 12), C.acc], [cyl(0.27, 0.19, 0.2, 0.12, 12), C.white], [box(0.85, 0.08, 0.85, 0, -0.44, 0), 0xd8641a]), col: (R) => R.cone(0.48, 0.42), com: -0.3 },
  tree: { m: 240, n: 70, snd: 'leaf', geo: () => parts([cyl(0.26, 0.18, 2.4, -1.6, 7), 0x7b5637], [new THREE.IcosahedronGeometry(1.7, 1).scale(1, 1.05, 1).translate(0, 0.8, 0), 0x4f9d46], [new THREE.IcosahedronGeometry(1.15, 1).translate(0.5, 2.1, 0.2), 0x65b554], [cyl(0.7, 0.5, 0.2, -2.75, 8), 0x6d9a4c]), col: (R) => R.cylinder(2.85, 0.42), com: -2.3, extra: (R) => R.ball(1.6).setTranslation(0, 0.9, 0) },
  pine: { m: 240, n: 50, snd: 'leaf', geo: () => parts([cyl(0.24, 0.18, 1.6, -2.1, 7), 0x6b4a30], [cyl(1.6, 0.2, 2.2, -0.5, 9), 0x3b8450], [cyl(1.25, 0.15, 1.9, 0.8, 9), 0x46935a], [cyl(0.85, 0, 1.6, 2, 9), 0x53a267], [cyl(0.7, 0.5, 0.2, -2.8, 8), 0x6d9a4c]), col: (R) => R.cylinder(2.9, 0.42), com: -2.3, extra: (R) => R.cone(2, 1.4).setTranslation(0, 0.6, 0) },
  beach: { m: 14, n: 5, snd: 'ball', re: 0.85, damp: 0.25, geo: () => { const g = new THREE.SphereGeometry(1.7, 24, 14).toNonIndexed(), p = g.attributes.position, out = colour(g, 0xffffff), k = out.attributes.color, cs = [C.red, C.white, C.blue, C.white, C.yel, C.white].map((h) => new THREE.Color(h)); for (let i = 0; i < p.count; i += 3) { const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)), z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)), c = cs[Math.floor((Math.atan2(z, x) / 6.2832 + 0.5) * 5.999)]; for (let j = 0; j < 3; j++) k.setXYZ(i + j, c.r, c.g, c.b); } return out; }, col: (R) => R.ball(1.7) },
  football: { m: 45, n: 1, snd: 'ball', re: 0.75, damp: 0.3, geo: () => { const g = colour(new THREE.IcosahedronGeometry(2.3, 3), C.white), p = g.attributes.position, k = g.attributes.color, dirs = []; const f = 1.618; for (const s of [-1, 1]) for (const t of [-1, 1]) dirs.push(V(0, s, t * f), V(s, t * f, 0), V(t * f, 0, s)); dirs.forEach((d) => d.normalize()); const q = V(0, 0, 0); for (let i = 0; i < p.count; i += 3) { q.set(0, 0, 0); for (let j = 0; j < 3; j++) q.add({ x: p.getX(i + j), y: p.getY(i + j), z: p.getZ(i + j) }); q.normalize(); if (dirs.some((d) => d.dot(q) > 0.94)) for (let j = 0; j < 3; j++) k.setXYZ(i + j, 0.03, 0.03, 0.035); } return g; }, col: (R) => R.ball(2.3) },
  bowl: { m: 700, n: 1, snd: 'stone', re: 0.1, damp: 0.12, geo: () => parts([new THREE.SphereGeometry(1.9, 24, 16), 0x2747a8], ...[[0, 0], [0.5, 0.2], [0.1, 0.6]].map(([a, b]) => [new THREE.SphereGeometry(0.24, 8, 6).translate(Math.sin(a) * 1.78, 1.78 * Math.cos(a) * Math.cos(b), 1.78 * Math.sin(b)), 0x0c1226])), col: (R) => R.ball(1.9) },
  bus: { m: 3600, n: 8, snd: 'metal', tint: true, geo: () => parts([box(2.6, 2.7, 9.6, 0, 0.1, 0), 0xffffff], [box(2.66, 0.9, 8.8, 0, 0.55, 0), 0x1c2733], [box(2.2, 1.1, 9.68, 0, 0.45, 0), 0x1c2733], [box(2.64, 0.18, 9.64, 0, -0.35, 0), 0x2b2d33], ...[-3, 3].flatMap((z) => [-1.1, 1.1].map((x) => [new THREE.CylinderGeometry(0.52, 0.52, 0.45, 14).rotateZ(Math.PI / 2).translate(x, -1.3, z), 0x17181b]))), col: (R) => R.roundCuboid(1.2, 1.55, 4.7, 0.1).setTranslation(0, -0.18, 0), com: -0.6 },
  duck: { m: 90, n: 2, snd: 'duck', re: 0.6, damp: 0.3, geo: () => parts([new THREE.SphereGeometry(1.9, 20, 14).scale(1, 0.78, 1.25), C.yel], [new THREE.SphereGeometry(1.15, 18, 12).translate(0, 1.95, -1.05), C.yel], [new THREE.SphereGeometry(0.62, 12, 8).scale(1.15, 0.32, 1).translate(0, 1.75, -2.2), C.acc], [new THREE.ConeGeometry(0.7, 1.4, 10).rotateX(0.9).translate(0, 0.8, 2.2), C.yel], ...[-1, 1].flatMap((s) => [[new THREE.SphereGeometry(0.2, 10, 8).translate(s * 0.52, 2.35, -1.95), 0x16171a], [new THREE.SphereGeometry(0.95, 12, 8).scale(0.35, 0.55, 1).translate(s * 1.8, 0.2, 0.3), 0xf2b318]])), col: (R) => R.convexHull(new Float32Array(new THREE.SphereGeometry(1.9, 8, 6).scale(0.95, 0.78, 1.25).attributes.position.array)), extra: (R) => R.ball(1.15).setTranslation(0, 1.95, -1.05), com: -0.9 },
  dice: { m: 70, n: 3, snd: 'wood', re: 0.35, geo: () => parts([box(2.6, 2.6, 2.6), C.white], ...(() => { const o = [], d = (x, y, z) => o.push([new THREE.SphereGeometry(0.26, 8, 6).scale(x > 1.2 || x < -1.2 ? 0.2 : 1, Math.abs(y) > 1.2 ? 0.2 : 1, Math.abs(z) > 1.2 ? 0.2 : 1).translate(x, y, z), 0x1d1e22]); d(0, 1.3, 0); for (const s of [-1, 1]) { d(s * 0.6, s * 0.6, 1.3); for (const t of [-1, 0, 1]) d(s * 0.6, -1.3, t * 0.7); for (const t of [-1, 1]) { d(1.3, s * 0.6, t * 0.6); d(s * 0.6, t * 0.6, -1.3); } } d(0, 0, -1.3); for (const t of [-1, 0, 1]) d(-1.3, t * 0.6, t * 0.6); return o; })()), col: (R) => R.roundCuboid(1.2, 1.2, 1.2, 0.1) },
  hay: { m: 60, n: 26, snd: 'soft', geo: () => parts([new THREE.CylinderGeometry(0.95, 0.95, 1.5, 16).rotateZ(Math.PI / 2), 0xe3bb55], [new THREE.CylinderGeometry(0.97, 0.97, 0.1, 16).rotateZ(Math.PI / 2).translate(0.4, 0, 0), 0xc49a3a], [new THREE.CylinderGeometry(0.97, 0.97, 0.1, 16).rotateZ(Math.PI / 2).translate(-0.4, 0, 0), 0xc49a3a]), col: (R) => R.cylinder(0.75, 0.95).setRotation({ x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 }) },
  tyre: { m: 16, n: 90, snd: 'soft', tint: true, re: 0.5, geo: () => parts([lathe([[0.36, -0.2], [0.62, -0.2], [0.7, -0.1], [0.7, 0.1], [0.62, 0.2], [0.36, 0.2], [0.36, -0.2]], 14), 0xffffff]), col: (R) => R.cylinder(0.2, 0.7) },
  snow: { m: 40, n: 9, snd: 'soft', geo: () => parts([new THREE.SphereGeometry(0.95, 14, 10).translate(0, -0.75, 0), 0xffffff], [new THREE.SphereGeometry(0.68, 14, 10).translate(0, 0.55, 0), 0xffffff], [new THREE.SphereGeometry(0.46, 12, 9).translate(0, 1.45, 0), 0xffffff], [new THREE.ConeGeometry(0.09, 0.5, 8).rotateX(-Math.PI / 2).translate(0, 1.45, -0.65), C.acc], [cyl(0.44, 0.44, 0.06, 1.8), 0x222428], [cyl(0.3, 0.3, 0.45, 2.03), 0x222428], ...[-0.16, 0.16].map((x) => [new THREE.SphereGeometry(0.06, 6, 5).translate(x, 1.58, -0.42), 0x16171a]), [new THREE.TorusGeometry(0.5, 0.12, 6, 14).rotateX(Math.PI / 2).translate(0, 1.08, 0), C.red]), col: (R) => R.cylinder(1.7, 0.7), com: -0.9 },
  ballS: { m: 6, n: 60, snd: 'pop', tint: true, re: 0.7, damp: 0.4, geo: () => parts([new THREE.IcosahedronGeometry(0.55, 2), 0xffffff]), col: (R) => R.ball(0.55) },
};

export class PlayWorld {
  // draw: false builds the physics alone. cars: the light cars (fuji-meet.js loadMeet) for the wrecks
  constructor(R, { draw = true, cars = null } = {}) {
    this.R = R; this.draw = draw; this.cars = cars;
    const w = this.w = new R.World({ x: 0, y: -GRAVITY, z: 0 }); w.timestep = 1 / 60;
    this.ev = new R.EventQueue(true); this.on = () => {};
    this.F = new Flats(); this.solids = {}; this.props = []; this.byCol = new Map(); this.kinds = {}; this.pads = []; this.hoops = []; this.tramps = []; this.movers = []; this.panes = []; this.stars = []; this.timers = []; this.t = 0;
    this.track = trackLine(); this.group = draw ? new THREE.Group() : null;
    this._ground(); this._roads(); this._drag(); this._circuit(); this._stunts(); this._smash(); this._dirt(); this._sport(); this._plaza(); this._scatter(); this._stars();
    // let everything find its feet, then remember it as home
    for (let i = 0; i < 90; i++) w.step(); this.ev.clear();
    for (const p of this.props) { p.home = [{ ...p.body.translation() }, { ...p.body.rotation() }]; p.body.sleep(); }
    if (draw) this._meshes();
  }

  // ---- helpers: solids join one mesh per area (so what's out of sight isn't drawn)
  put(g, hex, x = 0, z = 0) { if (!this.draw) return; g = hex === null ? g : colour(g, hex); const k = Math.floor((x + 300) / 150) + ',' + Math.floor((z + 300) / 150); (this.solids[k] || (this.solids[k] = [])).push(g); }
  fixed(desc, f = 0.7, re = 0.05) { return this.w.createCollider(desc.setFriction(f).setRestitution(re)); }
  // a solid block, turned by yaw
  block(w, h, d, x, y, z, hex, yaw = 0, o = {}) {
    const q = new THREE.Quaternion().setFromAxisAngle(UP, yaw); this.put(new THREE.BoxGeometry(w, h, d).applyQuaternion(q).translate(x, y, z), hex, x, z);
    return o.ghost ? null : this.fixed(this.R.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y, z).setRotation(q), o.f);
  }
  post(r, h, x, y, z, hex, o = {}) { this.put(new THREE.CylinderGeometry(r, r, h, o.n || 12).translate(x, y + h / 2, z), hex, x, z); return o.ghost ? null : this.fixed(this.R.ColliderDesc.cylinder(h / 2, r).setTranslation(x, y + h / 2, z)); }
  // a strip of surface through rows of points [left, right]: trimesh and mesh
  sheet(rows, hex, o = {}) {
    const P = [], I = [], n = rows[0].length; rows.forEach((r) => r.forEach((p) => P.push(p.x, p.y, p.z)));
    for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + n; I.push(a, a + 1, b, a + 1, b + 1, b); }
    const mid = rows[rows.length >> 1][0];
    if (this.draw) for (const flip of o.both ? [0, 1] : [0]) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); const ix = [...I]; if (flip) for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } g.setIndex(ix); g.computeVertexNormals(); const ng = colour(g, hex);
      if (o.stripe) { const k = ng.attributes.color, c2 = new THREE.Color(o.stripe), per = (n - 1) * 6; for (let i = 0; i < k.count; i++) if (Math.floor(i / per / (o.every || 1)) % 2) k.setXYZ(i, c2.r, c2.g, c2.b); } this.put(ng, null, mid.x, mid.z); }
    return o.ghost ? null : this.fixed(this.R.ColliderDesc.trimesh(new Float32Array(P), new Uint32Array(I), this.R.TriMeshFlags.FIX_INTERNAL_EDGES), o.f ?? 0.5);
  }
  // a ramp whose top follows profile [[along, height], ...], going along yaw from (x, z); solid underneath
  ramp(prof, w, x, z, yaw, hex, o = {}) {
    const s = Math.sin(yaw), c = Math.cos(yaw), T = (a, y, d) => V(x + a * c - d * s, y, z - a * s - d * c), hw = w / 2;
    const top = prof.map(([d, y]) => [T(-hw, y + 0.005, d), T(hw, y + 0.005, d)]); this.sheet(top, hex, o);
    for (const m of [-1, 1]) this.sheet(prof.map(([d, y]) => { const a = T(m * hw, y, d), b = T(m * hw, -0.05, d); return m > 0 ? [a, b] : [b, a]; }), o.side || C.dark);
    const cap = (d, y, f) => { if (y > 0.05) { const a = T(-hw, y, d), b = T(hw, y, d), a2 = T(-hw, -0.05, d), b2 = T(hw, -0.05, d); this.sheet(f ? [[a, b], [a2, b2]] : [[a2, b2], [a, b]], o.side || C.dark); } };
    const e = prof[prof.length - 1]; cap(e[0], e[1], true); cap(prof[0][0], prof[0][1], false);
  }
  prop(kind, x, y, z, o = {}) {
    const K = KINDS[kind], R = this.R, T = this.kinds[kind] || (this.kinds[kind] = { kind, K, list: [] });
    const q = o.q || new THREE.Quaternion().setFromAxisAngle(UP, o.yaw || 0);
    const b = this.w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation(q).setLinearDamping(K.damp ?? 0.08).setAngularDamping((K.damp ?? 0.1) * 1.5));
    const set = (d, k) => { d.setFriction(K.fr ?? 0.6).setRestitution(K.re ?? 0.12); if (k) d.setDensity(0.001); else if (K.com !== undefined) { const I = K.m * 1.1; d.setMassProperties(K.m, { x: 0, y: K.com, z: 0 }, kind === 'bus' ? { x: K.m * 8, y: K.m * 8, z: K.m * 1.6 } : { x: I, y: I * 0.5, z: I }, { x: 0, y: 0, z: 0, w: 1 }); } else d.setMass(K.m); d.setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(K.m * 60); return this.w.createCollider(d, b); };
    const p = { kind, K, body: b, i: T.list.length, r: 1, tint: o.tint ?? (K.tint ? FUN[T.list.length % FUN.length] : 0xffffff), moved: false, gone: false, tag: o.tag, zone: o.zone };
    for (const c of [set(K.col(R.ColliderDesc)), ...(K.extra ? [set(K.extra(R.ColliderDesc), true)] : [])]) this.byCol.set(c.handle, p);
    T.list.push(p); this.props.push(p); return p;
  }
  surface(x, z, col) { if (col === this.gc || col === this.dirtCol || this.groundSet.has(col.handle)) return LOOSE[this.kindAt(x, z)]; return 0; }
  kindAt(x, z) { const i = Math.floor(x + 300), j = Math.floor(z + 300); return i < 0 || j < 0 || i > 599 || j > 599 ? OUT : this.F.mask[j * 600 + i]; }

  // ---- the island
  _ground() {
    const { R, F } = this, H = HALF, r = CORNER, g = [];
    this.groundSet = new Set(); const add = (d) => { const c = this.fixed(d, 0.75); this.groundSet.add(c.handle); return c; };
    add(R.ColliderDesc.cuboid(H, 3, H - r).setTranslation(0, -3, 0)); add(R.ColliderDesc.cuboid(H - r, 3, H).setTranslation(0, -3, 0));
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) add(R.ColliderDesc.cylinder(3, r).setTranslation(sx * (H - r), -3, sz * (H - r)));
    // its outline
    this.edge = (d) => { const o = []; for (let k = 0; k < 4; k++) for (let i = 0; i <= 12; i++) { const a = (k + i / 12) * Math.PI / 2; o.push([Math.sign(Math.cos((k + 0.5) * Math.PI / 2)) * (H - r) + Math.cos(a) * (r + d), Math.sign(Math.sin((k + 0.5) * Math.PI / 2)) * (H - r) + Math.sin(a) * (r + d)]); } return o; };
    const e0 = this.edge(0), e1 = this.edge(-9);
    F.mask.fill(OUT); F.fill(e0, SAND); F.fill(e1, GRASS); this.outline = [e0, e1]; void g;
    // the shore: sand sloping into the sea
    if (this.draw) { const n = e0.length, lo = this.edge(7); for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = e0[i], b = e0[j], c = lo[j], d = lo[i], q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([a[0], 0, a[1], b[0], 0, b[1], c[0], SEA - 1, c[1], a[0], 0, a[1], c[0], SEA - 1, c[1], d[0], SEA - 1, d[1]], 3)); q.computeVertexNormals(); if (q.attributes.normal.getY(0) < 0) { const p = q.attributes.position.array; for (let k = 0; k < 18; k += 9) for (let m = 0; m < 3; m++) { const t = p[k + 3 + m]; p[k + 3 + m] = p[k + 6 + m]; p[k + 6 + m] = t; } q.computeVertexNormals(); } this.put(q, 0xdcc48c, a[0], a[1]); } }
  }
  _roads() {
    const F = this.F;
    F.disc(0, 0, 40, C.tar, TAR, 56); F.ring(0, 0, 39, 0.5, C.line, 64);
    F.road(0, -36, -20, -122, 13); F.road(-28, -26, -62, -62, 11); F.road(-62, -58, -62, -200, 11); F.road(-20, -200, -20, -262, 13); F.road(-62, -198, -20, -230, 11); F.road(33, -20, 45, -40, 11);
    F.road(-38, 6, -80, 14, 12); F.road(30, 26, 70, 40, 11); F.road(66, 38, 92, 30, 11); F.road(-24, 32, -58, 62, 11); F.road(-68, 58, -68, 145, 11); F.road(-70, 140, -45, 150, 11); F.road(-68, 142, -82, 200, 11); F.road(-45, 148, 26, 146, 11);
    F.road(-225, 14, -248, 14, 12); F.road(-80, 60, -80, 100, 10); F.road(-80, 104, -250, 104, 12); F.road(-20, -258, 60, -268, 12); F.road(50, -268, 100, -262, 12); F.road(-240, -240, -120, -238, 12); F.road(-120, -238, -20, -258, 12); F.road(-120, -110, -66, -72, 11);
  }
  pad(x, z, yaw, v = 13) { this.F.chevrons(x, z, yaw); this.pads.push({ x, z, dir: V(-Math.sin(yaw), 0, -Math.cos(yaw)), v, t: 0 }); }
  hoop(x, y, z, yaw, r = 4.6) { this.hoops.push({ p: V(x, y, z), n: V(-Math.sin(yaw), 0, -Math.cos(yaw)), r, side: 0, t: -9, yaw }); }
  tyres(x, z, n = 3, tint) { for (let i = 0; i < n; i++) this.prop('tyre', x, 0.21 + i * 0.41, z, { tint: tint ?? (i % 2 ? C.white : 0x24262b) }); }

  _drag() {
    const F = this.F, { x, rx, z0, z1 } = DRAG, m = (x + rx) / 2;
    F.rect(m - 10, -272, m + 10, 284, C.tar, TAR); F.rect(m - 9.8, -272, m - 9.4, 284, C.line); F.rect(m + 9.4, -272, m + 9.8, 284, C.line); F.dash(m, z0 - 4, m, -262, 0.35, C.line, 6, 6);
    F.rect(m - 9.4, z0 - 0.6, m + 9.4, z0, C.line); for (const cx of [x, rx]) { F.rect(cx - 2.4, z0 + 0.6, cx + 2.4, z0 + 7, 0x5b5f68); F.rect(cx - 2.4, z0 + 0.6, cx + 2.4, z0 + 0.9, C.acc); }
    for (let i = 0; i < 16; i++) for (let j = 0; j < 3; j++) F.rect(m - 9.4 + i * 1.175, z1 + j * 1.175, m - 9.4 + (i + 1) * 1.175, z1 + (j + 1) * 1.175, (i + j) % 2 ? C.line : 0x15161a);
    // gantries, the lights' tree, a grandstand and a wall of soft blocks to stop in
    for (const z of [z0 - 14, z1]) { for (const s of [-1, 1]) this.post(0.35, 8, m + s * 11.5, 0, z, C.steel); this.block(24, 1.5, 0.8, m, 8, z, z === z1 ? C.dark : C.acc, 0, { ghost: true }); }
    this.block(0.5, 5, 0.5, m, 2.5, z0 - 5, C.dark); this.block(3, 3.6, 0.4, m, 4.2, z0 - 5, C.dark);
    this.treeLights = [0, 1, 2, 3].flatMap((i) => [-0.8, 0.8].map((dx) => ({ x: m + dx, y: 5.5 - i * 0.85, z: z0 - 4.74, i })));
    for (let i = 0; i < 4; i++) this.block(2, 0.9 + i * 0.9, 70, m + 15 + i * 2, (0.9 + i * 0.9) / 2, 170, i % 2 ? 0x565b66 : 0x6a707c);
    let k = 0; for (let y = 0; y < 4; y++) for (let i = 0; i < 7; i++) this.prop('foam', m - 7.6 + i * 2.5 + (y % 2) * 0.4, 0.62 + y * 1.21, -262, { tint: FUN[k++ % 7], zone: 'drag' });
    this.block(22, 3, 1.2, m, 1.5, -276, C.acc);
  }

  _circuit() {
    const F = this.F, T = this.track, n = T.length, at = (q, d) => [q.p.x + q.r.x * d, q.p.z + q.r.z * d];
    for (const [hw, hex, kind] of [[8.7, 0, undefined], [7.5, C.tar, TAR]]) for (let i = 0; i < n; i++) {
      const a = T[i], b = T[(i + 1) % n], c = hex || ((i >> 0) % 2 ? C.acc : C.line); F.poly([at(a, -hw), at(b, -hw), at(b, hw), at(a, hw)], c, kind ?? TAR);
    }
    for (let i = 0; i < n; i += 4) { const a = T[i], b = T[(i + 1) % n]; F.poly([at(a, -0.18), at(b, -0.18), at(b, 0.18), at(a, 0.18)], C.line); }
    // the parts that leave the ground: the banked corner and the leap
    let run = []; const flush = () => { if (run.length > 1) {
      const row = (q, inner) => { void inner; const cr = Math.sign(q.turn) || 1, o = []; for (let k = 0; k <= 6; k++) { const d = -7.5 + k * 2.5, out = clamp((cr > 0 ? -d : d) / 7.5, -1, 1), y = q.y + q.bank * ((out + 1) / 2) ** 1.4; const [x, z] = at(q, d); o.push(V(x, y + 0.02, z)); } return o; };
      const rows = run.map((q) => row(q)); this.sheet(rows, C.tar, { f: 0.6 });
      for (const e of [0, 6]) this.sheet(rows.map((r, i) => { const q = run[i], s = e ? 1 : -1, [x, z] = at(q, s * (7.5 + r[e].y * 1.2)); const lo = V(x, -0.05, z); return e ? [r[e], lo] : [lo, r[e]]; }), 0x6faa4b);
      for (const e of [0, 6]) this.sheet(rows.map((r, i) => { const q = run[i], s = e ? -1 : 1, a = r[e].clone().add(V(0, 0.03, 0)), b = a.clone().addScaledVector(q.r, s * 0.8); b.y = r[e ? 5 : 1].y * 0.32 + r[e].y * 0.68 + 0.03; return e ? [b, a] : [a, b]; }), C.acc, { ghost: true, stripe: C.line });
    } run = []; };
    T.forEach((q, i) => { const a = T[(i - 3 + n) % n], b = T[(i + 3) % n]; q.turn = a.t.x * b.t.z - a.t.z * b.t.x; });
    for (let i = 0; i < n; i++) if (T[i].bank > 0.03 || T[i].y > 0.02) run.push(T[i]); else flush(); flush();
    // start line and its bridge
    const s = this.startIdx = T.reduce((b, q, i) => Math.hypot(q.p.x - 262, q.p.z - 60) < Math.hypot(T[b].p.x - 262, T[b].p.z - 60) ? i : b, 0), q = T[s];
    for (let i = 0; i < 12; i++) for (let j = 0; j < 2; j++) F.rect(q.p.x - 7.2 + i * 1.2, q.p.z + j * 1.2, q.p.x - 7.2 + (i + 1) * 1.2, q.p.z + (j + 1) * 1.2, (i + j) % 2 ? C.line : 0x15161a);
    for (const e of [-1, 1]) this.post(0.5, 7.5, q.p.x + e * 9.6, 0, q.p.z, C.steel); this.block(20.4, 1.9, 1, q.p.x, 7.4, q.p.z, C.acc, 0, { ghost: true }); this.block(18, 1.1, 1.06, q.p.x, 7.4, q.p.z, C.dark, 0, { ghost: true });
    for (let i = 0; i < 6; i++) this.block(4.6, 3, 8, 283, 1.5, 20 + i * 10, i % 2 ? 0xe8e5de : 0xd9d5cc); this.block(5, 0.3, 62, 282.8, 3.1, 45, C.acc);
    // tyre stacks on the outside of the quick corners, hay at the slow ones
    for (let i = 0; i < n; i++) { const t = T[i], k = Math.abs(t.turn); if (k > 0.42 && i % 3 === 0 && !t.bank && !t.y) { const [x, z] = at(t, -Math.sign(t.turn) * 11); if (this.kindAt(x, z) === GRASS) { if (i % 2) this.tyres(x, z, 3, undefined); else this.prop('hay', x, 0.96, z, { yaw: Math.atan2(t.t.x, t.t.z) + Math.PI / 2 }); } } }
    this.pad(262, -20, 0); this.pad(262, 150, 0);
  }

  _stunts() {
    const F = this.F, R = this.R;
    // ---- the bus jump
    const kick = [], KL = 18, KH = 5.4; for (let i = 0; i <= 12; i++) { const u = i / 12; kick.push([u * KL, KH * u * u * (1.55 - 0.55 * u)]); }
    this.ramp(kick, 10, -20, -118, 0, C.acc, { stripe: 0xff9a50 }); for (const x of [-20, 45]) for (let y = 0; y < 3; y++) for (let i = 0; i < 6; i++) this.prop('foam', x - 6.2 + i * 2.5 + (y % 2) * 0.5, 0.62 + y * 1.21, -283, {});
    for (let i = 0; i < 7; i++) this.prop('bus', -20, 1.85, -141.5 - i * 5.0, { yaw: Math.PI / 2, zone: 'jump' });
    this.ramp([[0, 5], [2, 5], [8, 4.3], [16, 2.4], [24, 0.8], [32, 0]], 13, -20, -178, 0, C.blue, { stripe: 0x5a9dea }); this.hoop(-20, 12.5, -155, 0, 5.4);
    // ---- the loop: a ribbon that comes round beside itself
    { const L = LOOP, rows = [], rl = [[], []], N = 56; for (let i = 0; i <= N; i++) { const a = i / N * Math.PI * 2, x = L.x - L.off / 2 + L.off * (a / 6.2832), y = L.r * (1 - Math.cos(a)) + 0.01, z = L.z - L.r * Math.sin(a), nn = V(0, Math.cos(a), Math.sin(a)); rows.push([V(x - L.w / 2, y, z), V(x + L.w / 2, y, z)]); for (const s of [0, 1]) { const e = rows[i][s]; rl[s].push([e.clone(), e.clone().addScaledVector(nn, 0.8)]); } }
      this.sheet(rows, C.acc, { both: true, stripe: 0xffa35e, every: 2 }); for (const s of [0, 1]) this.sheet(rl[s], C.white, { both: true });
      for (const s of [-1, 1]) for (const dz of [-1, 1]) { const x = L.x + s * (L.off / 2 + L.w / 2 + 1.1); this.post(0.4, L.r * 2 + 0.8, x, 0, L.z + dz * 7, C.steel); } for (const s of [-1, 1]) this.block(0.7, 0.7, 14.8, L.x + s * (L.off / 2 + L.w / 2 + 1.1), L.r * 2 + 0.8, L.z, C.steel, 0, { ghost: true }); this.block(20, 0.7, 0.7, L.x, L.r * 2 + 1.1, L.z, C.steel, 0, { ghost: true });
      this.pad(L.x - L.off / 2, L.z + 22, 0, 16); this.pad(L.x - L.off / 2, L.z + 34, 0, 12); }
    // ---- the half-pipe
    { const hw = 8, r = 7.5, z0 = -112, z1 = -226, prof = []; for (let i = 10; i >= 0; i--) { const a = i / 10 * 1.36; prof.push([-hw - r * Math.sin(a), r * (1 - Math.cos(a))]); } for (let i = 0; i <= 10; i++) { const a = i / 10 * 1.36; prof.push([hw + r * Math.sin(a), r * (1 - Math.cos(a))]); }
      const rows = []; for (let k = 0; k <= 12; k++) { const z = z0 + (z1 - z0) * k / 12; rows.push(prof.map(([x, y]) => V(-120 + x, y + 0.015, z))); } this.sheet(rows, 0x39a9c4, { stripe: 0x45b7d1, f: 0.4 });
      const top = prof[0][1]; for (const s of [-1, 1]) { const ex = -120 + s * (hw + r * Math.sin(1.36)); this.block(5, 0.4, 114, ex + s * 2.55, top - 0.2, -169, C.dark); this.block(0.25, 0.25, 114, ex + s * 0.05, top + 0.02, -169, C.white, 0, { ghost: true }); for (let i = 0; i < 8; i++) this.block(0.4, top - 0.4, 0.4, ex + s * 4.6, (top - 0.4) / 2, z0 - 3 - i * 15.4, C.steel); this.sheet([[V(ex, top, z0), V(ex + s * 5, top, z0)], [V(ex, 0, z0), V(ex + s * 5, 0, z0)]], C.dark, { both: true, ghost: true });
        // a way up onto the deck
        this.ramp([[0, 0], [20, top]], 4.8, ex + s * 2.6, z0 + 20, 0, C.yel); } this.pad(-120, -118, 0, 10); }
    // ---- trampolines
    for (const [z, c] of [[-72, C.pink], [-94, C.teal], [-116, C.vio]]) { this.tramps.push({ x: 15, z, r: 5, t: -9 }); this.put(new THREE.CylinderGeometry(5.5, 5.8, 0.5, 32).translate(15, 0.25, z), C.dark, 15, z); this.put(new THREE.CylinderGeometry(5, 5, 0.1, 32).translate(15, 0.5, z), c, 15, z); this.put(new THREE.CylinderGeometry(2.4, 2.4, 0.04, 32).translate(15, 0.58, z), C.white, 15, z); this.ramp([[0, 0], [2.4, 0.5]], 8, 15, z + 7.4, 0, C.dark); this.fixed(R.ColliderDesc.cylinder(0.26, 5.6).setTranslation(15, 0.26, z)); }
    // ---- the sky ramp: a lift up, a long run down, a kick at the end
    { const L = LIFT, x = L.x, s = L.s, H = L.top, dz = -(L.z - s), prof = []; void dz;
      for (let i = 0; i <= 30; i++) { const u = i / 30, d = 3 + u * 74; let y; if (u < 0.12) y = H - 0.6 * (u / 0.12) ** 2; else if (u < 0.62) y = H - 0.6 - (H - 4.2) * ((u - 0.12) / 0.5) ** 1.0 * 1; else { const q = (u - 0.62) / 0.38; y = 3.6 - 5.2 * q + 6.3 * q * q; } prof.push([d, y]); }
      // ease the corners between the parts so the run is smooth
      for (let pass = 0; pass < 6; pass++) for (let i = 1; i < prof.length - 1; i++) prof[i][1] = (prof[i - 1][1] + prof[i][1] * 2 + prof[i + 1][1]) / 4;
      prof.unshift([0, H]); const zt = L.z - s - 0.15; this.ramp(prof, 11, x, zt, 0, C.vio, { stripe: 0x9670dc, every: 2, side: 0x4b3a86 });
      for (const e of [-1, 1]) this.sheet(prof.map(([d, y]) => { const a = V(x + e * 5.6, y, zt - d), b = V(x + e * 5.6, y + 1.1, zt - d); return [a, b]; }), C.white, { both: true });
      this.hoop(x, prof[prof.length - 1][1] + 7, zt - 77 - 16, 0, 5.2);
      const b = this.lift = { body: this.w.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(x, 0.12, L.z)), y: 0.12, state: 'down', t: 0 };
      const mk = (hx, hy, hz, px, py, pz) => this.w.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(px, py, pz).setFriction(0.9), b.body); mk(5.4, 0.12, s, 0, 0, 0); for (const e of [-1, 1]) mk(0.12, 0.6, s, e * 5.4, 0.6, 0);
      for (const e of [-1, 1]) for (const f of [-1, 1]) this.post(0.35, H + 4, x + e * 6.2, 0, L.z + f * (s - 0.4), C.steel); this.block(13, 0.6, 0.6, x, H + 4, L.z + s - 0.4, C.acc, 0, { ghost: true }); this.block(13, 0.6, 0.6, x, H + 4, L.z - s + 0.4, C.acc, 0, { ghost: true });
      F.rect(x - 5.6, L.z - s, x + 5.6, L.z + s, C.dark); this.ramp([[0, 0], [2, 0.24]], 10.8, x, L.z + s + 2.02, 0, C.yel); }
    // ---- the cannon and its target
    { const K = CANNON, a = Math.atan2(K.dir.y, -K.dir.x), g = new THREE.Group(); void g; const q = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.PI / 2 - a), len = 15, mid = V(K.x, 0, K.z).addScaledVector(K.dir, 5.5).add(V(0, 2.8, 0));
      const tube = (r0, r1, l, off, hex, both) => { const c = new THREE.CylinderGeometry(r1, r0, l, 28, 1, true).applyQuaternion(q).translate(mid.x + K.dir.x * off, mid.y + K.dir.y * off, mid.z); this.put(c.clone(), hex, K.x, K.z); if (both) { const i = c.index.array; for (let k = 0; k < i.length; k += 3) { const t = i[k]; i[k] = i[k + 1]; i[k + 1] = t; } c.computeVertexNormals(); this.put(c, 0x17181b, K.x, K.z); } };
      tube(3.4, 3.1, len, 0, 0x33363e, true); tube(3.7, 3.7, 1.2, len / 2 - 0.3, C.acc); tube(3.75, 3.75, 0.9, 0, C.acc); tube(3.75, 3.75, 0.9, -len / 2 + 1, C.acc);
      for (const s of [-1, 1]) { this.put(new THREE.CylinderGeometry(3.2, 3.2, 0.7, 24).rotateX(Math.PI / 2).translate(K.x + 1, 3, K.z + s * 4.4), C.wood, K.x, K.z); this.put(new THREE.CylinderGeometry(1, 1, 0.9, 16).rotateX(Math.PI / 2).translate(K.x + 1, 3, K.z + s * 4.4), C.acc, K.x, K.z); this.fixed(R.ColliderDesc.cuboid(3, 3, 0.4).setTranslation(K.x + 1, 3, K.z + s * 4.4)); }
      F.disc(K.x + 9, K.z, 5, C.dark, TAR); F.chevrons(K.x + 9, K.z, Math.PI / 2); const [tx, tz] = K.target; [[17, C.white], [13, C.red], [9, C.white], [5, C.red], [2, C.yel]].forEach(([r, c]) => F.disc(tx, tz, r, c, TAR, 44)); }
    // small ramps to find
    for (const [x, z, yaw, c] of [[-92, -190, 2.4, C.teal], [30, -240, -2.2, C.pink], [-200, -130, 0.4, C.yel], [-195, -190, 2.8, C.red]]) { this.ramp([[0, 0], [3, 0.35], [6, 1.1], [9, 2.3]], 6, x, z, yaw, c); }
    this.hoop(-200 - Math.sin(0.4) * 20, 6, -130 - Math.cos(0.4) * 20, 0.4, 4.4);
  }

  _smash() {
    const F = this.F, R = this.R; F.rect(-225, -66, -78, 92, 0x6a6d74, TAR); for (let i = -220; i < -80; i += 14) F.rect(i, -66, i + 0.25, 92, 0x74777f);
    const wall = (kind, x, z, w, h, yaw, o = {}) => { const S = kind === 'foam' ? [2.42, 1.21] : [1.32, 1.31], c = Math.cos(yaw), s = Math.sin(yaw); for (let y = 0; y < h; y++) for (let i = 0; i < w - (o.pyr ? y : 0); i++) { const d = (i - (w - 1) / 2) * S[0] + (o.pyr ? y * S[0] / 2 : (kind === 'foam' && y % 2 ? S[0] / 2 : 0)); this.prop(kind, x + d * c, S[1] * (y + 0.5) + 0.01, z - d * s, { yaw, tint: o.tint, zone: 'smash' }); } };
    wall('crate', -118, 14, 7, 7, Math.PI / 2, { pyr: true }); wall('foam', -140, 14, 5, 5, Math.PI / 2); wall('crate', -118, -40, 6, 5, 0.5); wall('crate', -205, 70, 5, 4, 0.9); wall('foam', -170, 78, 6, 4, 0);
    // barrels that go bang: a cluster under a tower, and strays
    for (const [x, z] of [[-190, -30], [-188.4, -31], [-191.5, -31.2], [-190, -33], [-186.8, -28.6], [-193, -28.4], [-160, -52], [-158.4, -52.8], [-100, 60], [-101.5, 61], [-100.4, 62.6], [-214, 20], [-214, 22], [-212.4, 21]]) this.prop('barrel', x, 0.86, z, { zone: 'smash' });
    for (let y = 0; y < 5; y++) for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) this.prop('crate', -190 + dx * 1.4 + (y % 2 ? 0.05 : 0), 1.32 * (y + 0.5) + 0.01, -42 + dz * 1.4, { zone: 'smash' });
    // panes of sugar glass to drive through
    for (let i = 0; i < 6; i++) { const x = -150 - i * 7, z = -14; for (const s of [-1, 1]) this.block(0.5, 5.4, 0.5, x, 2.7, z + s * 4.2, C.steel); this.block(0.5, 0.5, 8.9, x, 5.4, z, C.steel, 0, { ghost: true }); this.panes.push({ x, z, w: 8, h: 5, up: true, t: 0 }); }
    // cars nobody minds about
    if (this.cars) { const ids = Object.keys(this.cars); [[-160, 40, 0.3], [-166, 46, 1.9], [-154, 48, 2.6], [-100, -20, 1.2], [-205, -8, 0.2], [-128, 66, 2.2], [-180, 30, 0.9]].forEach(([x, z, yaw], i) => this.wreck(ids[i % ids.length], x, z, yaw, FUN[(i * 3 + 1) % 7])); }
    // the wrecking ball
    { const x = -176, z = 52; for (const s of [-1, 1]) { this.post(0.6, 15, x, 0, z + s * 11, C.yel); this.block(5, 0.6, 1.6, x, 0.3, z + s * 11, C.dark); } this.block(0.9, 0.9, 23, x, 15, z, C.yel, 0, { ghost: true });
      const an = this.w.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(x, 14.6, z)), b = this.w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x, 3, z).setLinearDamping(0.02).setAngularDamping(0.4).setCanSleep(false)); this.w.createCollider(R.ColliderDesc.ball(1.9).setMass(2600).setFriction(0.4).setRestitution(0.3), b);
      this.w.createImpulseJoint(R.JointData.spherical({ x: 0, y: 0, z: 0 }, { x: 0, y: 11.6, z: 0 }), an, b, true); b.setLinvel({ x: 9, y: 0, z: 0 }, true); this.wb = { b, x, y: 14.6, z }; }
    // the sweeper: two padded arms going round
    { const b = this.w.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(-96, 1.1, -48)); this.w.createCollider(R.ColliderDesc.cuboid(11, 0.7, 0.7).setFriction(0.3).setRestitution(0.9), b); this.movers.push({ b, kind: 'sweep', x: -96, y: 1.1, z: -48, w: 1.7, a: 0 }); this.post(1.1, 2.6, -96, 0, -48, C.dark); F.disc(-96, -48, 12, 0x7a5560, TAR); F.ring(-96, -48, 12, 0.6, C.yel); }
  }
  wreck(id, x, z, yaw, tint) {
    const K = this.cars[id], g = K.geo; if (!g.boundingBox) g.computeBoundingBox(); const b = g.boundingBox, h = b.max.y, L = (b.max.z - b.min.z) / 2 - 0.05, W = (b.max.x - b.min.x) / 2 - 0.12, zc = (b.max.z + b.min.z) / 2, k = 'car_' + id;
    KINDS[k] || (KINDS[k] = { m: 850, n: 3, snd: 'metal', wreck: id, geo: () => null, com: 0.45, col: (R) => R.roundCuboid(W - 0.1, h * 0.29 - 0.1, L - 0.1, 0.1).setTranslation(0, h * 0.29 + 0.02, zc), extra: (R) => R.roundCuboid(W * 0.7 - 0.1, h * 0.2 - 0.1, L * 0.42 - 0.1, 0.1).setTranslation(0, h * 0.78, zc + 0.2) });
    const p = this.prop(k, x, 0.03, z, { yaw, tint, zone: 'smash' }); p.body.collider(0).setMassProperties(850, { x: 0, y: 0.45, z: zc }, { x: 1400, y: 1500, z: 420 }, { x: 0, y: 0, z: 0, w: 1 }); return p;
  }

  _dirt() {
    const B = DIRT_BOX, F = this.F, R = this.R, cx = (B.x0 + B.x1) / 2, cz = (B.z0 + B.z1) / 2, W = B.x1 - B.x0, D = B.z1 - B.z0;
    F.rect(B.x0, B.z0, B.x1, B.z1, C.dirt, DIRT);
    const g = (x, z, px, pz, r, h) => h * Math.exp(-((x - px) ** 2 + (z - pz) ** 2) / (r * r)), flat = (x, z, px, pz, a, wx, wz, h) => { const c = Math.cos(a), s = Math.sin(a), u = (x - px) * c - (z - pz) * s, v = (x - px) * s + (z - pz) * c; return h * sm(wx, wx * 0.35, Math.abs(u)) * sm(wz, wz * 0.75, Math.abs(v)); };
    const H = this.dirtH = (x, z) => {
      if (x <= B.x0 || x >= B.x1 || z <= B.z0 || z >= B.z1) return 0;
      const e = Math.min(sm(0, 14, x - B.x0), sm(0, 14, B.x1 - x), sm(0, 14, z - B.z0), sm(0, 14, B.z1 - z));
      let h = 0.35 + 0.3 * Math.sin(x * 0.21) * Math.cos(z * 0.18) + g(x, z, -200, 160, 26, 11) + g(x, z, -130, 250, 22, 8) + g(x, z, -205, 245, 18, 6) + g(x, z, -165, 205, 15, 4.5) - g(x, z, -200, 160, 9, 2.5);
      h += Math.max(flat(x, z, -112, 170, 0, 12, 9, 3), flat(x, z, -140, 170, 0, 12, 9, 3.6), flat(x, z, -160, 262, 0, 11, 8, 2.8));                 // table-tops
      if (z > 188 && z < 204 && x > -145 && x < -95) h += 0.55 * (0.5 - 0.5 * Math.cos((x + 145) / 50 * Math.PI * 2 * 9)) * sm(188, 191, z) * sm(204, 201, z);     // whoops
      return Math.max(0, h * e - 0.02);
    };
    const nx = 100, nz = 106, hs = new Float32Array((nx + 1) * (nz + 1)); for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) hs[i * (nz + 1) + j] = H(B.x0 + W * i / nx, B.z0 + D * j / nz);
    this.dirtCol = this.fixed(R.ColliderDesc.heightfield(nz, nx, hs, { x: W, y: 1, z: D }).setTranslation(cx, 0, cz), 0.8); this.groundSet.add(this.dirtCol.handle);
    if (this.draw) { const gg = new THREE.PlaneGeometry(W, D, nx, nz).rotateX(-Math.PI / 2).translate(cx, 0, cz), p = gg.attributes.position, k = new Float32Array(p.count * 3), c1 = new THREE.Color(0xa86f3e), c2 = new THREE.Color(0xcf9a5e), c = new THREE.Color(); for (let i = 0; i < p.count; i++) { const h = H(p.getX(i), p.getZ(i)); p.setY(i, h - (h < 0.02 ? 0.04 : 0)); c.lerpColors(c1, c2, clamp(h / 7 + 0.15 * Math.sin(p.getX(i) * 1.7) * Math.sin(p.getZ(i) * 1.3) + 0.2, 0, 1)); c.toArray(k, i * 3); } gg.setAttribute('color', new THREE.BufferAttribute(k, 3)); gg.deleteAttribute('uv'); gg.computeVertexNormals(); this.dirtGeo = gg; }
    for (const [x, z] of [[-90, 130], [-90, 134], [-230, 125], [-226, 125], [-150, 126], [-146, 126], [-95, 272], [-99, 272], [-180, 230], [-182, 233]]) this.prop('hay', x, H(x, z) + 1, z, { yaw: x });
  }

  _sport() {
    const F = this.F;
    // ---- football
    { const x0 = -52, x1 = 44, z0 = 66, z1 = 118, cz = 92, cx = -4; F.rect(x0, z0, x1, z1, 0x5fae49, GRASS); for (let i = 0; i < 6; i++) F.rect(x0 + i * 16, z0, x0 + i * 16 + 8, z1, 0x69b952); const L = (a, b, c, d) => F.rect(a, b, c, d, C.line); L(x0, z0, x1, z0 + 0.4); L(x0, z1 - 0.4, x1, z1); L(x0, z0, x0 + 0.4, z1); L(x1 - 0.4, z0, x1, z1); L(cx - 0.2, z0, cx + 0.2, z1); F.ring(cx, cz, 9, 0.4, C.line); for (const s of [0, 1]) { const a = s ? x1 - 13 : x0; L(a, cz - 14, a + 13, cz - 13.6); L(a, cz + 13.6, a + 13, cz + 14); L(s ? a : a + 12.6, cz - 14, s ? a + 0.4 : a + 13, cz + 14); }
      this.goals = []; for (const s of [-1, 1]) { const x = s < 0 ? x0 : x1; for (const e of [-1, 1]) this.post(0.32, 6, x, 0, cz + e * 8.5, C.white); this.block(0.6, 0.6, 17.6, x, 6.2, cz, C.white); this.block(0.3, 6, 17, x + s * 5.4, 3, cz, 0xd7dbe0); for (const e of [-1, 1]) this.block(5.2, 6, 0.3, x + s * 2.8, 3, cz + e * 8.6, 0xd7dbe0); this.goals.push({ x, s, z: cz }); }
      this.ball = this.prop('football', cx, 2.32, cz, { tag: 'football' }); this.ballT = 0; }
    // ---- bowling
    { const x = -45, z0 = 152, z1 = 272; F.rect(x - 6.5, z0, x + 6.5, z1, 0xd9a565, TAR); for (let i = 0; i < 7; i++) F.rect(x - 6.5 + i * 1.86, z0, x - 6.4 + i * 1.86, z1, 0xc08c4e); for (const s of [-1, 1]) this.block(0.6, 0.9, z1 - z0, x + s * 6.9, 0.45, (z0 + z1) / 2, C.blue); this.block(15, 7, 1, x, 3.5, z1 + 3.5, C.dark); this.block(15.4, 1.4, 1.3, x, 7.4, z1 + 3.5, C.acc, 0, { ghost: true }); for (let k = -2; k <= 2; k++) for (const s of [0]) F.poly([[x + k * 2, z0 + 34 - Math.abs(k) * 2], [x + k * 2 - 0.5, z0 + 32 - Math.abs(k) * 2], [x + k * 2 + 0.5, z0 + 32 - Math.abs(k) * 2]], C.dark);
      this.bowl = this.prop('bowl', x, 1.92, z0 + 14, { tag: 'bowl' }); this.pins = []; for (let r = 0; r < 4; r++) for (let i = 0; i <= r; i++) this.pins.push(this.prop('pin', x + (i - r / 2) * 2.7, 2.22, z1 - 18 + r * 2.5, { tag: 'pin' })); this.pinT = 0; }
    // ---- the ice rink, with snowmen
    { const x0 = -15, x1 = 60, z0 = 154, z1 = 276; const P = []; for (let i = 0; i < 40; i++) { const a = i / 40 * 6.2832, c = Math.cos(a), s = Math.sin(a), n = 4; P.push([(x0 + x1) / 2 + Math.sign(c) * Math.abs(c) ** (2 / n) * (x1 - x0) / 2, (z0 + z1) / 2 + Math.sign(s) * Math.abs(s) ** (2 / n) * (z1 - z0) / 2]); } F.poly(P.map(([x, z]) => [(x - 22.5) * 1.05 + 22.5, (z - 215) * 1.03 + 215]), 0xf4f9fc, SAND); F.poly(P, C.ice, ICE); F.ring(22.5, 215, 14, 0.4, 0x6fb7dc); F.rect(-10, 214.8, 55, 215.2, 0xe2574a); for (const [x, z] of [[10, 185], [35, 190], [22, 176], [5, 240], [40, 245], [20, 255], [48, 215], [-4, 210]]) this.prop('snow', x, 1.72, z, { yaw: x }); }
  }

  _plaza() {
    const F = this.F, R = this.R;
    for (let i = 0; i < 24; i++) { const a = 2.0 + i * 0.085, r = 58; this.prop('domino', Math.cos(a) * r - 2, 2.52, Math.sin(a) * r - 18, { yaw: -a, tint: i % 2 ? C.white : FUN[(i >> 1) % 7] }); }
    this.prop('duck', 22, 1.5, 12, { yaw: 0.6 }); this.prop('beach', -14, 1.72, -16); this.prop('beach', 12, 1.72, -20); this.prop('beach', -24, 1.72, 10); this.prop('dice', -17, 1.32, 22, { yaw: 0.4 }); this.prop('dice', -20.5, 1.32, 20, { yaw: 1 }); for (let i = 0; i < 9; i++) this.prop('cone', 6, 0.5, 14 - i * 4.2);
    // a roundabout that really goes round
    { const x = 52, z = 22, b = this.w.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(x, 0.2, z)); this.w.createCollider(R.ColliderDesc.cylinder(0.2, 9).setFriction(1), b); for (let i = 0; i < 4; i++) this.w.createCollider(R.ColliderDesc.cylinder(1.6, 0.18).setTranslation(Math.cos(i * 1.5708) * 5, 1.7, Math.sin(i * 1.5708) * 5), b); this.w.createCollider(R.ColliderDesc.cylinder(2.2, 0.9).setTranslation(0, 2.2, 0), b); this.movers.push({ b, kind: 'round', x, y: 0.2, z, w: 0.9, a: 0 }); F.ring(x, z, 11, 1.4, C.yel); }
    // a seesaw
    { const x = -34, z = -44, b = this.w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x, 1.5, z).setAngularDamping(0.8)); this.w.createCollider(R.ColliderDesc.cuboid(3.2, 0.16, 9).setMass(900).setFriction(0.9), b); const a = this.w.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(x, 1.5, z)); this.w.createImpulseJoint(R.JointData.revolute({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }), a, b, true); this.seesaw = b; for (const s of [-1, 1]) this.block(0.6, 1.5, 1.4, x + s * 3.7, 0.75, z, C.dark); }
    // the repair bay: drive through and everything's straight again
    { const x = 34, z = -2, yaw = 0; for (const s of [-1, 1]) this.block(1.2, 5, 9, x + s * 4.6, 2.5, z, C.white, yaw); this.block(10.4, 0.8, 9, x, 5.4, z, C.acc, yaw); this.block(10.6, 0.3, 9.2, x, 5, z, C.dark, yaw, { ghost: true }); F.rect(x - 4, z - 4.6, x + 4, z + 4.6, 0x5b8fd0, TAR); F.rect(x - 0.6, z - 2.4, x + 0.6, z + 2.4, C.line); F.rect(x - 2.4, z - 0.6, x + 2.4, z + 0.6, C.line); this.bay = { x, z, t: -9 }; }
    // a pit of balls
    { const x = -4, z = -58; void x; void z; for (let i = 0; i < 40; i++) this.prop('ballS', 68 + (i % 5) * 1.15, 0.56 + Math.floor(i / 20) * 1.1, -30 + (Math.floor(i / 5) % 4) * 1.15, {}); for (const [w, d, dx, dz] of [[8.4, 0.5, 2.3, -1.6], [0.5, 6, -1.6, 1.6], [0.5, 6, 6.2, 1.6]]) this.block(w, 0.8, d, 68 + dx, 0.4, -30 + dz, C.pink); }
  }

  _scatter() {
    const R0 = seeded(77), clear = (x, z, r) => { for (let i = 0; i < 8; i++) { const a = i / 8 * 6.2832; if (this.kindAt(x + Math.cos(a) * r, z + Math.sin(a) * r) !== GRASS) return false; } return this.kindAt(x, z) === GRASS; };
    const keep = [[-45, 90, 105, 45], [-20, 0, 60, 48], [15, -95, 12, 38], [45, -110, 10, 100], [-120, -165, 24, 85], [52, 22, 14, 14], [72, -28, 9, 8], [-34, -44, 8, 14], [-62, -118, 15, 20], [-60, 0, 14, 70], [-20, -160, 12, 50]];
    let n = 0; const T = []; for (let k = 0; k < 5000 && n < 116; k++) { const x = (R0() * 2 - 1) * 284, z = (R0() * 2 - 1) * 284; if (!clear(x, z, 4.5) || keep.some(([a, b, c, d]) => Math.abs(x - a) < c && Math.abs(z - b) < d) || T.some(([a, b]) => Math.hypot(a - x, b - z) < 7)) continue; T.push([x, z]); this.prop(R0() < 0.58 ? 'tree' : 'pine', x, 2.86, z, { yaw: R0() * 6 }); n++; }
    for (const [x, z, s] of [[74, -120, 1], [-6, 134, 1], [70, 160, 1], [-240, 40, 1], [90, -262, 1]]) for (let i = 0; i < 5; i++) this.prop('cone', x + i * 2.6 * s, 0.5, z);
  }
  _stars() {
    const top = (x, y, z) => this.stars.push({ x, y, z });
    for (const s of [[0, 1.4, -30], [-20, 13, -155], [-62, 17, -118], [45, 26, -56], [45, 15.5, -146], [15, 12, -94], [-120, 1.5, -169], [-136.5, 8, -169], [-103.5, 8, -200], [-70, 1.4, -266], [15, 34, -262], [-258, 1.4, 50], [-258, 1.4, -190], [-200, 10.5, 160], [-130, 10.5, 250], [-126, 6.5, 170], [-205, 8, 245], [-4, 3, 92], [-45, 1.6, 200], [22, 1.4, 215], [52, 6.4, 22], [34, 8, -2], [-34, 5, -44], [-190, 1.4, -14], [-176, 1.4, 66], [-96, 5, -48], [226, 4, -236], [174, 5.5, -92], [180, 1.4, 264], [87, 1.4, 0]]) top(...s);
  }

  // ------------------------------------------------------------------ every step
  /** Advance the toys by one physics step (dt seconds of play time). ride: the player's car. */
  step(dt, ride) {
    const { w, R } = this; this.t += dt; const t = this.t, q = this._q || (this._q = new THREE.Quaternion());
    for (const m of this.movers) { m.a += m.w * dt; q.setFromAxisAngle(UP, m.a); m.b.setNextKinematicRotation(q); }
    const L = this.lift, P = ride && ride.pos;
    if (L) {
      const on = P && Math.abs(P.x - LIFT.x) < 5 && Math.abs(P.z - LIFT.z) < 5 && P.y < L.y + 2 && P.y > L.y - 1, still = ride && ride.speed < 3.5;
      if (L.state === 'down' && on && still && Math.abs(P.z - LIFT.z) < 3.2) { L.t += dt; if (L.t > 0.5) { L.state = 'up'; this.on('lift', true); } } else if (L.state === 'down') L.t = 0;
      else if (L.state === 'up') { L.v = Math.min(9, (L.v || 0) + 7 * dt, 1 + (LIFT.top - L.y) * 1.8); L.y = Math.min(LIFT.top - 0.1, L.y + L.v * dt); if (L.y >= LIFT.top - 0.11) { L.state = 'top'; L.t = 0; L.v = 0; this.on('lift', false); } }
      else if (L.state === 'top') { L.t += on ? 0 : dt; if (L.t > 2.5) L.state = 'back'; }
      else if (L.state === 'back') { L.y = Math.max(0.12, L.y - 9 * dt); if (L.y <= 0.121) { L.state = 'down'; L.t = 0; } }
      L.body.setNextKinematicTranslation({ x: LIFT.x, y: L.y, z: LIFT.z });
    }
    // the wrecking ball keeps itself going
    if (this.wb) { const b = this.wb.b, v = b.linvel(), p = b.translation(); if (Math.hypot(v.x, v.z) < 9.5 && p.y < 4.2) { const s = Math.sign(v.x) || 1; b.applyImpulse({ x: s * 2600 * 2.2 * dt, y: 0, z: -(p.z - this.wb.z) * 2600 * 0.5 * dt }, true); } }
    if (ride) this.v0 = ride.body.linvel();
    w.step(this.ev);
    if (ride) this.v1 = ride.body.linvel();     // (what this step's contacts did to the car: play.js looks for knocks)
    this.ev.drainContactForceEvents((e) => this._hit(e));
    if (this.timers.length) { const due = this.timers.filter((x) => x.t <= t); if (due.length) { this.timers = this.timers.filter((x) => x.t > t); due.forEach((x) => x.fn()); } }
    if (ride) this._play(dt, ride);
  }
  after(s, fn) { this.timers.push({ t: this.t + s, fn }); }
  _hit(e) {
    const a = this.byCol.get(e.collider1()), b = this.byCol.get(e.collider2()), f = e.totalForceMagnitude(); if (!a && !b) return;
    for (const p of [a, b]) if (p && p.K.boom && !p.gone && !p.fuse && f > p.K.m * 330) { p.fuse = true; this.after(0.06, () => this.boom(p)); }
    const p = a && b ? (a.K.m < b.K.m ? a : b) : a || b, k = f / (p.K.m * 9), T = this.t; if (k < 14 || T - (p.snd || -1) < 0.12) return;
    p.snd = T; const at = p.body.translation(); this.on('knock', { snd: p.K.snd, k: Math.min(1, k / 120), p: at });
  }
  boom(p) {
    if (p.gone) return; const at = p.body.translation(), c = V(at.x, at.y, at.z); p.gone = true; p.fuse = false; p.body.setEnabled(false); p.moved = true; this.dirtyKind(p); this.on('boom', c);
    this.blast(c, 13, 17);
  }
  blast(c, r, v, not) {
    const d = V(0, 0, 0); for (const o of [...this.props.map((p) => p.body), ...(this.rideBody ? [this.rideBody] : [])]) {
      if (o === not || !o.isEnabled()) continue; const q = o.translation(); d.set(q.x - c.x, q.y - c.y + 1.2, q.z - c.z); const l = d.length(); if (l > r) continue; const pr = this.propOf(o), k = (1 - l / r) * v * (o === this.rideBody ? 0.75 : pr && pr.K.m > 2000 ? 0.4 : 1), m = o.mass(); d.normalize(); d.y = Math.max(d.y, 0.45); o.applyImpulse({ x: d.x * k * m, y: d.y * k * m, z: d.z * k * m }, true); o.applyTorqueImpulse({ x: (Math.random() - 0.5) * m * k * 0.5, y: 0, z: (Math.random() - 0.5) * m * k * 0.5 }, true);
      if (pr && pr.K.boom && !pr.gone && !pr.fuse) { pr.fuse = true; this.after(0.12 + l * 0.035, () => this.boom(pr)); }
    }
  }
  propOf(body) { return this._pb ? this._pb.get(body.handle) : (this._pb = new Map(this.props.map((p) => [p.body.handle, p]))).get(body.handle); }
  _play(dt, ride) {
    const P = ride.pos, t = this.t, b = ride.body, vel = ride.vel;
    for (const p of this.pads) { p.t -= dt; if (p.t <= 0 && P.y < 1.2 && Math.abs(P.x - p.x) < 3.4 && Math.abs(P.z - p.z) < 3.8 && ride.ground) { p.t = 0.9; const v = ride.fwd > -2 ? 1 : 0; if (v && ride.F.dot(p.dir) > 0.3) { const add = Math.min(p.v, Math.max(3, ride.T.top * 1.05 - ride.speed)); b.setLinvel({ x: vel.x + p.dir.x * add, y: vel.y, z: vel.z + p.dir.z * add }, true); ride.boost = Math.min(1, ride.boost + 0.25); this.on('pad', p); } } }
    for (const s of this.tramps) if (t - s.t > 0.35 && Math.hypot(P.x - s.x, P.z - s.z) < s.r && P.y < 1.15 && P.y > 0.1) { s.t = t; const up = clamp(Math.abs(Math.min(0, vel.y)) * 0.8 + 11, 12, 21); b.setLinvel({ x: vel.x * 0.55 + (s.x - P.x) * 0.5, y: up, z: vel.z * 0.55 + (s.z - P.z) * 0.5 }, true); this.on('bounce', s); }
    for (const h of this.hoops) { const d = (P.x - h.p.x) * h.n.x + (P.z - h.p.z) * h.n.z, s = Math.sign(d); if (h.side && s && s !== h.side && Math.abs(d) < 4 && t - h.t > 2) { const l = Math.hypot((P.x - h.p.x) * h.n.z - (P.z - h.p.z) * h.n.x, P.y + 0.7 - h.p.y); if (l < h.r) { h.t = t; this.on('hoop', h); } } h.side = s || h.side; }
    this._loop(dt, ride); this._cannon(dt, ride);
    for (const g of this.panes) { if (g.up && Math.abs(P.x - g.x) < 2.4 && Math.abs(P.z - g.z) < g.w / 2 && P.y < 4 && ride.speed > 1.5) { g.up = false; g.t = t; this.on('glass', g); } else if (!g.up && t - g.t > 14 && Math.hypot(P.x - g.x, P.z - g.z) > 25) { g.up = true; this.on('pane', g); } }
    if (this.bay && t - this.bay.t > 2 && Math.abs(P.x - this.bay.x) < 3.6 && Math.abs(P.z - this.bay.z) < 3) { this.bay.t = t; this.on('repair', this.bay); }
    for (let i = 0; i < this.stars.length; i++) { const s = this.stars[i]; if (!s.got && Math.abs(P.x - s.x) < 3 && Math.abs(P.z - s.z) < 3 && Math.abs(P.y + 0.7 - s.y) < 3) { s.got = true; this.on('star', i); } }
    // a proper kick for the big light balls: away from the car, and mostly along the ground
    for (const o of this.balls || (this.balls = this.props.filter((p) => p.kind === 'football' || p.kind === 'beach'))) {
      const c = o.body.translation(), r = o.kind === 'beach' ? 1.7 : 2.3; if (t < (o.kick || 0) || ride.speed < 3 || Math.hypot(c.x - P.x, c.z - P.z) > r + 3.4) continue;
      const lx = (c.x - P.x) * ride.X.x + (c.z - P.z) * ride.X.z, lz = (c.x - P.x) * ride.Z.x + (c.z - P.z) * ride.Z.z, dx = Math.max(0, Math.abs(lx) - 0.95), dz = Math.max(0, Math.abs(lz) - 2.15); if (Math.hypot(dx, dz) > r * 0.92 + 0.12 || c.y - P.y > r + 1.6 || (c.x - P.x) * vel.x + (c.z - P.z) * vel.z < 0) continue;
      o.kick = t + 0.35; const d = V(c.x - P.x, 0, c.z - P.z).normalize().multiplyScalar(0.55).addScaledVector(V(vel.x, 0, vel.z).normalize(), 0.75).normalize(), k = Math.min(46, ride.speed * 1.2 + 3); o.body.setLinvel({ x: d.x * k, y: 2 + k * 0.08, z: d.z * k }, true); this.on('knock', { snd: 'ball', k: Math.min(1, k / 30), p: c });
    }
    // football: over the line and under the bar
    const B = this.ball.body, bp = B.translation(); if (t > this.ballT) for (const g of this.goals) if ((bp.x - g.x) * g.s > 1.2 && (bp.x - g.x) * g.s < 6 && Math.abs(bp.z - g.z) < 8.6 && bp.y < 6.2) { this.ballT = t + 3; this.on('goal', { x: g.x, z: g.z }); this.after(2.4, () => this.reset(this.ball)); }
    if (bp.y < -1) this.reset(this.ball);
    // bowling: count what's down once it all goes quiet
    const down = this.pins.filter((p) => { const q = p.body.rotation(), y = 1 - 2 * (q.x * q.x + q.z * q.z), c = p.body.translation(); return y < 0.75 || c.y < 1.6 || Math.hypot(c.x - p.home[0].x, c.z - p.home[0].z) > 1.4; }).length;
    if (down) { if (down !== this.pinN) { this.pinN = down; this.pinT = t; } if (t - this.pinT > 1.6 && !this.pinDone) { this.pinDone = true; this.on('pins', down); this.after(3, () => { this.pins.forEach((p) => this.reset(p)); this.reset(this.bowl); this.pinN = 0; this.pinDone = false; }); } }
    // toys knocked about are put back once nobody's looking
    if ((this.tidyT = (this.tidyT || 0) + dt) > 0.5) { this.tidyT = 0; for (const p of this.props) { if (p === this.ball || p.tag === 'pin') continue; const c = p.body.translation(), h = p.home[0]; if (!p.moved) { if (Math.abs(c.x - h.x) + Math.abs(c.y - h.y) + Math.abs(c.z - h.z) > 0.6) { p.moved = true; p.away = t; } } else { const far = Math.min(Math.hypot(P.x - h.x, P.z - h.z), p.gone ? 999 : Math.hypot(P.x - c.x, P.z - c.z)); if (far < 85) p.away = t; if (t - p.away > (p.gone ? 5 : 8) || c.y < -6) this.reset(p); } } }
  }
  // the loop holds on to you: it carries the car round along the ribbon, never slower than it takes
  _loop(dt, ride) {
    const L = LOOP, P = ride.pos, b = ride.body, v = ride.vel;
    if (!this.inLoop) {
      const a = (L.z - P.z) / L.r; if (this.t - (this.loopT || -9) < 1 || a < 0.02 || a > 0.5 || P.y > 2.5 || -v.z < 9 || Math.abs(P.x - (L.x - L.off / 2)) > L.w / 2 + 0.3 || ride.F.z > -0.6) return;
      this.inLoop = { a, v: Math.max(20, -v.z), x: P.x, q: ride.quat.clone(), t: 0 }; ride.held = true;
    }
    const S = this.inLoop; S.t += dt; S.v = Math.max(18, S.v - GRAVITY * Math.sin(S.a) * dt * 0.8); S.a += S.v / L.r * dt; ride.roll(S.v, dt);
    const a = Math.min(S.a, 6.2832), nn = V(0, Math.cos(a), Math.sin(a)), tan = V(0, Math.sin(a), -Math.cos(a)), x = S.x + (L.x + L.off / 2 - S.x) * sm(0.2, 5.9, a);
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(1, 0, 0), nn, tan.clone().negate()));
    b.setTranslation({ x, y: L.r * (1 - Math.cos(a)) + 0.02, z: L.z - L.r * Math.sin(a) }, true); b.setRotation(S.t < 0.25 ? S.q.slerp(q, 0.3) : q, true); b.setLinvel({ x: 0, y: tan.y * S.v, z: tan.z * S.v }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true);
    if (S.a >= 6.2832) { b.setLinvel({ x: 0, y: 0, z: -S.v }, true); ride.held = false; this.inLoop = null; this.loopT = this.t; this.on('loop'); }
  }
  _cannon(dt, ride) {
    const K = CANNON, P = ride.pos, S = this.shot || (this.shot = { st: 0, t: 0 }), mouth = this._mz || (this._mz = V(K.x, 0, K.z).addScaledVector(K.dir, 11.5).add(V(0, 2.4, 0)));
    if (!S.st) { if (Math.abs(P.x - (K.x + 8)) < 3.4 && Math.abs(P.z - K.z) < 3 && P.y < 2 && ride.F.x < -0.5) { S.st = 1; S.t = 0; S.from = P.clone(); S.q0 = ride.quat.clone(); this.on('load'); } return; }
    S.t += dt; const nose = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, 0, -1), V(K.dir.y, -K.dir.x, 0), K.dir.clone().negate()));
    if (S.st === 1) { const u = sm(0, 1.1, S.t), p = S.from.clone().lerp(V(K.x, 0, K.z).addScaledVector(K.dir, 3).add(V(0, 1.9, 0)), u); ride.body.setTranslation(p, true); ride.body.setLinvel({ x: 0, y: 0, z: 0 }, true); ride.body.setAngvel({ x: 0, y: 0, z: 0 }, true); ride.body.setRotation(S.q0.clone().slerp(nose, u), true); ride.held = true; if (S.t > 2) { S.st = 2; S.t = 0; ride.held = false; ride.body.setTranslation(mouth, true); ride.body.setRotation(nose, true); ride.body.setLinvel({ x: K.dir.x * K.v, y: K.dir.y * K.v, z: 0 }, true); this.on('fire', mouth.clone()); } }
    else if (ride.ground >= 2 && S.t > 0.5) { const d = Math.hypot(P.x - K.target[0], P.z - K.target[1]); S.st = 0; if (S.t < 9) this.on('target', d); } else if (S.t > 9) S.st = 0;
  }
  reset(p) { const [a, q] = p.home; p.body.setEnabled(true); p.body.setTranslation(a, true); p.body.setRotation(q, true); p.body.setLinvel({ x: 0, y: 0, z: 0 }, true); p.body.setAngvel({ x: 0, y: 0, z: 0 }, true); p.moved = false; p.gone = false; p.fuse = false; p.body.sleep(); this.dirtyKind(p); }
  tidy() { this.pinN = 0; this.pinT = this.t; this.props.forEach((p) => this.reset(p)); this.panes.forEach((g) => { if (!g.up) { g.up = true; this.on('pane', g); } }); }
  dirtyKind(p) { (this.dirty || (this.dirty = new Set())).add(p); }
  free() { this.w.free(); this.ev.free(); }

  // ------------------------------------------------------------------ drawing
  _meshes() {
    const G = this.group, F = this.F, solid = this.mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    // grass: mown squares, so speed reads; the paint lies over it without fighting for depth
    const tex = (w, fn, rep) => { const c = document.createElement('canvas'); c.width = c.height = w; fn(c.getContext('2d'), w); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }, R0 = seeded(5);
    const grass = tex(256, (c, w) => { c.fillStyle = '#7dbd56'; c.fillRect(0, 0, w, w); c.fillStyle = '#86c65e'; c.fillRect(0, 0, w / 2, w / 2); c.fillRect(w / 2, w / 2, w / 2, w / 2); for (let i = 0; i < 1500; i++) { c.fillStyle = R0() < 0.5 ? 'rgba(40,90,30,.10)' : 'rgba(230,255,170,.10)'; c.fillRect(R0() * w, R0() * w, 2, 3); } }, 1);
    const shape = new THREE.Shape(this.outline[0].map(([x, z]) => new THREE.Vector2(x, -z))), gg = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2), uv = gg.attributes.uv, p = gg.attributes.position; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 16, p.getZ(i) / 16);
    const gm = new THREE.Mesh(gg, new THREE.MeshLambertMaterial({ map: grass })); gm.position.y = -0.05; gm.receiveShadow = true; gm.renderOrder = -9; G.add(gm);
    const sand = new Flats(); const [e0, e1] = this.outline; e0.forEach((a, i) => { const j = (i + 1) % e0.length; sand.poly([a, e0[j], e1[j], e1[i]], C.sand); });
    const speck = tex(128, (c, w) => { c.fillStyle = '#fff'; c.fillRect(0, 0, w, w); for (let i = 0; i < 900; i++) { const v = 215 + R0() * 40; c.fillStyle = `rgba(${v},${v},${v},.8)`; c.fillRect(R0() * w, R0() * w, 2, 2); } }, 1);
    const pg = mergeGeometries([sand.mesh(), F.mesh()]), pp = pg.attributes.position, pu = new Float32Array(pp.count * 2); for (let i = 0; i < pp.count; i++) { pu[i * 2] = pp.getX(i) / 5; pu[i * 2 + 1] = pp.getZ(i) / 5; } pg.setAttribute('uv', new THREE.BufferAttribute(pu, 2));
    const paint = new THREE.Mesh(pg, new THREE.MeshLambertMaterial({ vertexColors: true, map: speck, depthWrite: false })); paint.receiveShadow = true; paint.renderOrder = -8; paint.frustumCulled = false; G.add(paint);
    for (const l of Object.values(this.solids)) { const m = new THREE.Mesh(mergeGeometries(l), solid); m.castShadow = m.receiveShadow = true; G.add(m); } this.solids = null;
    const dm = new THREE.Mesh(this.dirtGeo, solid); dm.receiveShadow = true; dm.castShadow = true; G.add(dm);
    // the loose toys
    const M = new THREE.Matrix4(), tint = new THREE.Color();
    for (const T of Object.values(this.kinds)) {
      const wreck = T.K.wreck, geo = wreck ? this.wreckGeo(wreck) : T.K.geo(), im = T.mesh = new THREE.InstancedMesh(geo, solid, T.list.length); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      T.list.forEach((q, i) => { im.setMatrixAt(i, M.compose(V(0, 0, 0).copy(q.body.translation()), new THREE.Quaternion().copy(q.body.rotation()), V(1, 1, 1))); im.setColorAt(i, tint.setHex(q.tint)); }); G.add(im);
    }
    // glass panes, hoops, stars, lights and the machines
    const glass = this.glassMat = new THREE.MeshLambertMaterial({ color: 0xa9e4f5, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false }); this.paneMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 1, 1), glass, this.panes.length); this.paneMesh.frustumCulled = false; G.add(this.paneMesh); this.drawPanes();
    const glow = new THREE.MeshBasicMaterial({ color: 0xffb347 }); this.hoopMeshes = this.hoops.map((h) => { const m = new THREE.Mesh(new THREE.TorusGeometry(h.r, 0.28, 8, 40), glow.clone()); m.position.copy(h.p); m.rotation.y = h.yaw; G.add(m); return m; });
    const sg = (() => { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.2832 + Math.PI / 2, r = i % 2 ? 0.45 : 1; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } return new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 1 }).translate(0, 0, -0.15); })();
    this.starMesh = new THREE.InstancedMesh(sg, new THREE.MeshLambertMaterial({ color: 0xffd23a, emissive: 0xb06a00 }), this.stars.length); this.starMesh.frustumCulled = false; G.add(this.starMesh);
    const lamp = new THREE.SphereGeometry(0.34, 12, 8); this.lampMeshes = this.treeLights.map((l) => { const m = new THREE.Mesh(lamp, new THREE.MeshBasicMaterial({ color: 0x222428 })); m.position.set(l.x, l.y, l.z); m.userData.i = l.i; G.add(m); return m; });
    const obj = (geo, body) => { const m = new THREE.Mesh(geo, solid); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; G.add(m); return { m, body }; }; this.big = [];
    this.big.push(obj(parts([box(22, 1.4, 1.4), C.red], ...[-8.8, -4.4, 4.4, 8.8].map((x) => [box(2.2, 1.44, 1.44, x), C.white])), this.movers.find((m) => m.kind === 'sweep').b));
    this.big.push(obj(parts([new THREE.CylinderGeometry(9, 9, 0.4, 40), C.blue], ...[0, 1, 2, 3].flatMap((i) => [[new THREE.CylinderGeometry(0.18, 0.18, 3.2, 8).translate(Math.cos(i * 1.5708) * 5, 1.7, Math.sin(i * 1.5708) * 5), C.white], [box(6.4, 0.06, 1.1, 5.2, 0.22, 0).rotateY(i * 1.5708 + 0.78), i % 2 ? C.yel : C.white]]), [cyl(0.9, 0.9, 4.4, 2.2, 16), C.red], [new THREE.ConeGeometry(6.6, 2, 16).translate(0, 4.4, 0), C.acc]), this.movers.find((m) => m.kind === 'round').b));
    this.big.push(obj(parts([box(6.4, 0.32, 18), C.teal], [box(6.44, 0.34, 1.6, 0, 0, 8), C.yel], [box(6.44, 0.34, 1.6, 0, 0, -8), C.yel]), this.seesaw));
    this.big.push(obj(parts([new THREE.SphereGeometry(1.9, 22, 16), 0x33363e], [new THREE.TorusGeometry(1.86, 0.12, 6, 28).rotateX(Math.PI / 2), C.yel]), this.wb.b));
    this.big.push(obj(parts([box(10.8, 0.24, 10), 0x565b66], [box(9, 0.26, 0.7, 0, 0, 3.4), C.yel], [box(9, 0.26, 0.7, 0, 0, -3.4), C.yel], [box(0.24, 1.2, 10, -5.4, 0.6, 0), C.acc], [box(0.24, 1.2, 10, 5.4, 0.6, 0), C.acc]), this.lift.body));
    this.chain = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1, 6).translate(0, -0.5, 0), solid.clone()); this.chain.material.vertexColors = false; this.chain.material.color.set(C.steel); this.chain.position.set(this.wb.x, this.wb.y, this.wb.z); this.chain.castShadow = true; this.chain.frustumCulled = false; G.add(this.chain);
    this.sync(0, true);
  }
  // the light cars wear flat colours here: paint takes the instance's tint, the rest keeps its own
  wreckGeo(id) {
    const s = this.cars[id].geo, n = s.attributes.position.count, k = new Float32Array(n * 3), T = s.attributes.tint, A = s.attributes.axle, N = s.attributes.normal, nn = new Float32Array(n * 3), c = new THREE.Color(), g = new THREE.BufferGeometry();
    for (let i = 0; i < n; i++) { const kind = A.getY(i); if (kind === 1) c.setRGB(1, 1, 1); else if (kind === 2) c.setRGB(0.03, 0.04, 0.05); else if (kind === 4) c.setRGB(0.9, 0.9, 0.85); else if (kind === 5) c.setRGB(0.5, 0.02, 0.02); else c.setRGB(T.getX(i), T.getY(i), T.getZ(i), THREE.SRGBColorSpace); c.toArray(k, i * 3); nn.set([N.getX(i), N.getY(i), N.getZ(i)], i * 3); }
    g.setAttribute('position', s.attributes.position); g.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); g.setAttribute('color', new THREE.BufferAttribute(k, 3)); g.setIndex(s.index); return g;
  }
  drawPanes() { const M = new THREE.Matrix4(); this.panes.forEach((g, i) => this.paneMesh.setMatrixAt(i, g.up ? M.compose(V(g.x, g.h / 2, g.z), new THREE.Quaternion(), V(1, g.h, g.w)) : M.makeScale(0, 0, 0))); this.paneMesh.instanceMatrix.needsUpdate = true; }
  /** Move the drawing to where the physics is. */
  sync(time, all) {
    const M = this._M || (this._M = new THREE.Matrix4()), p = this._p || (this._p = V(0, 0, 0)), q = this._q2 || (this._q2 = new THREE.Quaternion()), one = this._1 || (this._1 = V(1, 1, 1)), zero = this._0 || (this._0 = V(0, 0, 0));
    const put = (o) => { const T = this.kinds[o.kind]; M.compose(p.copy(o.body.translation()), q.copy(o.body.rotation()), o.gone ? zero : one); T.mesh.setMatrixAt(o.i, M); T.mesh.instanceMatrix.needsUpdate = true; };
    if (all) this.props.forEach(put); else { this.w.forEachActiveRigidBody((b) => { const o = this.propOf(b); if (o) put(o); }); if (this.dirty) { this.dirty.forEach(put); this.dirty = null; } }
    for (const { m, body } of this.big) { m.position.copy(body.translation()); m.quaternion.copy(body.rotation()); }
    { const b = this.wb.b.translation(); p.set(b.x - this.wb.x, b.y - this.wb.y, b.z - this.wb.z); this.chain.scale.set(1, p.length(), 1); this.chain.quaternion.setFromUnitVectors(V(0, -1, 0), p.normalize()); }
    this.stars.forEach((s, i) => { q.setFromAxisAngle(UP, time * 2 + i); M.compose(p.set(s.x, s.y + Math.sin(time * 2 + i) * 0.2, s.z), q, s.got ? zero : one); this.starMesh.setMatrixAt(i, M); }); this.starMesh.instanceMatrix.needsUpdate = true;
    this.hoopMeshes.forEach((m, i) => { const h = this.hoops[i], k = this.t - h.t < 1.5; m.material.color.setHex(k ? 0x7dff9a : 0xffa63d).multiplyScalar(k ? 1.3 : 1 + 0.25 * Math.sin(time * 5 + i)); });
  }
  lamps(state) { for (const m of this.lampMeshes) { const i = m.userData.i; m.material.color.setHex(state === 'go' ? (i === 3 ? 0x3dff6b : 0x222428) : state === 'red' ? (i === 3 ? 0xff3324 : 0x222428) : state > i && i < 3 ? 0xffb01f : 0x222428); } }
}
