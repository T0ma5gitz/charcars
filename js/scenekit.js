// Scene toolkit: noise, procedural textures, the atmosphere (aerial perspective) shader patch, and
// a procedural tree builder with impostors. Everything is generated on the device: no downloads.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ------------------------------------------------------------------ random + noise
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** 2D gradient noise in about [-1, 1]; n(x, y) plain, t(x, y, period) tiles every `period` units. */
export function noise(seed = 1) {
  const r = rng(seed), P = new Uint8Array(512), GX = new Float32Array(256), GY = new Float32Array(256);
  const p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) P[i] = p[i & 255];
  for (let i = 0; i < 256; i++) { const a = r() * Math.PI * 2; GX[i] = Math.cos(a); GY[i] = Math.sin(a); }
  const f = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  function g(ix, iy, period, x, y) {
    const X = (period ? ((ix % period) + period) % period : ix) & 255, Y = (period ? ((iy % period) + period) % period : iy) & 255;
    const h = P[P[X] + Y];
    return GX[h] * x + GY[h] * y;
  }
  function t(x, y, period = 0) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const a = g(xi, yi, period, xf, yf), b = g(xi + 1, yi, period, xf - 1, yf), c = g(xi, yi + 1, period, xf, yf - 1), d = g(xi + 1, yi + 1, period, xf - 1, yf - 1);
    const u = f(xf), v = f(yf);
    return 1.41 * (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v);
  }
  const n = (x, y) => t(x, y, 0);
  // fractal sums; the tiling ones double the period with the frequency
  const fbm = (x, y, oct = 5, lac = 2, gain = 0.5) => { let s = 0, a = 0.5, fr = 1; for (let i = 0; i < oct; i++) { s += a * n(x * fr, y * fr); fr *= lac; a *= gain; } return s; };
  const tfbm = (x, y, period, oct = 5, gain = 0.5) => { let s = 0, a = 0.5, fr = 1; for (let i = 0; i < oct; i++) { s += a * t(x * fr, y * fr, period * fr); fr *= 2; a *= gain; } return s; };
  const ridged = (x, y, oct = 5) => { let s = 0, a = 0.5, fr = 1; for (let i = 0; i < oct; i++) { s += a * (1 - Math.abs(n(x * fr, y * fr))); fr *= 2; a *= 0.5; } return s; };
  return { n, t, fbm, tfbm, ridged };
}

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const mix = (a, b, t) => a + (b - a) * t;

// ------------------------------------------------------------------ textures
/** Pixel texture: fn(x, y, u, v, out) fills out[0..3] (0..255). */
export function pixTex(w, h, fn, { srgb = true, repeat = 1, aniso = 8 } = {}) {
  const data = new Uint8Array(w * h * 4), o = [0, 0, 0, 255];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    o[3] = 255; fn(x, y, x / w, y / h, o);
    const i = (y * w + x) * 4; data[i] = o[0]; data[i + 1] = o[1]; data[i + 2] = o[2]; data[i + 3] = o[3];
  }
  return dataTex(data, w, h, { srgb, repeat, aniso });
}
export function dataTex(data, w, h, { srgb = true, repeat = 1, aniso = 8 } = {}) {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.anisotropy = aniso; t.needsUpdate = true;
  return t;
}
/** Canvas-drawn texture (for shapes: leaves, signs, blocks). */
export function canvasTex(w, h, draw, { srgb = true, repeat = 1, aniso = 8 } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = aniso;
  return t;
}
/** Tangent-space normal map from a height field (Float32Array w*h, wraps). */
export function normalTex(H, w, h, strength = 2, opts = {}) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const l = H[y * w + ((x - 1 + w) % w)], r = H[y * w + ((x + 1) % w)];
    const u = H[((y - 1 + h) % h) * w + x], d = H[((y + 1) % h) * w + x];
    let nx = (l - r) * strength, ny = (u - d) * strength, nz = 1;   // rows run up the texture (v)
    const k = 1 / Math.hypot(nx, ny, nz); nx *= k; ny *= k; nz *= k;
    const i = (y * w + x) * 4;
    data[i] = (nx * 0.5 + 0.5) * 255; data[i + 1] = (ny * 0.5 + 0.5) * 255; data[i + 2] = (nz * 0.5 + 0.5) * 255; data[i + 3] = 255;
  }
  return dataTex(data, w, h, { srgb: false, ...opts });
}
/** Albedo + height drawn together: fn(x, y, u, v) -> [r, g, b, height]. Returns { map, normal }. */
export function surface(w, h, fn, { strength = 2, repeat = 1 } = {}) {
  const data = new Uint8Array(w * h * 4), H = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = fn(x, y, x / w, y / h), i = y * w + x;
    data[i * 4] = clamp(c[0], 0, 255); data[i * 4 + 1] = clamp(c[1], 0, 255); data[i * 4 + 2] = clamp(c[2], 0, 255); data[i * 4 + 3] = 255;
    H[i] = c[3];
  }
  return { map: dataTex(data, w, h, { repeat }), normal: normalTex(H, w, h, strength, { repeat }) };
}

