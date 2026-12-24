// Mount Fuji pass: a two-lane touge cut into a mountainside, with a sheer drop to a misty valley on
// one side, forest above, and Fuji beyond the ridges. Everything is generated here: terrain, road,
// trees, props and textures. The car sits at the origin on the road, facing -z.
import * as THREE from 'three';
import {
  noise, rng, clamp, sstep, mix, surface, canvasTex, dataTex, atmo, ATMO,
  makeTree, treeMaterials, bakeImpostors, impostorQuad, tube, merge,
} from './scenekit.js';
import { ja } from './kanji.js';
import { buildMeet } from './fuji-meet.js';
import { buildLife } from './fuji-life.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const W = 3.6;                // asphalt half width (m)
const L = 760;                // road samples run from -L to +L (1 m apart)
const LC = 540;               // the detailed corridor (road, rails, cut, cliff) covers |s| < LC
const FUJI = new THREE.Vector3(-1914, -300, 2175);
const FUJI_A = Math.atan2(FUJI.z, FUJI.x);
const VALLEY = [-0.944, 0.33];   // across the valley, towards the far side

// ------------------------------------------------------------------ the road's line
// Heading is integrated from a curvature plan. s runs +z through the car. kappa > 0 bends the road
// uphill (into a gully), kappa < 0 bends it towards the drop (round a spur).
function roadLine() {
  const plan = {
    pos: [[30, 0], [60, 1 / 60], [24, 0], [72, -1 / 45], [20, 0], [60, 1 / 50], [40, 0], [70, -1 / 55], [60, 1 / 70], [400, 0]],
    neg: [[30, 0], [62, -1 / 55], [24, 0], [70, 1 / 44], [24, 0], [66, -1 / 48], [40, 0], [70, 1 / 56], [70, -1 / 64], [400, 0]],
  };
  const raw = new Float32Array(2 * L + 1);
  for (const [dir, segs] of [[1, plan.pos], [-1, plan.neg]]) {
    let s = 0;
    for (const [len, k] of segs) { for (let i = 0; i < len && s <= L; i++, s++) raw[L + dir * s] = k; }
  }
  // smooth the curvature (transition spirals)
  const kap = new Float32Array(raw.length), R = 14;
  for (let i = 0; i < raw.length; i++) { let a = 0, n = 0; for (let j = -R; j <= R; j++) { const q = i + j; if (q >= 0 && q < raw.length) { a += raw[q]; n++; } } kap[i] = a / n; }
  for (let i = L - 26; i <= L + 26; i++) kap[i] = 0;   // dead straight through the scene
  const P = [];
  const at = (i, x, z, y, phi) => { P[i] = { x, z, y, phi, k: kap[i], dx: Math.sin(phi), dz: Math.cos(phi), mx: Math.cos(phi), mz: -Math.sin(phi) }; };
  at(L, 2.1, 0, 0, 0);
  for (const dir of [1, -1]) {
    let x = 2.1, z = 0, y = 0, phi = 0;
    for (let s = 1; s <= L; s++) {
      const i = L + dir * s;
      phi += dir * (kap[i] + kap[i - dir]) / 2;
      x += dir * Math.sin(phi); z += dir * Math.cos(phi);
      // grade: level through the scene, then falling away behind the car and climbing ahead
      const g = 0.058 * sstep(24, 50, s) * (1 + 0.25 * Math.sin(s / 61));
      y += dir > 0 ? -g : g * 0.8;
      at(i, x, z, y, phi);
    }
  }
  // the largest bend radius each side can take before the corridor would fold over itself
  for (let i = 0; i < P.length; i++) {
    let up = 1e9, dn = 1e9;
    for (let j = Math.max(0, i - 40); j <= Math.min(P.length - 1, i + 40); j++) {
      const k = P[j].k; if (k > 1e-5) up = Math.min(up, 0.8 / k); if (k < -1e-5) dn = Math.min(dn, 0.8 / -k);
    }
    P[i].upMax = up; P[i].dnMax = dn;
  }
  return P;
}

// nearest road sample for any point: a chamfer-propagated index field on a 3 m grid
function nearestField(P) {
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const p of P) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  const pad = 420, C = 3; x0 -= pad; z0 -= pad; x1 += pad; z1 += pad;
  const nx = Math.ceil((x1 - x0) / C), nz = Math.ceil((z1 - z0) / C);
  const idx = new Int32Array(nx * nz).fill(-1), dist = new Float32Array(nx * nz).fill(1e9);
  const cx = (i) => x0 + (i + 0.5) * C, cz = (j) => z0 + (j + 0.5) * C;
  P.forEach((p, k) => {
    const i = Math.floor((p.x - x0) / C), j = Math.floor((p.z - z0) / C), c = j * nx + i;
    const d = Math.hypot(cx(i) - p.x, cz(j) - p.z); if (d < dist[c]) { dist[c] = d; idx[c] = k; }
  });
  const relax = (i, j, ni, nj) => {
    if (ni < 0 || nj < 0 || ni >= nx || nj >= nz) return;
    const k = idx[nj * nx + ni]; if (k < 0) return;
    const c = j * nx + i, d = Math.hypot(cx(i) - P[k].x, cz(j) - P[k].z);
    if (d < dist[c]) { dist[c] = d; idx[c] = k; }
  };
  for (let it = 0; it < 2; it++) {
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { relax(i, j, i - 1, j); relax(i, j, i, j - 1); relax(i, j, i - 1, j - 1); relax(i, j, i + 1, j - 1); }
    for (let j = nz - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) { relax(i, j, i + 1, j); relax(i, j, i, j + 1); relax(i, j, i + 1, j + 1); relax(i, j, i - 1, j + 1); }
  }
  const out = { u: 0, y: 0, s: 0, d: 0, i: 0 };
  return (x, z) => {
    const i = clamp(Math.floor((x - x0) / C), 0, nx - 1), j = clamp(Math.floor((z - z0) / C), 0, nz - 1);
    let k = idx[j * nx + i], best = 1e18;
    for (let q = Math.max(0, k - 4); q <= Math.min(P.length - 1, k + 4); q++) { const d = (x - P[q].x) ** 2 + (z - P[q].z) ** 2; if (d < best) { best = d; k = q; } }
    const p = P[k], t = clamp((x - p.x) * p.dx + (z - p.z) * p.dz, -0.5, 0.5);
    const n = P[clamp(k + Math.sign(t), 0, P.length - 1)];
    const y = mix(p.y, n.y, Math.abs(t));
    out.u = (x - p.x) * p.mx + (z - p.z) * p.mz; out.y = y; out.s = k - L + t; out.d = Math.sqrt(best); out.i = k;
    return out;
  };
}

// The lay-by on the hill side: 12 m deep where the car is parked, and cut further back on the line that
// looks past the car to Fuji, so there is room to stand back and frame the two together
const laybyBase = (s) => 12 * (1 - sstep(34, 72, Math.abs(s)));
const layby = (s) => laybyBase(s) + 11 * Math.exp(-(((s + 18) / 13) ** 2));
// the blossom terrace: below the lip, from beside the car round towards Fuji, the drop is a shelf of cherry trees
const terrace = (s) => sstep(-12, 2, s) * (1 - sstep(84, 112, s));
const PAGODA = { x: -35, z: 58 };
const LAY = 0.012;            // the lay-by's fall, so rain runs back to the road
// ------------------------------------------------------------------ the land
function landform(P) {
  const N = noise(1234), N2 = noise(99);
  const near = nearestField(P);
  const fujiR = (x, z) => Math.hypot(x - FUJI.x, z - FUJI.z);
  function far(x, z) {
    const c = x * VALLEY[0] + z * VALLEY[1];
    const rd = N.ridged(x / 700, z / 700, 5), clear = sstep(1000, 1900, fujiR(x, z));
    const floor = -212 + N.fbm(x / 260, z / 260, 4) * 26;
    const rise = 380 * (1 - Math.exp(-Math.max(0, c - 470) / 750)) * (0.5 + 0.5 * clear);
    const valley = floor + rise + rd * rd * 300 * sstep(500, 2300, c) * clear + N2.fbm(x / 130, z / 130, 4) * 30 * sstep(380, 900, c);
    // a long forested ridge across the valley, between the road and Fuji, and a higher one beyond
    const r = Math.hypot(x, z), th = Math.atan2(z, x);
    const ridgeA = 120 * Math.exp(-(((r - 1550) / 320) ** 2)) * (0.55 + 0.45 * N.ridged(th * 9, 1.3, 3) + 0.3 * N.fbm(x / 160, z / 160, 3)) * sstep(150, 600, c);
    const ridgeB = 420 * Math.exp(-(((r - 2350) / 380) ** 2)) * (0.5 + 0.5 * N2.ridged(th * 6, 4.1, 3)) * sstep(300, 900, c) * (0.25 + 0.75 * clear);
    // the ridges dip in front of the mountain, so it stands clear of them from the snow to the forest
    const dA = Math.abs(((th - FUJI_A + Math.PI * 3) % (Math.PI * 2)) - Math.PI), dip = 1 - 0.8 * Math.exp(-((dA / 0.36) ** 2));
    const hill = 46 + 560 * (1 - Math.exp(-Math.max(0, -c) / 900)) + rd * 150 + N2.fbm(x / 90, z / 90, 4) * 22;
    return mix(hill, floor + (valley - floor + Math.max(ridgeA, ridgeB * 0.9 + ridgeA * 0.3)) * dip, sstep(-320, 120, c));
  }
  // every point: the road's influence near it, the far landform beyond
  const info = { crib: 0, gravel: 0, conc: 0, e: 0, slopeV: 0, s: 0, u: 0 };
  function H(x, z) {
    const q = near(x, z), F = far(x, z);
    const u = q.u, e = Math.abs(u) - W;
    let h;
    info.crib = 0; info.gravel = 0; info.conc = 0; info.e = Math.max(0, e); info.slopeV = 0; info.s = q.s; info.u = u;
    if (e < 0) { h = q.y - 0.12; info.gravel = 1; }
    else if (u > 0) {
      // uphill: concrete gutter, a grass verge by the lay-by, then a cut face (latticed) up to the
      // natural slope
      const verge = layby(q.s);
      const ev = Math.max(0, e - verge);
      const nat = q.y + 2.6 + verge * LAY + 0.74 * ev / (1 + ev / 230) + N.fbm(x / 70, z / 70, 4) * 16 * sstep(6, 50, ev) + N2.fbm(x / 9, z / 9, 3) * 0.8 * sstep(8, 14, ev);
      const toe = 1.3 + verge, cut = q.y + 0.05 + verge * LAY + Math.max(0, e - toe) * 1.6;
      if (e < 1.3) {
        const gk = 1 - sstep(0.5, 4, verge);   // the lay-by apron covers the gutter
        h = q.y - 0.02 - gk * 0.28 * Math.sin(Math.PI * clamp((e - 0.3) / 0.7, 0, 1)) + (e > 1.0 ? (e - 1.0) * 0.2 * gk : 0);
        info.conc = gk; info.gravel = 1 - gk;
      } else if (e < toe) {
        h = q.y - 0.02 + (e - 1.3) * LAY;
        info.gravel = 1 - sstep(1.3, 3.2, e);
      } else {
        const k = 1.4, hh = Math.max(0, k - Math.abs(cut - nat)) / k;
        h = Math.min(cut, nat) - hh * hh * k * 0.25;   // smooth minimum
        info.crib = nat - cut > 0.4 && Math.abs(q.s) < LC - 6 ? 1 : 0;
        info.slopeV = (e - toe) * 1.887 + 0.6;
      }
      const w = sstep(110, 300, q.d); h = mix(h, Math.max(h, F), w);
    } else {
      // drop side: a gravel shoulder, then the cliff down to the valley floor
      if (e < 1.15) { h = q.y - 0.05 - e * 0.07; info.gravel = 1; }
      else {
        const t = e - 1.15, floor = Math.min(F, q.y - 60);
        const depth = (q.y - floor) * (1 - Math.exp(-t / (58 + N.fbm(x / 120, z / 120, 3) * 24)));
        // buttresses, gullies and ledges in the face
        const rock = ((N2.ridged(x / 22, z / 22, 4) - 0.55) * 11 + (N.ridged(x / 60, z / 60, 3) - 0.5) * 18) * sstep(1, 14, t) * (1 - sstep(70, 220, t))
          + N.fbm(x / 6, z / 6, 3) * 1.4 * sstep(0.5, 4, t) + Math.round(N2.fbm(x / 40, z / 40, 2) * 3) * 2.2 * sstep(4, 20, t) * (1 - sstep(60, 160, t));
        const b = terrace(q.s);
        if (b > 0) {
          const kn = Math.hypot(x - PAGODA.x, z - PAGODA.z);
          const shelf = 7.6 * (1 - Math.exp(-t / 6.5)) + t * 0.05 + Math.max(0, t - 50) * 1.15 - 4.6 * sstep(17, 8, kn);
          h = q.y - 0.13 - mix(depth - rock, Math.min(depth, shelf) - N2.fbm(x / 14, z / 14, 3) * 1.1 * sstep(2, 9, t) * sstep(8, 16, kn) - rock * 0.6 * sstep(50, 80, t), b);
        } else h = q.y - 0.13 - depth + rock;
      }
      h = mix(h, F, sstep(170, 340, q.d));
    }
    return h;
  }
  return { H, far, near, info, N, N2 };
}

