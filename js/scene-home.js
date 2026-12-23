// Home: the family house on the edge of the estate. The car is reversed onto the drive in front of
// the double garage, on the cul-de-sac's block-paved turning head. The house (red brick, cream
// render gables with black timbers) is to the right of the drive behind the garden wall, with the
// neighbours round about. Beyond the gardens the land drops into a wooded valley, with the town
// and its spire on the far side.
// Layout, from the aerial view: the car at the origin facing -z (out of the drive), the garage behind
// it (+z), the house on +x, the turning head and the lane on -z; the valley lies along D (south-east).
import * as THREE from 'three';
import { noise, rng, clamp, sstep, mix, canvasTex, dataTex, atmo, makeTree, treeMaterials, treeAtlases, bakeImpostors, impostorQuad, tube, merge, normalTex } from './scenekit.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const C = { x: 10, z: -4 };                 // the middle of the site
const D = { x: 0.882, z: -0.471 };          // downhill, towards the valley and the town
const P = { x: 0.471, z: 0.882 };           // across the valley (right, looking down it)
const sOf = (x, z) => (x - C.x) * D.x + (z - C.z) * D.z;
const tOf = (x, z) => (x - C.x) * P.x + (z - C.z) * P.z;
const fromST = (s, t) => [C.x + D.x * s + P.x * t, C.z + D.z * s + P.z * t];
const PLOT = { x0: 8.4, x1: 22.2, z0: -3.2, z1: 21.5 };   // the house and its gardens
const SPLAT = { x0: -22, z0: -30, size: 64, res: 1024 };
const LAND = { half: 3200, res: 256 };
// the lane, from the turning head past the front of the house and down the hill
const LANE = [[8, -10.95], [10, -10.9], [16, -10.6], [22, -10.5], [27.5, -11.2], [32, -13.4], [35.5, -17], [38.5, -22], [41.5, -29], [44.5, -37], [48, -47], [52.5, -60], [58, -76]];

// ------------------------------------------------------------------ the land
function landform() {
  const N = noise(301);
  const plotD = (x, z) => Math.hypot(Math.max(PLOT.x0 - x, 0, x - PLOT.x1), Math.max(PLOT.z0 - z, 0, z - PLOT.z1));
  const H = (x, z) => {
    const s = sOf(x, z), t = tOf(x, z), r = Math.hypot(x - C.x, z - C.z);
    const sp = s + N.fbm(t / 500, s / 500 + 3, 3) * 140 * sstep(60, 500, s);
    // the estate: level, then falling a little faster towards the valley side
    let h = -0.08 * Math.min(40, s - 6 > 20 ? s - 6 : Math.log1p(Math.exp(s - 6)));
    // the valley: the woods drop away to a broad floor, and the far side rises to the town
    h += -44 * (1 - Math.exp(-Math.max(0, sp - 34) / 55));
    h += 42 * sstep(850, 1750, sp) + 16 * sstep(2500, 4500, sp);
    // farmland rising gently behind the estate
    h += 14 * sstep(-80, -700, s) * (0.6 + 0.4 * N.fbm(x / 700, z / 700, 2));
    const far = sstep(70, 320, r);
    h += (N.fbm(x / 380, z / 380, 4) * 12 + N.fbm(x / 70, z / 70, 2)) * far;
    // the house and its gardens sit up a step from the road
    h += 0.45 * (1 - sstep(0, 4, plotD(x, z)));
    return h;
  };
  const NM = noise(331);
  // woodland on the valley sides, hedges and copses on its floor
  const woods = (x, z) => {
    const s = sOf(x, z); if (s < 55) return 0;
    const n = NM.fbm(x / 420, z / 420, 3), slope = 1 - sstep(420, 700, s);
    const v = sstep(55, 90, s) * (1 - sstep(1180, 1380, s)) * (slope * (0.8 + n) + (1 - slope) * sstep(0.22, 0.42, n));
    return clamp(v, 0, 1);
  };
  const town = (x, z) => {
    const s = sOf(x, z), t = tOf(x, z);
    const band = sstep(1320, 1520, s) * (1 - sstep(2550, 2900, s)), lat = 1 - sstep(1300, 2500, Math.abs(t + 150));
    return clamp(band * lat * (0.55 + NM.fbm(x / 520 + 5, z / 520, 3) * 1.3), 0, 1);
  };
  return { H, woods, town };
}

// ------------------------------------------------------------------ texture layers
// Ground materials share one texture array (albedo, and a normal array), so the ground shader
// needs only two samplers for all of them.
const LW = 512;
function* layersGen() {
  const list = [], r = rng(401);
  const layer = (strength, fn) => {
    const A = new Uint8Array(LW * LW * 4), H = new Float32Array(LW * LW);
    for (let y = 0; y < LW; y++) for (let x = 0; x < LW; x++) {
      const c = fn(x, y, x / LW, y / LW), i = y * LW + x;
      A[i * 4] = clamp(c[0], 0, 255); A[i * 4 + 1] = clamp(c[1], 0, 255); A[i * 4 + 2] = clamp(c[2], 0, 255); A[i * 4 + 3] = 255;
      H[i] = c[3];
    }
    const Nn = new Uint8Array(LW * LW * 4);
    for (let y = 0; y < LW; y++) for (let x = 0; x < LW; x++) {
      const l = H[y * LW + (x - 1 + LW) % LW], rr = H[y * LW + (x + 1) % LW], u = H[((y - 1 + LW) % LW) * LW + x], d = H[((y + 1) % LW) * LW + x];
      const nx = (l - rr) * strength, ny = (u - d) * strength, k = 1 / Math.hypot(nx, ny, 1), i = (y * LW + x) * 4;
      Nn[i] = (nx * k * 0.5 + 0.5) * 255; Nn[i + 1] = (ny * k * 0.5 + 0.5) * 255; Nn[i + 2] = (k * 0.5 + 0.5) * 255; Nn[i + 3] = 255;
    }
    list.push({ A, N: Nn });
  };
  const N1 = noise(411), N2 = noise(412);
  // 0: grey concrete block paving, 45-degree herringbone (1.6 m tile of 200 x 100 mm blocks)
  {
    const U = 16, px = LW / U, id = new Int32Array(LW * LW).fill(-1), dist = new Float32Array(LW * LW);
    let n = 0;
    for (let t = -40; t < 40; t++) for (let k = -20; k < 20; k++) {
      const ox = t + 2 * k, oy = t - 2 * k;
      for (const [x0, x1, y0, y1] of [[ox, ox + 2, oy, oy + 1], [ox, ox + 1, oy + 1, oy + 3]]) {
        if (x1 <= 0 || y1 <= 0 || x0 >= U || y0 >= U) { n++; continue; }
        for (let py = Math.max(0, y0 * px); py < Math.min(LW, y1 * px); py++) for (let qx = Math.max(0, x0 * px); qx < Math.min(LW, x1 * px); qx++) {
          const ux = (qx + 0.5) / px, uy = (py + 0.5) / px, i = py * LW + qx;
          id[i] = n; dist[i] = Math.min(ux - x0, x1 - ux, uy - y0, y1 - uy);
        }
        n++;
      }
    }
    const tone = Array.from({ length: n + 1 }, () => r());
    layer(3, (x, y, u, v) => {
      const i = y * LW + x, d = dist[i] * 0.1, t = tone[id[i]] ?? 0.5;   // metres from the block's edge
      const j = 1 - sstep(0.002, 0.007, d), bev = sstep(0.002, 0.012, d);
      const sp = N1.t(u * 300, v * 300, 300) * 0.5 + N2.t(u * 90, v * 90, 90) * 0.5;
      const g = 146 + (t - 0.5) * 34 + sp * 12;
      return [mix(g + 4, 74, j), mix(g + 2, 72, j), mix(g - 3, 64, j), bev * 0.8 + sp * 0.08];
    });
  }
  yield;
  // 1: the drive: compacted earth and gravel
  layer(3, (x, y, u, v) => {
    const a = N1.t(u * 24, v * 24, 24), b = N2.t(u * 120, v * 120, 120), c = N1.t(u * 260 + 7, v * 260, 260);
    const stone = sstep(0.35, 0.55, b + c * 0.4), st = N2.t(u * 60 + 3, v * 60, 60);
    let R = 132 + a * 14, G = 118 + a * 12, B = 96 + a * 8;
    R = mix(R, 150 + st * 40, stone); G = mix(G, 142 + st * 36, stone); B = mix(B, 128 + st * 30, stone);
    return [R, G, B, stone * 0.8 + a * 0.2 + c * 0.1];
  });
  yield;
  // 2: asphalt
  layer(2, (x, y, u, v) => {
    const a = N1.t(u * 30, v * 30, 30), b = N2.t(u * 400, v * 400, 400), agg = sstep(0.55, 0.75, b);
    const g = 62 + a * 6 + agg * 70;
    return [g, g, g + 2, agg * 0.6 + a * 0.2];
  });
  yield;
  // 3: bark mulch: chips at all angles
  {
    const A = new Float32Array(LW * LW * 4);
    for (let i = 0; i < LW * LW; i++) { A[i * 4] = 62; A[i * 4 + 1] = 42; A[i * 4 + 2] = 28; A[i * 4 + 3] = 0; }
    for (let k = 0; k < 2600; k++) {
      const cx = r() * LW, cy = r() * LW, a = r() * Math.PI, l = 6 + r() * 16, w = 2 + r() * 4, tn = 0.7 + r() * 0.6, h = r();
      const ca = Math.cos(a), sa = Math.sin(a);
      for (let yy = -l; yy <= l; yy++) for (let xx = -l; xx <= l; xx++) {
        const p = xx * ca + yy * sa, q = -xx * sa + yy * ca;
        if (Math.abs(p) > l || Math.abs(q) > w * (1 - (p / l) ** 2 * 0.6)) continue;
        const X = ((Math.round(cx + xx) % LW) + LW) % LW, Y = ((Math.round(cy + yy) % LW) + LW) % LW, i = Y * LW + X;
        A[i * 4] = 108 * tn; A[i * 4 + 1] = 72 * tn; A[i * 4 + 2] = 44 * tn; A[i * 4 + 3] = 0.4 + h * 0.6;
      }
    }
    layer(3, (x, y, u, v) => { const i = y * LW + x; return [A[i * 4], A[i * 4 + 1], A[i * 4 + 2], A[i * 4 + 3]]; });
  }
  yield;
  // 4: Indian sandstone slabs, 600 mm courses (2.4 m tile)
  {
    const S = 2.4, rowsH = 0.6, slabs = [];
    for (let row = 0; row < 4; row++) { let x = r() * 0.3; while (x < S + 0.3) { const w = [0.3, 0.6, 0.9][Math.floor(r() * 3)]; slabs.push([row, x, x + w, r(), r()]); x += w; } }
    layer(3, (x, y, u, v) => {
      const X = u * S, Y = v * S, row = Math.floor(Y / rowsH), fy = Y / rowsH - row;
      let best = null;
      for (const s of slabs) if (s[0] === row) { let a = X; if (a < s[1]) a += S; if (a >= s[1] && a < s[2]) best = [s, a]; }
      const [s, a] = best || [[row, 0, S, 0.5, 0.5], X];
      const d = Math.min(a - s[1], s[2] - a, fy * rowsH, (1 - fy) * rowsH), j = 1 - sstep(0.003, 0.008, d);
      const t = s[3], vein = N1.t(u * 8 + s[4] * 9, v * 40, 8) * 0.5 + 0.5;
      const pal = t < 0.4 ? [178, 162, 138] : t < 0.75 ? [158, 152, 140] : [176, 146, 112];
      const k = 0.9 + vein * 0.14 + N2.t(u * 200, v * 200, 200) * 0.04;
      return [mix(pal[0] * k, 120, j), mix(pal[1] * k, 116, j), mix(pal[2] * k, 108, j), (1 - j) * 0.6 + vein * 0.1];
    });
  }
  yield;
  // 5: grass, late in the year
  layer(2.5, (x, y, u, v) => {
    const b = N1.t(u * 120, v * 120, 120), c = N1.t(u * 30, v * 30, 30), d = N2.tfbm(u * 6, v * 6, 6, 3);
    const blade = Math.abs(N2.t(u * 300, v * 90, 300));
    let R = 70 + c * 10 + d * 14 - blade * 16, G = 92 + c * 14 + d * 14 + b * 8 - blade * 14, B = 42 + c * 6;
    if (N1.t(u * 18 + 3, v * 18, 18) > 0.6) { R -= 6; G += 6; B += 3; }
    return [R, G, B, b * 0.4 + blade * 0.6];
  });
  yield;
  // 6: bare soil
  layer(2.5, (x, y, u, v) => {
    const a = N1.t(u * 26, v * 26, 26), b = N2.t(u * 110, v * 110, 110);
    return [96 + a * 16 + b * 8, 74 + a * 12 + b * 6, 56 + a * 8, a * 0.6 + b * 0.4];
  });
  yield;
  // 7: red clay pavers, stretcher bond (the borders), 1.6 m tile of 200 x 100 mm
  {
    const tone = Array.from({ length: 4096 }, () => r());
    layer(3, (x, y, u, v) => {
      const row = Math.floor(v * 16), fy = v * 16 - row, bx = u * 8 + (row % 2) * 0.5, col = Math.floor(bx), fx = bx - col;
      const d = Math.min(fx * 0.2, (1 - fx) * 0.2, fy * 0.1, (1 - fy) * 0.1), j = 1 - sstep(0.002, 0.006, d);
      const t = tone[(row * 37 + (col % 8) * 11) & 4095], sp = N1.t(u * 200, v * 200, 200);
      return [mix(150 + (t - 0.5) * 40 + sp * 8, 90, j), mix(70 + (t - 0.5) * 20, 80, j), mix(52 + (t - 0.5) * 14, 70, j), (1 - j) * 0.7];
    });
  }
  const arr = (key, srgb) => {
    const data = new Uint8Array(LW * LW * 4 * list.length);
    list.forEach((l, i) => data.set(l[key], i * LW * LW * 4));
    const t = new THREE.DataArrayTexture(data, LW, LW, list.length);
    t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
    return t;
  };
  // single layers as plain textures too, for meshes that need just one (the lane, the bed tops)
  const one = (i, key, srgb) => dataTex(list[i][key], LW, LW, { srgb });
  return {
    alb: arr('A', true), nrm: arr('N', false),
    asphalt: { map: one(2, 'A', true), normal: one(2, 'N', false) },
    bark: { map: one(3, 'A', true), normal: one(3, 'N', false) },
    sand: { map: one(4, 'A', true), normal: one(4, 'N', false) },
    soil: { map: one(6, 'A', true), normal: one(6, 'N', false) },
  };
}

