// The meet at the top of the pass: a mountain teahouse, vending machines, a wayside shrine, a pagoda over the
// blossom, carp streamers, and the flags and lamps that go with them. Everything solid is one draw and everything
// printed (signs, cloth, lanterns, vending machines) is another. The light copies of the game's own cars that
// park here and run the pass are in here too (assets/scenery/meet.bin, made by tools/bake-meet.mjs).
import * as THREE from 'three';
import { atmo, canvasTex, rng, clamp } from './scenekit.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ja } from './kanji.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const RED = 0xc2321f, WOOD = 0x3d2a1e, WOODL = 0x7a5638, CREAM = 0xe6dcc4, KAWARA = 0x39414b, STONE = 0x8d8a83, DARK = 0x1b1a1a, STEEL = 0x9a9da2;

// ------------------------------------------------------------------ solids: one mesh, coloured per vertex
class Solid {
  constructor() { this.list = []; this.m = null; }
  add(g, hex, m) {
    if (g.index) g = g.toNonIndexed();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (m) g.applyMatrix4(m); if (this.m) g.applyMatrix4(this.m);
    const n = g.attributes.position.count, c = new THREE.Color(hex), a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); this.list.push(g);
  }
  box(x0, x1, y0, y1, z0, z1, hex) { this.add(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), hex); }
  cyl(x, y0, y1, z, r0, r1, hex, sides = 10) { this.add(new THREE.CylinderGeometry(r1, r0, y1 - y0, sides).translate(x, (y0 + y1) / 2, z), hex); }
  bar(a, b, w, h, hex) { const l = a.distanceTo(b), g = new THREE.BoxGeometry(w, h, l); g.applyMatrix4(new THREE.Matrix4().lookAt(a, b, Math.abs(a.y - b.y) / l > 0.98 ? V3(1, 0, 0) : V3(0, 1, 0))); this.add(g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), hex); }
  mesh() { const g = mergeGeometries(this.list); this.list = []; return g; }
}