// ------------------------------------------------------------------ textures
function* texturesGen() {
  const N = noise(7), N2 = noise(8);
  // asphalt: dark binder, packed aggregate, polished grey stones, sealed cracks; alpha holds wear
  const asphalt = (() => {
    const w = 512, data = new Uint8Array(w * w * 4), H = new Float32Array(w * w), r = rng(5);
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
      const u = x / w, v = y / w, i = y * w + x;
      const big = N.tfbm(u * 4, v * 4, 4, 4), fine = N.t(u * 160, v * 160, 160), mid = N.t(u * 48, v * 48, 48);
      let g = 52 + big * 14 + fine * 10 + mid * 6;
      let hgt = fine * 0.3 + mid * 0.2;
      data[i * 4] = g + 2; data[i * 4 + 1] = g + 1; data[i * 4 + 2] = g;
      data[i * 4 + 3] = clamp(128 + N2.tfbm(u * 6, v * 6, 6, 4) * 220, 0, 255);
      H[i] = hgt;
    }
    // aggregate stones
    for (let k = 0; k < 15000; k++) {
      const cx = r() * w, cy = r() * w, rad = 0.5 + r() * r() * 1.15, tone = 58 + r() * 44, warm = r() * 9;
      for (let y = Math.floor(cy - rad); y <= cy + rad; y++) for (let x = Math.floor(cx - rad); x <= cx + rad; x++) {
        const d = Math.hypot(x - cx, y - cy) / rad; if (d > 1) continue;
        const X = (x + w) % w, Y = (y + w) % w, i = Y * w + X, a = (1 - d * d) * 0.85;
        data[i * 4] = mix(data[i * 4], tone + warm, a); data[i * 4 + 1] = mix(data[i * 4 + 1], tone + warm * 0.6, a); data[i * 4 + 2] = mix(data[i * 4 + 2], tone, a);
        H[i] += a * 0.9;
      }
    }
    // tar-sealed cracks: wandering lines
    for (let k = 0; k < 2; k++) {
      let x = r() * w, y = r() * w, a = r() * Math.PI * 2;
      const n = 80 + r() * 220;
      for (let s = 0; s < n; s++) {
        a += (r() - 0.5) * 0.5; x += Math.cos(a); y += Math.sin(a);
        for (let oy = -2; oy <= 2; oy++) for (let ox = -2; ox <= 2; ox++) {
          const d = Math.hypot(ox, oy); if (d > 2.2) continue;
          const X = ((Math.round(x) + ox) % w + w) % w, Y = ((Math.round(y) + oy) % w + w) % w, i = Y * w + X, f = 1 - d / 2.2;
          data[i * 4] *= 1 - 0.55 * f; data[i * 4 + 1] *= 1 - 0.55 * f; data[i * 4 + 2] *= 1 - 0.5 * f;
          H[i] -= 0.15 * f;
        }
      }
    }
    // a very slight blur of the height, so the normal map isn't all pixel noise
    return { map: dataTex(data, w, w), normal: (() => { const t = new Float32Array(H); return normalTexFrom(t, w, 1.5); })() };
  })();
  function normalTexFrom(Hh, w, s) {
    const out = new Uint8Array(w * w * 4);
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
      const l = Hh[y * w + (x - 1 + w) % w], rr = Hh[y * w + (x + 1) % w], u = Hh[((y - 1 + w) % w) * w + x], d = Hh[((y + 1) % w) * w + x];
      let nx = (l - rr) * s, ny = (u - d) * s; const k = 1 / Math.hypot(nx, ny, 1);
      const i = (y * w + x) * 4; out[i] = (nx * k * 0.5 + 0.5) * 255; out[i + 1] = (ny * k * 0.5 + 0.5) * 255; out[i + 2] = (k * 0.5 + 0.5) * 255; out[i + 3] = 255;
    }
    return dataTex(out, w, w, { srgb: false });
  }
  yield;
  // rock: layered volcanic strata, fractures, lichen
  const rock = surface(512, 512, (x, y, u, v) => {
    const warp = N.tfbm(u * 3, v * 3, 3, 3) * 0.12;
    const strata = N.t(u * 2, (v + warp) * 26, 0) * 0.5 + N.t(u * 5, (v + warp) * 60, 0) * 0.25;
    const crack = Math.pow(1 - Math.abs(N2.tfbm(u * 6, v * 6, 6, 4)), 14);
    const blocky = N.tfbm(u * 8, v * 8, 8, 5);
    const lich = sstep(0.18, 0.4, N2.tfbm(u * 10 + 3, v * 10, 10, 4));
    let k = 0.78 + strata * 0.4 + blocky * 0.3 - crack * 0.5;
    let c = [150 * k, 140 * k, 128 * k];
    c = c.map((q, j) => mix(q, [130, 136, 104][j] * (0.8 + blocky * 0.3), lich * 0.45));
    return [c[0], c[1], c[2], strata * 0.6 + blocky * 0.7 - crack * 0.8];
  }, { strength: 2.4 });
  yield;
  // grass and scrub: blades and clumps, greens to straw
  const grass = surface(256, 256, (x, y, u, v) => {
    const cl = N.tfbm(u * 6, v * 6, 6, 4), bl = N2.t(u * 90, v * 22, 90) * 0.5 + N2.t(u * 40, v * 70, 40) * 0.5;
    const dry = sstep(0.05, 0.4, N.tfbm(u * 3 + 7, v * 3, 3, 3));
    const k = 0.75 + bl * 0.3 + cl * 0.25;
    return [mix(70, 128, dry) * k, mix(96, 116, dry) * k, mix(44, 62, dry) * k, bl + cl];
  }, { strength: 2 });
  yield;
  // forest canopy seen from a distance: crowns and shade
  const forest = surface(256, 256, (x, y, u, v) => {
    const cells = Math.abs(N.t(u * 18, v * 18, 18)), crowns = 1 - Math.pow(cells, 0.5);
    const small = 1 - Math.pow(Math.abs(N2.t(u * 44, v * 44, 44)), 0.6);
    const tone = N2.tfbm(u * 5, v * 5, 5, 4), hue = N.tfbm(u * 3 + 9, v * 3, 3, 3);
    const k = 0.3 + crowns * 0.5 + small * 0.35 + tone * 0.2;
    return [(36 + hue * 30) * k, (62 + hue * 10) * k, (36 - hue * 8) * k, crowns + small * 0.5];
  }, { strength: 1.5 });
  yield;
  // gravel and concrete
  const gravel = surface(256, 256, (x, y, u, v) => {
    const st = N.t(u * 90, v * 90, 90), f = N2.t(u * 200, v * 200, 200), m = N.tfbm(u * 6, v * 6, 6, 3);
    const k = 0.62 + st * 0.18 + f * 0.14 + m * 0.2;
    return [104 * k, 99 * k, 90 * k, st * 0.6 + f * 0.4];
  }, { strength: 2.5 });
  yield;
  // macro variation (linear data): r g b a are four independent noises
  const macro = (() => {
    const w = 256, d = new Uint8Array(w * w * 4);
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
      const u = x / w, v = y / w, i = (y * w + x) * 4;
      d[i] = clamp(128 + N.tfbm(u * 4, v * 4, 4, 5) * 250, 0, 255);
      d[i + 1] = clamp(128 + N2.tfbm(u * 6, v * 6, 6, 5) * 250, 0, 255);
      d[i + 2] = clamp(128 + N.tfbm(u * 12 + 5, v * 12, 12, 4) * 250, 0, 255);
      d[i + 3] = clamp(128 + N2.tfbm(u * 24 + 9, v * 24, 24, 3) * 250, 0, 255);
    }
    return dataTex(d, w, w, { srgb: false });
  })();
  return { asphalt, rock, grass, forest, gravel, macro };
}