// ------------------------------------------------------------------ splat map: what covers the ground
// Three canvases, a material in each channel (none = lawn), drawn as plan shapes in world metres.
function splatMaps() {
  const S = SPLAT.res, k = S / SPLAT.size, X0 = SPLAT.x0, Z1 = SPLAT.z0 + SPLAT.size;
  const cv = [0, 1, 2].map(() => { const c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, S, S); return { c, x }; });
  const MAT = { pav: [0, 0], grv: [0, 1], asp: [0, 2], bark: [1, 0], sand: [1, 1], red: [1, 2], brk: [2, 0], soil: [2, 1], slate: [2, 2] };
  const col = (m, i) => (MAT[m][0] === i ? ['#f00', '#0f0', '#00f'][MAT[m][1]] : '#000');
  const draw = (m, pts, width = 0) => {
    cv.forEach(({ x }, i) => {
      x.beginPath();
      pts.forEach(([a, b], j) => { const X = (a - X0) * k, Y = (Z1 - b) * k; j ? x.lineTo(X, Y) : x.moveTo(X, Y); });
      if (width) { x.strokeStyle = col(m, i); x.lineWidth = width * k; x.lineJoin = 'round'; x.lineCap = 'butt'; x.stroke(); }
      else { x.closePath(); x.fillStyle = col(m, i); x.fill(); }
    });
  };
  const arc = (cx, cz, rx, rz, a0, a1, n = 24) => Array.from({ length: n + 1 }, (_, i) => { const a = mix(a0, a1, i / n); return [cx + Math.cos(a) * rx, cz + Math.sin(a) * rz]; });
  // the turning head and the pavement in front of the houses: grey block paving
  draw('pav', [[-15, -2.4], [-3.3, -2.4], [-3.3, -2.9], [3.25, -2.9], [3.25, -1.1], [8.1, -1.1], [8.1, -6.2], [30, -6.2], [30, -8.2], [12, -8.2],
    ...arc(0, -10.5, 12, 7.5, -0.1, -Math.PI + 0.25, 30), [-15, -8]]);
  // the neighbour's red herringbone drive, with a grey border
  draw('red', [[-13.6, -2.6], [-5.5, -2.6], [-5.5, -6.4], [-13.6, -6.4]]);
  draw('pav', [[-13.6, -2.55], [-5.45, -2.55], [-5.45, -6.45]], 0.22);
  // our drive: worn gravel, finished at the turning head with a curved red border
  draw('grv', [[-3.05, 5.35], [3.05, 5.35], ...Array.from({ length: 17 }, (_, i) => { const t = 1 - i / 16; return [mix(-3.05, 3.05, t), -2.95 - Math.sin(t * Math.PI) * 1.0]; })]);
  const mouth = [[-3.25, -3.0], ...Array.from({ length: 17 }, (_, i) => { const t = i / 16; return [mix(-3.25, 3.25, t), -3.0 - Math.sin(t * Math.PI) * 1.05]; }), [3.25, -3.0]];
  draw('brk', mouth, 0.21);
  // borders round the paving by the houses
  draw('brk', [[3.25, -1.2], [8.05, -1.2]], 0.21);
  draw('brk', [[8.05, -6.2], [26, -6.2]], 0.21);
  // the bed between the drive and the garden wall: bark, edged with timber
  draw('bark', [[3.45, 5.5], [8.0, 5.5], [8.0, -0.45], [5.2, -0.45], [3.45, 3.8]]);
  // the front garden: a sandstone landing and path to the door and the side gate
  draw('sand', [[9.5, -1.3], [12.6, -1.3], [12.6, -2.9], [9.5, -2.9]]);
  draw('sand', [[8.2, -2.9], [9.5, -2.9], [9.5, 1.75], [8.2, 1.75]]);
  draw('sand', [[10.3, -2.9], [11.7, -2.9], [11.7, -6.2], [10.3, -6.2]]);
  draw('soil', [[11.9, -2.3], [15.4, -2.3], [15.4, -4.7], [11.9, -4.7]]);
  draw('soil', [[8.5, -2.95], [10.15, -2.95], [10.15, -4.2], [8.5, -4.2]]);
  // the patio at the back of the house, and a bed along the far wall
  draw('sand', [[13.2, 6.6], [20.8, 6.6], [20.8, 9.6], [13.2, 9.6]]);
  draw('sand', [[9.2, 4.4], [13.4, 4.4], [13.4, 7.2], [9.2, 7.2]]);
  draw('bark', [[3.1, 11.6], [4.6, 11.6], [4.6, 21.2], [3.1, 21.2]]);
  draw('soil', [[13.2, 9.6], [16.4, 9.6], [16.4, 10.6], [14.4, 10.6], [14.4, 11.5], [13.2, 11.5]]);
  // the neighbour's planter is filled with slate chippings
  draw('slate', [[-5.25, -2.55], [-3.4, -2.55], [-3.4, 4.6], [-5.25, 4.6]]);
  const tex = cv.map(({ c }) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4; return t; });
  return tex;
}

// woods and town densities over the wider land (for the ground's colour under them)
function landMap(L) {
  const S = LAND.res, data = new Uint8Array(S * S * 4);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const x = C.x - LAND.half + (i + 0.5) / S * LAND.half * 2, z = C.z - LAND.half + (j + 0.5) / S * LAND.half * 2, k = (j * S + i) * 4;
    data[k] = L.woods(x, z) * 255; data[k + 1] = L.town(x, z) * 255; data[k + 3] = 255;
  }
  const t = dataTex(data, S, S, { srgb: false, aniso: 1 });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// ------------------------------------------------------------------ ground