/** Canvas-drawn albedo and height (grey) -> { map, normal }. */
export function canvasSurface(w, h, drawAlbedo, drawHeight, { strength = 3, repeat = 1 } = {}) {
  const map = canvasTex(w, h, drawAlbedo, { repeat });
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  drawHeight(g, w, h);
  const px = g.getImageData(0, 0, w, h).data, H = new Float32Array(w * h);
  // canvas rows run down; flip so row 0 is v = 0, as in the albedo canvas texture (flipY)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) H[(h - 1 - y) * w + x] = px[(y * w + x) * 4] / 255;
  return { map, normal: normalTex(H, w, h, strength, { repeat }) };
}

// ------------------------------------------------------------------ atmosphere
// Aerial perspective for scenery: fog thickens with distance and thins with height (so valleys hold
// haze and peaks stay clear), coloured by the sky's horizon and warmed towards the sun.
export const ATMO = {
  aFogCol: { value: new THREE.Color(0xd0d6e0) }, aSunCol: { value: new THREE.Color(0xffc890) },
  aSunDir: { value: new THREE.Vector3(0, 0.3, 1).normalize() },
  aDensity: { value: 0.00016 }, aFall: { value: 0.0018 }, aBase: { value: 0 }, aGlow: { value: 0.6 },
};
const ATMO_VERT = '#include <project_vertex>\n  #ifdef USE_INSTANCING\n    vAtmoWP = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\n  #else\n    vAtmoWP = (modelMatrix * vec4(transformed, 1.0)).xyz;\n  #endif';
export const ATMO_FN = `
  uniform vec3 aFogCol, aSunCol, aSunDir; uniform float aDensity, aFall, aBase, aGlow;
  vec3 atmoApply(vec3 col, vec3 wp) {
    vec3 V = wp - cameraPosition; float d0 = length(V); vec3 dir = V / max(d0, 1e-4);
    // aerial perspective grows faster than distance beyond the middle ground: the land reads as
    // much bigger than it is
    float d = d0 * (1. + max(d0 - 500., 0.) / 900.);
    float h0 = cameraPosition.y - aBase, dy = V.y * aFall;
    float od = aDensity * exp(-aFall * h0) * d * (abs(dy) > 1e-4 ? (1.0 - exp(-dy)) / dy : 1.0);
    float f = 1.0 - exp(-max(od, 0.0));
    float s = max(dot(dir, aSunDir), 0.0);
    vec3 fc = aFogCol + aSunCol * (pow(s, 8.0) * 0.55 + pow(s, 64.0) * 0.6) * aGlow;
    return mix(col, fc, f);
  }`;
/** Patch a material so the atmosphere replaces three's fog (call once per material). */
export function atmo(m, extra) {
  m.fog = false;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    Object.assign(sh.uniforms, ATMO);
    sh.vertexShader = 'varying vec3 vAtmoWP;\n' + sh.vertexShader.replace('#include <project_vertex>', ATMO_VERT);
    // applied before tone mapping, like the sky, so distant scenery melts into the horizon exactly
    sh.fragmentShader = 'varying vec3 vAtmoWP;\n' + ATMO_FN + '\n' + sh.fragmentShader
      .replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb = atmoApply(gl_FragColor.rgb, vAtmoWP);\n#include <tonemapping_fragment>')
      .replace('#include <fog_fragment>', '');
    if (extra) extra(sh, r);
    if (prev && prev !== m.onBeforeCompile) prev(sh, r);
  };
  const key = m.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : () => '';
  m.customProgramCacheKey = () => 'atmo|' + (extra ? extra.toString().length + ':' + (m.userData.key || '') : '') + key();
  return m;
}