// ------------------------------------------------------------------ materials
// after dark the lay-by's lamps, vending machines and lanterns light the ground: pools worked out in the
// ground's own shaders, so no real lights (and no extra cost to the car's paint)
const POOLS = `uniform float uNight;
  vec3 lampPools(vec3 p) {
    if (uNight < .01) return vec3(0.);
    vec3 a = p - vec3(15.0, .8, 7.0), b = p - vec3(16.0, .8, 17.5), c = p - vec3(8.2, 0., -4.5), d = p - vec3(15.5, .4, 28.);
    return uNight * (vec3(.62, .82, 1.0) * 1.5 * exp(-dot(a, a) / 13.) + vec3(1., .5, .2) * 2.1 * exp(-dot(b, b) / 26.)
      + vec3(1., .74, .42) * 1.15 * exp(-dot(c, c) / 62.) + vec3(1., .55, .25) * 1.1 * exp(-dot(d, d) / 9.));
  }`;
function terrainMaterial(T, X) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0, envMapIntensity: 0.25 });
  m.userData.key = 'terrain';
  return atmo(m, (sh) => {
    Object.assign(sh.uniforms, {
      uNight: X.night, tRock: { value: T.rock.map }, tRockN: { value: T.rock.normal }, tGrass: { value: T.grass.map }, tGrassN: { value: T.grass.normal },
      tForest: { value: T.forest.map }, tGravel: { value: T.gravel.map }, tGravelN: { value: T.gravel.normal }, tMacro: { value: T.macro },
    });
    sh.vertexShader = 'attribute vec4 aux; varying vec4 vAux; varying vec3 vWN; varying vec2 vCrib;\n' + sh.vertexShader
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n vWN = normalize(mat3(modelMatrix) * objectNormal); vAux = aux; vCrib = uv;');
    sh.fragmentShader = `uniform sampler2D tRock, tRockN, tGrass, tGrassN, tForest, tGravel, tGravelN, tMacro;
      varying vec4 vAux; varying vec3 vWN; varying vec2 vCrib;
      vec3 tPert = vec3(0.); float tRough = 0.95;
      vec3 unpackN(vec4 t) { return t.xyz * 2. - 1.; }
      ${POOLS}
      ` + sh.fragmentShader
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * lampPools(vAtmoWP);')
      .replace('#include <map_fragment>', `
        vec3 wp = vAtmoWP, wn = normalize(vWN);
        float camD = length(wp - cameraPosition);
        vec4 mac = texture2D(tMacro, wp.xz / 820.), mac2 = texture2D(tMacro, wp.xz / 75.);
        float slope = 1. - wn.y;
        // rock, projected on the two vertical planes and from above
        vec3 bw = pow(abs(wn), vec3(4.)); bw /= bw.x + bw.y + bw.z;
        float rs = 1. / 9.;
        vec2 ux = wp.zy * rs, uz = wp.xy * rs, uy = wp.xz * rs;
        vec3 rock = texture2D(tRock, ux).rgb * bw.x + texture2D(tRock, uz).rgb * bw.z + texture2D(tRock, uy).rgb * bw.y;
        vec3 rnx = unpackN(texture2D(tRockN, ux)), rnz = unpackN(texture2D(tRockN, uz)), rny = unpackN(texture2D(tRockN, uy));
        vec3 rockP = vec3(0., rnx.y, rnx.x) * bw.x * sign(wn.x) + vec3(rnz.x, rnz.y, 0.) * bw.z * sign(wn.z) + vec3(rny.x, 0., rny.y) * bw.y;
        vec3 rockBig = texture2D(tRock, (bw.x > bw.z ? wp.zy : wp.xy) / 37.).rgb;
        rock = rock * mix(vec3(0.8), rockBig * 1.6, 0.55) * mix(0.8, 1.15, mac2.r) * mix(vec3(1.), vec3(1.1, 0.97, 0.86), mac.b);
        // ground cover: grass near, forest canopy further off and away from the road
        vec3 grass = texture2D(tGrass, wp.xz / 6.).rgb * mix(0.8, 1.15, mac2.g);
        vec3 grass2 = texture2D(tGrass, wp.xz / 37.).rgb;
        float nr = smoothstep(26., 7., camD);
        grass *= mix(vec3(1.), texture2D(tGrass, wp.zx / 1.35).rgb * vec3(4.2, 3.6, 6.), nr * .75);
        grass = mix(grass, grass2, smoothstep(30., 140., camD) * 0.7);
        // the woods' floor: needles and shade, with ferns
        grass = mix(grass, grass * vec3(.78, .66, .6), smoothstep(.45, .75, mac2.b) * .7);
        vec3 forest = texture2D(tForest, wp.xz / 42.).rgb * mix(0.7, 1.25, mac.g);
        // stands of dark cedar, lighter broadleaf and the odd clearing, at several scales
        forest *= mix(0.55, 1.35, smoothstep(0.25, 0.75, mac2.r)) * mix(0.8, 1.15, texture2D(tMacro, wp.xz / 230.).a);
        forest = mix(forest, forest * vec3(1.25, 1.1, 0.75), smoothstep(0.55, 0.8, mac2.g) * 0.6);
        forest = mix(forest, forest * vec3(0.8, 1.0, 1.15), mac.r);
        float fm = smoothstep(0.3, 0.45, mac.g + mac2.b * 0.25) * smoothstep(0.25, 0.7, vAux.w);
        fm *= smoothstep(70., 190., camD);      // close to, it is a hillside with trees on it, not a canopy
        fm = max(fm, smoothstep(250., 900., camD) * 0.85 * smoothstep(0.1, 0.4, vAux.w));
        vec3 cover = mix(grass, forest, fm);
        vec3 gn = unpackN(texture2D(tGrassN, wp.xz / 6.));
        float rk = smoothstep(0.30, 0.52, slope + (mac2.a - 0.5) * 0.3);
        vec3 col = mix(cover, rock, rk);
        vec3 pert = mix(vec3(gn.x, 0., gn.y) * 0.6, rockP, rk);
        float rough = mix(0.96, 0.86, rk);
        // gravel shoulders and the concrete gutter
        if (vAux.y > 0.001 || vAux.z > 0.001) {
          vec3 gv = texture2D(tGravel, wp.xz / 1.6).rgb * mix(0.8, 1.1, mac2.b); vec3 gvn = unpackN(texture2D(tGravelN, wp.xz / 1.6)) * 0.6;
          col = mix(col, gv * vec3(0.95, 0.93, 0.88), vAux.y); pert = mix(pert, vec3(gvn.x, 0., gvn.y), vAux.y);
          vec3 conc = vec3(0.24, 0.235, 0.22) * mix(0.8, 1.1, mac2.a) * mix(0.85, 1.05, texture2D(tGravel, wp.xz / 9.).r * 2.);
          col = mix(col, conc, vAux.z); rough = mix(rough, 0.8, vAux.z); pert *= 1. - vAux.z;
        }
        // the cut face: a concrete lattice (Japanese slope frames) with grass in the cells
        if (vAux.x > 0.001) {
          vec2 cc = vCrib / 2.5; vec2 f = abs(fract(cc) - 0.5);
          float aa = fwidth(cc.x) + fwidth(cc.y);
          float beam = smoothstep(0.42 - aa, 0.42 + aa, max(f.x, f.y));
          float lip = smoothstep(0.37, 0.42, max(f.x, f.y)) * (1. - beam);
          vec3 conc = vec3(0.26, 0.255, 0.24) * mix(0.75, 1.1, mac2.r) * mix(0.85, 1.1, texture2D(tGravel, vCrib / 3.).r * 2.);
          conc *= 1. - 0.25 * smoothstep(0.3, 0.9, texture2D(tMacro, vCrib / vec2(40., 6.)).b);   // streaks
          vec3 cell = mix(grass * 0.85, rock * 0.8, 0.25) * (1. - lip * 0.5);
          vec3 cribC = mix(cell, conc, beam);
          col = mix(col, cribC, vAux.x); rough = mix(rough, mix(0.95, 0.8, beam), vAux.x);
          pert = mix(pert, pert * (1. - beam), vAux.x);
        }
        diffuseColor.rgb *= col; tPert = pert * 0.7; tRough = rough;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = tRough;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = normalize(normal + (viewMatrix * vec4(tPert, 0.)).xyz);');
  });
}

// painted on the road: "slow down", drawn tall so it reads from a car
function roadTextTex() {
  return canvasTex(128, 512, (c, w, h) => { c.fillStyle = '#000'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; [...'速度落せ'].forEach((ch, i) => { c.save(); c.translate(w / 2, h * (i + 0.5) / 4); c.scale(1.06, 1); ja(c, ch, 0, 0, 116); c.restore(); }); }, { srgb: false });
}
function roadMaterial(T, X) {
  const m = new THREE.MeshStandardMaterial({ map: T.asphalt.map, normalMap: T.asphalt.normal, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.9, metalness: 0, envMapIntensity: 0.3 });
  m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -4;
  m.userData.key = 'road'; m.userData.env = 0.3;
  const tText = { value: roadTextTex() };
  return atmo(m, (sh) => {
    Object.assign(sh.uniforms, { tText, uNight: X.night });
    sh.vertexShader = 'attribute vec2 ruv; varying vec2 vR;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n vR = ruv;');
    sh.fragmentShader = `varying vec2 vR; float rRough = 0.9; uniform sampler2D tText;
      ${POOLS}
      float hsh(float n) { return fract(sin(n * 91.345) * 43758.5453); }
      float band(float x, float c, float w, float aa) { return 1. - smoothstep(w * .5 - aa, w * .5 + aa, abs(x - c)); }
      // one pair of tyre marks along a wandering line, fading in and out between v0 and v1
      float skid(float u, float v, float v0, float v1, float u0, float sway, float ph, float gap) {
        float k = (v - v0) / (v1 - v0); if (k < 0. || k > 1.) return 0.;
        float c = u0 + sway * sin(k * 3.6 + ph), f = smoothstep(0., .12, k) * smoothstep(1., .75, k);
        return (smoothstep(.15, .07, abs(u - c)) + smoothstep(.15, .07, abs(u - c - gap)) * .8) * f;
      }
      float ring(vec2 p, vec2 c, float r, float w, float a0, float a1) { vec2 q = p - c; float a = atan(q.y, q.x); return smoothstep(w, w * .45, abs(length(q) - r + .22 * sin(a * 2.))) * smoothstep(a0, a0 + .5, a) * smoothstep(a1, a1 - .5, a); }
      ` + sh.fragmentShader.replace('#include <map_fragment>', `
        vec4 asp = texture2D(map, vMapUv);
        float u = vR.x, v = vR.y, aa = fwidth(u) * .8 + .004;
        vec3 col = asp.rgb * mix(.86, 1.12, texture2D(map, vMapUv * .13 + .4).a);
        float lay = step(3.6, u);
        // repair patches: newer, darker asphalt in rectangles
        float cell = floor(v / 13.), hh = hsh(cell + 3.);
        if (hh > .55 && lay < .5) {
          float pu0 = mix(-3.4, 1.2, hsh(cell * 1.7)), pw = mix(.9, 2.6, hsh(cell * 2.3)), pv = fract(v / 13.) * 13., pl = mix(1.5, 6., hsh(cell * 3.1));
          float inP = step(pu0, u) * step(u, pu0 + pw) * step(2., pv) * step(pv, 2. + pl);
          col = mix(col, col * vec3(.74, .73, .74), inP);
        }
        // tyre tracks polished into each lane; the lay-by is older and paler
        float tr = 0.;
        for (int i = 0; i < 4; i++) { float c = (i < 2 ? -1. : 1.) * (i % 2 == 0 ? 1.0 : 2.65); tr += smoothstep(.55, .1, abs(u - c)); }
        tr *= 1. - lay; col *= 1. - tr * .1; col = mix(col, col * vec3(1.3, 1.27, 1.2), lay); rRough = .92 - tr * .14;
        // rubber: a run through the bends, and two rings where somebody has been practising
        float rub = 0.;
        rub += skid(u, v, 24., 74., 1.5, 1.1, .4, 1.45) + skid(u, v, 40., 96., .4, 1.6, 2.2, 1.4) * .8 + skid(u, v, -78., -30., .6, 1.3, 1.1, 1.45) + skid(u, v, 9., 33., 1.1, .7, 3.4, 1.42) * .7;
        rub += ring(vec2(u, v), vec2(12.6, -21.), 3.5, .3, -2.9, 2.6) + ring(vec2(u, v), vec2(12.9, -20.6), 2.2, .26, -3.1, 1.7) * .8 + ring(vec2(u, v), vec2(11.4, -19.6), 4.3, .24, -1.2, 2.9) * .55;
        rub = min(rub * 1.25, 1.) * (.62 + .38 * asp.a);
        // markings: white edge lines (broken along the lay-by), a yellow centre line (no overtaking), all worn
        float wear = smoothstep(.15, .5, asp.a + tr * -.25);
        float open = step(-47., v) * step(v, 47.);
        float edge = band(u, -3.38, .15, aa) + band(u, 3.38, .15, aa) * mix(1., step(.5, fract(v / 4.)), open);
        float mid = band(u, 0., .15, aa);
        // parking bays along the back
        float av = fwidth(v) * .8 + .004, bay = band(mod(v - 1.6, 3.2), 1.6, .12, av) * step(9.6, u) * step(u, 14.6) * step(-1.7, v) * step(v, 14.5);
        // "slow down", in both lanes
        vec2 t1 = vec2((u + 3.0) / 2.5, (-13. - v) / 12.), t2 = vec2((3.0 - u) / 2.5, (v - 13.) / 12.);
        float txt = 0.;
        if (t1.x > 0. && t1.x < 1. && t1.y > 0. && t1.y < 1.) txt = texture2D(tText, t1).r;
        if (t2.x > 0. && t2.x < 1. && t2.y > 0. && t2.y < 1.) txt = texture2D(tText, t2).r;
        vec3 paintW = vec3(.80, .80, .76), paintY = vec3(.85, .55, .10);
        col = mix(col, paintW, max(edge, max(bay * .85, smoothstep(.35, .65, txt) * .92)) * wear * .92);
        col = mix(col, paintY, mid * wear * .9);
        rRough = mix(rRough, .62, min(1., edge + mid + txt) * wear);
        col *= 1. - rub * .74; rRough = mix(rRough, .72, rub);
        // fallen blossom, thickest along the valley side
        vec2 pq = vec2(u, v) * 6.5, pi = floor(pq); float pr = hsh(dot(pi, vec2(1., 57.31))), pd = (.05 + .4 * smoothstep(-2.2, -3.5, u) + .1 * smoothstep(8., 17., u)) * smoothstep(-16., 2., v);
        if (pr < pd) { vec2 c = pq - pi - .5 - .3 * vec2(sin(pr * 900.), cos(pr * 700.)); float pa = smoothstep(.16, .09, length(c * vec2(1., 1.4))) * clamp(1.2 - fwidth(pq.x) * 2.2, 0., 1.); col = mix(col, vec3(1.9, 1.2, 1.38), pa * .8); }
        // dust near the kerb
        float dirt = smoothstep(2.9, 3.6, abs(u)) * (1. - lay) * .5;
        col = mix(col, col * vec3(1.15, 1.08, .95), dirt);
        diffuseColor.rgb *= col;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = rRough;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * lampPools(vAtmoWP);');
  });
}