function groundMesh(L) {
  const pos = [], idx = [], seg = 300, radii = [];
  for (let r = 0; r < 64; r += r < 3 ? 0.6 : 0.8) radii.push(r);
  for (let r = 64; r < 6500; r *= 1.045) radii.push(r);
  for (const r of radii) for (let s = 0; s <= seg; s++) {
    const a = s / seg * Math.PI * 2, x = C.x + Math.cos(a) * r, z = C.z + Math.sin(a) * r;
    pos.push(x, L.H(x, z), z);
  }
  const S = seg + 1;
  for (let i = 0; i < radii.length - 1; i++) for (let s = 0; s < seg; s++) { const a = i * S + s, b = a + S; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// fallen leaves, scattered in cells (GLSL); dens is the share of cells with a leaf
const LEAF_GLSL = `
  float lh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  vec4 leafAt(vec2 p, float dens) {
    vec2 c = floor(p / .085), f = fract(p / .085) - .5;
    float h = lh(c); if (h > dens) return vec4(0.);
    float a = lh(c + 7.1) * 6.283; vec2 o = (vec2(lh(c + 1.3), lh(c + 2.7)) - .5) * .32;
    vec2 q = f - o; q = mat2(cos(a), -sin(a), sin(a), cos(a)) * q;
    float r = length(q / vec2(.3, .17)), cov = 1. - smoothstep(.75, 1., r);
    float k = lh(c + 5.3);
    vec3 col = k < .3 ? vec3(.55, .33, .09) : k < .55 ? vec3(.68, .5, .14) : k < .8 ? vec3(.38, .2, .08) : vec3(.56, .17, .06);
    return vec4(col * (.75 + .45 * lh(c + 9.)), cov);
  }
  vec4 leaves(vec2 p, float dens) {
    vec4 a = leafAt(p, dens), b = leafAt(p * 1.13 + vec2(.37, .71), dens * .8);
    return mix(a, b, b.a * (1. - a.a * .5));
  }`;
function groundMaterial(T, SP, landT) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0, envMapIntensity: 0.3 });
  m.userData.key = 'home-ground';
  return atmo(m, (sh) => {
    Object.assign(sh.uniforms, {
      tAlb: { value: T.alb }, tNrm: { value: T.nrm }, tSpA: { value: SP[0] }, tSpB: { value: SP[1] }, tSpC: { value: SP[2] }, tLand: { value: landT },
      spRect: { value: new THREE.Vector4(SPLAT.x0, SPLAT.z0, SPLAT.size, SPLAT.size) }, landRect: { value: new THREE.Vector4(C.x - LAND.half, C.z - LAND.half, LAND.half * 2, LAND.half * 2) },
    });
    sh.fragmentShader = `uniform highp sampler2DArray tAlb, tNrm; uniform sampler2D tSpA, tSpB, tSpC, tLand; uniform vec4 spRect, landRect;
      vec3 gPert = vec3(0.); float gRough = .95;
      float h1(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1., 0.)), f.x), mix(h1(i + vec2(0., 1.)), h1(i + vec2(1., 1.)), f.x), f.y); }
      ${LEAF_GLSL}
      ` + sh.fragmentShader.replace('#include <map_fragment>', `
        vec3 wp = vAtmoWP; float camD = length(wp - cameraPosition);
        vec2 gx = dFdx(wp.xz), gy = dFdy(wp.xz);
        // texture lookups: layer, scale (m), rotated 45 degrees or not
        #define LYR(L, S) textureGrad(tAlb, vec3(wp.xz / S, L), gx / S, gy / S)
        #define NRM(L, S) textureGrad(tNrm, vec3(wp.xz / S, L), gx / S, gy / S)
        const mat2 R45 = mat2(.7071, .7071, -.7071, .7071);
        vec2 hb = R45 * wp.xz;
        #define HB(T, L) textureGrad(T, vec3(hb / 1.6, L), (R45 * gx) / 1.6, (R45 * gy) / 1.6)
        vec2 su = (wp.xz - spRect.xy) / spRect.zw;
        float inS = step(0., su.x) * step(su.x, 1.) * step(0., su.y) * step(su.y, 1.);
        vec3 sA = smoothstep(.3, .7, texture2D(tSpA, su).rgb) * inS, sB = smoothstep(.3, .7, texture2D(tSpB, su).rgb) * inS, sC = smoothstep(.3, .7, texture2D(tSpC, su).rgb) * inS;
        float wLawn = max(0., 1. - sA.r - sA.g - sA.b - sB.r - sB.g - sB.b - sC.r - sC.g - sC.b);
        float m1 = fract(sin(dot(floor(wp.xz / 3.), vec2(12.9, 78.2))) * 437.5);
        // lawn, and the land beyond: grass, with fields, woods and the town far off
        vec3 g1 = LYR(5., 1.3).rgb, g2 = LYR(5., 7.).rgb;
        vec3 grass = mix(g1, g2, smoothstep(10., 60., camD) * .8);
        vec2 lu = (wp.xz - landRect.xy) / landRect.zw; vec4 land = texture2D(tLand, lu);
        vec2 fq = vec2(dot(wp.xz, vec2(.9, .44)), dot(wp.xz, vec2(-.44, .9))) / vec2(190., 140.);
        vec2 cell = floor(fq); float hh = h1(cell);
        vec3 field = hh < .5 ? grass * mix(.85, 1.08, h1(cell + 3.)) : hh < .72 ? vec3(.5, .45, .28) : hh < .86 ? vec3(.34, .27, .19) : grass * vec3(1.1, 1.05, .8);
        float edge = min(min(fract(fq.x), 1. - fract(fq.x)) * 190., min(fract(fq.y), 1. - fract(fq.y)) * 140.);
        field = mix(field * .5, field, smoothstep(2., 6., edge));
        float farK = smoothstep(80., 200., length(wp.xz - vec2(${C.x.toFixed(1)}, ${C.z.toFixed(1)})));
        vec3 lawn = mix(grass, field, farK);
        lawn = mix(lawn, vec3(.24, .2, .13), land.r * farK * .85);                  // woodland floor
        lawn = mix(lawn, vec3(.42, .4, .36), land.g * farK * .8);                   // the town
        vec3 col = lawn * wLawn, nm = NRM(5., 1.3).xyz * wLawn; float rough = .96 * wLawn, leafD = .22 * wLawn;
        if (sA.r > .001) { vec3 c = HB(tAlb, 0.).rgb; c *= mix(.9, 1.06, m1); c = mix(c, c * vec3(.86, .92, .8), smoothstep(.36, .3, dot(c, vec3(.33))) * .6);
          col += c * sA.r; nm += HB(tNrm, 0.).xyz * sA.r; rough += .82 * sA.r; leafD += .07 * sA.r; }
        if (sB.b > .001) { vec3 c = HB(tAlb, 0.).rgb; c = c * vec3(1.32, .62, .48) * mix(.85, 1.1, h1(floor(hb / .1)));
          col += c * sB.b; nm += HB(tNrm, 0.).xyz * sB.b; rough += .8 * sB.b; leafD += .06 * sB.b; }
        if (sA.g > .001) {   // the drive: two worn tracks, grass and moss down the middle and at the edges
          vec3 c = LYR(1., 2.).rgb; float tx = abs(wp.x);
          float track = exp(-pow((tx - .8) / .3, 2.));
          float nz = vn(wp.xz * 2.3) * .6 + vn(wp.xz * 9.) * .4;
          float mid = (1. - smoothstep(.2, .55, tx + (nz - .5) * .3)) * smoothstep(.35, .6, nz) + smoothstep(.75, .9, vn(wp.xz * 1.4 + 5.)) * .5;
          float side = smoothstep(2.3, 3.0, tx + (nz - .5) * .7) + smoothstep(.6, 1., wp.z - 4.7 + (nz - .5) * .8);
          c = mix(c, c * 1.1 + .03, track * .5);
          c = mix(c, LYR(5., 1.3).rgb * .9, clamp(mid * .8 + side, 0., 1.));
          col += c * sA.g; nm += mix(NRM(1., 2.).xyz, NRM(5., 1.3).xyz, mid) * sA.g; rough += .92 * sA.g; leafD += .16 * sA.g; }
        if (sB.r > .001) { col += LYR(3., 1.4).rgb * sB.r; nm += NRM(3., 1.4).xyz * sB.r; rough += .95 * sB.r; leafD += .3 * sB.r; }
        if (sB.g > .001) { col += LYR(4., 2.4).rgb * sB.g; nm += NRM(4., 2.4).xyz * sB.g; rough += .75 * sB.g; leafD += .06 * sB.g; }
        if (sC.r > .001) { col += LYR(7., 1.6).rgb * sC.r; nm += NRM(7., 1.6).xyz * sC.r; rough += .8 * sC.r; leafD += .05 * sC.r; }
        if (sC.g > .001) { col += LYR(6., 1.5).rgb * sC.g; nm += NRM(6., 1.5).xyz * sC.g; rough += .97 * sC.g; leafD += .2 * sC.g; }
        if (sC.b > .001) { vec3 c = LYR(1., .9).rgb * vec3(.55, .58, .62); col += c * sC.b; nm += NRM(1., .9).xyz * sC.b; rough += .7 * sC.b; leafD += .1 * sC.b; }
        // autumn leaves underfoot (fading out with distance)
        float near = 1. - smoothstep(14., 30., camD);
        vec4 lf = leaves(wp.xz, leafD * (.6 + .8 * fract(sin(dot(floor(wp.xz / 2.3), vec2(3.1, 7.7))) * 91.7)));
        col = mix(col, lf.rgb, lf.a * near);
        col = mix(col, col * vec3(1.04, .96, .84), leafD * (1. - near) * .6);
        rough = mix(rough, .85, lf.a * near);
        nm = normalize(nm * 2. - vec3(1., 1., 1.) * (wLawn + sA.r + sA.g + sA.b + sB.r + sB.g + sB.b + sC.r + sC.g + sC.b) + vec3(0., 0., .001));
        gPert = vec3(nm.x, 0., nm.y) * .6 * (1. - farK);
        gRough = rough;
        diffuseColor.rgb *= col;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = normalize(normal + (viewMatrix * vec4(gPert, 0.)).xyz);');
  });
}

// the lane: a ribbon of asphalt draped on the land, with concrete kerbs
function laneGeometry(L) {
  const curve = new THREE.CatmullRomCurve3(LANE.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  const len = curve.getLength(), n = Math.round(len / 0.5), pts = curve.getSpacedPoints(n);
  const W = 2.75, pos = [], uv = [], idx = [], kerbs = [], cols = [-W - 0.4, -W, -W * 0.4, 0, W * 0.4, W, W + 0.4];
  for (let i = 0; i <= n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n, i + 1)], tx = b.x - a.x, tz = b.z - a.z, l = Math.hypot(tx, tz);
    const nx = -tz / l, nz = tx / l, p = pts[i];
    for (const u of cols) {
      const x = p.x + nx * u, z = p.z + nz * u;
      pos.push(x, L.H(x, z) + (Math.abs(u) > W ? 0.005 : 0.035), z); uv.push(u, i * len / n);
    }
    // kerbs every 0.9 m, from where the lane leaves the turning head
    if (i % 2 === 0 && p.x > 9.5) for (const sgn of [-1, 1]) {
      const x = p.x + nx * (W + 0.07) * sgn, z = p.z + nz * (W + 0.07) * sgn, y = L.H(x, z);
      const kb = new THREE.BoxGeometry(0.13, 0.26, 0.9); kb.rotateY(Math.atan2(tx, tz)); kb.translate(x, y + 0.03, z); kerbs.push(kb);
    }
  }
  const C7 = cols.length;
  for (let i = 0; i < n; i++) for (let c = 0; c < C7 - 1; c++) { const a = i * C7 + c, b = a + C7; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  if (g.attributes.normal.getY(C7 + 3) < 0) { for (let k = 0; k < idx.length; k += 3) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; } g.setIndex(idx); g.computeVertexNormals(); }
  return { road: g, kerbs: merge(kerbs) };
}
function laneMaterial(T) {
  const m = new THREE.MeshStandardMaterial({ map: T.asphalt.map, normalMap: T.asphalt.normal, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.8, metalness: 0, envMapIntensity: 0.6 });
  m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -4;
  m.userData.key = 'home-lane';
  return atmo(m, (sh) => {
    sh.fragmentShader = `float lRough = .8;\n${LEAF_GLSL}\n` + sh.fragmentShader.replace('#include <map_fragment>', `
      vec2 lu = vMapUv; vec3 wp = vAtmoWP; float camD = length(wp - cameraPosition);
      vec3 col = texture2D(map, wp.xz / 3.).rgb;
      float m = fract(sin(dot(floor(wp.xz / 4.), vec2(12.9, 78.2))) * 437.5);
      col *= mix(.88, 1.06, m);
      // the verges are grass beyond the kerbs
      float verge = smoothstep(2.78, 2.86, abs(lu.x));
      // wet after rain: darker, and shining in patches
      float wet = smoothstep(.35, .7, sin(wp.x * .21 + wp.z * .13) * .5 + .5 + (m - .5) * .4) * (1. - verge);
      col *= 1. - wet * .3; lRough = mix(.75, .22, wet);
      // leaves gather at the kerbs
      float dens = mix(.06, .5, smoothstep(1.6, 2.7, abs(lu.x)));
      vec4 lf = leaves(wp.xz, dens); float near = 1. - smoothstep(14., 34., camD);
      col = mix(col, lf.rgb, lf.a * near); lRough = mix(lRough, .8, lf.a);
      col = mix(col, vec3(.25, .3, .14), verge);
      diffuseColor.rgb *= col;`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = lRough;');
  });
}

// ------------------------------------------------------------------ material textures
function brickSurface(seed, { tileW = 2.25, tileH = 1.5, cols = 10, rows = 20, base, mortar = [178, 170, 156], vary = 0.13, blue = 0, headerEvery = 0, stack = false, wear = 0, size = 512 }) {
  const r = rng(seed), N = noise(seed), tone = Array.from({ length: 4096 }, () => r());
  const bw = tileW / cols, bh = tileH / rows;
  const data = new Uint8Array(size * size * 4), H = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, row = Math.floor(v * rows), fy = v * rows - row;
    const header = headerEvery && row % headerEvery === headerEvery - 1, per = header ? cols * 2 : cols;
    const off = stack ? 0 : header ? 0.25 : (row % 2) * 0.5, bx = u * per + off, col = Math.floor(bx), fx = bx - col;
    const lw = (header ? bw / 2 : bw), d = Math.min(fx * lw, (1 - fx) * lw, fy * bh, (1 - fy) * bh);
    const j = 1 - sstep(0.004, 0.007, d), id = (row * 31 + (((col % per) + per) % per) * 17 + (header ? 999 : 0)) & 4095, t = tone[id];
    const sp = N.t(u * 160, v * 160, 160), sp2 = N.t(u * 40, v * 40, 40);
    let R = base[0] * (1 + (t - 0.5) * vary * 2) + sp * 10 + sp2 * 6, G = base[1] * (1 + (t - 0.5) * vary * 1.6) + sp * 6 + sp2 * 4, B = base[2] * (1 + (t - 0.5) * vary) + sp * 5;
    if (blue && tone[(id * 7 + 3) & 4095] < blue) { const k = 0.6 + t * 0.5; R = 62 * k; G = 56 * k; B = 64 * k; }
    if (wear) { const w = sstep(0.4, 0.8, N.t(u * 10, v * 10, 10) * 0.5 + 0.5) * wear; R = mix(R, R * 0.8 + 20, w); G = mix(G, G * 0.85 + 22, w); B = mix(B, B * 0.9 + 22, w); }
    const i = y * size + x, mo = 1 + sp * 0.05;
    data[i * 4] = clamp(mix(R, mortar[0] * mo, j), 0, 255); data[i * 4 + 1] = clamp(mix(G, mortar[1] * mo, j), 0, 255); data[i * 4 + 2] = clamp(mix(B, mortar[2] * mo, j), 0, 255); data[i * 4 + 3] = 255;
    H[i] = (1 - j) * (0.7 + sp * 0.08) + sp2 * 0.05;
  }
  return { map: dataTex(data, size, size), normal: normalTex(H, size, size, 3), tileW, tileH };
}
function surfaceTex(size, fn, strength = 2.5) {
  const data = new Uint8Array(size * size * 4), H = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const c = fn(x / size, y / size), i = y * size + x;
    data[i * 4] = clamp(c[0], 0, 255); data[i * 4 + 1] = clamp(c[1], 0, 255); data[i * 4 + 2] = clamp(c[2], 0, 255); data[i * 4 + 3] = 255; H[i] = c[3];
  }
  return { map: dataTex(data, size, size), normal: normalTex(H, size, size, strength) };
}
function renderTex(seed, rgb) {
  const N = noise(seed);
  return surfaceTex(256, (u, v) => {
    const a = N.t(u * 90, v * 90, 90), b = N.t(u * 7, v * 7, 7), s = N.t(u * 40, v * 3, 40);
    const k = 1 + a * 0.03 + b * 0.04 + s * 0.02;
    return [rgb[0] * k, rgb[1] * k, rgb[2] * k, a * 0.6 + b * 0.2];
  }, 1.5);
}
// concrete interlocking roof tiles: 300 mm wide, 330 mm gauge, broken bond; lichen and moss
function tileTex(seed, base) {
  const N = noise(seed), r = rng(seed), tone = Array.from({ length: 256 }, () => r());
  const spots = Array.from({ length: 70 }, () => [r(), r(), 0.004 + r() * r() * 0.016, r()]);
  return surfaceTex(512, (u, v) => {
    const row = Math.floor(v * 8), fy = v * 8 - row, bx = u * 8 + (row % 2) * 0.5, col = Math.floor(bx), fx = bx - col;
    const t = tone[(row * 8 + (col % 8)) & 255];
    const butt = sstep(0.0, 0.05, fy), shade = 0.62 + 0.38 * sstep(1, 0.8, fy);
    const roll = Math.sin(fx * Math.PI * 2) * 0.06;
    let k = (0.85 + t * 0.3) * shade * (fx < 0.02 || fx > 0.98 ? 0.55 : 1) + N.t(u * 120, v * 120, 120) * 0.05;
    let R = base[0] * k, G = base[1] * k, B = base[2] * k;
    // lichen rings and moss in the laps
    for (const [cx, cy, rad, kind] of spots) {
      let dx = Math.abs(u - cx); dx = Math.min(dx, 1 - dx); let dy = Math.abs(v - cy); dy = Math.min(dy, 1 - dy);
      const d = Math.hypot(dx, dy) / rad; if (d > 1) continue;
      const ring = kind < 0.6 ? sstep(0.5, 0.8, d) * (1 - sstep(0.9, 1, d)) + (1 - sstep(0.2, 0.4, d)) * 0.6 : 1 - sstep(0.7, 1, d);
      const lc = kind < 0.6 ? [205, 204, 190] : kind < 0.85 ? [150, 150, 96] : [120, 128, 70];
      R = mix(R, lc[0], ring * 0.85); G = mix(G, lc[1], ring * 0.85); B = mix(B, lc[2], ring * 0.85);
    }
    const moss = sstep(0.55, 0.8, N.t(u * 14, v * 14, 14) * 0.5 + 0.5) * sstep(0.75, 1, fy);
    R = mix(R, 74, moss * 0.6); G = mix(G, 86, moss * 0.6); B = mix(B, 44, moss * 0.6);
    return [R, G, B, (1 - fy) * 0.8 * butt + roll];
  }, 4);
}
function woodTex(seed, rgb, boardH, vertical = false) {
  const N = noise(seed);
  return surfaceTex(256, (u, v) => {
    const a = vertical ? u : v, b = vertical ? v : u;
    const f = (a * (1 / boardH)) % 1, gap = sstep(0, 0.04, f) * sstep(1, 0.96, f);
    const grain = N.t(b * 3, a * 60, 3) * 0.5 + N.t(b * 9, a * 160, 9) * 0.3;
    const k = (0.82 + grain * 0.2) * (0.45 + 0.55 * gap);
    return [rgb[0] * k, rgb[1] * k, rgb[2] * k, gap + grain * 0.2];
  }, 2.5);
}
function garageDoorTex() {
  const N = noise(441);
  return surfaceTex(512, (u, v) => {
    const rib = (u * 39) % 1, groove = 1 - sstep(0.0, 0.12, rib) * sstep(1, 0.88, rib);
    const edge = sstep(0, 0.02, v) * sstep(1, 0.985, v) * sstep(0, 0.008, u) * sstep(1, 0.992, u);
    const dirt = sstep(0.2, 0, v) * 0.15 + N.t(u * 20, v * 6, 20) * 0.02;
    let k = (0.95 - groove * 0.12) * (0.75 + 0.25 * edge) - dirt;
    // the handle and lock
    const hd = Math.hypot((u - 0.5) * 4.3, (v - 0.2) * 2.05);
    if (hd < 0.035) k = 0.25;
    return [236 * k, 236 * k, 232 * k, groove * -0.6 + edge * 0.3];
  }, 3);
}
function doorTex(kind) {
  return canvasTex(256, 512, (g, w, h) => {
    g.fillStyle = '#f2f1ec'; g.fillRect(0, 0, w, h);
    const panel = (x, y, pw, ph) => { g.strokeStyle = '#d4d3cc'; g.lineWidth = 6; g.strokeRect(x, y, pw, ph); g.strokeStyle = '#fbfbf8'; g.lineWidth = 2; g.strokeRect(x + 5, y + 5, pw - 10, ph - 10); };
    if (kind === 'front') {
      panel(34, 330, 188, 140);
      g.save(); g.beginPath(); g.ellipse(128, 170, 62, 118, 0, 0, Math.PI * 2); g.fillStyle = '#d7d5cc'; g.fill();
      g.beginPath(); g.ellipse(128, 170, 52, 108, 0, 0, Math.PI * 2); g.clip();
      const gr = g.createLinearGradient(0, 60, 0, 280); gr.addColorStop(0, '#2a3440'); gr.addColorStop(1, '#151a20'); g.fillStyle = gr; g.fillRect(60, 50, 140, 240);
      g.strokeStyle = 'rgba(160,150,120,.8)'; g.lineWidth = 3;
      for (let k = 0; k < 6; k++) { g.beginPath(); g.ellipse(128, 170, 14 + k * 8, 30 + k * 16, 0, 0, Math.PI * 2); g.stroke(); }
      g.fillStyle = 'rgba(180,200,220,.25)'; g.beginPath(); g.ellipse(110, 120, 12, 40, 0.3, 0, Math.PI * 2); g.fill();
      g.restore();
      g.fillStyle = '#b8964a'; g.fillRect(88, 300, 80, 16); g.fillRect(36, 250, 10, 46); g.fillRect(30, 262, 22, 8);
    } else {
      panel(34, 300, 188, 170);
      g.fillStyle = '#d7d5cc'; g.fillRect(30, 36, 196, 236);
      const gr = g.createLinearGradient(0, 40, 0, 270); gr.addColorStop(0, '#36414c'); gr.addColorStop(1, '#1a2028'); g.fillStyle = gr; g.fillRect(40, 46, 176, 216);
      g.fillStyle = '#9a9a96'; g.fillRect(36, 270, 10, 40);
    }
  }, { aniso: 4 });
}
function glassTex() {
  return canvasTex(128, 128, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#1c232b'); gr.addColorStop(1, '#2c3036'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    // net curtains and drapes, a little light from inside
    g.fillStyle = 'rgba(220,214,200,.32)'; for (let x = 0; x < w; x += 6) g.fillRect(x, 0, 3, h);
    g.fillStyle = 'rgba(120,96,80,.55)'; g.fillRect(0, 0, 16, h); g.fillRect(w - 16, 0, 16, h);
    g.fillStyle = 'rgba(255,230,190,.08)'; g.fillRect(30, 40, 60, 60);
  }, { aniso: 4 });
}
function awningTex() {
  return canvasTex(256, 64, (g, w, h) => {
    for (let x = 0; x < w; x += 32) { g.fillStyle = '#e8e2cf'; g.fillRect(x, 0, 16, h); g.fillStyle = '#8d918c'; g.fillRect(x + 16, 0, 16, h); }
    g.fillStyle = 'rgba(0,0,0,.15)'; g.fillRect(0, h - 10, w, 10);
  }, { aniso: 4 });
}
function ivyTex() {
  return canvasTex(256, 256, (g, w, h) => {
    const r = rng(451); g.clearRect(0, 0, w, h);
    for (let k = 0; k < 520; k++) {
      const x = r() * w, y = r() * h, s = 5 + r() * 7, a = r() * 6.28, t = r();
      const cx = w / 2, cy = h / 2; if (Math.hypot((x - cx) / (w * 0.5), (y - cy) / (h * 0.5)) > 0.95 + r() * 0.1) continue;
      g.save(); g.translate(x, y); g.rotate(a);
      g.fillStyle = t < 0.5 ? '#2f4a22' : t < 0.85 ? '#3e5c2a' : '#5b6e30';
      g.beginPath(); g.moveTo(0, -s); g.lineTo(s * 0.8, -s * 0.1); g.lineTo(s * 0.5, s * 0.7); g.lineTo(0, s * 0.4); g.lineTo(-s * 0.5, s * 0.7); g.lineTo(-s * 0.8, -s * 0.1); g.closePath(); g.fill();
      g.restore();
    }
  }, { aniso: 4 });
}
function bladeTex() {
  return canvasTex(128, 256, (g, w, h) => {
    const r = rng(461); g.clearRect(0, 0, w, h);
    for (let k = 0; k < 70; k++) {
      const x0 = w * (0.3 + r() * 0.4), lean = (r() - 0.5) * w * 0.9, top = h * (0.05 + r() * 0.4);
      g.strokeStyle = `rgba(${200 + r() * 55},${200 + r() * 55},${190 + r() * 50},1)`; g.lineWidth = 1.5 + r() * 2;
      g.beginPath(); g.moveTo(x0, h); g.quadraticCurveTo(x0 + lean * 0.3, h * 0.5, x0 + lean, top); g.stroke();
    }
  }, { aniso: 4 });
}

// ------------------------------------------------------------------ geometry helpers
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
/** Box with uvs in metres on every face (less an offset, so a pattern can start at an edge). */
function boxM(x0, x1, y0, y1, z0, z1, ou = 0, ov = 0) {
  const g = new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), X = p.getX(i), Y = p.getY(i), Z = p.getZ(i);
    if (ay > 0.5) uv.setXY(i, X - ou, Z); else if (ax > 0.5) uv.setXY(i, Z - ou, Y - ov); else uv.setXY(i, X - ou, Y - ov);
  }
  return g;
}
const boxAt = (x, y, z, w, h, d, ry = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (ry) g.rotateY(ry); return g.translate(x, y, z); };
/** A bar from p0 to p1: a thick (across, kept horizontal) by b deep. */
function bar(p0, p1, a, b) {
  const d = p1.clone().sub(p0), len = d.length();
  const g = new THREE.BoxGeometry(a, b, len);
  g.applyMatrix4(new THREE.Matrix4().lookAt(p0, p1, Math.abs(d.y / len) > 0.98 ? V3(1, 0, 0) : V3(0, 1, 0)));
  return g.translate((p0.x + p1.x) / 2, (p0.y + p1.y) / 2, (p0.z + p1.z) / 2);
}
/** Convex polygon, uv = (p.a1, p.a2) in metres, turned to face `out`. */
function poly(pts, a1, a2, out) {
  const e1 = pts[1].clone().sub(pts[0]), e2 = pts[2].clone().sub(pts[0]);
  if (e1.cross(e2).dot(out) < 0) pts = pts.slice().reverse();
  const pos = [], uv = [];
  for (let i = 1; i < pts.length - 1; i++) for (const p of [pts[0], pts[i], pts[i + 1]]) { pos.push(p.x, p.y, p.z); uv.push(p.dot(a1), p.dot(a2)); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
/** Points every `step` m along a polyline [[x, z], ...], with the heading. */
function along(pts, step) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / step));
    for (let k = 0; k < n; k++) { const t = k / n; out.push([mix(ax, bx, t), mix(az, bz, t), Math.atan2(bx - ax, bz - az)]); }
  }
  const [lx, lz] = pts[pts.length - 1], [px, pz] = pts[pts.length - 2];
  out.push([lx, lz, Math.atan2(lx - px, lz - pz)]);
  return out;
}

class Parts {
  constructor() { this.G = {}; }
  add(k, g) { if (g) (this.G[k] || (this.G[k] = [])).push(g); return g; }
  group(M, name) {
    const grp = new THREE.Group();
    for (const [k, l] of Object.entries(this.G)) { const me = new THREE.Mesh(merge(l), M[k]); me.name = name; grp.add(me); }
    return grp;
  }
}
/**
 * A wall's frame: local x runs a -> b, y up from y0, z into the wall; the outside faces local -z,
 * which is to the left of a -> b seen from above.
 */
function wallFrame(ax, az, bx, bz, y0) {
  const len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len;
  const m = new THREE.Matrix4().set(ux, 0, -uz, ax, 0, 1, 0, y0, uz, 0, ux, az, 0, 0, 0, 1);
  return {
    len, m,
    T: (g) => g.applyMatrix4(m),
    box: (x0, x1, y0_, y1, z0, z1, ou, ov) => boxM(x0, x1, y0_, y1, z0, z1, ou, ov).applyMatrix4(m),
    bar: (x0, y0_, x1, y1, a, b, z) => bar(V3(x0, y0_, z), V3(x1, y1, z), a, b).applyMatrix4(m),
  };
}
function holedWall(F, h, holes, t = 0.28) {
  const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(F.len, 0); s.lineTo(F.len, h); s.lineTo(0, h); s.closePath();
  for (const [a, b, c, d] of holes) { const p = new THREE.Path(); p.moveTo(a, c); p.lineTo(b, c); p.lineTo(b, d); p.lineTo(a, d); p.closePath(); s.holes.push(p); }
  return F.T(new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false }));
}
function gableTri(F, w, rise, t = 0.28) {
  const s = new THREE.Shape(); s.moveTo(0, -0.1); s.lineTo(w, -0.1); s.lineTo(w / 2, rise - 0.1); s.closePath();
  return F.T(new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false }));
}
/** A uPVC window set in an opening (recessed), or proud of a plain wall (recess < 0). */
function windowUnit(B, F, a, b, c, d, { panes = 2, transom = false, frame = 'upvc', sill = 'upvc', header = null, recess = 0.09 } = {}) {
  const fw = 0.065, z0 = recess, z1 = recess + 0.07;
  B.add(frame, F.box(a, b, c, c + fw, z0, z1)); B.add(frame, F.box(a, b, d - fw, d, z0, z1));
  B.add(frame, F.box(a, a + fw, c + fw, d - fw, z0, z1)); B.add(frame, F.box(b - fw, b, c + fw, d - fw, z0, z1));
  for (let i = 1; i < panes; i++) { const x = a + (b - a) * i / panes; B.add(frame, F.box(x - 0.035, x + 0.035, c + fw, d - fw, z0, z1)); }
  if (transom) { const y = d - (d - c) * 0.3; B.add(frame, F.box(a + fw, b - fw, y - 0.03, y + 0.03, z0, z1)); }
  const gl = new THREE.PlaneGeometry(b - a - 0.08, d - c - 0.08); gl.rotateY(Math.PI); gl.translate((a + b) / 2, (c + d) / 2, z0 + 0.035);
  B.add('glass', F.T(gl));
  if (sill) B.add(sill, F.box(a - 0.05, b + 0.05, c - 0.05, c, Math.min(-0.05, recess - 0.06), recess + 0.03));
  if (header) B.add(header, F.box(a - 0.1, b + 0.1, d, d + 0.225, -0.012, 0.03, a - 0.1, d));
}
function doorUnit(B, F, a, b, c, d, key, { recess = 0.1, frame = 'upvc' } = {}) {
  const fw = 0.07, z0 = recess, z1 = recess + 0.08;
  B.add(frame, F.box(a, b, d - fw, d, z0, z1)); B.add(frame, F.box(a, a + fw, c, d - fw, z0, z1)); B.add(frame, F.box(b - fw, b, c, d - fw, z0, z1));
  const p = new THREE.PlaneGeometry(b - a - 2 * fw, d - c - fw); p.rotateY(Math.PI); p.translate((a + b) / 2, (c + d - fw) / 2, z0 + 0.04);
  B.add(key, F.T(p));
}
/** A gable roof: ridge along x or z, over a footprint centred at cx, cz (half sizes hl along, ha across). */
function gableRoof(B, { cx, cz, along, hl, ha, yE, rise, ov = 0.35, ovG = 0.26, ext = [0, 0], barges = [true, true], tile = 'tiles', fascia = 'fascia', gutter = 'gutter', under = 'soffit', skip = null }) {
  const A = along === 'x' ? V3(1, 0, 0) : V3(0, 0, 1), Bv = along === 'x' ? V3(0, 0, 1) : V3(1, 0, 0), up = V3(0, 1, 0);
  const Pt = (a, b, y) => V3(cx + A.x * a + Bv.x * b, y, cz + A.z * a + Bv.z * b);
  const la0 = -(hl + ovG + ext[0]), la1 = hl + ovG + ext[1], be = ha + ov, yEo = yE - ov * rise / ha, yR = yE + rise;
  for (const sg of [-1, 1]) {
    const q = [Pt(la0, sg * be, yEo), Pt(la1, sg * be, yEo), Pt(la1, 0, yR), Pt(la0, 0, yR)];
    const a2 = Pt(0, 0, yR).sub(Pt(0, sg * be, yEo)).normalize(), out = Bv.clone().multiplyScalar(sg).add(up);
    B.add(tile, poly(q, A, a2, out));
    B.add(under, poly(q.map((p) => p.clone().add(V3(0, -0.07, 0))), A, a2, out.clone().negate()));
    // fascia and gutter along the eaves (skipping where another roof runs over them)
    const segs = (skip && skip[sg]) || [[la0, la1]];
    for (const [s0, s1] of segs) {
      B.add(fascia, bar(Pt(s0, sg * (be + 0.015), yEo - 0.1), Pt(s1, sg * (be + 0.015), yEo - 0.1), 0.03, 0.2));
      B.add(gutter, bar(Pt(s0, sg * (be + 0.08), yEo - 0.14), Pt(s1, sg * (be + 0.08), yEo - 0.14), 0.11, 0.09));
    }
    barges.forEach((on, e) => { if (!on) return; const a = e ? la1 : la0; B.add(fascia, bar(Pt(a + (e ? 0.02 : -0.02), sg * (be + 0.02), yEo - 0.06), Pt(a + (e ? 0.02 : -0.02), 0, yR + 0.04), 0.04, 0.24)); });
  }
  const rg = new THREE.CylinderGeometry(0.11, 0.11, la1 - la0, 8, 1); rg.scale(1, 1, 0.8);
  if (along === 'x') rg.rotateZ(Math.PI / 2); else rg.rotateX(Math.PI / 2);
  const mid = Pt((la0 + la1) / 2, 0, yR); rg.translate(mid.x, yR + 0.01, mid.z); B.add('ridge', rg);
  return yR;
}
function hipRoof(B, { cx, cz, along, hl, ha, yE, rise, ov = 0.4, tile = 'tiles', fascia = 'fascia', gutter = 'gutter', under = 'soffit' }) {
  const A = along === 'x' ? V3(1, 0, 0) : V3(0, 0, 1), Bv = along === 'x' ? V3(0, 0, 1) : V3(1, 0, 0), up = V3(0, 1, 0);
  const Pt = (a, b, y) => V3(cx + A.x * a + Bv.x * b, y, cz + A.z * a + Bv.z * b);
  const be = ha + ov, le = hl + ov, yEo = yE - ov * rise / ha, yR = yE + rise, lr = Math.max(0.01, le - be);
  const faces = [];
  for (const sg of [-1, 1]) {
    faces.push({ q: [Pt(-le, sg * be, yEo), Pt(le, sg * be, yEo), Pt(lr, 0, yR), Pt(-lr, 0, yR)], a1: A, out: Bv.clone().multiplyScalar(sg).add(up), e: [Pt(-le, sg * be, yEo), Pt(le, sg * be, yEo)] });
    faces.push({ q: [Pt(sg * le, -be, yEo), Pt(sg * le, be, yEo), Pt(sg * lr, 0, yR)], a1: Bv, out: A.clone().multiplyScalar(sg).add(up), e: [Pt(sg * le, -be, yEo), Pt(sg * le, be, yEo)] });
  }
  for (const f of faces) {
    const mid = f.e[0].clone().add(f.e[1]).multiplyScalar(0.5), apex = f.q.length === 4 ? f.q[2].clone().add(f.q[3]).multiplyScalar(0.5) : f.q[2];
    const a2 = apex.clone().sub(mid).normalize();
    B.add(tile, poly(f.q, f.a1, a2, f.out));
    B.add(under, poly(f.q.map((p) => p.clone().add(V3(0, -0.07, 0))), f.a1, a2, f.out.clone().negate()));
    const o = f.out.clone().setY(0).normalize();
    B.add(fascia, bar(f.e[0].clone().add(o.clone().multiplyScalar(0.015)).add(V3(0, -0.1, 0)), f.e[1].clone().add(o.clone().multiplyScalar(0.015)).add(V3(0, -0.1, 0)), 0.03, 0.2));
    B.add(gutter, bar(f.e[0].clone().add(o.clone().multiplyScalar(0.08)).add(V3(0, -0.14, 0)), f.e[1].clone().add(o.clone().multiplyScalar(0.08)).add(V3(0, -0.14, 0)), 0.11, 0.09));
  }
  // hip and ridge tiles
  const rt = (p0, p1) => B.add('ridge', bar(p0.clone().add(V3(0, 0.03, 0)), p1.clone().add(V3(0, 0.03, 0)), 0.2, 0.1));
  rt(Pt(-lr, 0, yR), Pt(lr, 0, yR));
  for (const sa of [-1, 1]) for (const sb of [-1, 1]) rt(Pt(sa * le, sb * be, yEo), Pt(sa * lr, 0, yR));
  return yR;
}

// ------------------------------------------------------------------ the house
function homeHouse(M) {
  const B = new Parts(), FL = 0.45, y0 = FL - 0.5;   // floor level; walls start below the ground
  const EA = FL + 4.75, EB = FL + 4.7;               // eaves: main block, door wing
  const hA = EA - y0, hB = EB - y0;
  // -- main block A: x 13.4..20.6, z -2.0..6.6, gables front and back
  // front (facing -z)
  let F = wallFrame(13.4, -2.0, 20.6, -2.0, y0);
  const lift = (h) => h + 0.5;   // heights from the floor -> local
  const frontHoles = [[4.1, 5.9, lift(0.9), lift(2.1)], [1.2, 2.25, lift(0.9), lift(2.1)]];
  B.add('brick', holedWall(F, hA, frontHoles));
  windowUnit(B, F, 4.1, 5.9, lift(0.9), lift(2.1), { panes: 3, header: 'soldier' });
  windowUnit(B, F, 1.2, 2.25, lift(0.9), lift(2.1), { panes: 2, header: 'soldier' });
  // the oriel window upstairs, with its little tiled roof
  {
    const a = 4.4, b = 5.6, c = lift(3.2), d = lift(4.45), p = -0.45;
    B.add('upvc', F.box(a - 0.05, b + 0.05, c - 0.22, c, p - 0.04, 0));
    B.add('upvc', F.box(a, b, c, c + 0.07, p, 0)); B.add('upvc', F.box(a, b, d - 0.07, d, p, 0));
    for (const x of [a, (a + b) / 2, b]) B.add('upvc', F.box(x - 0.035, x + 0.035, c, d, p, p + 0.07));
    for (const x of [a, b]) { B.add('upvc', F.box(x - 0.035, x + 0.035, c, d, -0.07, 0)); const sg = new THREE.PlaneGeometry(0.38, d - c - 0.08); sg.rotateY(x === a ? -Math.PI / 2 : Math.PI / 2); sg.translate(x, (c + d) / 2, p / 2); B.add('glass', F.T(sg)); }
    const gl = new THREE.PlaneGeometry(b - a - 0.06, d - c - 0.08); gl.rotateY(Math.PI); gl.translate((a + b) / 2, (c + d) / 2, p + 0.035); B.add('glass', F.T(gl));
    const yE = d + 0.02, yT = d + 0.5, Fp = (x, y, z) => V3(x, y, z).applyMatrix4(F.m);
    const e0 = Fp(a - 0.1, yE, p - 0.1), e1 = Fp(b + 0.1, yE, p - 0.1), w0 = Fp(a - 0.1, yE, 0), w1 = Fp(b + 0.1, yE, 0), t0 = Fp(a + 0.3, yT, 0), t1 = Fp(b - 0.3, yT, 0);
    const up = V3(0, 1, 0), out = V3(0, 0.6, -1);
    B.add('tiles', poly([e0, e1, t1, t0], V3(1, 0, 0), t0.clone().sub(e0).setX(0).normalize(), out));
    B.add('tiles', poly([e0, t0, w0], V3(0, 0, 1), up, V3(-1, 1, 0)));
    B.add('tiles', poly([e1, w1, t1], V3(0, 0, 1), up, V3(1, 1, 0)));
    B.add('fascia', F.box(a - 0.12, b + 0.12, yE - 0.12, yE, p - 0.12, p - 0.08));
  }
  // the rear (facing +z)
  F = wallFrame(20.6, 6.6, 13.4, 6.6, y0);
  const rear = [[5.4, 6.7, lift(0.9), lift(2.1)], [2.1, 3.7, lift(0), lift(2.1)], [1.1, 1.7, lift(0.9), lift(2.1)], [5.8, 6.2, lift(3.4), lift(4.4)], [4.8, 5.3, lift(3.4), lift(4.4)], [2.1, 3.6, lift(3.3), lift(4.45)]];
  B.add('brick', holedWall(F, hA, rear));
  windowUnit(B, F, 5.4, 6.7, lift(0.9), lift(2.1), { panes: 3, header: 'soldier' });
  windowUnit(B, F, 1.1, 1.7, lift(0.9), lift(2.1), { panes: 1, header: 'soldier' });
  windowUnit(B, F, 5.8, 6.2, lift(3.4), lift(4.4), { panes: 1 });
  windowUnit(B, F, 4.8, 5.3, lift(3.4), lift(4.4), { panes: 1 });
  windowUnit(B, F, 2.1, 3.6, lift(3.3), lift(4.45), { panes: 2, transom: true });
  // French doors under a striped awning
  {
    const a = 2.1, b = 3.7, c = lift(0), d = lift(2.1), z0 = 0.1;
    windowUnit(B, F, a, b, c + 0.02, d, { panes: 2, sill: null, header: 'soldier', recess: z0 });
    B.add('upvc', F.box(a, b, c, c + 0.1, z0, z0 + 0.08));
    const Fp = (x, y, z) => V3(x, y, z).applyMatrix4(F.m), a0 = Fp(a - 0.25, d + 0.3, 0), a1 = Fp(b + 0.25, d + 0.3, 0), b0 = Fp(a - 0.25, d - 0.05, -0.85), b1 = Fp(b + 0.25, d - 0.05, -0.85);
    B.add('awning', poly([a0, a1, b1, b0], V3(-1, 0, 0), V3(0, 0.3, 1).normalize(), V3(0, 1, 1)));
    B.add('awning', poly([b0, b1, b1.clone().add(V3(0, -0.16, 0)), b0.clone().add(V3(0, -0.16, 0))], V3(-1, 0, 0), V3(0, 1, 0), V3(0, 0, 1)));
    B.add('gutter', F.box(a - 0.3, b + 0.3, d + 0.25, d + 0.4, -0.18, 0));
  }
  B.add('alarm', F.box(4.25, 4.65, lift(4.0), lift(4.45), -0.1, 0));
  // sides: the far side is plain brick, the near side is mostly behind the door wing
  F = wallFrame(20.6, -2.0, 20.6, 6.6, y0);
  B.add('brick', holedWall(F, hA, [[5.9, 6.6, lift(0.9), lift(2.1)]]));
  windowUnit(B, F, 5.9, 6.6, lift(0.9), lift(2.1), { panes: 1, header: 'soldier' });
  F = wallFrame(13.4, 6.6, 13.4, -2.0, y0);
  B.add('brick', holedWall(F, hA, []));
  // the gables: cream render with black timbers (king post and a V of struts), bressumer at the base
  const timberGable = (ax, az, bx, bz, yE, w, rise, kind = 'v') => {
    const G = wallFrame(ax, az, bx, bz, yE);
    B.add('render', gableTri(G, w, rise));
    const tz = -0.03, tw = 0.16;
    B.add('timber', G.box(-0.05, w + 0.05, -0.08, 0.14, -0.05, 0.02));
    B.add('timber', G.box(w / 2 - tw / 2, w / 2 + tw / 2, 0.14, rise - 0.25, tz, 0.02));
    const k = 0.43, ex = w / 2 * k, ey = rise * k;
    if (kind === 'v') { B.add('timber', G.bar(w / 2 - 0.05, 0.2, ex + 0.1, ey, 0.05, tw, tz + 0.025)); B.add('timber', G.bar(w / 2 + 0.05, 0.2, w - ex - 0.1, ey, 0.05, tw, tz + 0.025)); }
    else B.add('timber', G.bar(w / 2 - 0.05, 0.2, ex + 0.1, ey, 0.05, tw, tz + 0.025));
    return G;
  };
  timberGable(13.4, -2.0, 20.6, -2.0, EA, 7.2, 3.0);
  timberGable(20.6, 6.6, 13.4, 6.6, EA, 7.2, 3.0);
  // -- the door wing B: x 9.4..13.4, z -1.3..4.4; ridge along x, gable towards the drive
  F = wallFrame(9.4, -1.3, 13.4, -1.3, y0);
  B.add('brick', holedWall(F, hB, [[1.25, 2.17, lift(0), lift(2.1)], [2.35, 2.85, lift(0.95), lift(2.05)], [3.15, 3.75, lift(3.3), lift(4.4)]]));
  doorUnit(B, F, 1.25, 2.17, lift(0), lift(2.1), 'frontDoor');
  windowUnit(B, F, 2.35, 2.85, lift(0.95), lift(2.05), { panes: 1, header: null });
  windowUnit(B, F, 3.15, 3.75, lift(3.3), lift(4.4), { panes: 1 });
  B.add('soldier', F.box(1.15, 2.95, lift(2.1), lift(2.1) + 0.225, -0.012, 0.03, 1.15, lift(2.1)));
  // the render panel upstairs with its diagonal brace
  B.add('render', F.box(0, 2.95, lift(3.75), hB, -0.02, 0.05));
  B.add('timber', F.box(-0.02, 2.97, lift(3.65), lift(3.82), -0.05, 0.02));
  B.add('timber', F.box(2.85, 3.0, lift(3.65), hB, -0.05, 0.02));
  B.add('timber', F.bar(2.85, hB - 0.1, 0.08, lift(3.85), 0.04, 0.15, -0.04));
  // the porch canopy: a tiled lean-to on black brackets
  {
    const a = 1.0, b = 3.05, yW = lift(2.85), yO = lift(2.4), p = -0.78, Fp = (x, y, z) => V3(x, y, z).applyMatrix4(F.m);
    const q = [Fp(a, yO, p), Fp(b, yO, p), Fp(b, yW, 0), Fp(a, yW, 0)];
    B.add('tiles', poly(q, V3(1, 0, 0), q[3].clone().sub(q[0]).setX(0).normalize(), V3(0, 1, -0.6)));
    B.add('soffit', poly(q.map((v) => v.clone().add(V3(0, -0.06, 0))), V3(1, 0, 0), V3(0, 0, 1), V3(0, -1, 0)));
    B.add('timber', F.box(a - 0.03, b + 0.03, yO - 0.2, yO, p - 0.04, p));
    for (const x of [a + 0.05, b - 0.05]) {
      B.add('timber', bar(Fp(x, yO - 0.08, p), Fp(x, yW - 0.08, 0), 0.08, 0.14));
      B.add('timber', F.bar(x, yW - 0.1, x, lift(1.9), 0.07, 0.07, -0.04));
      B.add('timber', bar(Fp(x, yO - 0.12, p + 0.06), Fp(x, lift(1.95), -0.03), 0.07, 0.07));
    }
    B.add('lamp', F.box(3.0, 3.16, lift(1.6), lift(1.9), -0.14, 0));
  }
  // downpipe at the corner of the two blocks
  B.add('gutter', boxAt(13.33, y0 + hA / 2, -1.42, 0.08, hA, 0.08));
  // side (facing -x, towards the drive): a small window, the satellite dish, the gable
  F = wallFrame(9.4, 4.4, 9.4, -1.3, y0);
  B.add('brick', holedWall(F, hB, [[4.8, 5.3, lift(1.0), lift(2.0)]]));
  windowUnit(B, F, 4.8, 5.3, lift(1.0), lift(2.0), { panes: 1, header: 'soldier' });
  {
    const dish = new THREE.SphereGeometry(0.33, 16, 8, 0, Math.PI * 2, 0, 0.6); dish.rotateX(-Math.PI / 2); dish.rotateY(-2.2);
    dish.translate(9.0, FL + 3.4, -0.7); B.add('dish', dish);
    B.add('dish', bar(V3(9.38, FL + 3.25, -0.9), V3(9.12, FL + 3.35, -0.75), 0.04, 0.04));
  }
  timberGable(9.4, 4.4, 9.4, -1.3, EB, 5.7, 2.4, 'one');
  // rear of the door wing: back door and a window above
  F = wallFrame(13.4, 4.4, 9.4, 4.4, y0);
  B.add('brick', holedWall(F, hB, [[0.45, 1.35, lift(0), lift(2.1)], [1.75, 2.3, lift(0.95), lift(2.05)], [0.5, 1.9, lift(3.3), lift(4.4)]]));
  doorUnit(B, F, 0.45, 1.35, lift(0), lift(2.1), 'backDoor');
  windowUnit(B, F, 1.75, 2.3, lift(0.95), lift(2.05), { panes: 1, header: 'soldier' });
  windowUnit(B, F, 0.5, 1.9, lift(3.3), lift(4.4), { panes: 2 });
  B.add('soldier', F.box(0.35, 1.45, lift(2.1), lift(2.1) + 0.225, -0.012, 0.03, 0.35, lift(2.1)));
  B.add('gutter', boxAt(20.55, y0 + hA / 2, 6.68, 0.08, hA, 0.08));
  // roofs: A's ridge along z, B's along x, running into A's roof
  gableRoof(B, { cx: 17.0, cz: 2.3, along: 'z', hl: 4.3, ha: 3.6, yE: EA, rise: 3.0, skip: { [-1]: [[-4.56, -3.97], [2.47, 4.56]], 1: null } });
  gableRoof(B, { cx: 11.4, cz: 1.55, along: 'x', hl: 2.0, ha: 2.85, yE: EB, rise: 2.4, ext: [0, 2.7], barges: [true, false] });
  // the chimney stack with its cowl
  B.add('brick', boxM(19.2, 19.75, FL + 5.2, FL + 8.0, 0.0, 0.55));
  B.add('cap', boxM(19.12, 19.83, FL + 8.0, FL + 8.1, -0.08, 0.63));
  { const cw = new THREE.CylinderGeometry(0.09, 0.11, 0.35, 10); cw.translate(19.47, FL + 8.28, 0.27); B.add('steel', cw); const hd = new THREE.SphereGeometry(0.16, 10, 6); hd.scale(1, 0.7, 1); hd.translate(19.47, FL + 8.52, 0.27); B.add('steel', hd); }
  return B;
}

// the double garage at the top of the drive
function garage(M) {
  const B = new Parts(), y0 = -0.4, x0 = -2.8, x1 = 2.8, z0 = 5.4, z1 = 11.4, E = 2.45;
  let F = wallFrame(x0, z0, x1, z0, y0);
  B.add('brick', holedWall(F, E - y0, [[0.65, 4.95, 0.4, 2.5]]));
  // the up-and-over door, set back in the opening, with a white frame
  const d = new THREE.PlaneGeometry(4.3, 2.1); d.rotateY(Math.PI); d.translate(2.8, 0.4 + 1.05, 0.14); B.add('garageDoor', F.T(d));
  B.add('upvc', F.box(0.65, 4.95, 2.43, 2.5, 0.05, 0.16)); B.add('upvc', F.box(0.65, 0.71, 0.4, 2.5, 0.05, 0.16)); B.add('upvc', F.box(4.89, 4.95, 0.4, 2.5, 0.05, 0.16));
  B.add('soldier', F.box(0.55, 5.05, 2.5, 2.725, -0.012, 0.03, 0.55, 2.5));
  B.add('cap', F.box(0.6, 5.0, 0.38, 0.42, -0.04, 0.16));
  // a lantern on the left-hand pier
  B.add('timber', F.box(5.15, 5.33, 2.15, 2.45, -0.15, 0)); B.add('lampGlass', F.box(5.17, 5.31, 2.19, 2.4, -0.16, -0.15));
  F = wallFrame(x1, z1, x0, z1, y0); B.add('brick', holedWall(F, E - y0, []));
  F = wallFrame(x1, z0, x1, z1, y0); B.add('brick', holedWall(F, E - y0, []));
  B.add('brick', gableTri(wallFrame(x1, z0, x1, z1, E), z1 - z0, 1.9));
  F = wallFrame(x0, z1, x0, z0, y0); B.add('brick', holedWall(F, E - y0, []));
  B.add('brick', gableTri(wallFrame(x0, z1, x0, z0, E), z1 - z0, 1.9));
  gableRoof(B, { cx: 0, cz: (z0 + z1) / 2, along: 'x', hl: 2.8, ha: 3.0, yE: E, rise: 1.9, ov: 0.3, ovG: 0.18, tile: 'tiles2' });
  B.add('gutter', boxAt(-2.72, (E - 0.2 + y0) / 2, 5.32, 0.08, E - 0.2 - y0, 0.08));
  return B;
}

// garden walls: old red brick with a few dark headers, brick-on-edge coping, and piers
function walls(B, L, list) {
  for (const [ax, az, bx, bz, h] of list) {
    const yb = Math.min(L.H(ax, az), L.H(bx, bz)) - 0.3, top = Math.max(L.H(ax, az), L.H(bx, bz)) + h;
    const len = Math.hypot(bx - ax, bz - az), ang = Math.atan2(bx - ax, bz - az);
    const g = boxM(-0.115, 0.115, yb, top, 0, len); g.rotateY(ang); g.translate(ax, 0, az);
    // uvs: run along the wall on both faces
    const p = g.attributes.position, uv = g.attributes.uv, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { const d = (p.getX(i) - ax) * Math.sin(ang) + (p.getZ(i) - az) * Math.cos(ang); if (Math.abs(n.getY(i)) < 0.5) uv.setXY(i, d, p.getY(i)); }
    B.add('oldBrick', g);
    const c = boxM(-0.12, 0.12, top, top + 0.112, 0, len, 0, top); c.rotateY(ang); c.translate(ax, 0, az);
    const cp = c.attributes.position, cu = c.attributes.uv, cn = c.attributes.normal;
    for (let i = 0; i < cp.count; i++) { const d = (cp.getX(i) - ax) * Math.sin(ang) + (cp.getZ(i) - az) * Math.cos(ang); if (Math.abs(cn.getY(i)) < 0.5) cu.setXY(i, d, cp.getY(i) - top); }
    B.add('coping', c);
  }
}
function pier(B, L, x, z, h, w = 0.36) {
  const y = L.H(x, z);
  B.add('oldBrick', boxM(x - w / 2, x + w / 2, y - 0.3, y + h, z - w / 2, z + w / 2));
  const cap = new THREE.ConeGeometry(w * 0.78, 0.16, 4, 1); cap.rotateY(Math.PI / 4); cap.translate(x, y + h + 0.11, z);
  B.add('cap', cap); B.add('cap', boxM(x - w / 2 - 0.03, x + w / 2 + 0.03, y + h, y + h + 0.04, z - w / 2 - 0.03, z + w / 2 + 0.03));
}
function fence(B, L, pts, { h = 1.8, key = 'fenceLap', post = 'post' } = {}) {
  const P = along(pts, 1.83);
  for (let i = 0; i < P.length; i++) {
    const [x, z] = P[i], y = L.H(x, z);
    B.add(post, boxAt(x, y + h / 2 - 0.1, z, 0.1, h + 0.25, 0.1));
    if (i) {
      const [px, pz] = P[i - 1], len = Math.hypot(x - px, z - pz), ang = Math.atan2(x - px, z - pz);
      const g = boxM(-0.02, 0.02, Math.min(y, L.H(px, pz)), Math.min(y, L.H(px, pz)) + h, 0, len); g.rotateY(ang); g.translate(px, 0, pz);
      const pp = g.attributes.position, uv = g.attributes.uv, n = g.attributes.normal;
      for (let k = 0; k < pp.count; k++) { const d = (pp.getX(k) - px) * Math.sin(ang) + (pp.getZ(k) - pz) * Math.cos(ang); if (Math.abs(n.getY(k)) < 0.5) uv.setXY(k, d, pp.getY(k)); }
      B.add(key, g);
    }
  }
}

// a neighbour's house: plain walls with proud windows, a gable or hipped roof
function neighbour(B, L, s) {
  const { x0, x1, z0, z1 } = s, y = (s.y ?? L.H((x0 + x1) / 2, (z0 + z1) / 2)), y0 = y - 1.4, E = y + (s.eaves || 5.0);
  const wall = s.wall || 'brick', along = s.along || (x1 - x0 > z1 - z0 ? 'x' : 'z'), rise = s.rise || 2.8, frame = s.frame || 'upvc';
  B.add(wall, boxM(x0, x1, y0, E, z0, z1));
  if (s.tudor) B.add('whiteRender', boxM(x0 - 0.02, x1 + 0.02, y + 2.6, E, z0 - 0.02, z1 + 0.02));
  const faces = [[x0, z0, x1, z0], [x1, z1, x0, z1], [x1, z0, x1, z1], [x0, z1, x0, z0]];
  const r = rng(s.seed || 7);
  faces.forEach(([ax, az, bx, bz], fi) => {
    const F = wallFrame(ax, az, bx, bz, y), len = F.len;
    const isGable = (along === 'x') === (fi >= 2), front = fi === (s.front ?? 0);
    // windows: ground and first floor, evenly across the face
    const n = Math.max(1, Math.round(len / 2.9));
    for (let k = 0; k < n; k++) {
      const cx = (k + 0.5) * len / n;
      for (const [c, d] of (s.eaves || 5) < 4.5 ? [[0.9, 2.1]] : [[0.9, 2.1], [3.25, 4.35]]) {
        if (r() < (isGable ? 0.45 : 0.18)) continue;
        if (front && k === 0 && c < 1) { doorUnit(B, F, cx - 0.46, cx + 0.46, 0, 2.1, 'frontDoor', { recess: -0.08, frame }); continue; }
        const w = r() < 0.4 ? 0.7 : 1.4;
        windowUnit(B, F, cx - w / 2, cx + w / 2, c, d, { panes: w > 1 ? 2 : 1, frame, sill: frame, recess: -0.06, header: s.wall === 'whiteRender' ? null : 'soldier' });
      }
    }
    if (s.tudor) {
      for (let x = 0; x <= len + 0.01; x += len / Math.max(2, Math.round(len / 1.3))) B.add('timber', F.box(x - 0.07, x + 0.07, 2.55, E - y, -0.05, 0));
      B.add('timber', F.box(-0.05, len + 0.05, 2.5, 2.68, -0.06, 0));
    }
    if (isGable && s.roof !== 'hip') {
      const G = wallFrame(ax, az, bx, bz, E);
      B.add(s.gable || wall, gableTri(G, len, rise, 0.3));
      if (s.gable === 'render' || s.gable === 'whiteRender') {
        B.add('timber', G.box(-0.05, len + 0.05, -0.08, 0.14, -0.05, 0.02));
        B.add('timber', G.box(len / 2 - 0.08, len / 2 + 0.08, 0.1, rise - 0.25, -0.04, 0.02));
        B.add('timber', G.bar(len / 2 - 0.05, 0.2, len * 0.22, rise * 0.43, 0.05, 0.15, -0.015));
        B.add('timber', G.bar(len / 2 + 0.05, 0.2, len * 0.78, rise * 0.43, 0.05, 0.15, -0.015));
      }
    }
  });
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hl = (along === 'x' ? x1 - x0 : z1 - z0) / 2, ha = (along === 'x' ? z1 - z0 : x1 - x0) / 2;
  const keys = { tile: s.tile || 'tiles', fascia: s.fascia || 'fasciaW', under: 'soffitW' };
  if (s.roof === 'hip') hipRoof(B, { cx, cz, along, hl, ha, yE: E, rise, ...keys });
  else gableRoof(B, { cx, cz, along, hl, ha, yE: E, rise, ...keys });
  if (s.chimney) {
    const [hx, hz, w, d] = s.chimney;
    B.add(s.chimneyKey || wall, boxM(hx - w / 2, hx + w / 2, y0, E + rise + 0.9, hz - d / 2, hz + d / 2));
    B.add('cap', boxM(hx - w / 2 - 0.05, hx + w / 2 + 0.05, E + rise + 0.9, E + rise + 1.0, hz - d / 2 - 0.05, hz + d / 2 + 0.05));
    const pot = new THREE.CylinderGeometry(0.11, 0.13, 0.4, 10); pot.translate(hx, E + rise + 1.2, hz); B.add('pot', pot);
  }
}

// ------------------------------------------------------------------ plants
const ATL = (cell, row) => [cell / 4 + 0.004, (cell + 1) / 4 - 0.004, 1 - ((row + 1) / 4 - 0.003), 1 - (row / 4 + 0.003)];
/** Leaf cards over a rounded volume: f(r) -> [point, outward normal]. */
function leafCards(list, n, size, cell, row, tint, sample, r) {
  const [u0, u1, v0, v1] = ATL(cell, row);
  for (let i = 0; i < n; i++) {
    const [p, nn] = sample(r);
    const up = Math.abs(nn.y) > 0.9 ? V3(1, 0, 0) : V3(0, 1, 0);
    const a = V3().crossVectors(up, nn).normalize(), b = V3().crossVectors(nn, a).normalize();
    const rot = (r() - 0.5) * 1.6, s = size * (0.75 + r() * 0.5);
    const ax = a.clone().multiplyScalar(Math.cos(rot)).add(b.clone().multiplyScalar(Math.sin(rot))).multiplyScalar(s / 2);
    const bx = b.clone().multiplyScalar(Math.cos(rot)).sub(a.clone().multiplyScalar(Math.sin(rot))).multiplyScalar(s / 2);
    const k = 0.85 + r() * 0.3;
    list.push({ c: p, ax, bx, n: nn, uv: [u0, u1, v0, v1], col: [tint[0] * k, tint[1] * k, tint[2] * k] });
  }
}
function cardsGeometry(list) {
  const pos = new Float32Array(list.length * 12), nor = new Float32Array(list.length * 12), uv = new Float32Array(list.length * 8), col = new Float32Array(list.length * 12), idx = [];
  list.forEach((k, i) => {
    const cs = [k.c.clone().sub(k.ax).sub(k.bx), k.c.clone().add(k.ax).sub(k.bx), k.c.clone().add(k.ax).add(k.bx), k.c.clone().sub(k.ax).add(k.bx)];
    cs.forEach((p, j) => { pos.set([p.x, p.y, p.z], i * 12 + j * 3); nor.set([k.n.x, k.n.y, k.n.z], i * 12 + j * 3); col.set(k.col, i * 12 + j * 3); });
    uv.set([k.uv[0], k.uv[2], k.uv[1], k.uv[2], k.uv[1], k.uv[3], k.uv[0], k.uv[3]], i * 8);
    const b = i * 4; idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}
// sample a superellipsoid (box-like for hedges, round for shrubs)
const blob = (cx, cy, cz, rx, ry, rz, e = 2, flatBase = true) => (r) => {
  let x, y, z;
  do { x = r() * 2 - 1; y = r() * 2 - 1; z = r() * 2 - 1; } while (Math.abs(x) ** e + Math.abs(y) ** e + Math.abs(z) ** e > 1 || Math.abs(x) ** e + Math.abs(y) ** e + Math.abs(z) ** e < 0.55);
  if (flatBase && y < -0.6) y = -0.6 + r() * 0.2;
  const n = V3(Math.sign(x) * Math.abs(x) ** (e - 1) / rx, Math.sign(y) * Math.abs(y) ** (e - 1) / ry * 0.8 + 0.25, Math.sign(z) * Math.abs(z) ** (e - 1) / rz).normalize();
  return [V3(cx + x * rx, cy + y * ry, cz + z * rz), n];
};
function tufts(list, x, y, z, n, h, tint, r) {
  for (let k = 0; k < n; k++) {
    const a = r() * Math.PI, w = h * (0.7 + r() * 0.4), hh = h * (0.8 + r() * 0.4);
    const ax = V3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(w / 2), by = V3(0, hh / 2, 0);
    const c = V3(x + (r() - 0.5) * h * 0.3, y + hh / 2, z + (r() - 0.5) * h * 0.3), kk = 0.85 + r() * 0.3;
    list.push({ c, ax, bx: by, n: V3(0, 1, 0), uv: [0, 1, 0, 1], col: [tint[0] * kk, tint[1] * kk, tint[2] * kk] });
  }
}

// ------------------------------------------------------------------ the far town
function townGeometry(L, r, mat) {
  const wallG = new THREE.BoxGeometry(1, 1, 1); wallG.translate(0, 0.5, 0);
  const roofG = new THREE.BufferGeometry();
  roofG.setAttribute('position', new THREE.Float32BufferAttribute([-0.55, 0, -0.55, 0.55, 0, -0.55, 0, 1, -0.55, -0.55, 0, 0.55, 0, 1, 0.55, 0.55, 0, 0.55,
    -0.55, 0, -0.55, 0, 1, -0.55, 0, 1, 0.55, -0.55, 0, -0.55, 0, 1, 0.55, -0.55, 0, 0.55, 0.55, 0, -0.55, 0.55, 0, 0.55, 0, 1, 0.55, 0.55, 0, -0.55, 0, 1, 0.55, 0, 1, -0.55], 3));
  { const a = roofG.attributes.position.array; for (let i = 0; i < a.length; i += 9) for (let c = 0; c < 3; c++) { const t = a[i + 3 + c]; a[i + 3 + c] = a[i + 6 + c]; a[i + 6 + c] = t; } }
  roofG.computeVertexNormals();
  const walls = [], roofs = [], cell = 15, seen = new Set();
  const NO = noise(501);
  for (let i = 0; i < 26000 && walls.length < 2600; i++) {
    const s = 1300 + r() * 1650, t = -2700 + r() * 5400, [x, z] = fromST(s, t);
    const dens = L.town(x, z); if (r() > dens) continue;
    const key = Math.floor(x / cell) + ',' + Math.floor(z / cell); if (seen.has(key)) continue; seen.add(key);
    const ang = NO.fbm(x / 900, z / 900, 2) * 3 + (r() < 0.5 ? 0 : Math.PI / 2);
    const w = 6 + r() * 5, d = 5.5 + r() * 3.5, h = 4.8 + r() * 2.4 + (r() < 0.12 ? 3 : 0), y = L.H(x, z) - 0.5, rr = r();
    const col = rr < 0.4 ? [0.62, 0.38, 0.27] : rr < 0.7 ? [0.72, 0.6, 0.42] : rr < 0.88 ? [0.82, 0.78, 0.68] : [0.6, 0.55, 0.48];
    walls.push({ x, y, z, w, d, h, ang, col });
    const rc = r(); roofs.push({ x, y: y + h, z, w: w * 1.08, d: d * 1.1, h: 1.8 + r() * 1.4, ang, col: rc < 0.6 ? [0.26, 0.22, 0.2] : rc < 0.85 ? [0.36, 0.22, 0.17] : [0.3, 0.3, 0.32] });
  }
  const inst = (geo, list) => {
    const m = new THREE.InstancedMesh(geo, mat, list.length), q = new THREE.Quaternion(), c = new THREE.Color();
    list.forEach((o, k) => { q.setFromAxisAngle(V3(0, 1, 0), o.ang); m.setMatrixAt(k, new THREE.Matrix4().compose(V3(o.x, o.y, o.z), q, V3(o.w, o.h, o.d))); m.setColorAt(k, c.setRGB(...o.col)); });
    m.computeBoundingSphere(); return m;
  };
  return { walls: inst(wallG, walls), roofs: inst(roofG, roofs), count: walls.length };
}

// ------------------------------------------------------------------ the scene
export function* buildHomeGen(renderer, sky) {
  const t0 = performance.now();
  const g = new THREE.Group(); g.add(sky);
  const L = landform();
  const T = yield* layersGen(); yield;
  const SP = splatMaps(), landT = landMap(L); yield;
  const ground = new THREE.Mesh(groundMesh(L), groundMaterial(T, SP, landT)); ground.name = 'Ground';
  const lane = laneGeometry(L), laneM = laneMaterial(T);
  const road = new THREE.Mesh(lane.road, laneM); road.name = 'Ground';
  g.add(ground, road); yield;

  // materials
  const mk = (o, key) => { const m = atmo(new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0, ...o })); if (key) m.userData.key = key; return m; };
  const rep = (t, w, h) => { const c = t.clone(); c.repeat.set(1 / w, 1 / (h || w)); c.needsUpdate = true; return c; };
  const withRep = (S, w, h, o) => mk({ map: rep(S.map, w, h), normalMap: rep(S.normal, w, h), ...o });
  const brick = brickSurface(601, { base: [150, 70, 50], mortar: [176, 168, 154], vary: 0.12 });
  const oldBrick = brickSurface(602, { base: [150, 76, 54], mortar: [168, 158, 140], vary: 0.2, blue: 0.08, headerEvery: 4, wear: 0.4 });
  const buffBrick = brickSurface(603, { base: [190, 160, 112], mortar: [184, 176, 160], vary: 0.1 });
  const soldier = brickSurface(604, { tileW: 1.5, tileH: 0.225, cols: 20, rows: 1, base: [148, 68, 50], stack: true, size: 256 });
  const coping = brickSurface(605, { tileW: 1.5, tileH: 0.112, cols: 20, rows: 1, base: [140, 70, 52], stack: true, wear: 0.5, size: 256 });
  yield;
  const cream = renderTex(611, [226, 216, 188]), white = renderTex(612, [230, 228, 222]), greyR = renderTex(613, [140, 144, 148]);
  const tiles = tileTex(621, [84, 72, 64]), tiles2 = tileTex(622, [90, 70, 60]), tilesRed = tileTex(623, [120, 72, 56]);
  const sleeper = woodTex(631, [108, 74, 50], 1 / 3), fenceLap = woodTex(632, [118, 88, 60], 0.25), fenceDark = woodTex(633, [64, 66, 70], 0.25, true), edging = woodTex(634, [176, 150, 108], 1 / 3);
  const gdoor = garageDoorTex();
  yield;
  const leafAtlas = treeAtlases().leaf;
  const M = {
    brick: withRep(brick, brick.tileW, brick.tileH, { roughness: 0.88 }),
    oldBrick: withRep(oldBrick, oldBrick.tileW, oldBrick.tileH, { roughness: 0.9 }),
    buffBrick: withRep(buffBrick, buffBrick.tileW, buffBrick.tileH, { roughness: 0.88 }),
    soldier: withRep(soldier, soldier.tileW, soldier.tileH, { roughness: 0.88 }),
    coping: withRep(coping, coping.tileW, coping.tileH, { roughness: 0.9 }),
    render: withRep(cream, 3, 3, { roughness: 0.9 }),
    whiteRender: withRep(white, 3, 3, { roughness: 0.9 }),
    greyRender: withRep(greyR, 3, 3, { roughness: 0.9 }),
    tiles: withRep(tiles, 2.4, 2.64, { roughness: 0.82 }),
    tiles2: withRep(tiles2, 2.4, 2.64, { roughness: 0.82 }),
    tilesRed: withRep(tilesRed, 2.4, 2.64, { roughness: 0.82 }),
    ridge: mk({ color: 0x4a3e38, roughness: 0.8 }),
    timber: mk({ color: 0x1b1a19, roughness: 0.75 }),
    fascia: mk({ color: 0x1c1c1d, roughness: 0.5 }),
    fasciaW: mk({ color: 0xe6e6e2, roughness: 0.45 }),
    soffit: mk({ color: 0x232324, roughness: 0.7 }),
    soffitW: mk({ color: 0xd8d8d4, roughness: 0.7 }),
    gutter: mk({ color: 0x151515, roughness: 0.4 }),
    upvc: mk({ color: 0xf2f2ee, roughness: 0.35 }),
    upvcBrown: mk({ color: 0x3f2c22, roughness: 0.4 }),
    glass: mk({ map: glassTex(), roughness: 0.05, metalness: 0.15, envMapIntensity: 1.2 }),
    frontDoor: mk({ map: doorTex('front'), roughness: 0.35 }),
    backDoor: mk({ map: doorTex('back'), roughness: 0.35 }),
    garageDoor: mk({ map: gdoor.map, normalMap: gdoor.normal, roughness: 0.4, metalness: 0.25 }),
    awning: mk({ map: awningTex(), roughness: 0.8, side: THREE.DoubleSide }),
    alarm: mk({ color: 0xf0f0ea, roughness: 0.4 }),
    lamp: mk({ color: 0x202020, roughness: 0.4, metalness: 0.5 }),
    lampGlass: mk({ color: 0xfff2d8, emissive: 0x332a1a, roughness: 0.2 }),
    dish: mk({ color: 0x55585c, roughness: 0.45, metalness: 0.4 }),
    steel: mk({ color: 0xa9adb2, roughness: 0.35, metalness: 0.85 }),
    cap: mk({ color: 0x8c8b86, roughness: 0.85 }),
    pot: mk({ color: 0x9a5038, roughness: 0.8 }),
    sleeper: withRep(sleeper, 2.4, 0.6, { roughness: 0.85 }),
    edging: withRep(edging, 2.4, 0.6, { roughness: 0.8 }),
    fenceLap: withRep(fenceLap, 1.8, 0.6, { roughness: 0.9 }),
    fenceDark: withRep(fenceDark, 0.6, 1.8, { roughness: 0.85 }),
    post: mk({ color: 0x5a4632, roughness: 0.9 }),
    iron: mk({ color: 0x141414, roughness: 0.45, metalness: 0.6 }),
    cabinet: mk({ color: 0x3b6b45, roughness: 0.5, metalness: 0.2 }),
    lampPost: mk({ color: 0x8f9396, roughness: 0.5, metalness: 0.5 }),
    kerb: mk({ color: 0xa8a59c, roughness: 0.85 }),
    barkTop: mk({ map: rep(T.bark.map, 1.4), normalMap: rep(T.bark.normal, 1.4), roughness: 0.95 }),
    soilTop: mk({ map: rep(T.soil.map, 1.5), normalMap: rep(T.soil.normal, 1.5), roughness: 0.97 }),
    sandTop: mk({ map: rep(T.sand.map, 2.4), normalMap: rep(T.sand.normal, 2.4), roughness: 0.75 }),
    ivy: mk({ map: ivyTex(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.6 }),
    bulb: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.42, 0.1).multiplyScalar(1.6) }),
    shrub: (() => { const m = mk({ map: leafAtlas, alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true, roughness: 0.85, envMapIntensity: 0.35 }, 'shrub'); m.alphaToCoverage = true; return m; })(),
    blades: (() => { const m = mk({ map: bladeTex(), alphaTest: 0.35, side: THREE.DoubleSide, vertexColors: true, roughness: 0.8 }, 'blades'); m.alphaToCoverage = true; return m; })(),
  };
  const kerbs = new THREE.Mesh(lane.kerbs, M.kerb); kerbs.name = 'Ground'; g.add(kerbs);
  yield;

  // the house, the garage, the garden walls
  const house = homeHouse(M).group(M, 'House'); g.add(house);
  const gar = garage(M).group(M, 'Garage'); g.add(gar);
  yield;
  const W = new Parts();
  walls(W, L, [
    [2.85, 5.62, 8.1, 5.62, 1.75], [8.1, 5.62, 8.1, 1.95, 1.75],   // drive side of the back garden, by the bed
    [2.85, 11.45, 2.85, 21.6, 1.75],                               // beyond the garage
    [8.1, -1.15, 8.1, -6.0, 0.62],                                  // low wall between the bed and the front garden
  ]);
  pier(W, L, 8.1, 5.62, 1.95); pier(W, L, 8.1, 1.85, 1.95); pier(W, L, 8.1, -1.15, 1.05); pier(W, L, 8.1, -6.0, 0.85); pier(W, L, 2.85, 21.6, 1.95);
  // the side gate: black railings with an arched top
  {
    const y = L.H(8.7, 1.85), z = 1.85;
    W.add('iron', boxAt(8.32, y + 0.95, z, 0.06, 1.9, 0.06)); W.add('iron', boxAt(9.34, y + 0.95, z, 0.06, 1.9, 0.06));
    for (let x = 8.4; x < 9.3; x += 0.1) { const tp = 1.55 + Math.sin((x - 8.32) / 1.02 * Math.PI) * 0.25; W.add('iron', boxAt(x, y + 0.08 + tp / 2, z, 0.022, tp, 0.022)); }
    W.add('iron', boxAt(8.83, y + 0.25, z, 1.0, 0.04, 0.03)); W.add('iron', boxAt(8.83, y + 1.25, z, 1.0, 0.04, 0.03));
  }
  // fences: lap panels round the back garden, dark boards beside the garage
  fence(W, L, [[22.2, 6.8], [22.2, 21.6], [2.95, 21.6]]);
  fence(W, L, [[-2.85, 6.2], [-5.4, 6.2]], { key: 'fenceDark', post: 'fenceDark', h: 1.9 });
  // sleepers: the stepped beds and steps at the front, the bed at the back, edging by the drive
  {
    const sl = (x0, x1, z0, z1, h, top = 'soilTop') => {
      const y = L.H((x0 + x1) / 2, (z0 + z1) / 2) - 0.08;
      W.add('sleeper', boxM(x0, x1, y, y + h, z0, z0 + 0.2, 0, y)); W.add('sleeper', boxM(x0, x1, y, y + h, z1 - 0.2, z1, 0, y));
      W.add('sleeper', boxM(x0, x0 + 0.2, y, y + h, z0 + 0.2, z1 - 0.2, 0, y)); W.add('sleeper', boxM(x1 - 0.2, x1, y, y + h, z0 + 0.2, z1 - 0.2, 0, y));
      W.add(top, boxM(x0 + 0.2, x1 - 0.2, y, y + h - 0.06, z0 + 0.2, z1 - 0.2));
      return y + h;
    };
    sl(11.9, 15.4, -4.7, -2.3, 0.4); sl(12.6, 15.4, -3.5, -2.3, 0.6);
    sl(8.5, 10.15, -4.2, -2.95, 0.4);
    const ys = L.H(11, -4.5) - 0.05;
    for (let k = 0; k < 3; k++) { const z0 = -5.8 + k * 0.95; W.add('sleeper', boxM(10.3, 11.7, ys, ys + 0.15 * (k + 1), z0, z0 + 0.2, 0, ys)); W.add('sandTop', boxM(10.3, 11.7, ys, ys + 0.15 * (k + 1) - 0.01, z0 + 0.2, z0 + 0.95)); }
    sl(13.2, 16.4, 9.6, 10.6, 0.4, 'barkTop'); sl(13.2, 14.4, 10.4, 11.5, 0.4, 'barkTop');
    // the new timber edging along the front of the bark bed by the drive
    const ed = [[3.45, 3.8], [5.2, -0.45], [8.0, -0.45]];
    for (let i = 0; i < ed.length - 1; i++) {
      const [ax, az] = ed[i], [bx, bz] = ed[i + 1], len = Math.hypot(bx - ax, bz - az), ang = Math.atan2(bx - ax, bz - az), y = L.H(ax, az);
      const e = boxM(-0.025, 0.025, y - 0.08, y + 0.1, 0, len); e.rotateY(ang); e.translate(ax, 0, az); W.add('edging', e);
    }
  }
  // the neighbour's grey rendered planter beside the drive, capped in timber
  {
    const y = L.H(-4.3, 1) - 0.05, h = 0.78, x0 = -5.3, x1 = -3.35, z0 = -2.6, z1 = 4.6;
    W.add('greyRender', boxM(x1 - 0.18, x1, y, y + h, z0, z1)); W.add('greyRender', boxM(x0 + 0.18, x1, y, y + h, z0, z0 + 0.18));
    W.add('post', boxM(x1 - 0.22, x1 + 0.04, y + h, y + h + 0.06, z0 - 0.04, z1)); W.add('post', boxM(x0 + 0.18, x1, y + h, y + h + 0.06, z0 - 0.04, z0 + 0.22));
    W.add('cap', boxM(x0 + 0.2, x1 - 0.18, y, y + h - 0.05, z0 + 0.18, z1));
  }
  // lamp posts: a modern column in the street, Victorian lanterns by the turning head and the back wall
  for (const [x, z] of [[24.2, -7.6]]) {
    const y = L.H(x, z);
    W.add('lampPost', new THREE.CylinderGeometry(0.06, 0.09, 6, 10).translate(x, y + 3, z));
    W.add('lampPost', boxAt(x, y + 6.05, z - 0.25, 0.22, 0.1, 0.6)); W.add('lampGlass', boxAt(x, y + 5.99, z - 0.3, 0.18, 0.03, 0.45));
  }
  for (const [x, z] of [[-7.4, -12.6], [1.6, 22.4]]) {
    const y = L.H(x, z);
    W.add('iron', new THREE.CylinderGeometry(0.07, 0.11, 3.4, 10).translate(x, y + 1.7, z));
    W.add('iron', new THREE.CylinderGeometry(0.16, 0.16, 0.3, 10).translate(x, y + 0.15, z));
    W.add('iron', boxAt(x, y + 3.45, z, 0.5, 0.05, 0.08)); W.add('lampGlass', new THREE.CylinderGeometry(0.2, 0.12, 0.45, 6).translate(x, y + 3.75, z));
    W.add('iron', new THREE.ConeGeometry(0.26, 0.22, 6).translate(x, y + 4.09, z));
  }
  // the green street cabinets on the verge
  { const y = L.H(25.5, -14.4); W.add('cabinet', boxAt(25.2, y + 0.6, -14.3, 0.75, 1.3, 0.42, 0.15)); W.add('cabinet', boxAt(26.4, y + 0.5, -14.1, 0.55, 1.05, 0.38, 0.15)); }
  // ivy on the garden wall and the Christmas lights along its top
  {
    const ivy = (x, z, w, h, ry) => { const p = new THREE.PlaneGeometry(w, h); p.rotateY(ry); p.translate(x, L.H(x, z) + h / 2 + 0.05, z); W.add('ivy', p); };
    ivy(6.9, 5.49, 1.6, 1.7, Math.PI); ivy(4.0, 5.49, 0.9, 1.85, Math.PI); ivy(7.97, 3.6, 1.2, 1.5, -Math.PI / 2); ivy(2.98, 15, 2.2, 1.7, Math.PI / 2);
  }
  g.add(W.group(M, 'Walls'));
  const bulbs = [];
  {
    const run = [[2.9, 5.49], [8.0, 5.49], [7.97, 5.5], [7.97, 2.0]];
    for (let i = 0; i < run.length; i += 2) {
      const [ax, az] = run[i], [bx, bz] = run[i + 1], len = Math.hypot(bx - ax, bz - az);
      for (let d = 0; d < len; d += 0.11) {
        const t = d / len, x = mix(ax, bx, t), z = mix(az, bz, t), sag = Math.abs(Math.sin(d / 0.66 * Math.PI)) * 0.12;
        bulbs.push(V3(x, L.H(x, z) + 1.68 - sag, z));
      }
    }
  }
  const bulbM = new THREE.InstancedMesh(new THREE.SphereGeometry(0.016, 6, 4), M.bulb, bulbs.length); bulbM.name = 'Lights';
  bulbs.forEach((p, i) => bulbM.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, p.y, p.z)));
  bulbM.computeBoundingSphere(); g.add(bulbM);
  yield;

  // the neighbours
  const NB = new Parts();
  neighbour(NB, L, { x0: -13.6, x1: -5.4, z0: -2.2, z1: 6.2, along: 'x', rise: 2.6, front: 0, chimney: [-5.2, 2.0, 0.55, 1.2], tile: 'tilesRed', seed: 3 });
  neighbour(NB, L, { x0: 22.8, x1: 30.2, z0: -1.0, z1: 7.4, along: 'z', rise: 3.0, wall: 'whiteRender', tudor: true, gable: 'whiteRender', front: 0, chimney: [22.65, 3.0, 0.7, 1.1], chimneyKey: 'whiteRender', seed: 5 });
  neighbour(NB, L, { x0: 15.2, x1: 23.8, z0: -25.2, z1: -17.8, along: 'x', roof: 'hip', rise: 2.6, wall: 'buffBrick', frame: 'upvcBrown', front: 1, seed: 9 });
  neighbour(NB, L, { x0: 40.0, x1: 46.5, z0: -16.0, z1: -9.0, along: 'z', roof: 'hip', eaves: 3.1, rise: 3.3, wall: 'buffBrick', front: 3, seed: 11 });
  neighbour(NB, L, { x0: 38.5, x1: 44.5, z0: -8.2, z1: -1.8, along: 'z', rise: 2.8, front: 3, chimney: [41.5, -8.33, 1.0, 0.5], seed: 37 });
  neighbour(NB, L, { x0: -12.8, x1: -4.6, z0: -26.5, z1: -18.6, along: 'z', rise: 3.0, gable: 'render', front: 1, seed: 13 });
  neighbour(NB, L, { x0: -24.0, x1: -16.5, z0: -13.0, z1: -4.0, along: 'x', rise: 2.7, front: 2, tile: 'tilesRed', seed: 17 });
  neighbour(NB, L, { x0: -1.5, x1: 6.5, z0: -28.5, z1: -21.0, along: 'x', rise: 2.9, wall: 'whiteRender', tudor: true, gable: 'whiteRender', front: 1, seed: 19 });
  neighbour(NB, L, { x0: -2.2, x1: 6.8, z0: 13.2, z1: 21.0, along: 'x', rise: 2.8, front: 2, seed: 23 });
  neighbour(NB, L, { x0: 9.0, x1: 17.5, z0: 24.5, z1: 31.5, along: 'x', rise: 2.9, gable: 'render', seed: 29 });
  // the rest of the estate, round about (never in the way of the view down the valley)
  {
    const r = rng(701), spots = [];
    for (let k = 0; k < 400 && spots.length < 34; k++) {
      const a = r() * Math.PI * 2, rad = 34 + r() * 95, x = C.x + Math.cos(a) * rad, z = C.z + Math.sin(a) * rad;
      const s = sOf(x, z), t = tOf(x, z);
      if (s > 0 && Math.abs(t) < 30 + s * 1.2) continue;
      if (s > 26) continue;
      if (spots.some(([px, pz]) => Math.hypot(px - x, pz - z) < 15)) continue;
      if (x > -16 && x < 38 && z > -30 && z < 34) continue;
      spots.push([x, z]);
      const w = 7 + r() * 3, d = 6.5 + r() * 2.5, along = r() < 0.5 ? 'x' : 'z', rr = r();
      neighbour(NB, L, { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, along, rise: 2.5 + r() * 0.8, roof: r() < 0.3 ? 'hip' : 'gable',
        wall: rr < 0.55 ? 'brick' : rr < 0.75 ? 'buffBrick' : 'whiteRender', tudor: rr >= 0.75, gable: rr < 0.3 ? 'render' : undefined, tile: r() < 0.4 ? 'tilesRed' : 'tiles', front: Math.floor(r() * 4), seed: 31 + k });
    }
  }
  g.add(NB.group(M, 'Neighbours'));
  yield;

  // shrubs, hedges, grasses
  const cards = [], blades = [], r = rng(801);
  const GREEN = [0.95, 1.0, 0.95], DARK = [0.7, 0.8, 0.7], SILVER = [1.05, 1.15, 1.25], RED = [1.5, 0.55, 0.45], GOLD = [1.2, 1.05, 0.6];
  const bush = (x, z, rx, ry, rz, { row = 2, cell = 2, tint = GREEN, e = 2.2, size = 0.5, y = null, dens = 1.6 } = {}) => {
    const yy = (y ?? L.H(x, z)) + ry * 0.85, area = 4 * Math.PI * ((rx * ry + ry * rz + rx * rz) / 3);
    leafCards(cards, Math.round(area * dens / (size * size)), size, cell, row, tint, blob(x, yy, z, rx, ry, rz, e), r);
  };
  // the hedge along the front of the next-door garden, and the big round bay tree by the gate
  bush(18.0, -5.4, 3.8, 0.9, 0.55, { e: 5, size: 0.42, tint: DARK });
  bush(8.9, 3.3, 0.9, 0.9, 0.9, { y: L.H(8.9, 3.3) + 1.5, size: 0.38, tint: DARK, row: 2 });
  // the bed by the drive: a red-leaved shrub, a little tree, cotoneaster
  bush(4.3, 4.2, 0.9, 1.1, 0.7, { tint: RED, size: 0.38, row: 3 });
  bush(7.2, 1.0, 0.7, 0.35, 0.6, { tint: [1.4, 0.7, 0.5], size: 0.3 });
  bush(6.3, 4.6, 0.6, 0.9, 0.5, { tint: DARK, size: 0.34 });
  // the front beds: lavender, little box balls, grasses
  for (const [x, z] of [[12.9, -3.9], [13.8, -4.0], [14.7, -3.8], [13.5, -2.9], [14.6, -2.85]]) bush(x, z, 0.38, 0.32, 0.38, { y: L.H(x, z) + 0.5, tint: SILVER, size: 0.24, dens: 2.2 });
  for (const [x, z] of [[9.0, -3.5], [9.7, -3.6]]) bush(x, z, 0.3, 0.3, 0.3, { y: L.H(x, z) + 0.35, tint: DARK, size: 0.2, dens: 2.4 });
  for (const [x, z] of [[12.3, -3.3], [15.0, -4.3], [9.3, -3.3]]) tufts(blades, x, L.H(x, z) + 0.45, z, 9, 0.55, [0.72, 0.5, 0.28], r);
  // the neighbour's planter: a cordyline, grasses and box balls
  tufts(blades, -4.3, L.H(-4.3, 2.5) + 0.8, 2.5, 14, 1.3, [0.55, 0.66, 0.34], r);
  for (const z of [-1.6, 0.4, 3.6]) bush(-4.3, z, 0.32, 0.3, 0.32, { y: L.H(-4.3, z) + 0.75, tint: DARK, size: 0.2, dens: 2.4 });
  tufts(blades, -4.4, L.H(-4.4, -0.6) + 0.78, -0.6, 10, 0.7, [0.82, 0.78, 0.6], r);
  // back garden: an olive tree, shrubs by the walls
  bush(12.4, 9.8, 0.9, 0.85, 0.9, { y: L.H(12.4, 9.8) + 1.55, tint: SILVER, size: 0.3, row: 3 });
  bush(4.0, 14.5, 1.4, 1.3, 0.9, { tint: DARK }); bush(4.0, 18.5, 1.1, 1.0, 0.9, { tint: GREEN, row: 3 }); bush(20.8, 18.0, 1.5, 1.2, 1.2, { tint: GREEN });
  bush(21.3, 10.0, 0.8, 1.4, 0.7, { tint: DARK, size: 0.36 });
  // rowan by the garage, conifer behind the next-door fence
  bush(-4.2, 7.8, 1.3, 1.5, 1.3, { y: L.H(-4.2, 7.8) + 2.2, tint: GOLD, row: 1, size: 0.45 });
  bush(-8.5, 8.5, 1.8, 3.2, 1.8, { tint: [0.6, 0.75, 0.62], e: 2, size: 0.55, cell: 0, row: 0 });
  // hedges and shrubs round the neighbours' gardens
  for (const [x, z, w] of [[-13, -7.2, 3.2], [-2.0, -18.0, 2.5], [27.5, -15.8, 2.0], [16, -16.4, 2.6], [-16, -14.2, 2.2]]) bush(x, z, w, 0.8, 0.5, { e: 5, size: 0.42, tint: DARK });
  const shrubs = new THREE.Mesh(cardsGeometry(cards), M.shrub); shrubs.name = 'Shrubs';
  const grasses = new THREE.Mesh(cardsGeometry(blades), M.blades); grasses.name = 'Shrubs';
  g.add(shrubs, grasses);
  // trunks for the lollipop bay, the olive and the rowan
  const TB = new Parts();
  for (const [x, z, h, rad] of [[8.9, 3.3, 1.6, 0.05], [12.4, 9.8, 1.7, 0.07], [-4.2, 7.8, 2.4, 0.08]]) TB.add('trunk', tube([[x, L.H(x, z) - 0.1, z, rad * 1.4], [x + 0.05, L.H(x, z) + h * 0.5, z, rad], [x - 0.03, L.H(x, z) + h, z, rad * 0.7]], 7));
  M.trunk = treeMaterials().wood;
  g.add(TB.group(M, 'Shrubs'));
  yield;

  // trees: modelled near, baked billboards far
  const TM = treeMaterials();
  const kinds = [['oak', 41, 2], ['oak', 42, 3], ['maple', 43, 1], ['oak', 44, 3], ['maple', 45, 0], ['pine', 46, 0], ['oak', 47, 2]];
  const VAR = kinds.map(([k, s, c]) => makeTree(k, s, c));
  yield;
  const nearT = VAR.map(() => []), tr = rng(811), q = new THREE.Quaternion();
  const plant = (vi, x, z, sc) => { q.setFromAxisAngle(V3(0, 1, 0), tr() * 6.28); nearT[vi].push(new THREE.Matrix4().compose(V3(x, L.H(x, z) - 0.15, z), q, V3(sc, sc * (0.9 + tr() * 0.2), sc))); };
  // the edge of the woods, beyond the next-door houses and behind the back gardens
  for (let k = 0; k < 140; k++) {
    const x = 31 + tr() * 26, z = -8 + tr() * 50;
    if (x < 47 && z < 9) continue;
    plant(Math.floor(tr() * 5), x, z, 0.8 + tr() * 0.45);
  }
  for (let k = 0; k < 30; k++) { const x = -6 + tr() * 34, z = 33 + tr() * 16; plant(Math.floor(tr() * 5), x, z, 0.75 + tr() * 0.4); }
  // street and garden trees
  for (const [vi, x, z, sc] of [[2, 12.5, -15.6, 0.62], [2, 31.5, -18.5, 0.7], [4, 21.5, -14.8, 0.45], [3, -13, -15.5, 0.6], [5, -16, 2, 0.7], [0, -10, 16, 0.75], [2, 19.5, 30, 0.6], [1, 26, 14, 0.75], [6, 7.5, 27.5, 0.7], [2, -20, -20, 0.55], [5, 8, -32, 0.7], [4, 5.8, 2.6, 0.22]]) plant(vi, x, z, sc);
  const treeG = new THREE.Group(); treeG.name = 'Trees';
  VAR.forEach((v, i) => {
    const list = nearT[i]; if (!list.length) return;
    const w = new THREE.InstancedMesh(v.wood, TM.wood, list.length), l = new THREE.InstancedMesh(v.leaf, TM.leaf, list.length);
    list.forEach((m, k) => { w.setMatrixAt(k, m); l.setMatrixAt(k, m); });
    w.computeBoundingSphere(); l.computeBoundingSphere(); treeG.add(w, l);
  });
  g.add(treeG);
  const imp = bakeImpostors(renderer, VAR.slice(0, 6));
  yield;
  const quads = imp.cells.map((c) => impostorQuad(c)), geos = [], tmp = new THREE.Matrix4();
  // woodland down the valley sides, copses and hedgerows on its floor, gardens round the estate
  let placed = 0;
  for (let i = 0; i < 160000 && placed < 9500; i++) {
    const s = 50 + Math.pow(tr(), 1.15) * 1450, t = (tr() - 0.5) * 2 * (700 + s * 1.6), [x, z] = fromST(s, t);
    let p = L.woods(x, z);
    if (p < 0.05) { const fx = (x * 0.9 + z * 0.44) / 190, fz = (-x * 0.44 + z * 0.9) / 140; const e = Math.min(Math.abs(fx - Math.round(fx)) * 190, Math.abs(fz - Math.round(fz)) * 140); p = e < 4 && s > 300 ? 0.35 : 0; }
    if (tr() > p) continue;
    const sc = 0.75 + tr() * 0.55, vi = tr() < 0.06 ? 5 : Math.floor(tr() * 5);
    tmp.compose(V3(x, L.H(x, z) - 0.5, z), q.setFromAxisAngle(V3(0, 1, 0), tr() * 3.14), V3(sc, sc * (0.9 + tr() * 0.25), sc));
    geos.push(quads[vi].clone().applyMatrix4(tmp)); placed++;
  }
  for (let i = 0; i < 9000 && placed < 11800; i++) {
    const a = tr() * 6.28, rad = 45 + Math.pow(tr(), 0.8) * 900, x = C.x + Math.cos(a) * rad, z = C.z + Math.sin(a) * rad, s = sOf(x, z);
    const town = L.town(x, z);
    if (s > 40 && town < 0.05) continue;
    if (x > -18 && x < 60 && z > -40 && z < 50 && Math.hypot(x - C.x, z - C.z) < 60) continue;
    if (tr() > (s > 40 ? 0.12 : 0.45)) continue;
    const sc = 0.55 + tr() * 0.5, vi = Math.floor(tr() * 6);
    tmp.compose(V3(x, L.H(x, z) - 0.4, z), q.setFromAxisAngle(V3(0, 1, 0), tr() * 3.14), V3(sc, sc, sc));
    geos.push(quads[vi].clone().applyMatrix4(tmp)); placed++;
  }
  // trees through the town on the far side
  for (let i = 0; i < 30000 && placed < 15500; i++) {
    const s = 1300 + tr() * 1600, t = (tr() - 0.5) * 5400, [x, z] = fromST(s, t);
    if (tr() > L.town(x, z) * 0.5 + 0.05) continue;
    const sc = 0.6 + tr() * 0.5;
    tmp.compose(V3(x, L.H(x, z) - 0.5, z), q.setFromAxisAngle(V3(0, 1, 0), tr() * 3.14), V3(sc, sc, sc));
    geos.push(quads[Math.floor(tr() * 6)].clone().applyMatrix4(tmp)); placed++;
  }
  const bigG = mergeGeometries(geos), nrm = bigG.attributes.normal;
  for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, nrm.getX(i), 1, nrm.getZ(i));
  const im = atmo(new THREE.MeshStandardMaterial({ color: 0xe8d4b4, map: imp.texture, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 1, metalness: 0, envMapIntensity: 0.2 }));
  im.alphaToCoverage = true; im.userData.key = 'impostor';
  const farTrees = new THREE.Mesh(bigG, im); farTrees.name = 'Woods'; g.add(farTrees);
  yield;

  // the town across the valley: houses, the church spire, the big warehouses
  const townM = mk({ roughness: 0.85, envMapIntensity: 0.2 }, 'town');
  const TW = townGeometry(L, rng(901), townM);
  const townG = new THREE.Group(); townG.name = 'Town'; townG.add(TW.walls, TW.roofs);
  {
    const TB2 = new Parts(), [sx, sz] = fromST(1640, -720), sy = L.H(sx, sz) - 1;
    TB2.add('stone', boxM(sx - 3.5, sx + 3.5, sy, sy + 21, sz - 3.5, sz + 3.5));
    TB2.add('stone', new THREE.ConeGeometry(3.4, 26, 8).translate(sx, sy + 34, sz));
    TB2.add('stone', boxM(sx - 4, sx + 18, sy, sy + 12, sz - 4.5, sz + 4.5));
    TB2.add('roofDark', gableRoofSimple(sx + 7, sz, 22, 9, sy + 12, 5));
    for (const [s, t, w, d] of [[1880, 720, 190, 80], [1960, 980, 150, 70], [1860, 1260, 210, 90], [2050, 560, 120, 60]]) {
      const [x, z] = fromST(s, t), y = L.H(x, z) - 1, ang = Math.atan2(P.x, P.z);
      const b = new THREE.BoxGeometry(w, 15, d); b.rotateY(ang); b.translate(x, y + 7.5, z); TB2.add('shed', b);
      const rf = new THREE.BoxGeometry(w + 1, 1.2, d + 1); rf.rotateY(ang); rf.translate(x, y + 15.4, z); TB2.add('shedRoof', rf);
    }
    const mats = { stone: mk({ color: 0xc8b28a, roughness: 0.9 }), roofDark: mk({ color: 0x3a3634, roughness: 0.9 }), shed: mk({ color: 0xd8d6cc, roughness: 0.6 }), shedRoof: mk({ color: 0xb8bab8, roughness: 0.55 }) };
    townG.add(TB2.group(mats, 'Town'));
  }
  g.add(townG);
  yield;

  // light: the outdoor rig (sun or moon casting shadows, sky fill)
  const hemi = new THREE.HemisphereLight(0xcfe0ff, 0x5b5a48, 1.3); g.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe0bb, 2.6); sun.position.set(-60, 40, -30); g.add(sun);
  const fill = new THREE.DirectionalLight(0x9fb4ff, 0.5); fill.position.set(30, 20, 40); g.add(fill);
  const moon = new THREE.DirectionalLight(0x9fb6ff, 0); g.add(moon);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 40, far: 180 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.camera.layers.enable(1); sun.shadow.camera.layers.enable(2);
  sun.target.position.set(6, 0, 2); g.add(sun.target);
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  for (const o of [ground, road]) o.receiveShadow = true;
  for (const o of [house, gar, kerbs]) o.traverse((x) => { if (x.isMesh) { x.castShadow = true; x.receiveShadow = true; } });
  g.traverse((o) => { if ((o.name === 'Walls' || o.name === 'Neighbours' || o.name === 'Shrubs') && o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  treeG.traverse((o) => { if (o.isInstancedMesh) { o.castShadow = true; o.receiveShadow = true; } });
  const seen = new Set();
  g.traverse((o) => { const m = o.isMesh && o.material; if (m && m.isMeshStandardMaterial && !seen.has(m)) { seen.add(m); if (m !== M.glass) m.envMapIntensity = Math.min(m.envMapIntensity ?? 1, 0.45); } });
  g.userData.buildMs = Math.round(performance.now() - t0);
  g.userData.counts = { trees: placed, town: TW.count, bulbs: bulbs.length };
  return { group: g, rig: { hemi, sun, fill, moon } };
}

function gableRoofSimple(cx, cz, len, wid, y, rise) {
  const B = new Parts();
  gableRoof(B, { cx, cz, along: 'x', hl: len / 2, ha: wid / 2, yE: y, rise, ov: 0.3, ovG: 0.2, tile: 'r', fascia: 'r', gutter: 'r', under: 'r' });
  return merge([...B.G.r, ...(B.G.ridge || [])]);
}