// ------------------------------------------------------------------ geometry helpers
/** A tube along points [[x,y,z,r], ...] with `sides`; uv u around (0..1 scaled by uRep), v along (metres * vRep). */
export function tube(pts, sides = 6, { uRep = 1, vRep = 0.5, cap = false } = {}) {
  const pos = [], nor = [], uv = [], idx = [];
  const P = pts.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  let len = 0, prevN = null;
  for (let i = 0; i < P.length; i++) {
    const t = new THREE.Vector3().subVectors(P[Math.min(i + 1, P.length - 1)], P[Math.max(i - 1, 0)]).normalize();
    let n = prevN ? prevN.clone().sub(t.clone().multiplyScalar(prevN.dot(t))).normalize() : new THREE.Vector3(0, 1, 0).cross(t);
    if (n.lengthSq() < 1e-6) n = new THREE.Vector3(1, 0, 0).cross(t);
    n.normalize(); prevN = n;
    const b = new THREE.Vector3().crossVectors(t, n);
    if (i) len += P[i].distanceTo(P[i - 1]);
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
      const d = n.clone().multiplyScalar(c).add(b.clone().multiplyScalar(sn));
      const r = pts[i][3];
      pos.push(P[i].x + d.x * r, P[i].y + d.y * r, P[i].z + d.z * r); nor.push(d.x, d.y, d.z);
      uv.push((s / sides) * uRep, len * vRep);
    }
  }
  const S = sides + 1;
  for (let i = 0; i < P.length - 1; i++) for (let s = 0; s < sides; s++) {
    const a = i * S + s, b2 = a + S;
    idx.push(a, b2, a + 1, a + 1, b2, b2 + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
export function merge(list) {
  const ok = list.filter(Boolean).map((g) => (g.index ? g : g));
  // every geometry needs the same attributes
  for (const g of ok) { if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); }
  return mergeGeometries(ok.map((g) => (g.index ? g.toNonIndexed() : g)), false);
}

// ------------------------------------------------------------------ trees
// Leaf and bark atlases are drawn once. Leaf atlas: 4 cells across (cedar spray, pine tuft, maple,
// blossom), 4 rows (colourways; rows 2-3 are English summer greens, for the oak). Bark atlas: 4 columns.
let ATLAS = null;
function leafAtlas() {
  const W = 1024, H = 1024, cw = W / 4, ch = H / 4;
  return canvasTex(W, H, (g) => {
    g.clearRect(0, 0, W, H);
    const r = rng(77);
    for (let row = 0; row < 4; row++) for (let col = 0; col < 4; col++) {
      g.save(); g.translate(col * cw, row * ch);
      g.beginPath(); g.rect(0, 0, cw, ch); g.clip();
      const pal = [
        [['#2f4a2a', '#3d5c30', '#4c6b35', '#25391f'], ['#33502c', '#456636', '#58773d', '#2a4122']],   // sugi
        [['#304d2c', '#3f6233', '#527a3c', '#253a20'], ['#3a5a30', '#4f723a', '#668a45', '#2c4424']],   // pine
        [['#b8321c', '#d4471f', '#e0662a', '#8f2416'], ['#d2701f', '#e59a2c', '#f0b83a', '#a24f17'],
          ['#3c5a26', '#4b6b2c', '#5d7d35', '#2d461d'], ['#4f6226', '#62732c', '#76853a', '#3b4c1f']],   // maple; oak (green)
        [['#f6c6d3', '#f9d8e1', '#eeb0c3', '#e598b0'], ['#f9e1e8', '#fcebf0', '#f3c3d2', '#eaa9be']],   // sakura
      ][col][row] || [
        [['#2f4a2a', '#3d5c30', '#4c6b35', '#25391f']], [['#304d2c', '#3f6233', '#527a3c', '#253a20']], null, [['#f6c6d3', '#f9d8e1', '#eeb0c3', '#e598b0']],
      ][col][0];
      if (col === 0) {   // cedar: drooping sprays of scale-like needles
        for (let k = 0; k < 9; k++) {
          const x0 = cw * (0.1 + 0.8 * r()), y0 = ch * (0.05 + 0.3 * r());
          const len = ch * (0.55 + 0.35 * r()), bend = (r() - 0.5) * 0.6;
          g.strokeStyle = pal[3]; g.lineWidth = 2.5;
          g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(x0 + bend * len, y0 + len * 0.5, x0 + bend * len * 1.4, y0 + len); g.stroke();
          for (let s = 0; s < 34; s++) {
            const t = s / 34, x = x0 + bend * len * 1.4 * t * t, y = y0 + len * t;
            const sz = (1 - t * 0.6) * cw * 0.09;
            for (const side of [-1, 1]) {
              g.fillStyle = pal[Math.floor(r() * 3)];
              g.beginPath(); g.ellipse(x + side * sz * 0.6, y + sz * 0.3, sz * 0.75, sz * 0.32, side * 0.7 + bend, 0, Math.PI * 2); g.fill();
            }
          }
        }
      } else if (col === 1) {   // pine: tufts of long needles
        for (let k = 0; k < 16; k++) {
          const x0 = cw * (0.15 + 0.7 * r()), y0 = ch * (0.25 + 0.55 * r());
          for (let s = 0; s < 46; s++) {
            const a = -Math.PI / 2 + (r() - 0.5) * 2.6, L = cw * (0.12 + 0.1 * r());
            g.strokeStyle = pal[Math.floor(r() * 4)]; g.lineWidth = 1.6;
            g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + Math.cos(a) * L, y0 + Math.sin(a) * L); g.stroke();
          }
        }
      } else if (col === 2) {   // maple: five-pointed leaves
        for (let k = 0; k < 70; k++) {
          const x = cw * (0.08 + 0.84 * r()), y = ch * (0.08 + 0.84 * r());
          const d = Math.hypot((x / cw - 0.5) * 1.3, y / ch - 0.5);
          if (d > 0.48) continue;
          const s = cw * (0.045 + 0.03 * r()), rot = r() * Math.PI * 2;
          g.fillStyle = pal[Math.floor(r() * 4)];
          g.save(); g.translate(x, y); g.rotate(rot); g.beginPath();
          for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2, rr = i % 2 ? s * 0.42 : s; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
          g.closePath(); g.fill(); g.restore();
        }
      } else {   // sakura: clusters of five-petal blossoms with a few twigs
        g.strokeStyle = '#3b2a26'; g.lineWidth = 3;
        for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(cw * r(), ch * r()); g.lineTo(cw * r(), ch * r()); g.stroke(); }
        for (let k = 0; k < 120; k++) {
          const x = cw * (0.06 + 0.88 * r()), y = ch * (0.06 + 0.88 * r());
          if (Math.hypot((x / cw - 0.5) * 1.2, y / ch - 0.5) > 0.47) continue;
          const s = cw * (0.018 + 0.012 * r());
          g.fillStyle = pal[Math.floor(r() * 4)];
          for (let p = 0; p < 5; p++) { const a = (p / 5) * Math.PI * 2 + r(); g.beginPath(); g.ellipse(x + Math.cos(a) * s, y + Math.sin(a) * s, s * 0.9, s * 0.6, a, 0, Math.PI * 2); g.fill(); }
          g.fillStyle = '#c8576f'; g.beginPath(); g.arc(x, y, s * 0.35, 0, Math.PI * 2); g.fill();
        }
      }
      g.restore();
    }
  }, { aniso: 4 });
}
function barkAtlas() {
  const N = noise(31), W = 512, H = 512, cw = W / 4;
  return surface(W, H, (x, y, u, v) => {
    const col = Math.floor(u * 4), lu = (x % cw) / cw;
    if (col === 0) {   // cedar: long fibrous strips, red-brown
      const s = N.t(lu * 14, v * 3, 0) * 0.5 + N.t(lu * 40, v * 6, 0) * 0.3;
      const k = 0.5 + s * 0.6;
      return [110 * k + 30, 62 * k + 18, 44 * k + 12, s];
    } if (col === 1) {   // pine: plates, grey-brown below, orange above
      const s = Math.abs(N.t(lu * 8, v * 14, 0)) + N.t(lu * 30, v * 40, 0) * 0.2;
      const k = 0.55 + s * 0.5;
      return [120 * k + 25, 78 * k + 14, 56 * k + 10, -s];
    } if (col === 2) {   // maple: smooth grey with fine streaks
      const s = N.t(lu * 6, v * 30, 0) * 0.3 + N.t(lu * 60, v * 4, 0) * 0.1;
      const k = 0.6 + s * 0.4;
      return [96 * k + 20, 92 * k + 20, 84 * k + 20, s * 0.4];
    }
    // sakura: dark, glossy, horizontal lenticels
    const len = Math.max(0, N.t(lu * 3, v * 80, 0) - 0.35) * 3;
    const k = 0.45 + N.t(lu * 10, v * 10, 0) * 0.15 + len * 0.3;
    return [78 * k + 18, 56 * k + 14, 52 * k + 14, len * 0.6];
  }, { strength: 3 });
}
export function treeAtlases() {
  if (!ATLAS) { const b = barkAtlas(); ATLAS = { leaf: leafAtlas(), bark: b.map, barkN: b.normal }; }
  return ATLAS;
}