// a hipped temple roof: concave slopes and corners that lift (half widths a at the eaves, b at the top)
function templeRoof(a, b, y, rise, lift, n = 8, m = 5) {
  const pos = [], idx = [];
  for (let side = 0; side < 4; side++) {
    const c = Math.cos(side * Math.PI / 2), s = Math.sin(side * Math.PI / 2), base = pos.length / 3;
    for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
      const v = j / m, u = i / n * 2 - 1, w = a + (b - a) * v, yy = y + rise * Math.pow(v, 1.5) + lift * Math.pow(Math.abs(u), 3) * (1 - v) ** 2;
      const x = w, z = u * w; pos.push(x * c - z * s, yy, x * s + z * c);
    }
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const p = base + j * (n + 1) + i, q = p + n + 1; idx.push(p, q, p + 1, p + 1, q, q + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// ------------------------------------------------------------------ everything printed: one atlas
const AT = {
  sign: [0, 0, 512, 128], noren: [0, 132, 380, 152], lantern: [384, 132, 124, 152], nob0: [512, 0, 92, 384], nob1: [608, 0, 92, 384], nob2: [704, 0, 92, 384], nob3: [800, 0, 92, 384],
  bonbori: [896, 0, 64, 96], plaque: [896, 104, 64, 96], glow: [964, 0, 60, 60], shoji: [0, 290, 250, 250], menu: [256, 290, 124, 250], v0: [0, 546, 178, 330], v1: [182, 546, 178, 330], v2: [364, 546, 178, 330],
  guide: [548, 392, 476, 240], carp0: [548, 640, 476, 92], carp1: [548, 736, 476, 92], carp2: [548, 832, 476, 92], inside: [0, 882, 540, 142], stream: [548, 930, 476, 90],
};
function atlas() {
  return canvasTex(1024, 1024, (c) => {
    const r = rng(91), R = (k, fn) => { const [x, y, w, h] = AT[k]; c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.translate(x, y); fn(w, h); c.restore(); };
    const fill = (col, x, y, w, h) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
    c.fillStyle = '#222'; c.fillRect(0, 0, 1024, 1024);
    R('sign', (w, h) => { fill('#4a2f1c', 0, 0, w, h); for (let i = 0; i < 60; i++) fill(`rgba(${r() < 0.5 ? '20,10,4' : '150,100,60'},.12)`, 0, r() * h, w, 1 + r() * 3); c.strokeStyle = '#1b0f08'; c.lineWidth = 8; c.strokeRect(4, 4, w - 8, h - 8); c.fillStyle = '#f7ecd2'; ja(c, '峠の茶屋', w / 2, h / 2 + 2, 92, { gap: 0.18 }); });
    R('noren', (w, h) => { fill('#1d2f5c', 0, 0, w, h); for (let i = 0; i < 90; i++) fill('rgba(255,255,255,.025)', r() * w, 0, 1, h); c.fillStyle = '#f3efe4'; ja(c, 'らーめん', w / 2, h / 2 + 8, 70, { gap: 0.357 }); for (let i = 1; i < 4; i++) fill('#0b1430', w * i / 4 - 1.5, 30, 3, h); fill('#0f1b3b', 0, 0, w, 12); });
    R('lantern', (w, h) => { fill('#e2261c', 0, 0, w, h); c.fillStyle = '#fff3df'; ja(c, '茶', w / 4, h / 2, 46); ja(c, '茶', w * 3 / 4, h / 2, 46); for (let y = 14; y < h; y += 9) fill('rgba(70,0,0,.3)', 0, y, w, 1.6); fill('#16100e', 0, 0, w, 14); fill('#16100e', 0, h - 14, w, 14); });
    [['#f07a1c', '#fff', 'ラーメン'], ['#c51f2b', '#fff', '甘酒'], ['#1c5fae', '#fff', 'そば'], ['#f5cf1d', '#1b1b1b', '安全運転']].forEach(([bg, fg, t], i) => R('nob' + i, (w, h) => { fill(bg, 0, 0, w, h); fill(fg, 0, 0, w, 16); fill(fg, 0, h - 26, w, 8); c.fillStyle = fg; const n = [...t].length, sz = n > 2 ? 72 : 76; ja(c, t, w / 2, h / 2, sz, { vertical: true, gap: n > 2 ? 0.12 : 0.7 }); }));
    R('bonbori', (w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#ffd9e2'); g.addColorStop(0.55, '#fff4ea'); g.addColorStop(1, '#ff9fb8'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.fillStyle = '#e0607f'; for (let k = 0; k < 3; k++) for (let p = 0; p < 5; p++) { const a = p / 5 * 6.283, x = 14 + k * 18, y = 62 - (k % 2) * 28; c.beginPath(); c.arc(x + Math.cos(a) * 5, y + Math.sin(a) * 5, 4, 0, 7); c.fill(); } fill('#5a2a22', 0, 0, w, 6); fill('#5a2a22', 0, h - 6, w, 6); });
    R('plaque', (w, h) => { fill('#18130f', 0, 0, w, h); c.strokeStyle = '#d9a93a'; c.lineWidth = 5; c.strokeRect(4, 4, w - 8, h - 8); c.fillStyle = '#e8bd55'; ja(c, '峠', w / 2, h / 2, 48); });
    R('glow', (w, h) => { fill('#fff4dc', 0, 0, w, h); });
    R('shoji', (w, h) => { fill('#f0e2c0', 0, 0, w, h); c.fillStyle = '#4a3422'; for (let i = 0; i <= 4; i++) c.fillRect(i * (w - 6) / 4, 0, 6, h); for (let i = 0; i <= 6; i++) c.fillRect(0, i * (h - 5) / 6, w, 5); fill('#3a2818', 0, h * 0.8, w, h * 0.2); });
    R('menu', (w, h) => { fill('#e9d7ae', 0, 0, w, h); [['そば', '#222'], ['ラーメン', '#b3201a'], ['甘酒', '#222'], ['茶', '#222']].forEach(([t, col], i) => { fill('#f6ecd2', 8 + i * 28, 14, 24, 190); c.fillStyle = col; ja(c, t, 20 + i * 28, 90, 24, { vertical: true, gap: 0.3 }); }); });
    // vending machines: rows of cans and bottles behind the window, the blue "cold" and red "hot" strips, buttons
    [['#f07f22', '#fff', 1], ['#eef0f2', '#c8202c', 0], ['#1b57b5', '#fff', 0]].forEach(([bg, fg, own], i) => R('v' + i, (w, h) => {
      fill(bg, 0, 0, w, h); fill('#dff1ff', 12, 34, w - 24, 170);
      const cols = ['#d5222b', '#f2a01f', '#2c8b45', '#2660b5', '#f4f4f0', '#5a3a26', '#8e2f8b', '#101318', '#f07f22'];
      for (let row = 0; row < 3; row++) {
        const y = 40 + row * 55, hot = row === 2; fill('#9fb3c0', 12, y + 38, w - 24, 3);
        for (let k = 0; k < 8; k++) { const x = 18 + k * 18, col = own && k % 3 === 0 ? '#f07f22' : cols[Math.floor(r() * cols.length)], tall = row === 0; fill(col, x, y + (tall ? 4 : 10), 13, tall ? 34 : 28); fill('rgba(255,255,255,.55)', x + 2, y + (tall ? 6 : 12), 2.5, tall ? 30 : 24); fill('#fff', x + 2, y + 22, 9, 6); if (tall) fill('#e8e8e8', x + 4, y, 5, 5); }
        fill(hot ? '#d8232a' : '#1f74c9', 14, y + 41, w - 28, 11); c.fillStyle = '#fff'; ja(c, hot ? 'あったかい' : 'つめたい', w / 2, y + 46.5, 9.5, { gap: 0.25 });
      }
      c.fillStyle = fg; if (own) ja(c, 'チャージ', w / 2, 18, 25, { gap: 0.1 }); else { c.font = '800 21px Unbounded, Manrope, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(i === 1 ? 'DRINK' : 'COLD', w / 2, 19); }
      fill('rgba(0,0,0,.22)', 12, 214, w - 24, 44); fill('#cfd4d8', w - 44, 220, 24, 30); fill('#22262a', w - 40, 224, 16, 7); fill('#33d17a', w - 38, 226, 12, 3); fill(own ? '#fff' : 'rgba(255,255,255,.4)', 20, 222, 60, 26); if (own) { c.fillStyle = '#f07f22'; ja(c, 'チャージ', 50, 235, 13); }
      fill('#15181b', 24, 272, w - 48, 34); fill('rgba(255,255,255,.18)', 28, 276, w - 56, 6);
    }));
    R('guide', (w, h) => { fill('#12449c', 0, 0, w, h); c.strokeStyle = '#fff'; c.lineWidth = 6; c.strokeRect(9, 9, w - 18, h - 18); c.fillStyle = '#fff'; ja(c, '富士見峠', w / 2 - 30, 74, 74, { gap: 0.06 }); c.font = '700 30px Manrope, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('Fujimi Pass', w / 2 - 30, 140); ja(c, '標高', 130, 192, 32); c.font = '800 40px Manrope, sans-serif'; c.fillText('1104 m', 250, 193); c.beginPath(); c.moveTo(w - 90, 96); c.lineTo(w - 58, 34); c.lineTo(w - 44, 34); c.lineTo(w - 12 - 6, 96); c.closePath(); c.fill(); });
    [['#17181c', '#d8dbe0', '#c9a03c'], ['#d3202a', '#ffd9cf', '#f2c14a'], ['#1f5fb8', '#d7e8ff', '#f2c14a']].forEach(([bg, lt, acc], i) => R('carp' + i, (w, h) => {
      fill(bg, 0, 0, w, h); c.strokeStyle = lt; c.lineWidth = 2.4; for (let x = 90; x < w - 70; x += 17) for (let y = -8; y < h + 8; y += 17) { c.globalAlpha = 0.75; c.beginPath(); c.arc(x + ((y / 17) & 1 ? 8 : 0), y, 11, -1.4, 1.4); c.stroke(); } c.globalAlpha = 1;
      fill(lt, 0, 0, 10, h); fill(acc, 74, 0, 7, h);
      for (const y of [h * 0.25, h * 0.75]) { c.fillStyle = '#fff'; c.beginPath(); c.arc(42, y, 15, 0, 7); c.fill(); c.fillStyle = '#111'; c.beginPath(); c.arc(42, y, 8.5, 0, 7); c.fill(); }
      c.fillStyle = lt; for (let y = 0; y < h; y += 14) c.fillRect(w - 58, y, 58, 5);
    }));
    R('stream', (w, h) => { ['#e8412f', '#f2b01f', '#2f8f4e', '#2766c2', '#8a3f9c'].forEach((q, i) => fill(q, 0, i * h / 5, w, h / 5 + 1)); });
    R('inside', (w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#b97a3c'); g.addColorStop(1, '#5c3418'); c.fillStyle = g; c.fillRect(0, 0, w, h); for (let y = 26; y < 100; y += 34) { fill('#3a2212', 0, y + 22, w, 5); for (let x = 8; x < w; x += 15 + r() * 8) fill(['#efe6d2', '#a5452c', '#2c4f7c', '#d8b36a', '#6f8f5a'][Math.floor(r() * 5)], x, y + 8 - r() * 5, 9, 14 + r() * 4); } fill('#7a4a22', 0, h - 26, w, 26); });
  }, { aniso: 8 });
}

// printed pieces: position, uv, and fx = (sway, phase, glow after dark, kind: 0 flat, 1 cloth, 2 fish)
class Prints {
  constructor() { this.P = []; this.N = []; this.U = []; this.F = []; this.I = []; }
  uv(k, u, v) { const [x, y, w, h] = AT[k], e = 1.5; return [(x + e + u * (w - 2 * e)) / 1024, 1 - (y + h - e - v * (h - 2 * e)) / 1024]; }
  // a w x h sheet with its lower left at o, along unit vectors a (across) and b (up)
  sheet(k, o, a, b, { nx = 1, ny = 1, fx = () => [0, 0, 0, 0], u0 = 0, u1 = 1, both = false } = {}) {
    const n = V3().crossVectors(a, b).normalize(), base = this.P.length / 3;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const u = i / nx, v = j / ny, p = o.clone().addScaledVector(a, u).addScaledVector(b, v); this.P.push(p.x, p.y, p.z); this.N.push(n.x, n.y, n.z); this.U.push(...this.uv(k, u0 + (u1 - u0) * u, v)); this.F.push(...fx(u, v)); }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const p = base + j * (nx + 1) + i, q = p + nx + 1; this.I.push(p, p + 1, q, p + 1, q + 1, q); }
    if (both) this.sheet(k, o.clone().add(a).addScaledVector(n, -0.004), a.clone().negate(), b, { nx, ny, fx: (u, v) => fx(1 - u, v), u0, u1 });
  }
  // a drum: lanterns (and the carp, lying along `dir`)
  drum(k, c, r, h, fx, { sides = 12, bulge = 0.22, rows = 4 } = {}) {
    const base = this.P.length / 3;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= sides; i++) { const a = i / sides * Math.PI * 2, v = j / rows, rr = r * (1 - bulge * (2 * v - 1) ** 2); this.P.push(c.x + Math.cos(a) * rr, c.y + (v - 0.5) * h, c.z + Math.sin(a) * rr); this.N.push(Math.cos(a), 0, Math.sin(a)); this.U.push(...this.uv(k, 1 - i / sides, v)); this.F.push(...fx); }
    for (let j = 0; j < rows; j++) for (let i = 0; i < sides; i++) { const p = base + j * (sides + 1) + i, q = p + sides + 1; this.I.push(p, q, p + 1, p + 1, q, q + 1); }
  }
  fish(k, c, len, r, dir, ph) {
    const base = this.P.length / 3, up = V3(0, 1, 0), sd = V3().crossVectors(dir, up), rows = 12, sides = 8;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= sides; i++) {
      const v = j / rows, a = i / sides * Math.PI * 2, body = v < 0.82 ? 0.72 + 0.28 * Math.sin(v * 3.4 + 0.3) - v * 0.45 : 0.36 + (v - 0.82) * 3.2, flat = v > 0.82 ? 0.16 : 0.62;
      const n = up.clone().multiplyScalar(Math.sin(a)).addScaledVector(sd, Math.cos(a)), p = c.clone().addScaledVector(dir, v * len).addScaledVector(up, Math.sin(a) * r * body).addScaledVector(sd, Math.cos(a) * r * body * flat);
      this.P.push(p.x, p.y, p.z); this.N.push(n.x, n.y, n.z); this.U.push(...this.uv(k, v, i / sides)); this.F.push(v * len * 0.2, ph - v * 5.2, 0, 2);
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < sides; i++) { const p = base + j * (sides + 1) + i, q = p + sides + 1; this.I.push(p, p + 1, q, p + 1, q + 1, q); }
  }
  geometry() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.U, 2)); g.setAttribute('fx', new THREE.Float32BufferAttribute(this.F, 4)); g.setIndex(this.I); return g;
  }
}

/** Builds the meet. H(x, z) is the ground's height; X holds the shared uniforms { night, time }. */
export function buildMeet(H, X, PAGODA, frame) {
  const S = new Solid(), P = new Prints(), glows = [];     // glows: [x, y, z, size, r, g, b] halos after dark
  const X_ = V3(1, 0, 0), Y = V3(0, 1, 0), Z = V3(0, 0, 1);
  const cloth = (ph, k = 0.16) => (u, v) => [k * u * (1.15 - v * 0.5), ph + u * 2.6 + v * 1.5, 0, 1];
  const solids = [];      // boxes the camera keeps out of: x0, x1, top, z0, z1

  // ---- the teahouse: timber frame, cream plaster, a heavy tiled roof, open to the road
  {
    const x0 = 14.2, x1 = 18.2, z0 = 15.2, z1 = 23.6, g = H(15, 19), f = g + 0.28, e = f + 2.55, xm = (x0 + x1) / 2, rise = 1.55, ov = 1.15;
    S.box(x0 - 0.9, x1, g - 0.4, f, z0 - 0.3, z1 + 0.3, STONE);
    S.box(x1 - 0.15, x1, f, e, z0, z1, CREAM); S.box(x0, x1, f, e, z0, z0 + 0.14, CREAM); S.box(x0, x1, f, e, z1 - 0.14, z1, CREAM);
    // gable ends
    for (const z of [z0 + 0.07, z1 - 0.07]) { const s = new THREE.Shape(); s.moveTo(-2, 0); s.lineTo(2, 0); s.lineTo(0, rise * 0.98); s.closePath(); S.add(new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: false }).translate(xm, e, z - 0.05), CREAM); S.box(xm - 0.07, xm + 0.07, e, e + rise * 0.9, z - 0.09, z + 0.09, WOOD); S.box(x0, x1, e - 0.12, e + 0.08, z - 0.1, z + 0.1, WOOD); }
    for (const z of [z0, z0 + 2.7, z0 + 5.6, z1]) { S.box(x0 - 0.09, x0 + 0.09, f, e, z - 0.09, z + 0.09, WOOD); S.box(x1 - 0.1, x1 + 0.03, f, e, z - 0.08, z + 0.08, WOOD); }
    S.box(x0 - 0.08, x0 + 0.08, e - 0.2, e, z0, z1, WOOD); S.box(x0 - 0.06, x0 + 0.06, f + 2.0, f + 2.1, z0, z1, WOOD);
    // right-hand part: paper screens; the rest is open, with a counter
    S.box(x0 - 0.03, x0 + 0.03, f, f + 0.5, z0 + 5.6, z1, WOODL);
    for (const z of [z0 + 5.66, z0 + 7.02]) P.sheet('shoji', V3(x0 - 0.045, f + 0.02, z), V3(0, 0, 1.32), V3(0, 1.98, 0), { fx: () => [0, 0, 1.0, 0] });
    P.sheet('inside', V3(x1 - 0.17, f, z0 + 0.15), V3(0, 0, 5.4), V3(0, 2.3, 0), { fx: () => [0, 0, 1.15, 0] });
    P.sheet('menu', V3(x0 - 0.1, f + 0.75, z0 + 2.45), V3(0, 0, 0.5), V3(0, 1.0, 0), { fx: () => [0, 0, 0.35, 0] });
    S.box(x0 + 0.5, x0 + 1.05, f, f + 1.0, z0 + 0.3, z0 + 5.2, WOODL); S.box(x0 + 0.4, x0 + 1.15, f + 1.0, f + 1.06, z0 + 0.2, z0 + 5.3, 0x8d6240);
    for (let z = z0 + 0.9; z < z0 + 5; z += 0.95) { S.cyl(x0 + 0.05, f + 0.02, f + 0.62, z, 0.03, 0.03, DARK, 6); S.cyl(x0 + 0.05, f + 0.62, f + 0.69, z, 0.17, 0.17, RED, 12); S.cyl(x0 + 0.8, f + 1.06, f + 1.15, z + 0.3, 0.06, 0.1, 0xf1ead8, 10); }
    // the roof: battens of round tiles down each slope, a ridge with end tiles
    const sl = Math.hypot(2 + ov, rise + 0.85), tilt = Math.atan2(rise + 0.85, 2 + ov), rz0 = z0 - 0.75, rz1 = z1 + 0.75;
    for (const d of [-1, 1]) {
      const M = new THREE.Matrix4().makeRotationZ(d * -tilt).setPosition(xm + d * (2 + ov) / 2, e + rise - (rise + 0.85) / 2 + 0.1, 0);
      S.add(new THREE.BoxGeometry(sl, 0.1, rz1 - rz0).translate(0, 0, (rz0 + rz1) / 2), KAWARA, M);
      for (let z = rz0 + 0.1; z <= rz1; z += 0.29) S.add(new THREE.CylinderGeometry(0.075, 0.075, sl + 0.04, 6, 1, true).rotateZ(Math.PI / 2).translate(0, 0.06, z), 0x47515d, M);
      for (let k = 1; k < 9; k++) S.add(new THREE.BoxGeometry(0.03, 0.03, rz1 - rz0).translate(-sl / 2 + sl * k / 9, 0.06, (rz0 + rz1) / 2), 0x2b323a, M);
      for (let z = rz0 + 0.3; z < rz1; z += 0.62) S.add(new THREE.BoxGeometry(sl * 0.98, 0.09, 0.07).translate(0, -0.09, z), WOOD, M);
    }
    S.box(xm - 0.16, xm + 0.16, e + rise + 0.02, e + rise + 0.36, rz0 - 0.05, rz1 + 0.05, 0x323a43);
    for (const z of [rz0 - 0.08, rz1 + 0.08]) S.add(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 14).rotateX(Math.PI / 2).translate(xm, e + rise + 0.24, z), 0x4b5561);
    // board, curtain, lanterns under the eaves
    const lean = V3(-0.14, 1, 0).normalize();
    S.add(new THREE.BoxGeometry(0.09, 0.98, 3.6), WOOD, new THREE.Matrix4().makeRotationZ(0.14).setPosition(x0 - 0.93, e + 0.42, z0 + 2.9));
    P.sheet('sign', V3(x0 - 0.93, e - 0.03, z0 + 1.15), V3(0, 0, 3.5), lean.clone().multiplyScalar(0.9), { fx: () => [0, 0, 0.5, 0] });
    P.sheet('noren', V3(x0 - 0.12, f + 1.42, z0 + 0.15), V3(0, 0, 2.5), V3(0, 0.62, 0), { nx: 12, ny: 4, fx: (u, v) => [0.1 * (1 - v), u * 4 + v, 0.18, 1], both: true });
    for (let i = 0; i < 7; i++) { const z = z0 + 0.35 + i * 1.28, c = V3(x0 - 0.98, e - 0.52, z); P.drum('lantern', c, 0.17, 0.42, [0.012, i * 1.3, 1.7, 1]); S.cyl(c.x, c.y + 0.2, e - 0.18, z, 0.008, 0.008, DARK, 4); glows.push([c.x - 0.1, c.y, z, 1.25, 1, 0.3, 0.1]); }
    glows.push([x0 - 0.5, f + 1.4, z0 + 2.8, 4.2, 1, 0.55, 0.2]);
    // a red-covered bench under a red paper parasol
    const bx = x0 - 2.3, bz = z0 + 6.6, by = H(bx, bz);
    S.box(bx - 0.45, bx + 0.45, by + 0.36, by + 0.44, bz - 0.95, bz + 0.95, 0xc4182a); S.box(bx - 0.46, bx + 0.46, by + 0.2, by + 0.37, bz - 0.96, bz + 0.96, 0xb01525);
    for (const a of [-1, 1]) for (const b of [-1, 1]) S.box(bx + a * 0.36 - 0.03, bx + a * 0.36 + 0.03, by, by + 0.3, bz + b * 0.8 - 0.03, bz + b * 0.8 + 0.03, WOOD);
    S.cyl(bx + 0.62, by, by + 2.6, bz, 0.035, 0.03, DARK, 8);
    const um = new THREE.ConeGeometry(1.35, 0.46, 20, 1, true); S.add(um.clone().translate(bx + 0.62, by + 2.5, bz), 0xc9202c); S.add(um.scale(-1, 1, 1).translate(bx + 0.62, by + 2.49, bz), 0x8e141f); S.add(new THREE.CylinderGeometry(1.36, 1.36, 0.05, 20, 1, true).translate(bx + 0.62, by + 2.27, bz), 0xf2e4cd);
    solids.push([x0 - 1.0, x1 + 0.6, e + rise + 0.6, z0 - 0.6, z1 + 0.6]);
    // flags by the road
    [[0, 15.0], [1, 16.9], [2, 24.4]].forEach(([k, z], i) => { const fx = 11.4, y = H(fx, z); S.cyl(fx, y, y + 3.3, z, 0.02, 0.016, 0xe8e8e8, 6); S.cyl(fx, y, y + 0.14, z, 0.2, 0.17, 0x2c2c2e, 10); S.box(fx - 0.012, fx + 0.012, y + 3.2, y + 3.225, z, z + 0.62, 0xe8e8e8); P.sheet('nob' + k, V3(fx, y + 0.75, z + 0.02), V3(0, 0, 0.6), V3(0, 2.46, 0), { nx: 5, ny: 8, fx: cloth(i * 2.1), both: true }); });
  }

  // ---- three vending machines under a lit canopy, with the can bin beside them
  {
    const x = 17.2, z0 = 10.4, y = H(x, 12) + 0.08;
    S.box(x - 0.55, x + 0.5, y - 0.3, y, z0 - 0.3, z0 + 3.9, STONE);
    for (let i = 0; i < 3; i++) { const z = z0 + i * 1.08, col = [0xf07f22, 0xe9ebee, 0x1b57b5][i]; S.box(x - 0.37, x + 0.4, y, y + 1.9, z, z + 1.02, col); P.sheet('v' + i, V3(x - 0.375, y + 0.03, z + 0.01), V3(0, 0, 1.0), V3(0, 1.85, 0), { fx: () => [0, 0, 0.62, 0] }); glows.push([x - 0.6, y + 1.25, z + 0.5, 2.6, 0.2, 0.36, 0.55]); }
    S.box(x - 0.3, x + 0.3, y, y + 1.0, z0 + 3.3, z0 + 3.75, 0x2f6fb0); S.add(new THREE.CylinderGeometry(0.08, 0.08, 0.02, 12).rotateZ(Math.PI / 2).translate(x - 0.31, y + 0.75, z0 + 3.42), DARK); S.add(new THREE.CylinderGeometry(0.08, 0.08, 0.02, 12).rotateZ(Math.PI / 2).translate(x - 0.31, y + 0.75, z0 + 3.63), DARK);
    for (const z of [z0 - 0.2, z0 + 3.85]) S.box(x - 0.95, x - 0.87, y - 0.1, y + 2.5, z - 0.04, z + 0.04, STEEL);
    S.box(x - 1.1, x + 0.6, y + 2.42, y + 2.52, z0 - 0.35, z0 + 4.0, 0x5b6470); P.sheet('glow', V3(x - 0.75, y + 2.41, z0), V3(0, 0, 3.5), V3(0.14, 0, 0), { fx: () => [0, 0, 2.2, 0], both: true });
    solids.push([x - 1.1, x + 1.5, y + 2.6, z0 - 0.4, z0 + 4.1]);
  }

  // ---- the shrine by the wayside: a vermilion gate, two stone lanterns, a little hall
  {
    const x = 12.9, z = 29, y = H(x, z), hw = 1.45;
    const col = (zz) => { S.cyl(x, y, y + 0.35, zz, 0.2, 0.19, DARK, 12); S.add(new THREE.CylinderGeometry(0.125, 0.15, 3.25, 12).translate(0, 1.625, 0), RED, new THREE.Matrix4().makeRotationX(zz > z ? -0.03 : 0.03).setPosition(x, y, zz)); };
    col(z - hw); col(z + hw);
    S.box(x - 0.08, x + 0.08, y + 2.5, y + 2.7, z - hw - 0.42, z + hw + 0.42, RED);
    // the top beam sweeps up at its ends, under a black cap
    for (let i = -6; i < 6; i++) { const q = (t) => 0.28 * Math.abs(t / 6) ** 2.4, a = V3(x, y + 3.32 + q(i), z + i * 0.375), b = V3(x, y + 3.32 + q(i + 1), z + (i + 1) * 0.375); S.bar(a, b, 0.2, 0.2, RED); S.bar(a.clone().add(V3(0, 0.15, 0)), b.clone().add(V3(0, 0.15, 0)), 0.3, 0.09, DARK); }
    S.box(x - 0.05, x + 0.05, y + 2.7, y + 3.25, z - 0.17, z + 0.17, DARK); P.sheet('plaque', V3(x - 0.056, y + 2.72, z - 0.17), V3(0, 0, 0.34), V3(0, 0.5, 0));
    // rope with paper streamers
    for (let i = 0; i < 8; i++) { const q = (t) => -0.22 * Math.sin(Math.PI * t / 8); S.bar(V3(x - 0.13, y + 2.42 + q(i), z - 1.3 + i * 0.325), V3(x - 0.13, y + 2.42 + q(i + 1), z - 1.3 + (i + 1) * 0.325), 0.07, 0.07, 0xcdb98a); if (i % 2) P.sheet('bonbori', V3(x - 0.17, y + 1.98 + q(i), z - 1.36 + i * 0.325), V3(0, 0, 0.13), V3(0, 0.4, 0), { ny: 3, fx: (u, v) => [0.09 * (1 - v), i, 0.1, 1], both: true }); }
    for (let i = 0; i < 5; i++) S.box(x - 0.6 + i * 0.85, x + 0.1 + i * 0.85, y - 0.1, y + 0.05 + i * 0.012, z - 0.5, z + 0.5, 0x9b978e);
    const hx = x + 4.3, hy = H(hx, z);
    S.box(hx - 1.0, hx + 1.0, hy - 0.5, hy + 0.5, z - 1.05, z + 1.05, STONE); S.box(hx - 1.35, hx - 1.0, hy - 0.3, hy + 0.22, z - 0.6, z + 0.6, 0x7d7a73);
    S.box(hx - 0.6, hx + 0.6, hy + 0.5, hy + 1.65, z - 0.65, z + 0.65, 0x8a2a1c); P.sheet('shoji', V3(hx - 0.61, hy + 0.6, z - 0.4), V3(0, 0, 0.8), V3(0, 0.95, 0), { fx: () => [0, 0, 1.2, 0] });
    S.add(templeRoof(1.45, 0.12, 0, 1.0, 0.22), KAWARA, new THREE.Matrix4().setPosition(hx, hy + 1.6, z)); S.add(templeRoof(1.4, 1.3, 0, -0.02, 0.22).scale(1, 1, 1), WOOD, new THREE.Matrix4().makeRotationX(Math.PI).setPosition(hx, hy + 1.6, z));
    S.cyl(hx, hy + 2.55, hy + 2.85, z, 0.13, 0.05, 0xc79a35, 8);
    for (const zz of [z - 1.9, z + 1.9]) { const lx = x + 1.9, ly = H(lx, zz); S.cyl(lx, ly, ly + 0.22, zz, 0.36, 0.3, STONE, 6); S.cyl(lx, ly + 0.2, ly + 0.95, zz, 0.13, 0.12, STONE, 8); S.cyl(lx, ly + 0.95, ly + 1.1, zz, 0.17, 0.3, STONE, 6); S.cyl(lx, ly + 1.1, ly + 1.42, zz, 0.2, 0.2, 0x6e6b65, 6); S.add(templeRoof(0.42, 0.05, 0, 0.26, 0.05, 4, 3), STONE, new THREE.Matrix4().setPosition(lx, ly + 1.4, zz)); P.drum('glow', V3(lx, ly + 1.26, zz), 0.206, 0.2, [0, 0, 1.6, 0], { sides: 6, bulge: 0, rows: 1 }); glows.push([lx, ly + 1.26, zz, 1.7, 1, 0.55, 0.2]); }
    solids.push([hx - 1.4, hx + 1.4, hy + 3, z - 1.5, z + 1.5]);
  }

  // ---- carp streamers on a tall pole
  {
    const x = 12.2, z = 26.3, y = H(x, z), dir = V3(-0.45, -0.1, 0.88).normalize();
    S.cyl(x, y, y + 8.6, z, 0.07, 0.04, 0xe9e6dc, 8); S.add(new THREE.SphereGeometry(0.16, 10, 8).translate(x, y + 8.7, z), 0xd9a93a);
    P.sheet('stream', V3(x, y + 7.9, z), dir.clone().multiplyScalar(2.6), V3(0, 0.42, 0), { nx: 10, ny: 1, fx: (u) => [0.5 * u, -u * 6, 0, 1], both: true });
    P.fish('carp0', V3(x, y + 7.1, z), 3.0, 0.4, dir, 0); P.fish('carp1', V3(x, y + 6.05, z), 2.5, 0.34, dir, 1.7); P.fish('carp2', V3(x, y + 5.15, z), 2.0, 0.28, dir, 3.1);
  }

  // ---- hanami lamps along the valley side, "drive safely" flags, the lay-by's lamp and the pass's name board
  for (const s of [9, 15, 21, 27, 33, 39, 46]) { const F = frame(s), u = -4.55, x = F.x + F.mx * u, z = F.z + F.mz * u, y = Math.max(H(x, z), F.y - 0.2); S.box(x - 0.035, x + 0.035, y - 0.3, y + 1.55, z - 0.035, z + 0.035, 0x8a2a1c); P.drum('bonbori', V3(x, y + 1.78, z), 0.15, 0.4, [0, 0, 1.55, 0], { sides: 6, bulge: -0.12, rows: 2 }); S.add(new THREE.ConeGeometry(0.25, 0.12, 6).translate(x, y + 2.04, z), 0x5a2a22); glows.push([x, y + 1.78, z, 2.1, 1, 0.55, 0.5]); }
  [[-13, 0], [-19, 2]].forEach(([s, ph]) => { const F = frame(s), x = F.x - 4.5, z = F.z, y = F.y - 0.1; S.cyl(x, y, y + 2.7, z, 0.018, 0.016, 0xeeeeee, 6); S.box(x - 0.01, x + 0.01, y + 2.62, y + 2.64, z, z + 0.52, 0xeeeeee); P.sheet('nob3', V3(x, y + 0.6, z + 0.02), V3(0, 0, 0.5), V3(0, 2.02, 0), { nx: 5, ny: 7, fx: cloth(ph, 0.14), both: true }); });
  { const x = 10.9, z = -1.4, y = H(x, z); S.cyl(x, y - 0.1, y + 0.5, z, 0.16, 0.13, 0x6c7178, 10); S.cyl(x, y + 0.4, y + 5.6, z, 0.075, 0.05, 0x8f949a, 8); S.bar(V3(x, y + 5.55, z), V3(x - 1.7, y + 5.85, z), 0.06, 0.06, 0x8f949a); S.box(x - 2.35, x - 1.65, y + 5.78, y + 5.92, z - 0.14, z + 0.14, 0x6c7178); P.sheet('glow', V3(x - 2.3, y + 5.775, z + 0.1), V3(0.6, 0, 0), V3(0, 0, -0.2), { fx: () => [0, 0, 3, 0], both: true }); glows.push([x - 2, y + 5.72, z, 2.6, 1, 0.78, 0.48]); }
  { const F = frame(33), x = F.x + F.mx * 5.6, z = F.z + F.mz * 5.6, y = F.y; for (const d of [-0.95, 0.95]) S.cyl(x + d, y - 0.4, y + 3.75, z, 0.05, 0.05, STEEL, 8); S.box(x - 1.32, x + 1.32, y + 2.35, y + 3.68, z + 0.03, z + 0.06, 0x8f949a); P.sheet('guide', V3(x + 1.32, y + 2.35, z - 0.055), V3(-2.64, 0, 0), V3(0, 1.33, 0), { fx: () => [0, 0, 0.12, 0] }); }

  const near = S.mesh();
  // ---- the pagoda over the blossom, on its knoll below the road
  {
    const y = H(PAGODA.x, PAGODA.z) - 0.4; S.m = new THREE.Matrix4().makeRotationY(0.62).scale(V3(0.92, 0.84, 0.92)).setPosition(PAGODA.x, y, PAGODA.z);
    S.box(-4.2, 4.2, -2, 0.7, -4.2, 4.2, STONE); let w = 3.0, h = 0.7;
    for (let k = 0; k < 5; k++) {
      const H1 = k ? 2.05 : 2.7;
      S.box(-w, w, h, h + H1, -w, w, 0xe9dfcb);
      for (let i = 0; i < 4; i++) { const p = -w + i * 2 * w / 3; for (const q of [-w, w]) { S.box(p - 0.13, p + 0.13, h, h + H1, q - 0.07, q + 0.07, RED); S.box(q - 0.07, q + 0.07, h, h + H1, p - 0.13, p + 0.13, RED); } }
      for (const q of [-w, w]) { S.box(-w - 0.1, w + 0.1, h + H1 - 0.3, h + H1, q - 0.1, q + 0.1, RED); S.box(q - 0.1, q + 0.1, h + H1 - 0.3, h + H1, -w - 0.1, w + 0.1, RED); S.box(-w * 0.27, w * 0.27, h, h + H1 * 0.75, q - 0.1, q + 0.1, 0x5e2216); S.box(q - 0.1, q + 0.1, h, h + H1 * 0.75, -w * 0.27, w * 0.27, 0x5e2216); }
      if (k) { S.box(-w - 0.5, w + 0.5, h - 0.05, h + 0.08, -w - 0.5, w + 0.5, 0x7b2416); for (const q of [-w - 0.45, w + 0.45]) { S.box(-w - 0.5, w + 0.5, h + 0.5, h + 0.58, q - 0.04, q + 0.04, RED); S.box(q - 0.04, q + 0.04, h + 0.5, h + 0.58, -w - 0.5, w + 0.5, RED); } }
      h += H1; const e = w + 2.05;
      S.add(templeRoof(w + 0.9, w, 0, 0.02, 0).applyMatrix4(new THREE.Matrix4().makeTranslation(0, h, 0)), 0x7b2416);
      S.add(templeRoof(e, w - 0.5, h, 1.35, 0.55), 0x3b4a4a);
      const under = templeRoof(e - 0.02, w - 0.2, h - 0.06, 0.1, 0.55); under.index.array.reverse(); under.computeVertexNormals(); S.add(under, 0x9a3a22);
      h += 1.05; w *= 0.885;
    }
    S.add(templeRoof(w, 0.1, h, 0.7, 0), 0x3b4a4a); S.cyl(0, h + 0.4, h + 7.2, 0, 0.1, 0.05, 0xa8803a, 8); for (let i = 0; i < 9; i++) S.add(new THREE.TorusGeometry(0.52 - i * 0.03, 0.06, 5, 12).rotateX(Math.PI / 2).translate(0, h + 1.8 + i * 0.42, 0), 0xb8903f); S.add(new THREE.SphereGeometry(0.2, 8, 6).translate(0, h + 7.2, 0), 0xc79a35);
    S.m = null; glows.push([PAGODA.x, y + 3, PAGODA.z, 16, 1, 0.45, 0.18]);
  }
  const far = S.mesh();

  const solidM = atmo(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0, envMapIntensity: 0.45 }));
  // the pagoda is floodlit from below after dark
  const farM = atmo(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, envMapIntensity: 0.45 }), (sh) => { sh.uniforms.uNight = X.night; sh.fragmentShader = 'uniform float uNight;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .62, .34) * uNight * .55;'); });
  farM.userData.key = 'pagoda';
  const map = atlas();
  const printM = atmo(new THREE.MeshStandardMaterial({ map, roughness: 0.62, metalness: 0, envMapIntensity: 0.4 }), (sh) => {
    sh.uniforms.uNight = X.night; sh.uniforms.uTime = X.time;
    sh.vertexShader = 'attribute vec4 fx; uniform float uTime; varying float vGlow;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vGlow = fx.z;
      if (fx.w > .5) {
        float w = sin(uTime * 3.1 + fx.y) + .45 * sin(uTime * 5.3 + fx.y * 1.7), g = .75 + .25 * sin(uTime * .47 + fx.y * .1);
        if (fx.w > 1.5) transformed += vec3(w * .9, sin(uTime * 2.3 + fx.y * .8) * .5 - .3 * (1. - g), w * .46) * fx.x * g;
        else transformed += normal * w * fx.x * g;
      }`);
    sh.fragmentShader = 'uniform float uNight; varying float vGlow;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * vGlow * (uNight * 1.25 + .06);');
  });
  printM.userData.key = 'print';
  const g = new THREE.Group();
  const nearMesh = new THREE.Mesh(near, solidM), farMesh = new THREE.Mesh(far, farM), print = new THREE.Mesh(P.geometry(), printM);
  nearMesh.name = 'Meet'; farMesh.name = 'Pagoda'; print.name = 'Prints'; print.frustumCulled = false;
  nearMesh.castShadow = nearMesh.receiveShadow = true; print.castShadow = true; print.receiveShadow = true;
  g.add(nearMesh, farMesh, print);
  return { group: g, solids, glows };
}

// ------------------------------------------------------------------ the cars
let meetP = null, META = null;
export const MEET_URL = 'assets/scenery/meet.bin';
/** Fetch the light cars once: resolves to { id: { geo, wheels, r } } (or null when offline without them). */
export function loadMeet() {
  return meetP || (meetP = fetch(MEET_URL).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then((buf) => {
    const len = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len))), o = 4 + len, out = {};
    for (const c of head) {
      const P = new Int16Array(buf, o + c.P, c.n * 4), N = new Int8Array(buf, o + c.N, c.n * 4), C = new Uint8Array(buf, o + c.C, c.n * 4), pos = new Float32Array(c.n * 3), axle = new Uint8Array(c.n * 4);
      for (let i = 0; i < c.n; i++) { pos[i * 3] = P[i * 4] / 1e4; pos[i * 3 + 1] = P[i * 4 + 1] / 1e4; pos[i * 3 + 2] = P[i * 4 + 2] / 1e4; axle[i * 4] = N[i * 4 + 3]; axle[i * 4 + 1] = C[i * 4 + 3]; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N.slice(), 4, true)); g.setAttribute('tint', new THREE.BufferAttribute(C.slice(), 4, true)); g.setAttribute('axle', new THREE.BufferAttribute(axle, 4)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, o + c.I, c.ni).slice(), 1));
      g.computeBoundingSphere(); out[c.id] = { geo: g, wheels: c.wheels, r: c.r };
    }
    return META = out;
  }).catch((e) => { console.warn('meet cars', e); meetP = null; return null; }));
}
/** One material a car: { m, u } with u.spin (wheel angle), u.lamps (0..1), u.axF/u.axR. */
export function carMaterial(X) {
  const u = { spin: { value: 0 }, lamps: { value: 0 }, axF: { value: new THREE.Vector2(0.32, -1.3) }, axR: { value: new THREE.Vector2(0.32, 1.3) }, paint: { value: new THREE.Color(-1, 0, 0) } };
  const m = atmo(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0, envMapIntensity: 0.9 }), (sh) => {
    Object.assign(sh.uniforms, { uSpin: u.spin, uLamps: u.lamps, uAxF: u.axF, uAxR: u.axR, uPaint: u.paint });
    sh.vertexShader = `attribute vec4 tint; attribute vec4 axle; uniform float uSpin; uniform vec2 uAxF, uAxR; varying vec3 vTint; flat varying float vKind;\n` + sh.vertexShader
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        float ax = axle.x; mat2 wr = mat2(cos(uSpin), sin(uSpin), -sin(uSpin), cos(uSpin)); if (ax > .5) objectNormal.yz = wr * objectNormal.yz;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        if (ax > .5) { vec2 c = ax < 1.5 ? uAxF : uAxR; transformed.yz = wr * (transformed.yz - c) + c; }
        vTint = pow(tint.rgb, vec3(2.2)); vKind = axle.y;`);
    sh.fragmentShader = 'varying vec3 vTint; flat varying float vKind; uniform float uLamps; uniform vec3 uPaint;\n' + sh.fragmentShader
      .replace('#include <map_fragment>', 'diffuseColor.rgb *= vKind > 1.5 && vKind < 2.5 ? vec3(.012, .015, .018) : vKind > 3.5 && vKind < 4.5 ? vec3(.8) : vKind > 4.5 && vKind < 5.5 ? vec3(.35, .01, .01) : vKind > .5 && vKind < 1.5 && uPaint.x >= 0. ? uPaint : vTint;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vKind < .5 ? .55 : vKind < 1.5 ? .22 : vKind < 2.5 ? .06 : vKind < 3.5 ? .24 : vKind < 5.5 ? .15 : .88;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vKind > 2.5 && vKind < 3.5 ? .85 : 0.;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n if (vKind > 3.5 && vKind < 4.5) totalEmissiveRadiance += vec3(1., .94, .82) * uLamps * 3.2; if (vKind > 4.5 && vKind < 5.5) totalEmissiveRadiance += vec3(1., .03, .015) * uLamps * 1.5;');
  });
  m.userData.key = 'meetcar'; m.userData.env = 0.9;
  return { m, u };
}