// ------------------------------------------------------------------ geometry
function polarTerrain(LF, corridorInside) {
  const rings = 150, secs = 300, r0 = 1.5, q = Math.pow(5600 / r0, 1 / (rings - 1));
  const nv = (rings + 1) * (secs + 1);
  const pos = new Float32Array(nv * 3), aux = new Float32Array(nv * 4), uv = new Float32Array(nv * 2);
  const radii = [0];
  for (let i = 0; i < rings; i++) radii.push(r0 * Math.pow(q, i));
  let k = 0;
  for (let i = 0; i <= rings; i++) for (let j = 0; j <= secs; j++, k++) {
    const a = (j / secs) * Math.PI * 2, r = radii[i];
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    let h = LF.H(x, z);
    const I = LF.info;
    // under the detailed corridor, sink out of sight
    const step = Math.max(2.5, r * (q - 1) * 1.6);
    if (corridorInside(I, step)) h -= 6;
    pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
    aux[k * 4] = 0; aux[k * 4 + 1] = 0; aux[k * 4 + 2] = 0; aux[k * 4 + 3] = clamp(I.e / 40, 0, 1);
  }
  const idx = [];
  for (let i = 0; i < rings; i++) for (let j = 0; j < secs; j++) {
    const a = i * (secs + 1) + j, b = a + secs + 1;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aux', new THREE.BufferAttribute(aux, 4));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return { geo: g, radii, secs, q };
}

const UPS = [3.62, 3.9, 4.15, 4.45, 4.75, 5.0, 5.25, 5.6, 6.1, 6.7, 7.4, 8.2, 9.2, 10.4, 12, 14, 15.8, 17, 18.4, 20, 22, 24, 26, 28, 30, 33, 37, 42, 49, 58, 70];
const DNS = [3.62, 3.95, 4.3, 4.65, 4.85, 5.0, 5.25, 5.6, 6.1, 6.8, 7.7, 8.8, 10.2, 12, 14.5, 17.5, 21, 26, 32, 40, 50, 62, 78, 98, 122, 150, 185];

function corridorRows() {
  const rows = [];
  for (let s = -LC; s <= LC + 1e-6;) { rows.push(s); const a = Math.abs(s); s += a < 70 ? 1.25 : a < 160 ? 2 : a < 320 ? 3 : 4.5; }
  return rows;
}

function corridorTerrain(P, LF) {
  const rows = corridorRows();
  const cols = [...DNS.map((d) => -d).reverse(), -3.0, 0, 3.0, ...UPS];
  const nc = cols.length, nr = rows.length;
  const pos = new Float32Array(nr * nc * 3), aux = new Float32Array(nr * nc * 4), uv = new Float32Array(nr * nc * 2);
  rows.forEach((s, r) => {
    const i0 = Math.floor(s) + L, f = s - Math.floor(s), p = P[i0], n = P[Math.min(i0 + 1, P.length - 1)];
    const cx = mix(p.x, n.x, f), cz = mix(p.z, n.z, f), mx = mix(p.mx, n.mx, f), mz = mix(p.mz, n.mz, f);
    const upMax = Math.min(p.upMax, n.upMax), dnMax = Math.min(p.dnMax, n.dnMax);
    cols.forEach((u0, c) => {
      const u = u0 > 0 ? Math.min(u0, Math.max(upMax, 6)) : Math.max(u0, -Math.max(dnMax, 6));
      const x = cx + mx * u, z = cz + mz * u;
      const k = r * nc + c;
      let h = LF.H(x, z); const I = LF.info;
      if (Math.abs(u0) < 3.5) h = mix(p.y, n.y, f) - 0.14;
      pos.set([x, h, z], k * 3);
      // fade the lattice in from the ends of the corridor
      aux.set([I.crib, I.gravel, I.conc, clamp(I.e / 40, 0, 1)], k * 4);
      uv.set([s, I.slopeV], k * 2);
    });
  });
  const idx = [];
  for (let r = 0; r < nr - 1; r++) for (let c = 0; c < nc - 1; c++) {
    const a = r * nc + c, b = a + nc;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aux', new THREE.BufferAttribute(aux, 4));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

function roadRibbon(P) {
  const rows = corridorRows(), us = [-W, -2.4, -1.2, 0, 1.2, 2.4, W];
  const pos = [], uv = [], ruv = [], idx = [];
  rows.forEach((s, r) => {
    const i0 = Math.floor(s) + L, f = s - Math.floor(s), p = P[i0], n = P[Math.min(i0 + 1, P.length - 1)];
    const cx = mix(p.x, n.x, f), cz = mix(p.z, n.z, f), y = mix(p.y, n.y, f), mx = mix(p.mx, n.mx, f), mz = mix(p.mz, n.mz, f);
    // a touch of crown and banking away from the parked car
    const k = mix(p.k, n.k, f), away = sstep(30, 60, Math.abs(s));
    for (const u of us) {
      const bank = -clamp(k * 9, -0.05, 0.05) * u * away;
      const crown = -0.012 * Math.abs(u) * away;
      pos.push(cx + mx * u, y + bank + crown, cz + mz * u);
      uv.push((u + 10) / 4, s / 4); ruv.push(u, s);
    }
  });
  const nc = us.length;
  for (let r = 0; r < rows.length - 1; r++) for (let c = 0; c < nc - 1; c++) { const a = r * nc + c, b = a + nc; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  // the lay-by, in the same draw
  const ks = [0, 0.1, 0.35, 0.68, 1]; let prev = -1;
  for (let s = -64; s <= 64; s += 2) {
    const w = layby(s) - 0.4; if (w < 1.5) { prev = -1; continue; }
    const F = frameAt(P, s), b0 = pos.length / 3;
    for (const k of ks) { const e = w * k, u = W + e; pos.push(F.x + F.mx * u, F.y + 0.004 + e * LAY, F.z + F.mz * u); uv.push((u + 10) / 4, s / 4); ruv.push(Math.max(u, 3.601), s); }
    if (prev >= 0) for (let c = 0; c < ks.length - 1; c++) { const a = prev + c, b = b0 + c; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    prev = b0;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('ruv', new THREE.Float32BufferAttribute(ruv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// sample the road frame at s: position on the centreline, uphill vector, travel direction, height
function frameAt(P, s) {
  const i0 = clamp(Math.floor(s) + L, 0, P.length - 2), f = s - Math.floor(s), p = P[i0], n = P[i0 + 1];
  return { x: mix(p.x, n.x, f), z: mix(p.z, n.z, f), y: mix(p.y, n.y, f), mx: mix(p.mx, n.mx, f), mz: mix(p.mz, n.mz, f), dx: mix(p.dx, n.dx, f), dz: mix(p.dz, n.dz, f), k: mix(p.k, n.k, f) };
}

// white W-beam guard rail on round posts along the drop side, with flared ends either side of the
// lay-by where the car stands (so it never hides the car)
function guardRail(P, LF, paint) {
  const prof = [[0, 0.44], [0.035, 0.47], [0.075, 0.52], [0.04, 0.585], [0.04, 0.6], [0.075, 0.665], [0.035, 0.72], [0, 0.75]];
  const runs = [[-LC + 4, -7.5], [7.5, LC - 4]];
  const geos = [], posts = [];
  for (const [a, b] of runs) {
    const pos = [], nor = [], idx = [];
    const ss = []; for (let s = a; s <= b; s += Math.abs(s) < 80 ? 1 : 2) ss.push(s); ss.push(b);
    ss.forEach((s, r) => {
      const F = frameAt(P, s);
      const endT = Math.min(s - a, b - s), flare = (1 - sstep(0, 3, endT)) * 0.5, drop = (1 - sstep(0, 3, endT)) * 0.3;
      const u0 = -(W + 0.5) - flare;
      for (const [o, h] of prof) {
        const u = u0 + o;
        pos.push(F.x + F.mx * u, F.y + h - drop, F.z + F.mz * u);
        nor.push(F.mx, 0, F.mz);
      }
    });
    const np = prof.length;
    for (let r = 0; r < ss.length - 1; r++) for (let c = 0; c < np - 1; c++) { const p0 = r * np + c, p1 = p0 + np; idx.push(p0, p1, p0 + 1, p0 + 1, p1, p1 + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx); g.computeVertexNormals();
    geos.push(g);
    for (let s = a + 1; s < b; s += 4) { const F = frameAt(P, s); posts.push([F.x + F.mx * -(W + 0.58), F.y, F.z + F.mz * -(W + 0.58)]); }
  }
  const rail = new THREE.Mesh(mergeGeometries(geos.map((g) => { g.deleteAttribute('uv'); return g; })), paint);
  const postG = new THREE.CylinderGeometry(0.07, 0.07, 1.0, 10); postG.translate(0, 0.38, 0);
  const capG = new THREE.SphereGeometry(0.072, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2); capG.translate(0, 0.88, 0);
  const pm = new THREE.InstancedMesh(mergeGeometries([postG, capG]), paint, posts.length);
  const M = new THREE.Matrix4();
  posts.forEach((p, i) => { M.makeTranslation(p[0], p[1], p[2]); pm.setMatrixAt(i, M); });
  return [rail, pm];
}

// ------------------------------------------------------------------ roadside furniture
function signTexture(draw, w = 256, h = 256) { return canvasTex(w, h, draw, { aniso: 4 }); }

function props(P, LF, M) {
  const g = new THREE.Group();
  const put = (obj, s, u, face = 0, dy = 0) => {
    const F = frameAt(P, s), x = F.x + F.mx * u, z = F.z + F.mz * u;
    const y = LF.H(x, z);
    obj.position.set(x, Math.max(y, F.y - 0.1) + dy, z);
    obj.rotation.y = Math.atan2(F.dx, F.dz) + face;
    g.add(obj); return obj;
  };
  const pole = (h, r = 0.04, mat = M.steel) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 10), mat); m.position.y = h / 2; return m; };
  // speed limit 40 (red ring, blue numerals), facing traffic heading towards -z
  {
    const t = signTexture((c, w, h) => {
      c.fillStyle = '#fff'; c.beginPath(); c.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#d6232a'; c.lineWidth = 30; c.beginPath(); c.arc(w / 2, h / 2, w / 2 - 18, 0, Math.PI * 2); c.stroke();
      c.fillStyle = '#1d3f9e'; c.font = '800 118px Manrope, Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('40', w / 2, h / 2 + 6);
    });
    const o = new THREE.Group();
    o.add(pole(2.6));
    const d = new THREE.Mesh(new THREE.CircleGeometry(0.3, 40), new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, transparent: false }));
    d.position.set(0, 2.25, 0.05); o.add(d);
    const back = new THREE.Mesh(new THREE.CircleGeometry(0.3, 40), M.steel); back.position.set(0, 2.25, 0.045); back.rotation.y = Math.PI; o.add(back);
    put(o, 26, W + 1.1, Math.PI);
  }
  // yellow curve-warning diamond
  const warn = (s, u, face, right) => {
    const t = signTexture((c, w, h) => {
      c.fillStyle = '#f4c21b'; c.fillRect(0, 0, w, h);
      c.strokeStyle = '#111'; c.lineWidth = 12; c.strokeRect(14, 14, w - 28, h - 28);
      c.lineWidth = 22; c.lineCap = 'round'; c.lineJoin = 'round';
      c.beginPath(); c.moveTo(w * 0.5, h * 0.8); c.lineTo(w * 0.5, h * 0.42); c.quadraticCurveTo(w * 0.5, h * 0.3, w * (right ? 0.62 : 0.38), h * 0.28); c.stroke();
      c.fillStyle = '#111'; c.beginPath();
      const ax = w * (right ? 0.7 : 0.3), ay = h * 0.27, dx = right ? 1 : -1;
      c.moveTo(ax + dx * 18, ay); c.lineTo(ax - dx * 22, ay - 26); c.lineTo(ax - dx * 22, ay + 26); c.fill();
    });
    const o = new THREE.Group(); o.add(pole(2.5));
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), new THREE.MeshStandardMaterial({ map: t, roughness: 0.55 }));
    p.rotation.z = Math.PI / 4; p.position.set(0, 2.1, 0.05); o.add(p);
    const b = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), M.steel); b.rotation.set(0, Math.PI, Math.PI / 4); b.position.set(0, 2.1, 0.045); o.add(b);
    put(o, s, u, face);
  };
  warn(-30, W + 1.1, 0, true);
  warn(34, W + 1.1, Math.PI, false);
  // chevron boards on the outside of the bends
  const chevT = signTexture((c, w, h) => {
    c.fillStyle = '#111'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#f4c21b';
    for (let i = -1; i < 3; i++) { c.beginPath(); const x = i * 90 + 20; c.moveTo(x, 0); c.lineTo(x + 60, 0); c.lineTo(x + 130, h / 2); c.lineTo(x + 60, h); c.lineTo(x, h); c.lineTo(x + 70, h / 2); c.fill(); }
  }, 256, 128);
  const chevM = new THREE.MeshStandardMaterial({ map: chevT, roughness: 0.5 });
  const chevG = new THREE.PlaneGeometry(0.9, 0.45);
  for (let s = -LC + 20; s < LC - 20; s += 1) {
    const F = frameAt(P, s);
    if (Math.abs(F.k) < 1 / 75 || Math.abs(s) < 40) continue;
    if (Math.round(s) % 14) continue;
    // outside of the bend: uphill when it bends towards the drop, and vice versa
    const side = F.k < 0 ? 1 : -1, u = side * (W + (side > 0 ? 1.0 : 0.95));
    const o = new THREE.Group(); o.add(pole(1.35, 0.035));
    for (const dir of [1, -1]) {
      const p = new THREE.Mesh(chevG, chevM); p.position.set(0, 1.12, 0.04 * dir); p.rotation.y = dir > 0 ? 0 : Math.PI;
      p.scale.x = (dir > 0 ? 1 : -1) * (side > 0 ? 1 : -1); o.add(p);
    }
    put(o, s, u, Math.PI / 2 * side);
  }
  // convex traffic mirror on an orange pole, at the bend behind the car
  {
    const o = new THREE.Group();
    o.add(pole(3.0, 0.05, M.orange));
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.5, 8), M.orange); arm.rotation.x = Math.PI / 2; arm.position.set(0, 2.85, 0.22); o.add(arm);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.05, 10, 40), M.orange); rim.position.set(0, 2.85, 0.48); o.add(rim);
    const glass = new THREE.Mesh(new THREE.SphereGeometry(0.85, 32, 16, 0, Math.PI * 2, 0, 0.5), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.04 }));
    glass.rotation.x = Math.PI / 2; glass.position.set(0, 2.85, -0.27); o.add(glass);
    put(o, 52, W + 1.4, -0.6);
  }
  // white delineator posts with orange reflectors in the lay-by
  {
    const dg = mergeGeometries([new THREE.CylinderGeometry(0.05, 0.05, 0.85, 10).translate(0, 0.425, 0)]);
    const rg = new THREE.CylinderGeometry(0.05, 0.05, 0.08, 10).translate(0, 0.76, 0.012);
    const list = [];
    for (let s = -6; s <= 6; s += 4) list.push(s);
    const im = new THREE.InstancedMesh(dg, M.paint, list.length), ir = new THREE.InstancedMesh(rg, M.reflector, list.length);
    const mm = new THREE.Matrix4();
    list.forEach((s, i) => { const F = frameAt(P, s), u = -(W + 0.6); mm.makeTranslation(F.x + F.mx * u, F.y - 0.08, F.z + F.mz * u); im.setMatrixAt(i, mm); ir.setMatrixAt(i, mm); });
    g.add(im, ir);
  }
  // concrete utility poles up the hill side, with sagging cables
  {
    const tops = [];
    const pg = new THREE.CylinderGeometry(0.13, 0.19, 11, 10).translate(0, 5.5, 0);
    const armG = new THREE.BoxGeometry(1.6, 0.1, 0.1).translate(0, 9.8, 0);
    const insG = new THREE.CylinderGeometry(0.05, 0.06, 0.16, 8);
    const ins = []; for (const x of [-0.7, 0, 0.7]) ins.push(insG.clone().translate(x, 9.93, 0));
    const tr = new THREE.CylinderGeometry(0.22, 0.22, 0.75, 12).translate(0.32, 7.6, 0);
    const pgAll = mergeGeometries([pg, armG, ...ins.map((x) => x), tr].map((x) => x.index ? x.toNonIndexed() : x).map((x) => { x.deleteAttribute('uv'); return x; }));
    const list = [];
    for (let s = -330; s <= 330; s += 38) list.push(s - 14);
    const im = new THREE.InstancedMesh(pgAll, M.concrete, list.length), mm = new THREE.Matrix4(), q = new THREE.Quaternion();
    list.forEach((s, i) => {
      const F = frameAt(P, s), u = W + 1.55 + laybyBase(s), x = F.x + F.mx * u, z = F.z + F.mz * u, y = LF.H(x, z) - 0.2;
      const yaw = Math.atan2(F.mx, F.mz);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
      mm.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1)); im.setMatrixAt(i, mm);
      tops.push([x, y, z, yaw]);
    });
    g.add(im);
    const wires = [];
    for (let i = 0; i < tops.length - 1; i++) {
      const [x0, y0, z0, a0] = tops[i], [x1, y1, z1, a1] = tops[i + 1];
      for (const o of [-0.7, 0, 0.7]) {
        const ax = Math.sin(a0) * o, az = Math.cos(a0) * o, bx = Math.sin(a1) * o, bz = Math.cos(a1) * o;
        const pts = [];
        for (let k = 0; k <= 12; k++) {
          const t = k / 12, sag = 4 * t * (1 - t) * 0.9;
          pts.push([mix(x0 + ax, x1 + bx, t), mix(y0, y1, t) + 10.02 - sag, mix(z0 + az, z1 + bz, t), 0.012]);
        }
        wires.push(tube(pts, 3));
      }
    }
    g.add(new THREE.Mesh(merge(wires), M.cable));
  }
  return g;
}