const SPECIES = {
  // h: height, crown: where foliage starts (share of height), spread: crown radius (share of h),
  // cell: leaf atlas column, bark: bark column, card: leaf card size (m)
  sugi: { h: [17, 24], crown: 0.32, spread: 0.16, cell: 0, bark: 0, card: [2.2, 3.0], cards: 120, shape: 'cone' },
  pine: { h: [12, 17], crown: 0.55, spread: 0.32, cell: 1, bark: 1, card: [2.0, 2.6], cards: 70, shape: 'pads' },
  maple: { h: [7, 10], crown: 0.3, spread: 0.55, cell: 2, bark: 2, card: [1.6, 2.2], cards: 110, shape: 'dome' },
  sakura: { h: [6, 8], crown: 0.32, spread: 0.65, cell: 3, bark: 3, card: [1.5, 2.0], cards: 110, shape: 'dome' },
  // English oak: a broad, dense crown (colourways 2 and 3)
  oak: { h: [13, 19], crown: 0.26, spread: 0.5, cell: 2, bark: 2, card: [2.3, 3.1], cards: 230, shape: 'dome' },
};

/** A tree: { wood, leaf } geometries (metres, base at the origin), uv into the atlases. */
export function makeTree(kind, seed = 1, colourway = 0) {
  const S = SPECIES[kind], r = rng(seed * 7919 + 13);
  const H = mix(S.h[0], S.h[1], r()), R = H * S.spread;
  const wood = [], cards = [];
  const barkU = (g) => { const a = g.attributes.uv; for (let i = 0; i < a.count; i++) a.setX(i, (S.bark + Math.min(a.getX(i), 1) * 0.96 + 0.02) / 4); return g; };
  // trunk: a gently wandering, tapering line
  const lean = (r() - 0.5) * (kind === 'pine' ? 0.25 : 0.06), dir = r() * Math.PI * 2;
  const trunk = [];
  const tH = S.shape === 'dome' ? H * (0.42 + 0.1 * r()) : H;
  const r0 = H * (kind === 'sugi' ? 0.022 : kind === 'pine' ? 0.024 : 0.03);
  for (let i = 0; i <= 10; i++) {
    const t = i / 10, y = tH * t;
    const off = lean * y * t + (kind === 'pine' ? Math.sin(t * 5 + seed) * 0.25 : 0);
    trunk.push([Math.cos(dir) * off, y, Math.sin(dir) * off, r0 * (1 - t * 0.82) * (i === 0 ? 1.35 : 1)]);
  }
  wood.push(barkU(tube(trunk, 7, { vRep: 0.25 })));
  const at = (t) => { const f = t * 10, i = Math.min(9, Math.floor(f)), k = f - i; const a = trunk[i], b = trunk[i + 1]; return [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k), mix(a[3], b[3], k)]; };
  const card = (c, n, size) => {   // a leaf card centred at c, facing roughly n, with an outward normal
    const up = Math.abs(n.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const a = new THREE.Vector3().crossVectors(up, n).normalize(), b = new THREE.Vector3().crossVectors(n, a).normalize();
    const rot = (r() - 0.5) * 1.2, ca = Math.cos(rot), sa = Math.sin(rot);
    const ax = a.clone().multiplyScalar(ca).add(b.clone().multiplyScalar(sa)).multiplyScalar(size * 0.5);
    const bx = b.clone().multiplyScalar(ca).sub(a.clone().multiplyScalar(sa)).multiplyScalar(size * 0.5 * (kind === 'sugi' ? 1.3 : 1));
    const cell = S.cell, row = colourway;
    const u0 = cell / 4 + 0.004, u1 = (cell + 1) / 4 - 0.004, v0 = row / 4 + 0.003, v1 = (row + 1) / 4 - 0.003;
    cards.push({ c, ax, bx, u: [u0, u1], v: [1 - v1, 1 - v0] });
  };
  if (S.shape === 'cone') {
    // whorls of short drooping branches, each dressed with sprays; a spire on top
    const whorls = 18;
    for (let w = 0; w < whorls; w++) {
      const t = S.crown + (1 - S.crown) * (w / whorls) * 0.97, [x, y, z] = at(t);
      const rad = R * Math.pow(1 - (t - S.crown) / (1 - S.crown), 0.9) * (0.75 + 0.5 * r()) + 0.4;
      const nb = 4 + Math.floor(r() * 3);
      for (let b = 0; b < nb; b++) {
        const a = (b / nb) * Math.PI * 2 + r() * 0.8 + w;
        const ex = x + Math.cos(a) * rad, ez = z + Math.sin(a) * rad, ey = y - rad * 0.35;
        wood.push(barkU(tube([[x, y, z, r0 * 0.18], [ex, ey, ez, 0.02]], 4, { vRep: 0.5 })));
        const per = Math.max(1, Math.round(S.cards / whorls / nb + r() * 0.6));
        for (let k = 0; k < per; k++) {
          const f = 0.45 + 0.55 * r();
          const c = new THREE.Vector3(mix(x, ex, f), mix(y, ey, f) - 0.3, mix(z, ez, f));
          const n = new THREE.Vector3(Math.cos(a), 0.35 + r() * 0.3, Math.sin(a)).normalize();
          card(c, n, mix(S.card[0], S.card[1], r()) * (0.75 + 0.35 * (1 - t)));
        }
      }
    }
    const [x, y, z] = at(0.99);
    for (let k = 0; k < 4; k++) card(new THREE.Vector3(x, y - 0.6, z), new THREE.Vector3(Math.cos(k * 1.6), 0.3, Math.sin(k * 1.6)).normalize(), S.card[0] * 0.8);
  } else if (S.shape === 'pads') {
    // red pine: bare lower trunk, a few long limbs ending in flat cloud-like pads
    const limbs = 7 + Math.floor(r() * 3);
    for (let l = 0; l < limbs; l++) {
      const t = S.crown + (1 - S.crown) * (l / limbs) * 0.92, [x, y, z] = at(t);
      const a = r() * Math.PI * 2, len = R * (0.6 + 0.5 * r()) * (1.15 - 0.5 * (t - S.crown) / (1 - S.crown));
      const ex = x + Math.cos(a) * len, ez = z + Math.sin(a) * len, ey = y + len * (0.15 + 0.2 * r());
      wood.push(barkU(tube([[x, y, z, r0 * 0.35], [mix(x, ex, 0.5), mix(y, ey, 0.4) + 0.3, mix(z, ez, 0.5), r0 * 0.2], [ex, ey, ez, 0.04]], 5, { vRep: 0.5 })));
      const pr = len * 0.45 + 1.2;
      for (let k = 0; k < S.cards / limbs; k++) {
        const q = r() * Math.PI * 2, d = Math.sqrt(r()) * pr;
        const c = new THREE.Vector3(ex + Math.cos(q) * d, ey + (r() - 0.3) * 0.7, ez + Math.sin(q) * d);
        const n = new THREE.Vector3(Math.cos(q) * 0.5, 1, Math.sin(q) * 0.5).normalize();
        card(c, n, mix(S.card[0], S.card[1], r()));
      }
    }
    const [x, y, z] = at(1);
    for (let k = 0; k < 8; k++) card(new THREE.Vector3(x + (r() - 0.5) * 2, y + r() * 0.5, z + (r() - 0.5) * 2), new THREE.Vector3((r() - 0.5), 1, (r() - 0.5)).normalize(), S.card[1]);
  } else {
    // broadleaf: the trunk forks into leaders that fork again; leaves fill a dome over the tips
    const [x0, y0, z0] = at(1), tips = [];
    const leaders = 3 + Math.floor(r() * 2);
    for (let l = 0; l < leaders; l++) {
      const a = (l / leaders) * Math.PI * 2 + r() * 0.7, sp = R * (0.55 + 0.3 * r());
      const mx = x0 + Math.cos(a) * sp * 0.5, my = y0 + (H - y0) * 0.45, mz = z0 + Math.sin(a) * sp * 0.5;
      wood.push(barkU(tube([[x0, y0, z0, r0 * 0.6], [mx, my, mz, r0 * 0.35]], 6, { vRep: 0.4 })));
      for (let b = 0; b < 3; b++) {
        const a2 = a + (b - 1) * 0.7 + (r() - 0.5) * 0.4, sp2 = sp * (0.55 + 0.4 * r());
        const ex = mx + Math.cos(a2) * sp2, ez = mz + Math.sin(a2) * sp2, ey = my + (H - my) * (0.35 + 0.4 * r()) - (kind === 'sakura' ? sp2 * 0.25 : 0);
        wood.push(barkU(tube([[mx, my, mz, r0 * 0.25], [ex, ey, ez, 0.03]], 5, { vRep: 0.5 })));
        tips.push(new THREE.Vector3(ex, ey, ez));
      }
    }
    const cy = (y0 + H) / 2 + H * 0.06, cr = R, chh = (H - y0) * 0.62;
    for (let k = 0; k < S.cards; k++) {
      // points in a flattened dome, pulled towards the branch tips
      const q = r() * Math.PI * 2, e = Math.acos(1 - r() * 1.3), d = 0.55 + 0.45 * Math.cbrt(r());
      let c = new THREE.Vector3(x0 + Math.cos(q) * Math.sin(e) * cr * d, cy + Math.cos(e) * chh * d, z0 + Math.sin(q) * Math.sin(e) * cr * d);
      const tip = tips[Math.floor(r() * tips.length)];
      c.lerp(tip, 0.25);
      const n = new THREE.Vector3(c.x - x0, (c.y - cy) * 1.4 + 0.3, c.z - z0).normalize();
      card(c, n, mix(S.card[0], S.card[1], r()));
    }
  }
  // cards -> geometry; normals bend outward from the crown's centre so the crown shades as a volume
  const cx = trunk[10][0], cz = trunk[10][2], cyy = H * (S.crown + 1) / 2;
  const pos = new Float32Array(cards.length * 12), nor = new Float32Array(cards.length * 12), uv = new Float32Array(cards.length * 8), idx = [];
  cards.forEach((k, i) => {
    const corners = [k.c.clone().sub(k.ax).sub(k.bx), k.c.clone().add(k.ax).sub(k.bx), k.c.clone().add(k.ax).add(k.bx), k.c.clone().sub(k.ax).add(k.bx)];
    const fn = new THREE.Vector3().crossVectors(k.ax, k.bx).normalize();
    corners.forEach((p, j) => {
      pos.set([p.x, p.y, p.z], i * 12 + j * 3);
      const out = new THREE.Vector3(p.x - cx, (p.y - cyy) * 0.8, p.z - cz).normalize();
      const n = out.multiplyScalar(0.75).add(fn.clone().multiplyScalar(fn.dot(out) < 0 ? -0.25 : 0.25)).normalize();
      nor.set([n.x, n.y, n.z], i * 12 + j * 3);
    });
    uv.set([k.u[0], k.v[0], k.u[1], k.v[0], k.u[1], k.v[1], k.u[0], k.v[1]], i * 8);
    const b = i * 4; idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  });
  const leaf = new THREE.BufferGeometry();
  leaf.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  leaf.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  leaf.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  leaf.setIndex(idx);
  return { wood: merge(wood), leaf, height: H, radius: R + 1 };
}