// ------------------------------------------------------------------ Fuji
// azaleas and long grass: clipped hedges along the back of the lay-by, loose clumps on the cut and the valley edge
function planting(P, LF) {
  const r = rng(6061), pos = [], nor = [], uv = [], col = [], idx = [];
  const card = (c, a, b, n, cell, t) => { const k = pos.length / 3; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(c[0] + a[0] * i + b[0] * j, c[1] + a[1] * i + b[1] * j, c[2] + a[2] * i + b[2] * j); nor.push(...n); uv.push((cell + 0.5 + i * 0.49) / 3, 0.5 + j * 0.49); col.push(...t); } idx.push(k, k + 1, k + 2, k, k + 2, k + 3); };
  const bush = (x, y, z, R, h, bloom, n = 13) => {
    for (let i = 0; i < n; i++) {
      const a = r() * 6.283, e = Math.pow(r(), 0.7) * 1.45, ce = Math.cos(e), N = [Math.cos(a) * Math.sin(e), ce + 0.25, Math.sin(a) * Math.sin(e)], q = (r() - 0.5) * 1.4, s = R * (0.5 + r() * 0.22);
      const T = [-Math.sin(a), 0, Math.cos(a)], B = [-Math.cos(a) * ce, Math.sin(e), -Math.sin(a) * ce], A = T.map((t, j) => (t * Math.cos(q) + B[j] * Math.sin(q)) * s), C = B.map((t, j) => (t * Math.cos(q) - T[j] * Math.sin(q)) * s);
      const k = 0.62 + 0.5 * ce + r() * 0.12, fl = r() < bloom, pk = r();
      card([x + N[0] * R * 0.72, y + Math.max(0.05, ce * h * 0.86), z + N[2] * R * 0.72], A, C, N, fl ? 1 : 0, fl ? [k * (1.0 + 0.1 * pk), k * (0.78 + 0.25 * pk), k * (0.9 + 0.12 * pk)] : [k, k, k]);
    }
  };
  const tuft = (x, y, z, h) => { const a0 = r() * 3.14, dry = r(), k = 0.42 + r() * 0.24; for (let i = 0; i < 2; i++) { const a = a0 + i * 1.5; card([x, y + h * 0.46, z], [Math.cos(a) * h * 0.62, 0, Math.sin(a) * h * 0.62], [0, h * 0.5, 0], [0, 1, 0], 2, [k * mix(0.8, 1.35, dry), k, k * mix(0.8, 0.75, dry)]); } };
  const spot = (s, u) => { const F = frameAt(P, s), x = F.x + F.mx * u, z = F.z + F.mz * u; return [x, LF.H(x, z), z]; };
  for (let s = -40; s < 10; s += 0.72) { const [x, y, z] = spot(s, W + layby(s) + 0.55 + (r() - 0.5) * 0.15); bush(x, y - 0.05, z, 0.56, 0.72, 0.62, 14); }
  for (let i = 0; i < 70; i++) { const s = -52 + r() * 100, u = W + layby(s) + 2.4 + r() * 9, [x, y, z] = spot(s, u); bush(x, y - 0.1, z, 0.45 + r() * 0.4, 0.6, r() < 0.5 ? 0.6 : 0.08, 11); }
  for (let i = 0; i < 95; i++) { const s = -75 + r() * 150; if (Math.abs(s) < 8.5) continue; const [x, y, z] = spot(s, -(W + 1.9 + r() * 1.6)); bush(x, y - 0.08, z, 0.3 + r() * 0.3, 0.42, r() < 0.45 ? 0.6 : 0.05, 10); }
  for (let i = 0; i < 1150; i++) { const s = (r() + r() - 1) * 60, near = Math.abs(s) < 8.5, [x, y, z] = spot(s, -(W + 1.0 + Math.pow(r(), 2) * 2.6)); tuft(x, y - 0.04, z, (near ? 0.13 : 0.2) + r() * 0.2); }
  for (let i = 0; i < 200; i++) { const s = -55 + r() * 115, [x, y, z] = spot(s, W + layby(s) + 1.1 + Math.pow(r(), 1.5) * 9); tuft(x, y - 0.03, z, 0.28 + r() * 0.3); }
  const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); g.setIndex(idx);
  const map = canvasTex(768, 256, (c) => {
    const q = rng(33); c.clearRect(0, 0, 768, 256);
    for (const cell of [0, 1]) {
      const cx = cell * 256 + 128;
      for (let i = 0; i < 420; i++) { const a = q() * 6.283, d = Math.pow(q(), 0.6) * 112, x = cx + Math.cos(a) * d, y = 128 + Math.sin(a) * d, k = 0.6 + q() * 0.6; c.save(); c.translate(x, y); c.rotate(q() * 6.283); c.fillStyle = `rgb(${52 * k},${92 * k},${38 * k})`; c.beginPath(); c.ellipse(0, 0, 12, 5, 0, 0, 7); c.fill(); c.restore(); }
      if (cell) for (let i = 0; i < 62; i++) { const a = q() * 6.283, d = Math.pow(q(), 0.6) * 104, x = cx + Math.cos(a) * d, y = 128 + Math.sin(a) * d, k = 0.82 + q() * 0.25, R = 9 + q() * 4; c.fillStyle = `rgb(${236 * k},${70 * k + 20},${140 * k})`; for (let p = 0; p < 5; p++) { const b = p * 1.2566 + a; c.beginPath(); c.arc(x + Math.cos(b) * R * 0.62, y + Math.sin(b) * R * 0.62, R * 0.52, 0, 7); c.fill(); } c.fillStyle = 'rgb(255,190,215)'; c.beginPath(); c.arc(x, y, R * 0.25, 0, 7); c.fill(); }
    }
    for (let i = 0; i < 90; i++) { const x = 512 + 60 + q() * 136, l = (q() - 0.5) * 150, t = 10 + q() * 120, k = 0.6 + q() * 0.6; c.strokeStyle = `rgb(${108 * k},${136 * k},${58 * k})`; c.lineWidth = 2.5 + q() * 3; c.beginPath(); c.moveTo(x, 256); c.quadraticCurveTo(x + l * 0.2, 130, clamp(x + l, 516, 764), t); c.stroke(); }
  }, { aniso: 4 });
  const m = atmo(new THREE.MeshStandardMaterial({ map, vertexColors: true, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.85 }), (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);'); });
  m.alphaToCoverage = true; m.userData.key = 'plants';
  const me = new THREE.Mesh(g, m); me.name = 'Planting'; me.receiveShadow = true;
  return me;
}