/** Materials shared by every tree (atmosphere-patched). */
let TREE_MATS = null;
export function treeMaterials() {
  if (TREE_MATS) return TREE_MATS;
  const A = treeAtlases();
  const leaf = atmo(new THREE.MeshStandardMaterial({ map: A.leaf, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.85, metalness: 0, envMapIntensity: 0.35 }));
  leaf.alphaToCoverage = true;
  // a little light through the leaves when the sun is behind them
  leaf.userData.key = 'leaf';
  const wood = atmo(new THREE.MeshStandardMaterial({ map: A.bark, normalMap: A.barkN, roughness: 0.92, metalness: 0, envMapIntensity: 0.3 }));
  TREE_MATS = { leaf, wood };
  return TREE_MATS;
}

/**
 * Render tree variants side-on into an atlas for distant billboards.
 * variants: [{ wood, leaf, height, radius }]; returns { texture, cells: [[u0, v0, u1, v1, aspect]] }.
 */
export function bakeImpostors(renderer, variants, cellW = 256, cellH = 512) {
  const cols = variants.length, W = cellW * cols, H = cellH;
  const rt = new THREE.WebGLRenderTarget(W, H, { samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  const M = treeMaterials();
  const sc = new THREE.Scene();
  // albedo with a little self-shading (crowns darker inside and below); the scene lights them
  const shade = (m) => { m.onBeforeCompile = (sh) => { sh.vertexShader = 'varying float vSh;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vSh = 0.55 + 0.45 * clamp(normal.y * 0.5 + 0.5, 0., 1.);'); sh.fragmentShader = 'varying float vSh;\n' + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= vSh;'); }; return m; };
  const leafM = shade(new THREE.MeshBasicMaterial({ map: M.leaf.map, alphaTest: 0.42, side: THREE.DoubleSide }));
  const woodM = shade(new THREE.MeshBasicMaterial({ map: M.wood.map }));
  const prevT = renderer.getRenderTarget(), prevC = renderer.getClearColor(new THREE.Color()), prevA = renderer.getClearAlpha();
  const prevTM = renderer.toneMapping, prevSE = renderer.shadowMap.enabled;
  renderer.toneMapping = THREE.NoToneMapping;
  rt.scissorTest = false; rt.viewport.set(0, 0, W, H);
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x34452c, 0); renderer.clear();
  const cells = [];
  variants.forEach((v, i) => {
    const g = new THREE.Group(); g.add(new THREE.Mesh(v.wood, woodM), new THREE.Mesh(v.leaf, leafM));
    sc.add(g);
    const w = v.radius * 2.15, h = v.height * 1.04, half = Math.max(w / 2, h / 4);
    const cam = new THREE.OrthographicCamera(-half, half, half * 4, 0, -100, 100);
    cam.position.set(0, 0, 50); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix();
    // a render target uses its own viewport and scissor
    rt.viewport.set(i * cellW, 0, cellW, cellH); rt.scissor.set(i * cellW, 0, cellW, cellH); rt.scissorTest = true;
    renderer.setRenderTarget(rt);
    renderer.render(sc, cam);
    sc.remove(g);
    cells.push([i / cols, 0, (i + 1) / cols, 1, half * 2, half * 4]);
  });
  rt.scissorTest = false; rt.viewport.set(0, 0, W, H);
  renderer.setRenderTarget(prevT); renderer.setClearColor(prevC, prevA); renderer.toneMapping = prevTM; renderer.shadowMap.enabled = prevSE;
  leafM.dispose(); woodM.dispose();
  return { texture: rt.texture, rt, cells };
}

/** Crossed-quad billboard geometry for one impostor cell (w x h metres, base at 0). */
export function impostorQuad(cell) {
  const [u0, v0, u1, v1, w, h] = cell, gs = [];
  for (const a of [0, Math.PI / 2]) {
    const g = new THREE.PlaneGeometry(w, h); g.translate(0, h / 2, 0); g.rotateY(a);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, mix(u0, u1, uv.getX(i)), mix(v0, v1, uv.getY(i)));
    const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
    gs.push(g);
  }
  return mergeGeometries(gs);
}