function fujiMesh() {
  const N = noise(55), R = 2100, HP = 672, rings = 72, secs = 150;
  const pos = [], col = [], idx = [];
  const snowCol = new THREE.Color(0.90, 0.92, 0.97), rockCol = new THREE.Color(0.075, 0.085, 0.125), scree = new THREE.Color(0.13, 0.115, 0.135), forest = new THREE.Color(0.045, 0.075, 0.06);
  const c = new THREE.Color(), a0 = Math.atan2(-FUJI.z, -FUJI.x);
  // only the side that can be seen
  for (let i = 0; i <= rings; i++) for (let j = 0; j <= secs; j++) {
    const t = Math.pow(i / rings, 1.35), a = a0 + (j / secs - 0.5) * Math.PI * 1.25, r = t * R;
    const ca = Math.cos(a), sa = Math.sin(a);
    // the long concave sweep, and a broad, slightly uneven crown
    const crown = 0.05 + 0.006 * Math.sin(a * 5 + 1);
    let h = HP * Math.pow(1 - Math.max(t, crown), 1.9);
    if (t < crown) h += HP * 0.012 * Math.sin(a * 7) - (crown - t) * 260;
    const gully = Math.pow(Math.abs(N.n(ca * 7 + sa * 3 + t * 6, sa * 7 - ca * 2 + t * 3)), 0.6);
    const radial = N.fbm(a * 9, t * 14, 4);
    h -= (gully + radial * 0.4) * HP * 0.026 * sstep(0.05, 0.14, t) * (1 - sstep(0.45, 0.9, t));
    h += N.fbm(ca * 3 + t * 12, sa * 3, 4) * 18 * sstep(0.3, 0.6, t);
    pos.push(FUJI.x + ca * r, FUJI.y + h, FUJI.z + sa * r);
    // spring snow: whole at the top, then broken along the ridges and running on down the gullies
    const ragged = N.fbm(a * 13, t * 5, 4) * 0.13 + N.n(a * 31, t * 3) * 0.05 + (0.5 - gully) * 0.11;
    const line = 0.27 + 0.025 * Math.sin(a * 3 + 1) + ragged;
    const snow = 1 - sstep(line - 0.035, line + 0.045, t);
    c.copy(rockCol).lerp(scree, sstep(0.2, 0.5, t) * 0.7).lerp(forest, sstep(0.5, 0.7, t));
    c.lerp(snowCol, snow);
    col.push(c.r, c.g, c.b);
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < secs; j++) { const a = i * (secs + 1) + j, b = a + secs + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  // thinner haze than its true distance would give: a clear spring day, with the mist kept to its foot
  const m = atmo(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, envMapIntensity: 0.2 }), (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('gl_FragColor.rgb = atmoApply(gl_FragColor.rgb, vAtmoWP);', `vec3 hz = atmoApply(vec3(0.), vAtmoWP), cl = gl_FragColor.rgb; float hf = 1. - clamp((atmoApply(vec3(1.), vAtmoWP) - hz).g, 0., 1.);
      // its forests stay a clear blue; the haze closes over its foot
      gl_FragColor.rgb = mix(cl, hz / max(hf, 1e-3) * mix(vec3(1.), vec3(.66, .8, 1.1), smoothstep(-260., 60., vAtmoWP.y)), hf * mix(1., .42, smoothstep(-250., 260., vAtmoWP.y)));`)
      // the sun is often behind it from the road: light its shoulder from the side the sun is on, at any hour
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 wn = inverseTransformDirection(normal, viewMatrix), tv = normalize(cameraPosition - vAtmoWP); vec3 fl = normalize(aSunDir + tv * .9 + vec3(tv.z, 0., -tv.x) * -.55);
        totalEmissiveRadiance += diffuseColor.rgb * aSunCol * pow(max(0., dot(wn, fl)), 1.5) * .75;`);
  });
  m.userData.key = 'fuji';
  const mesh = new THREE.Mesh(g, m); mesh.name = 'Fuji';
  return mesh;
}

// ------------------------------------------------------------------ mist
function mistLayers(LF) {
  const N = noise(808);
  const tex = (() => {
    const w = 256, d = new Uint8Array(w * w * 4);
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
      const u = x / w, v = y / w, i = (y * w + x) * 4;
      const n = N.tfbm(u * 4, v * 4, 4, 5);
      d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = clamp(sstep(0.0, 0.45, n) * 255, 0, 255);
    }
    return dataTex(d, w, w, { srgb: false });
  })();
  const out = [];
  const layers = [[-176, 0.42, 0], [-150, 0.24, 0.3], [-124, 0.12, 0.6]];
  for (const [y, op, off] of layers) {
    const n = 56, size = 2600, cx = -800, cz = 900;
    const g = new THREE.PlaneGeometry(size, size, n, n); g.rotateX(-Math.PI / 2); g.translate(cx, y, cz);
    const p = g.attributes.position, colA = new Float32Array(p.count * 4), uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), th = LF.H(x, z), I = LF.info;
      const clear = sstep(th + 4, th + 45, y);
      const edge = 1 - sstep(size * 0.36, size * 0.5, Math.max(Math.abs(x - cx), Math.abs(z - cz)));
      const roadside = sstep(120, 420, Math.hypot(x, z));
      colA.set([1, 1, 1, clear * edge * roadside * op], i * 4);
      uv.setXY(i, uv.getX(i) * 5 + off, uv.getY(i) * 5 + off * 2);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colA, 4));
    const m = atmo(new THREE.MeshLambertMaterial({ color: 0xffffff, alphaMap: tex.clone(), transparent: true, depthWrite: false, vertexColors: true, side: THREE.DoubleSide }), (sh) => {
      // mist takes the haze's colour, a little brighter where the sun catches it
      sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, aFogCol * 1.05 + aSunCol * 0.08, 0.6);\n#include <opaque_fragment>');
    });
    m.userData.key = 'mist';
    const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 2; mesh.name = 'Mist';
    out.push(mesh);
  }
  return out;
}

// ------------------------------------------------------------------ forests
function* forestsGen(renderer, P, LF, terrainH) {
  const group = new THREE.Group();
  const M = treeMaterials();
  const kinds = [['sugi', 1, 0], ['sugi', 2, 1], ['sugi', 3, 0], ['pine', 4, 0], ['pine', 5, 1], ['maple', 6, 0], ['maple', 7, 1], ['sakura', 8, 0], ['sakura', 9, 1]];
  const V = kinds.map(([k, s, c]) => ({ kind: k, ...makeTree(k, s, c) }));
  const r = rng(2024), N = LF.N, mm = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  yield;
  const near = V.map(() => []);
  const pickKind = (weights) => { let t = r() * weights.reduce((a, b) => a + b, 0); for (let i = 0; i < weights.length; i++) { t -= weights[i]; if (t <= 0) return i; } return 0; };
  const slopeAt = (x, z) => { const a = terrainH(x + 1.5, z), b = terrainH(x - 1.5, z), c = terrainH(x, z + 1.5), d = terrainH(x, z - 1.5); return Math.hypot(a - b, c - d) / 3; };
  // the view from the hero camera towards Fuji stays clear of near trees
  const heroClear = (x, z) => { const a = Math.atan2(z, -x), f = Math.atan2(FUJI.z, -FUJI.x); return !(Math.abs(a - f) < 0.5 && x < 0); };
  // near: modelled trees above the cut and on ledges below the lip
  const add = (vi, x, z, y, s, tilt = 0) => {
    q.setFromAxisAngle(up, r() * Math.PI * 2);
    if (tilt) q.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(r() - 0.5, 0, r() - 0.5).normalize(), tilt));
    mm.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, s * (0.9 + r() * 0.2), s));
    near[vi].push(mm.clone());
  };
  for (let n = 0, tries = 0; n < 120 && tries < 6000; tries++) {
    const s = (r() - 0.5) * 2 * 230, F = frameAt(P, s), e = 7 + Math.pow(r(), 1.3) * 60, u = W + e;
    if (u > Math.max(6, Math.min(70, P[clamp(Math.round(s) + L, 0, P.length - 1)].upMax))) continue;
    const x = F.x + F.mx * u, z = F.z + F.mz * u;
    const I = (LF.H(x, z), LF.info);
    if (I.u < W + 6 || I.crib || e < layby(s) + 2.5) continue;
    const dens = N.fbm(x / 40, z / 40, 3);
    if (dens < -0.15) continue;
    if (Math.hypot(x, z) < 9) continue;
    const y = terrainH(x, z);
    if (slopeAt(x, z) > 1.3) continue;
    const vi = Math.hypot(x, z) < 45 && r() < 0.45 ? pickKind([1, 1, 1, 0, 0, 0.6, 0, 2, 2]) : pickKind([5, 5, 5, 1, 1, 1, 0.4, 0.5, 0.3]);
    add(vi, x, z, y - 0.3, 0.85 + r() * 0.35); n++;
  }
  // pines clinging to the cliff, and tall cedars rising from below the lip
  for (let n = 0, tries = 0; n < 30 && tries < 3000; tries++) {
    const s = (r() - 0.5) * 2 * 260, F = frameAt(P, s), e = 9 + Math.pow(r(), 1.5) * 40, u = -(W + e);
    const x = F.x + F.mx * u, z = F.z + F.mz * u;
    LF.H(x, z); if (LF.info.u > -(W + 2)) continue;
    if (!heroClear(x, z) && Math.hypot(x, z) < 160) continue;
    if (Math.abs(s) < 40 || (s > 0 && s < 112)) continue;
    const y = terrainH(x, z), sl = slopeAt(x, z);
    const pine = sl > 0.9 || r() < 0.5;
    add(pine ? 3 + (r() < 0.5 ? 1 : 0) : Math.floor(r() * 3), x, z, y - 0.4, pine ? 0.6 + r() * 0.3 : 0.95 + r() * 0.3, pine ? 0.25 : 0.05);
    n++;
  }
  // sakura: along the back of the lay-by, and on the valley side where they frame Fuji from the road
  for (const [s, e] of [[-37, 11.4], [23.5, 14.2], [36, 11.2], [45, 8.5]]) {
    const F = frameAt(P, s), u = W + e, x = F.x + F.mx * u, z = F.z + F.mz * u;
    add(7 + (s > 0 ? 1 : 0), x, z, terrainH(x, z) - 0.2, 0.95);
  }
  const bloom = [[17.5, 4.2, 1.02], [27, 6, 0.95], [38, 5, 0.9], [7.5, 15.5, 1.2]];
  for (let tries = 0; bloom.length < 34 && tries < 2500; tries++) {
    const s = 6 + r() * 92, e = 9 + r() * 42;
    const F = frameAt(P, s), x = F.x - F.mx * (W + e), z = F.z - F.mz * (W + e);
    if (Math.hypot(x - PAGODA.x, z - PAGODA.z) < 8.5 || (s < 14 && e < 15)) continue;
    LF.H(x, z); if (LF.info.u > -(W + 7)) continue;
    if (bloom.some(([a, b]) => Math.hypot(a - s, b - e) < 6)) continue;
    bloom.push([s, e, 0.8 + r() * 0.35]);
  }
  bloom.forEach(([s, e, k], i) => { const F = frameAt(P, s), x = F.x - F.mx * (W + e), z = F.z - F.mz * (W + e); add(7 + (i % 2), x, z, terrainH(x, z) - 0.25, k, 0.06); });
  V.forEach((v, i) => {
    const list = near[i]; if (!list.length) return;
    const w = new THREE.InstancedMesh(v.wood, M.wood, list.length), l = new THREE.InstancedMesh(v.leaf, M.leaf, list.length);
    list.forEach((m, k) => { w.setMatrixAt(k, m); l.setMatrixAt(k, m); });
    w.computeBoundingSphere(); l.computeBoundingSphere();
    group.add(w, l);
  });
  yield;
  // far: impostors on every gentle slope out to about a kilometre
  const imp = bakeImpostors(renderer, V);
  yield;
  const quads = V.map((v, i) => impostorQuad(imp.cells[i]));
  const geos = [];
  const tmp = new THREE.Matrix4();
  let placed = 0;
  for (let tries = 0; tries < 90000 && placed < 9000; tries++) {
    // denser near, sparser far
    const rad = 60 + Math.pow(r(), 1.2) * 1050, a = r() * Math.PI * 2;
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    const h0 = terrainH(x, z), I = LF.info;
    if (Math.abs(I.u) < W + 8 && I.d < 30) continue;
    if (I.u > 0 && I.u < 75 && Math.abs(I.s) < 240) continue;   // near models cover this
    if (I.u < 0 && I.u > -62 && I.s > -8 && I.s < 108) continue;   // the blossom terrace
    if (rad < 430 && I.u < 0 && Math.abs(a - FUJI_A) < 0.42) continue;   // Fuji's view stays open
    if (I.crib) continue;
    if (h0 > 260) continue;
    const dens = N.fbm(x / 180, z / 180, 3) + N.fbm(x / 35, z / 35, 2) * 0.5;
    if (dens < -0.25 + rad / 3000) continue;
    if (slopeAt(x, z) > 1.15) continue;
    const vi = pickKind([5, 5, 5, 2, 2, 1.2, 0.5, 0.3, 0.2]);
    const s = 0.8 + r() * 0.45;
    q.setFromAxisAngle(up, r() * Math.PI);
    tmp.compose(new THREE.Vector3(x, h0 - 0.6, z), q, new THREE.Vector3(s, s * (0.9 + r() * 0.25), s));
    const qg = quads[vi].clone().applyMatrix4(tmp), gx = (terrainH(x - 4, z) - terrainH(x + 4, z)) / 8, gz = (terrainH(x, z - 4) - terrainH(x, z + 4)) / 8, gl = 1 / Math.hypot(gx, 1, gz), qn = qg.attributes.normal;
    for (let i = 0; i < qn.count; i++) qn.setXYZ(i, gx * gl, gl, gz * gl);
    geos.push(qg);
    placed++;
  }
  const big = mergeGeometries(geos);
  const im = atmo(new THREE.MeshStandardMaterial({ color: 0x8a8a8a, map: imp.texture, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 1, metalness: 0, envMapIntensity: 0.2 }), (sh) => {
    // both faces of a board take the slope's light, and boards seen against the sun fall into shade
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);')
      .replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= mix(1., .42, smoothstep(.1, .95, dot(normalize(vAtmoWP - cameraPosition), aSunDir)));');
  });
  im.alphaToCoverage = true; im.userData.key = 'impostor';
  const farMesh = new THREE.Mesh(big, im); farMesh.name = 'Forest';
  group.add(farMesh);
  return { group, rt: imp.rt };
}

// ------------------------------------------------------------------ the scene
export function* buildFujiGen(renderer, sky) {
  const t0 = performance.now();
  const g = new THREE.Group();
  g.add(sky);
  const tm0 = {}; let tl = performance.now(); const lap = (k) => { const n = performance.now(); tm0[k] = Math.round(n - tl); tl = n; };
  const P = roadLine();
  const LF = landform(P); lap('land'); yield;
  const T = yield* texturesGen(); lap('tex'); yield;
  // the corridor mesh covers these; the coarse terrain hides below it
  const corridorInside = (I, step) => {
    if (Math.abs(I.s) > LC - step) return false;
    const F = P[clamp(Math.round(I.s) + L, 0, P.length - 1)];
    const up = Math.min(70, Math.max(F.upMax, 6)), dn = Math.min(185, Math.max(F.dnMax, 6));
    return I.u < up - step && I.u > -dn + step;
  };
  const X = { night: { value: 0 }, time: { value: 0 } };
  const tm = terrainMaterial(T, X);
  const polar = polarTerrain(LF, corridorInside);
  const far = new THREE.Mesh(polar.geo, tm); far.name = 'Ground';
  const cor = new THREE.Mesh(corridorTerrain(P, LF), tm); cor.name = 'Ground';
  g.add(far, cor); lap('terrain'); yield;
  const road = new THREE.Mesh(roadRibbon(P), roadMaterial(T, X)); road.name = 'Ground';
  g.add(road);
  // height of what is drawn: the corridor's own function where it is, the polar mesh elsewhere
  const terrainH = (x, z) => LF.H(x, z);

  const M = {
    paint: atmo(new THREE.MeshStandardMaterial({ color: 0xe9e9e4, roughness: 0.42, metalness: 0.25, side: THREE.DoubleSide })),
    steel: atmo(new THREE.MeshStandardMaterial({ color: 0x9a9da2, roughness: 0.45, metalness: 0.85 })),
    orange: atmo(new THREE.MeshStandardMaterial({ color: 0xe0661c, roughness: 0.5, metalness: 0.2 })),
    concrete: atmo(new THREE.MeshStandardMaterial({ color: 0x8f8c86, roughness: 0.9, metalness: 0 })),
    cable: atmo(new THREE.MeshStandardMaterial({ color: 0x1b1b1d, roughness: 0.6, metalness: 0.2 })),
    reflector: new THREE.MeshStandardMaterial({ color: 0xff7a1a, emissive: 0x6a2a00, roughness: 0.3 }),
  };
  const railMeshes = guardRail(P, LF, M.paint), propsG = props(P, LF, M);
  g.add(...railMeshes);
  g.add(propsG);
  lap('props'); yield;
  const meet = buildMeet((x, z) => LF.H(x, z), X, PAGODA, (s) => frameAt(P, s)); g.add(meet.group, planting(P, LF)); lap('meet'); yield;
  g.add(fujiMesh()); lap('fuji'); yield;
  const F = yield* forestsGen(renderer, P, LF, terrainH);
  g.add(F.group); lap('trees'); yield;
  const mists = mistLayers(LF); g.add(...mists);
  const life = buildLife({ X, H: (x, z) => LF.H(x, z), frame: (s) => frameAt(P, s), halo: meet.glows, solids: meet.solids, mist: mists.map((m, i) => ({ map: m.material.alphaMap, v: 0.0011 + i * 0.0006 })) });
  g.add(life.group); lap('mist');

  const hemi = new THREE.HemisphereLight(0xcfe0ff, 0x5b5a48, 1.3); g.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe0bb, 2.6); sun.position.set(-50, 45, 70); g.add(sun);
  const fill = new THREE.DirectionalLight(0x9fb4ff, 0.5); fill.position.set(30, 20, -40); g.add(fill);
  const moon = new THREE.DirectionalLight(0x9fb6ff, 0); g.add(moon);
  // shadows: the sun's box covers the stretch of road round the car; the far land is left to the haze
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 40, far: 180 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.camera.layers.enable(1); sun.shadow.camera.layers.enable(2);   // the car lives on layers 1-2 (photo mask)
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  const casters = new Set([cor]);
  for (const o of railMeshes) casters.add(o);
  propsG.traverse((o) => { if (o.isMesh) casters.add(o); });
  F.group.traverse((o) => { if (o.isInstancedMesh) casters.add(o); });
  for (const o of [cor, road, ...railMeshes]) o.receiveShadow = true;
  propsG.traverse((o) => { if (o.isMesh) o.receiveShadow = true; });
  F.group.traverse((o) => { if (o.isInstancedMesh) o.receiveShadow = true; });
  for (const o of casters) o.castShadow = true;
  // the sky's reflected light isn't shadowed, so keep it a fill on the land, not the main light
  const seen = new Set();
  g.traverse((o) => { const m = o.isMesh && o.material; if (m && m.isMeshStandardMaterial && !seen.has(m)) { seen.add(m); m.envMapIntensity = m.userData.env ?? 0.45; } });
  g.userData.buildMs = Math.round(performance.now() - t0);
  g.userData.land = { P, LF }; g.userData.laps = tm0;
  return { group: g, rig: { hemi, sun, fill, moon }, P, LF, X, life, solids: meet.solids, ground: (x, z) => LF.H(x, z) };
}

/** Run a step generator to the end, at once. */
export function drain(it) { let r; do r = it.next(); while (!r.done); return r.value; }
