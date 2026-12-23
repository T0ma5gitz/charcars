// Whilton Mill, the junior circuit: a twisting concrete kart track in a grass field, ringed by tyre
// walls and post-and-rail fencing, with floodlight masts, the red-and-grey clubhouse and its gabled
// annex behind the pit lane, karts parked on the apron, oaks round the edge and fields beyond.
// The layout is traced from an aerial photo. The car sits at the origin on the pit straight, facing
// -z, with the pit lane and its karts on its left (-x) and the clubhouse behind them.
import * as THREE from 'three';
import { noise, rng, clamp, sstep, mix, surface, canvasTex, dataTex, atmo, makeTree, treeMaterials, bakeImpostors, impostorQuad, tube, merge } from './scenekit.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PX = 0.118;       // metres per pixel of the aerial
const HW = 3.3;         // track half width (m)
// the track's centre line, traced on the aerial (pixels), from the pit straight round the lap
const RAW = [
  [560, 918], [430, 924], [300, 922], [232, 884], [190, 800], [166, 700], [160, 600], [142, 500], [130, 400],
  [142, 322], [190, 282], [250, 287], [294, 334], [310, 420], [345, 494], [400, 520], [455, 482], [482, 400],
  [502, 322], [545, 284], [625, 265], [750, 268], [880, 292], [1000, 345], [1100, 422], [1178, 522],
  [1222, 640], [1222, 760], [1178, 850], [1080, 902], [950, 924], [852, 912], [792, 858], [782, 790],
  [822, 746], [900, 722], [968, 672], [988, 590], [950, 510], [870, 470], [790, 476], [736, 530],
  [716, 620], [704, 718], [664, 800], [610, 868],
];
const CAR_PX = [430, 922];
const LINE_X = 0.9;     // the centre line sits this far right of the car (the car keeps to the pit side)

// ------------------------------------------------------------------ the layout
function layout() {
  const raw = (px, py) => new THREE.Vector3(-(py - 925) * PX, 0, (px - 420) * PX);   // right -> +z, down -> -x
  const curve = new THREE.CatmullRomCurve3(RAW.map(([x, y]) => raw(x, y)), true, 'centripetal');
  const len = curve.getLength(), n = Math.round(len / 0.5);
  const pts = curve.getSpacedPoints(n); pts.pop();
  // align: the straight at the car runs along z, the car at the origin
  const c0 = raw(...CAR_PX);
  let ci = 0, best = 1e9;
  pts.forEach((p, i) => { const d = p.distanceToSquared(c0); if (d < best) { best = d; ci = i; } });
  const t = pts[(ci + 1) % pts.length].clone().sub(pts[(ci - 1 + pts.length) % pts.length]).normalize();
  const ang = Math.atan2(t.x, t.z);            // heading of the tangent from +z
  const rot = t.z > 0 ? -ang : Math.PI - ang;  // turn it onto +z or -z, whichever is nearer
  const cs = Math.cos(rot), sn = Math.sin(rot), C = pts[ci].clone();
  const toW = (v) => { const x = v.x - C.x, z = v.z - C.z; return new THREE.Vector3(x * cs + z * sn + LINE_X, 0, -x * sn + z * cs); };
  const W = (px, py) => toW(raw(px, py));
  const P = pts.map(toW);
  // the frame at each sample: tangent, left normal, curvature (smoothed)
  const N = P.length, F = [];
  for (let i = 0; i < N; i++) {
    const a = P[(i - 1 + N) % N], b = P[(i + 1) % N];
    const tx = b.x - a.x, tz = b.z - a.z, l = Math.hypot(tx, tz);
    F.push({ p: P[i], tx: tx / l, tz: tz / l, nx: tz / l, nz: -tx / l, h: Math.atan2(tx, tz), k: 0, s: i * len / N });
  }
  for (let i = 0; i < N; i++) {
    let d = F[(i + 1) % N].h - F[(i - 1 + N) % N].h; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
    F[i].k0 = d / (2 * len / N);
  }
  const smooth = (key, out, r) => { for (let i = 0; i < N; i++) { let s = 0; for (let j = -r; j <= r; j++) s += F[(i + j + N) % N][key]; F[i][out] = s / (2 * r + 1); } };
  smooth('k0', 'k', 4);
  // the racing line: towards the inside of each bend, crossing on the straights
  for (const f of F) f.rl0 = clamp(Math.sign(f.k) * sstep(0.015, 0.11, Math.abs(f.k)) * (HW - 1.0), -(HW - 0.9), HW - 0.9);
  smooth('rl0', 'rl', 24);
  // kerbs: inside the tighter bends, and outside the tightest
  for (const f of F) {
    const a = Math.abs(f.k), inside = sstep(0.07, 0.1, a), outside = sstep(0.12, 0.15, a);
    // k > 0 turns left (+n side): the inside is +n
    f.kl0 = f.k > 0 ? inside : outside; f.kr0 = f.k > 0 ? outside : inside;
  }
  smooth('kl0', 'kl', 6); smooth('kr0', 'kr', 6);
  return { F, len, W, rot, carIndex: ci };
}

// distance to the track's centre line on a 0.5 m grid (chamfer), for the verges and for placing things
function distanceField(F) {
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const f of F) { x0 = Math.min(x0, f.p.x); x1 = Math.max(x1, f.p.x); z0 = Math.min(z0, f.p.z); z1 = Math.max(z1, f.p.z); }
  const G = 0.5, pad = 60, ox = x0 - pad, oz = z0 - pad, nx = Math.ceil((x1 - x0 + pad * 2) / G), nz = Math.ceil((z1 - z0 + pad * 2) / G);
  const D = new Float32Array(nx * nz).fill(1e6);
  for (const f of F) {
    const cx = (f.p.x - ox) / G, cz = (f.p.z - oz) / G;
    for (let j = Math.floor(cz - 3); j <= cz + 3; j++) for (let i = Math.floor(cx - 3); i <= cx + 3; i++) {
      if (i < 0 || j < 0 || i >= nx || j >= nz) continue;
      const d = Math.hypot(ox + i * G - f.p.x, oz + j * G - f.p.z), k = j * nx + i;
      if (d < D[k]) D[k] = d;
    }
  }
  const a = G, b = G * Math.SQRT2;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i; let d = D[k];
    if (i > 0) d = Math.min(d, D[k - 1] + a);
    if (j > 0) { d = Math.min(d, D[k - nx] + a); if (i > 0) d = Math.min(d, D[k - nx - 1] + b); if (i < nx - 1) d = Math.min(d, D[k - nx + 1] + b); }
    D[k] = d;
  }
  for (let j = nz - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) {
    const k = j * nx + i; let d = D[k];
    if (i < nx - 1) d = Math.min(d, D[k + 1] + a);
    if (j < nz - 1) { d = Math.min(d, D[k + nx] + a); if (i < nx - 1) d = Math.min(d, D[k + nx + 1] + b); if (i > 0) d = Math.min(d, D[k + nx - 1] + b); }
    D[k] = d;
  }
  const at = (x, z) => {
    const i = Math.round((x - ox) / G), j = Math.round((z - oz) / G);
    if (i < 0 || j < 0 || i >= nx || j >= nz) return 1e3;
    return D[j * nx + i];
  };
  // as a texture for the ground shader: metres / 40 in red
  const data = new Uint8Array(nx * nz * 4);
  for (let k = 0; k < nx * nz; k++) { data[k * 4] = clamp(D[k] / 40 * 255, 0, 255); data[k * 4 + 3] = 255; }
  const tex = dataTex(data, nx, nz, { srgb: false, aniso: 1 });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
  return { at, tex, rect: new THREE.Vector4(ox, oz, nx * G, nz * G), centre: new THREE.Vector2((x0 + x1) / 2, (z0 + z1) / 2) };
}

// ------------------------------------------------------------------ textures
function* texturesGen() {
  const N = noise(41), N2 = noise(42), r = rng(43);
  // pale brushed concrete with aggregate, pits and stains (1 tile = 3 m)
  const concrete = (() => {
    const w = 512, A = new Uint8Array(w * w * 4), H = new Float32Array(w * w);
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
      const u = x / w, v = y / w, i = y * w + x;
      const big = N.tfbm(u * 3, v * 3, 3, 4), mid = N.t(u * 40, v * 40, 40), fine = N.t(u * 170, v * 170, 170);
      const brush = N2.t(u * 260, v * 6, 260) * 0.5;
      const g = 166 + big * 16 + mid * 7 + fine * 9 + brush * 6;
      A[i * 4] = g + 3; A[i * 4 + 1] = g + 1; A[i * 4 + 2] = g - 5; A[i * 4 + 3] = 255;
      H[i] = fine * 0.35 + mid * 0.2 + brush * 0.3;
    }
    for (let k = 0; k < 14000; k++) {   // aggregate showing through, and pits
      const cx = r() * w, cy = r() * w, rad = 0.5 + r() * r() * 1.8, pit = r() < 0.25, tone = pit ? 110 : 150 + r() * 60;
      for (let y = Math.floor(cy - rad); y <= cy + rad; y++) for (let x = Math.floor(cx - rad); x <= cx + rad; x++) {
        const d = Math.hypot(x - cx, y - cy) / rad; if (d > 1) continue;
        const X = (x + w) % w, Y = (y + w) % w, i = Y * w + X, a = (1 - d * d) * 0.7;
        A[i * 4] = mix(A[i * 4], tone + 6, a); A[i * 4 + 1] = mix(A[i * 4 + 1], tone + 3, a); A[i * 4 + 2] = mix(A[i * 4 + 2], tone - 4, a);
        H[i] += (pit ? -0.8 : 0.5) * a;
      }
    }
    for (let k = 0; k < 5; k++) {   // hairline cracks
      let x = r() * w, y = r() * w, a = r() * Math.PI * 2;
      for (let s = 0, n = 60 + r() * 200; s < n; s++) {
        a += (r() - 0.5) * 0.6; x += Math.cos(a); y += Math.sin(a);
        const X = ((Math.round(x) % w) + w) % w, Y = ((Math.round(y) % w) + w) % w, i = Y * w + X;
        A[i * 4] *= 0.62; A[i * 4 + 1] *= 0.62; A[i * 4 + 2] *= 0.64; H[i] -= 0.6;
      }
    }
    return { map: dataTex(A, w, w), normal: normalFrom(H, w, 2.4) };
  })();
  yield;
  // mown grass: blades, clover, the odd daisy
  const grass = surface(512, 512, (x, y, u, v) => {
    const b = N.t(u * 120, v * 120, 120), c = N.t(u * 30, v * 30, 30), d = N2.tfbm(u * 6, v * 6, 6, 3);
    const blade = Math.abs(N2.t(u * 300, v * 90, 300));
    let R = 62 + c * 10 + d * 14 - blade * 18, G = 92 + c * 14 + d * 16 + b * 8 - blade * 14, B = 38 + c * 6;
    if (N.t(u * 18 + 3, v * 18, 18) > 0.62) { R -= 8; G += 6; B += 4; }   // clover
    if (N2.t(u * 70, v * 70, 70) > 0.8) { R = 230; G = 228; B = 210; }    // daisies
    return [R, G, B, b * 0.4 + blade * 0.6];
  }, { strength: 2.5 });
  yield;
  // bare, worn earth at the verges
  const earth = surface(256, 256, (x, y, u, v) => {
    const a = N.t(u * 24, v * 24, 24), b = N2.t(u * 90, v * 90, 90);
    return [104 + a * 18 + b * 10, 88 + a * 14 + b * 8, 66 + a * 10, a * 0.5 + b * 0.5];
  }, { strength: 2 });
  yield;
  // macro variation (linear): four independent noises
  const macro = (() => {
    const w = 256, data = new Uint8Array(w * w * 4), M = [noise(51), noise(52), noise(53), noise(54)];
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, u = x / w, v = y / w;
      for (let c = 0; c < 4; c++) data[i + c] = clamp(128 + M[c].tfbm(u * 4, v * 4, 4, 5) * 160, 0, 255);
    }
    return dataTex(data, w, w, { srgb: false });
  })();
  return { concrete, grass, earth, macro };
}
function normalFrom(H, w, s) {
  const out = new Uint8Array(w * w * 4);
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
    const l = H[y * w + (x - 1 + w) % w], rr = H[y * w + (x + 1) % w], u = H[((y - 1 + w) % w) * w + x], d = H[((y + 1) % w) * w + x];
    const nx = (l - rr) * s, ny = (u - d) * s, k = 1 / Math.hypot(nx, ny, 1);
    const i = (y * w + x) * 4; out[i] = (nx * k * 0.5 + 0.5) * 255; out[i + 1] = (ny * k * 0.5 + 0.5) * 255; out[i + 2] = (k * 0.5 + 0.5) * 255; out[i + 3] = 255;
  }
  return dataTex(out, w, w, { srgb: false });
}

// ------------------------------------------------------------------ ground
// the land: flat across the site, rising gently into the fields beyond
function landform(DF) {
  const N = noise(61), c = DF.centre;
  const H = (x, z) => {
    const r = Math.hypot(x - c.x, z - c.y);
    const far = sstep(115, 420, r);
    let h = N.fbm(x / 260, z / 260, 4) * 14 * far + sstep(500, 2200, r) * 22 * (0.6 + 0.4 * N.fbm(x / 900, z / 900, 2));
    h += N.fbm(x / 30, z / 30, 2) * 0.18 * sstep(HW + 3, HW + 12, DF.at(x, z));
    // flat by the track and the paddock
    const near = 1 - sstep(HW + 1, HW + 9, DF.at(x, z));
    h = mix(h, 0, Math.max(near, x < -2 && x > -40 && z > -34 && z < 34 ? 1 : 0));
    return h - 0.035;
  };
  return { H };
}
function groundMesh(L, DF) {
  const c = DF.centre, pos = [], idx = [], seg = 300;
  const radii = [];
  for (let r = 0; r < 160; r += r < 4 ? 1 : 1.3) radii.push(r);
  for (let r = 160; r < 3000; r *= 1.045) radii.push(r);
  for (const r of radii) for (let s = 0; s <= seg; s++) {
    const a = s / seg * Math.PI * 2, x = c.x + Math.cos(a) * r, z = c.y + Math.sin(a) * r;
    pos.push(x, L.H(x, z), z);
  }
  const S = seg + 1;
  for (let i = 0; i < radii.length - 1; i++) for (let s = 0; s < seg; s++) {
    const a = i * S + s, b = a + S;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function groundMaterial(T, DF) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0, envMapIntensity: 0.3 });
  m.userData.key = 'whilton-ground';
  return atmo(m, (sh) => {
    Object.assign(sh.uniforms, { tGrass: { value: T.grass.map }, tGrassN: { value: T.grass.normal }, tEarth: { value: T.earth.map }, tMacro: { value: T.macro }, tDist: { value: DF.tex }, dRect: { value: DF.rect } });
    sh.vertexShader = 'varying vec3 vWN;\n' + sh.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n vWN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = `uniform sampler2D tGrass, tGrassN, tEarth, tMacro, tDist; uniform vec4 dRect; varying vec3 vWN;
      vec3 gPert = vec3(0.); float gRough = .95;
      float h1(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
      ` + sh.fragmentShader.replace('#include <map_fragment>', `
        vec3 wp = vAtmoWP; float camD = length(wp - cameraPosition);
        vec4 mac = texture2D(tMacro, wp.xz / 260.), mac2 = texture2D(tMacro, wp.xz / 37.);
        vec3 g1 = texture2D(tGrass, wp.xz / 2.6).rgb, g2 = texture2D(tGrass, wp.xz / 17.).rgb;
        vec3 grass = mix(g1, g2, smoothstep(12., 70., camD) * .8) * mix(.82, 1.12, mac2.g);
        grass *= mix(vec3(1.), vec3(1.12, 1.04, .8), smoothstep(.55, .8, mac.r) * .6);   // drier patches
        // mowing stripes across the site
        vec2 rs = vec2(dot(wp.xz, vec2(.94, .34)), dot(wp.xz, vec2(-.34, .94)));
        grass *= 1. + .06 * sign(sin(rs.x * 3.14159 / 2.2));
        vec2 du = (wp.xz - dRect.xy) / dRect.zw;
        float inSite = step(0., du.x) * step(du.x, 1.) * step(0., du.y) * step(du.y, 1.);
        float d = mix(40., texture2D(tDist, du).r * 40., inSite);
        // verges: worn to earth beside the concrete, darker and lusher a little further out
        float worn = (1. - smoothstep(${(HW + 0.2).toFixed(2)}, ${(HW + 1.6).toFixed(2)}, d + (mac2.b - .5) * 1.4)) * inSite;
        vec3 earth = texture2D(tEarth, wp.xz / 2.).rgb;
        vec3 col = mix(grass, earth, worn * .85);
        col *= 1. - .1 * (1. - smoothstep(${(HW + 1.5).toFixed(2)}, ${(HW + 4).toFixed(2)}, d)) * inSite;
        // the fields beyond: a patchwork of pasture, stubble and plough, with hedge lines
        vec2 fq = vec2(dot(wp.xz, vec2(.93, .37)), dot(wp.xz, vec2(-.37, .93))) / vec2(170., 125.);
        vec2 cell = floor(fq); float hh = h1(cell);
        vec3 field = hh < .55 ? grass * mix(.85, 1.1, h1(cell + 3.)) : hh < .78 ? vec3(.62, .55, .32) * mix(.85, 1.05, mac2.r) : vec3(.36, .27, .19) * (1. - .2 * step(.5, fract(fq.x * 60.)));
        float edge = min(min(fract(fq.x), 1. - fract(fq.x)) * 170., min(fract(fq.y), 1. - fract(fq.y)) * 125.);
        field = mix(field * .55, field, smoothstep(1.5, 5., edge));
        float farK = smoothstep(150., 260., length(wp.xz - dRect.xy - dRect.zw * .5));
        col = mix(col, field, farK);
        vec3 gn = texture2D(tGrassN, wp.xz / 2.6).xyz * 2. - 1.;
        gPert = vec3(gn.x, 0., gn.y) * .55 * (1. - farK);
        gRough = mix(.96, .9, worn);
        diffuseColor.rgb *= col;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = normalize(normal + (viewMatrix * vec4(gPert, 0.)).xyz);');
  });
}

// ------------------------------------------------------------------ the track
function trackRibbon(Lay) {
  const { F, len } = Lay, N = F.length;
  const cols = [[-HW - 0.3, -0.09], [-HW, 0], [-HW * 0.5, 0.004], [0, 0.008], [HW * 0.5, 0.004], [HW, 0], [HW + 0.3, -0.09]];
  const pos = [], ruv = [], kerb = [], rl = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const f = F[i % N], s = i * len / N;
    for (const [u, y] of cols) {
      pos.push(f.p.x + f.nx * u, y, f.p.z + f.nz * u);
      ruv.push(u, s); kerb.push(f.kl, f.kr); rl.push(f.rl);
    }
  }
  const C = cols.length;
  for (let i = 0; i < N; i++) for (let c = 0; c < C - 1; c++) {
    const a = i * C + c, b = a + C;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('ruv', new THREE.Float32BufferAttribute(ruv, 2));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(ruv.map((x) => x / 3), 2));
  g.setAttribute('kerb', new THREE.Float32BufferAttribute(kerb, 2));
  g.setAttribute('rl', new THREE.Float32BufferAttribute(rl, 1));
  g.setIndex(idx); g.computeVertexNormals();
  // the left normal (+n) is -x on the straight: make sure the winding faces up
  const nrm = g.attributes.normal; if (nrm.getY(C * 3 + 3) < 0) { for (let k = 0; k < idx.length; k += 3) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; } g.setIndex(idx); g.computeVertexNormals(); }
  return g;
}
function trackMaterial(T, startS, R) {
  const m = new THREE.MeshStandardMaterial({ map: T.concrete.map, normalMap: T.concrete.normal, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.85, metalness: 0, envMapIntensity: 0.5 });
  m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -4;
  m.userData.key = 'whilton-track';
  return atmo(m, (sh) => {
    sh.uniforms.tMacro = { value: T.macro };
    Object.assign(sh.uniforms, R.uni);
    sh.vertexShader = 'attribute vec2 ruv, kerb; attribute float rl; varying vec2 vR, vK; varying float vRL;\n' + sh.vertexShader
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n vR = ruv; vK = kerb; vRL = rl;');
    sh.fragmentShader = `uniform sampler2D tMacro, tRefl; uniform mat4 uReflMat; uniform float uReflOn; uniform vec2 uReflPx; varying vec2 vR, vK; varying float vRL; float tRough = .85, tPud = 0., tDamp = 0.;
      // a few puddles placed where the hero shot sees the car in them
      float blob(vec2 p, vec2 c, vec2 r, float a) { p -= c; p = mat2(cos(a), sin(a), -sin(a), cos(a)) * p; return 1. - length(p / r); }
      float hs(float n) { return fract(sin(n * 91.345) * 43758.5453); }
      ` + sh.fragmentShader.replace('#include <map_fragment>', `
        float u = vR.x, v = vR.y, aw = fwidth(v) + .004;
        vec3 col = texture2D(map, vec2(u, v) / 3.).rgb;
        vec4 mac = texture2D(tMacro, vAtmoWP.xz / 90.), mac2 = texture2D(tMacro, vAtmoWP.xz / 13.);
        col *= mix(.86, 1.08, mac.r) * mix(.94, 1.04, mac2.g);
        // laid in bays: a sawn joint across every 4.5 m, with a little dirt in it
        float jv = fract(v / 4.5 + hs(floor(v / 4.5)) * .0); float jd = min(jv, 1. - jv) * 4.5;
        col *= 1. - .45 * (1. - smoothstep(.0, .012 + aw, jd));
        // rubber laid down along the racing line, heavier in the bends
        float rb = exp(-pow((u - vRL) / .75, 2.)) * (.35 + .65 * smoothstep(.3, .75, mac2.a));
        col = mix(col, col * vec3(.42, .42, .45), rb * .55);
        float skid = smoothstep(.62, .85, texture2D(tMacro, vec2(u * .9, v * .06)).b) * exp(-pow((u - vRL) / 1.6, 2.));
        col = mix(col, vec3(.12), skid * .3);
        tRough = .86 - rb * .12;
        // grime and moss creeping in at the edges
        float edge = smoothstep(${(HW - 0.6).toFixed(2)}, ${(HW + 0.05).toFixed(2)}, abs(u) + (mac2.r - .5) * .5);
        col = mix(col, col * vec3(.72, .74, .62), edge * .6);
        // kerbs: red and white bays painted on the concrete
        float side = u < 0. ? vK.y : vK.x;
        float kb = side * (1. - smoothstep(.85, .85 + fwidth(u) + .01, ${HW.toFixed(2)} - abs(u)));
        vec3 kc = mix(vec3(.62, .07, .06), vec3(.86, .85, .82), step(.5, fract(v / 2.)));
        kc *= mix(.8, 1.05, mac2.b) * (1. - rb * .3);
        col = mix(col, kc, kb * smoothstep(.2, .5, side));
        tRough = mix(tRough, .6, kb);
        // the start line: a chequered band
        float sd = abs(v - ${startS.toFixed(2)});
        if (sd < .3) { float ch = mod(floor(u / .3) + floor(v / .3), 2.); col = mix(col, mix(vec3(.08), vec3(.85), ch), (1. - smoothstep(.29, .3, sd)) * .9); tRough = .6; }
        // after the rain, drying in the sun. The water runs off the crown to the edges and lies in the
        // low spots; the karts have already dried a line through the middle
        vec2 wp = vAtmoWP.xz;
        float pf = texture2D(tMacro, wp / 11.).g * .62 + texture2D(tMacro, wp / 3.7 + .3).r * .28 + texture2D(tMacro, wp / 1.2 + .7).b * .1;
        float dryLine = exp(-pow((u - vRL) / 1.15, 2.));
        float inside = 1. - smoothstep(${(HW - 0.35).toFixed(2)}, ${(HW - 0.05).toFixed(2)}, abs(u));
        pf += smoothstep(${(HW - 1.8).toFixed(2)}, ${(HW - 0.3).toFixed(2)}, abs(u)) * .16 - dryLine * .2;
        float wob = (texture2D(tMacro, wp / 1.6).a - .5) * .5;
        float hand = max(max(blob(wp, vec2(1.75, -3.1), vec2(1.15, 2.1), .25), blob(wp, vec2(-.6, -5.6), vec2(1.3, .75), -.3)), max(blob(wp, vec2(2.9, 2.6), vec2(.8, 1.4), .5), blob(wp, vec2(-1.9, 3.4), vec2(.65, 1.1), .1))) + wob;
        float aa = fwidth(pf) * 1.5 + .006;
        tPud = max(smoothstep(.705 - aa, .705 + aa, pf), smoothstep(-aa * 4., aa * 4. + .02, hand)) * inside;
        // a dark, damp rim where a puddle is shrinking, and a sheen over everything off the dry line
        float rim = max(smoothstep(.6, .7, pf), smoothstep(-.35, 0., hand));
        tDamp = max(max(tPud, rim * .9), (.5 + .3 * mac.g) * (1. - dryLine * .85)) * (1. - kb * .35);
        col *= 1. - tDamp * .34;
        col = mix(col, col * vec3(.5, .52, .55), tPud);
        tRough = mix(tRough, mix(.3, .16, rim), tDamp);
        tRough = mix(tRough, .035, tPud);
        diffuseColor.rgb *= col;`)
      .replace('#include <normal_fragment_maps>', 'vec3 nFlat = normal;\n#include <normal_fragment_maps>\n normal = normalize(mix(normal, nFlat, max(tPud, tDamp * .5)));')
      .replace('#include <opaque_fragment>', `
        if (tPud > .001) {
          // the water's own reflection of the sky (full strength) and the car's, rippled a touch
          vec3 vd = normalize(cameraPosition - vAtmoWP);
          float fr = .02 + .98 * pow(1. - clamp(vd.y, 0., 1.), 5.);
          vec4 rc = uReflMat * vec4(vAtmoWP, 1.);
          vec2 rp = rc.xy / rc.w + (texture2D(tMacro, vAtmoWP.xz / .9).rg - .5) * .01;
          // a soft five-tap read: still water, but not a perfect mirror
          vec4 rcol = (texture2D(tRefl, rp) * 2. + texture2D(tRefl, rp + uReflPx * vec2(1.2, .6)) + texture2D(tRefl, rp - uReflPx * vec2(1.2, .6)) + texture2D(tRefl, rp + uReflPx * vec2(-.6, 1.2)) + texture2D(tRefl, rp - uReflPx * vec2(-.6, 1.2))) / 6. * uReflOn;
          #ifdef USE_ENVMAP
          outgoingLight += getIBLRadiance(geometryViewDir, normal, .03) * fr * 1.2 * tPud;
          #endif
          outgoingLight = mix(outgoingLight, rcol.rgb * mix(.4, .9, fr), rcol.a * tPud * .9);
        }
        #include <opaque_fragment>`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = tRough;');
  });
}

// ------------------------------------------------------------------ puddles: the car reflected
// Standing water mirrors the car. Only the car (and its lights) is drawn again, from beneath the
// track, into a small render target, just before the track itself is drawn; the puddles then sample it
// where they lie. The sky and the trees come from the environment map, which costs nothing extra.
const REFL_LAYER = 4;
function puddleReflector() {
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  rt.texture.generateMipmaps = false;
  const cam = new THREE.PerspectiveCamera(); cam.layers.set(REFL_LAYER);
  const uni = { tRefl: { value: rt.texture }, uReflMat: { value: new THREE.Matrix4() }, uReflOn: { value: 0 }, uReflPx: { value: new THREE.Vector2(1 / 4, 1 / 4) } };
  const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  const cp = new THREE.Vector3(), tgt = new THREE.Vector3(), up = new THREE.Vector3(), size = new THREE.Vector2(), clear = new THREE.Color();
  let busy = false, lights = null;
  const Y = 0.004;   // the water's surface
  function before(renderer, scene, camera) {
    if (busy || scene.overrideMaterial || !camera.isPerspectiveCamera) return;
    cp.setFromMatrixPosition(camera.matrixWorld);
    const cars = scene.children.filter((o) => o.userData.isCar && o.visible);
    if (cp.y <= Y + 0.05 || !cars.length) { uni.uReflOn.value = 0; return; }
    busy = true;
    // the car and the scene's lights join the reflection's layer (new parts and lights included)
    for (const c of cars) c.traverse((o) => { if (o.isMesh || o.isLight) o.layers.enable(REFL_LAYER); });
    if (!lights) { lights = []; this.parent?.traverse((o) => { if (o.isLight) { o.layers.enable(REFL_LAYER); lights.push(o); } }); }
    // the camera mirrored in the water's plane (as three's Reflector does it: no flip in handedness)
    tgt.set(0, 0, -1).transformDirection(camera.matrixWorld).add(cp);
    up.set(0, 1, 0).transformDirection(camera.matrixWorld);
    cam.position.set(cp.x, 2 * Y - cp.y, cp.z);
    cam.up.set(up.x, -up.y, up.z);
    cam.lookAt(tgt.x, 2 * Y - tgt.y, tgt.z);
    cam.projectionMatrix.copy(camera.projectionMatrix); cam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    cam.updateMatrixWorld();
    uni.uReflMat.value.copy(bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    // a fraction of the screen's resolution: water softens it anyway
    renderer.getDrawingBufferSize(size);
    const k = Math.min(0.6, 1200 / Math.max(size.x, size.y)), w = Math.max(64, Math.round(size.x * k)), h = Math.max(64, Math.round(size.y * k));
    if (rt.width !== w || rt.height !== h) { rt.setSize(w, h); uni.uReflPx.value.set(1 / w, 1 / h); }
    const prevRT = renderer.getRenderTarget(), prevAuto = renderer.shadowMap.autoUpdate, prevBg = scene.background, prevA = renderer.getClearAlpha();
    renderer.getClearColor(clear);
    renderer.shadowMap.autoUpdate = false; scene.background = null;
    renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear();
    renderer.render(scene, cam);
    renderer.setRenderTarget(prevRT); renderer.setClearColor(clear, prevA);
    renderer.shadowMap.autoUpdate = prevAuto; scene.background = prevBg;
    uni.uReflOn.value = 1;
    busy = false;
  }
  return { uni, before, dispose: () => rt.dispose() };
}

// ------------------------------------------------------------------ geometry helpers
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _up = new THREE.Vector3(0, 1, 0);
/** A box from a to b (centre line), w wide, h tall, its base at y0. */
function beam(ax, az, bx, bz, w, y0, h) {
  const l = Math.hypot(bx - ax, bz - az), g = new THREE.BoxGeometry(w, h, l);
  g.rotateY(Math.atan2(bx - ax, bz - az)); g.translate((ax + bx) / 2, y0 + h / 2, (az + bz) / 2);
  return g;
}
function boxAt(x, y, z, w, h, d, ry = 0) { const g = new THREE.BoxGeometry(w, h, d); if (ry) g.rotateY(ry); g.translate(x, y, z); return g; }
/** Box with uvs in metres on every face (for tiling textures). */
function boxM(x0, x1, y0, y1, z0, z1) {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
    const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i);
    if (ay > 0.5) uv.setXY(i, X, Z); else if (ax > 0.5) uv.setXY(i, Z, Y); else uv.setXY(i, X, Y);
  }
  return g;
}
/** Points every `step` m along a polyline [[x, z], ...]. */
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
const atPx = (W, list) => list.map(([x, y]) => { const v = W(x, y); return [v.x, v.z]; });

// ------------------------------------------------------------------ tyre walls
function tyreGeometry() {
  // a tyre lying flat: tread, rounded shoulders, sidewalls into the bead
  const R = 0.29, r0 = 0.19, w = 0.2, prof = [];
  prof.push(new THREE.Vector2(r0, 0.015), new THREE.Vector2(r0 + 0.03, 0), new THREE.Vector2(R - 0.035, 0.004), new THREE.Vector2(R - 0.006, 0.03),
    new THREE.Vector2(R, w * 0.5), new THREE.Vector2(R - 0.006, w - 0.03), new THREE.Vector2(R - 0.035, w - 0.004), new THREE.Vector2(r0 + 0.03, w), new THREE.Vector2(r0, w - 0.015),
    new THREE.Vector2(r0 - 0.005, w * 0.5), new THREE.Vector2(r0, 0.015));
  const g = new THREE.LatheGeometry(prof, 14);
  g.computeVertexNormals();
  return g;
}
function tyreWalls(Lay, DF, W, L) {
  const r = rng(71), mats = [];
  const add = (x, z, y, ry, tilt = 0, s = 1) => {
    _q.setFromAxisAngle(_up, ry);
    if (tilt) _q.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(Math.cos(ry), 0, -Math.sin(ry)), tilt));
    _m.compose(_v.set(x, y, z), _q, _s.set(s, 1, s)); mats.push(_m.clone());
  };
  const stack = (x, z, n) => {
    const y0 = L.H(x, z) + 0.02;
    for (let k = 0; k < n; k++) add(x + (r() - 0.5) * 0.05, z + (r() - 0.5) * 0.05, y0 + k * 0.2, r() * 6.3, (r() - 0.5) * 0.06);
  };
  const wall = (pts, rows = 1, hi = [2, 3]) => {
    for (const [x, z, h] of along(pts, 0.6)) {
      if (r() < 0.04) continue;   // the odd gap
      const n = hi[0] + Math.floor(r() * (hi[1] - hi[0] + 1));
      stack(x, z, n);
      if (rows > 1) { const ox = Math.cos(h) * 0.56, oz = -Math.sin(h) * 0.56; stack(x + ox + Math.sin(h) * 0.3, z + oz + Math.cos(h) * 0.3, Math.max(1, n - 1)); }
    }
  };
  // outside the bends, a couple of metres off the edge
  const { F } = Lay, N = F.length;
  let run = [];
  const flush = () => { if (run.length > 6) wall(run, Math.abs(run.k) > 0.16 ? 2 : 1); run = []; };
  for (let i = 0; i < N; i++) {
    const f = F[i], a = Math.abs(f.k);
    if (a < 0.055) { flush(); continue; }
    const u = -Math.sign(f.k) * (HW + 1.7), x = f.p.x + f.nx * u, z = f.p.z + f.nz * u;
    if (DF.at(x, z) < HW + 1.2 || Math.hypot(x, z) < 12 || (x < -1 && Math.abs(z) < 32)) { flush(); continue; }
    if (i % 1 === 0) { run.push([x, z]); run.k = f.k; }
  }
  flush();
  // the long dividers between legs of the track (traced on the aerial)
  const dividers = [
    [[432, 238], [424, 330], [418, 410]],
    [[712, 372], [800, 362], [910, 378], [1000, 424], [1080, 520], [1134, 640]],
    [[684, 896], [760, 790], [828, 684]],
    [[152, 612], [160, 700], [176, 800]],
  ];
  for (const d of dividers) wall(atPx(W, d), 2, [2, 3]);
  // a few loose bundles and spares
  for (const [px, py] of [[600, 960], [1260, 880], [300, 600], [880, 840], [520, 640]]) {
    const v = W(px, py); if (DF.at(v.x, v.z) < HW + 2) continue;
    for (let k = 0; k < 5; k++) stack(v.x + (r() - 0.5) * 1.6, v.z + (r() - 0.5) * 1.6, 1 + Math.floor(r() * 4));
  }
  return mats;
}

// ------------------------------------------------------------------ fences, barriers, masts, signs
function woodTex() {
  const N = noise(81);
  return surface(256, 256, (x, y, u, v) => {
    const grain = N.t(u * 3, v * 40, 0) * 0.6 + N.t(u * 9, v * 120, 0) * 0.3, knot = Math.max(0, N.t(u * 6, v * 6, 6) - 0.55) * 3;
    const k = 0.62 + grain * 0.22 - knot * 0.25;
    return [150 * k + 18, 130 * k + 14, 104 * k + 10, grain - knot];
  }, { strength: 2.5 });
}
function fences(W, L) {
  const geos = [];
  const fence = (pts) => {
    const P = along(pts, 2.4);
    for (let i = 0; i < P.length; i++) {
      const [x, z, h] = P[i], y = L.H(x, z);
      geos.push(boxAt(x, y + 0.55, z, 0.12, 1.25, 0.12, h));
      if (i) {
        const [px, pz] = P[i - 1], py = L.H(px, pz);
        for (const ry of [0.32, 0.68, 1.04]) geos.push(beam(px, pz, x, z, 0.045, (y + py) / 2 + ry - 0.06, 0.13));
      }
    }
  };
  // the site's boundary, and the spectators' rail in front of the clubhouse
  fence(atPx(W, [[96, 176], [82, 560], [100, 620], [124, 820], [190, 900], [262, 948]]));
  fence(atPx(W, [[600, 966], [800, 994], [1080, 936], [1262, 905], [1352, 868]]));
  fence(atPx(W, [[160, 172], [450, 186], [800, 190], [1000, 250], [1250, 520], [1330, 620], [1372, 790]]));
  fence([[-7.8, -26], [-7.8, -13]]); fence([[-7.8, -5.5], [-7.8, 14]]); fence([[-7.8, 18], [-7.8, 30]]);
  return merge(geos);
}
function armco(W, L) {
  // galvanised W-beam on posts, a timber rail on top, round the bend at the end of the straight
  const pts = atPx(W, [[262, 958], [232, 946], [205, 925], [186, 896]]);
  const steel = [], wood = [];
  const P = along(pts, 2);
  for (let i = 0; i < P.length; i++) {
    const [x, z, h] = P[i], y = L.H(x, z);
    steel.push(boxAt(x, y + 0.38, z, 0.1, 0.76, 0.1, h));
    if (i) {
      const [px, pz] = P[i - 1];
      steel.push(beam(px, pz, x, z, 0.06, y + 0.3, 0.32));
      wood.push(beam(px, pz, x, z, 0.14, y + 0.72, 0.16));
    }
  }
  return { steel: merge(steel), wood: merge(wood) };
}
function mastGeometry() {
  // a triangular lattice mast with a head frame of three floodlights
  const H = 13, R = 0.32, chords = [0, 1, 2].map((k) => [Math.cos(k * 2.094) * R, Math.sin(k * 2.094) * R]);
  const g = [];
  for (const [x, z] of chords) g.push(tube([[x, 0, z, 0.035], [x * 0.7, H, z * 0.7, 0.03]], 5));
  for (let y = 0, k = 0; y < H - 0.6; y += 0.6, k++) for (let c = 0; c < 3; c++) {
    const [ax, az] = chords[c], [bx, bz] = chords[(c + 1) % 3], s0 = 1 - 0.3 * y / H, s1 = 1 - 0.3 * (y + 0.6) / H;
    g.push(tube([[ax * s0, y, az * s0, 0.012], [bx * s1, y + 0.6, bz * s1, 0.012]], 3));
    g.push(tube([[ax * s0, y, az * s0, 0.012], [bx * s0, y, bz * s0, 0.012]], 3));
  }
  g.push(boxAt(0, H + 0.05, 0, 1.9, 0.08, 0.08), boxAt(0, H + 0.7, 0, 1.9, 0.08, 0.08), boxAt(-0.9, H + 0.38, 0, 0.08, 0.7, 0.08), boxAt(0.9, H + 0.38, 0, 0.08, 0.7, 0.08));
  return { frame: merge(g), H };
}
function floodlights(H) {
  const housing = [], glass = [];
  for (const [x, y, t] of [[-0.6, H + 0.75, 0.35], [0, H + 0.85, 0.3], [0.6, H + 0.75, 0.35]]) {
    const b = new THREE.BoxGeometry(0.5, 0.42, 0.2); b.rotateX(t); b.translate(x, y, 0.18); housing.push(b);
    const gl = new THREE.PlaneGeometry(0.42, 0.34); gl.rotateX(t); gl.translate(x, y - 0.03, 0.29); glass.push(gl);
  }
  return { housing: merge(housing), glass: merge(glass) };
}
function bannerTex() {
  // a sponsor board in the circuit's teal geometric style (no lettering)
  return canvasTex(1024, 128, (g, w, h) => {
    const r = rng(91), cols = ['#1d4f5c', '#23606e', '#2d7686', '#163f4b', '#3b8c99', '#1a5664'];
    g.fillStyle = '#1b4955'; g.fillRect(0, 0, w, h);
    const s = 64;
    for (let y = 0; y < h; y += s) for (let x = 0; x < w; x += s) {
      for (const tri of [[[x, y], [x + s, y], [x, y + s]], [[x + s, y], [x + s, y + s], [x, y + s]]]) {
        g.fillStyle = cols[Math.floor(r() * cols.length)]; g.beginPath(); g.moveTo(...tri[0]); g.lineTo(...tri[1]); g.lineTo(...tri[2]); g.fill();
      }
    }
    g.fillStyle = 'rgba(10,30,36,.55)'; g.fillRect(w * 0.3, 0, w * 0.4, h);
    g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(w * 0.36, h * 0.47, w * 0.28, 4);
  }, { aniso: 4 });
}

// ------------------------------------------------------------------ the clubhouse
/** A double-pitched roof over x0..x1 (ridge along z), eaves at y, rising by `rise`, overhanging by o. */
function gableRoof(x0, x1, z0, z1, y, rise, o) {
  const g = new THREE.BufferGeometry(), xm = (x0 + x1) / 2, w = Math.hypot((x1 - x0) / 2 + o, rise), L = z1 - z0 + 2 * o;
  g.setAttribute('position', new THREE.Float32BufferAttribute([x0 - o, y, z0 - o, xm, y + rise, z0 - o, xm, y + rise, z1 + o, x0 - o, y, z1 + o,
    x1 + o, y, z0 - o, x1 + o, y, z1 + o, xm, y + rise, z1 + o, xm, y + rise, z0 - o], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, w, 0, w, L, 0, L, 0, 0, 0, L, w, L, w, 0], 2));
  g.setIndex([0, 2, 1, 0, 3, 2, 4, 6, 5, 4, 7, 6]); g.computeVertexNormals();
  return g;
}
function cladTex(rgb, vertical, pitch = 0.2) {
  const N = noise(101);
  return surface(256, 256, (x, y, u, v) => {
    const t = (vertical ? u : v) * (1 / pitch) * 1, f = t - Math.floor(t);
    const rib = sstep(0.1, 0.16, f) * (1 - sstep(0.34, 0.4, f));
    const weather = N.tfbm(u * 2, v * 2, 2, 3) * 0.08 + N.t(u * 40, v * 3, 40) * 0.03;
    const k = 0.92 + rib * 0.1 + weather;
    return [rgb[0] * k, rgb[1] * k, rgb[2] * k, rib];
  }, { strength: 3 });
}
function brickTex() {
  const N = noise(111), r = rng(112), tones = [...Array(64)].map(() => 0.8 + r() * 0.35);
  return surface(256, 256, (x, y, u, v) => {
    const by = v * 13.333, row = Math.floor(by), bx = u * 4.444 + (row % 2) * 0.5, col = Math.floor(bx);
    const fy = by - row, fx = bx - col, mortar = fy < 0.13 || fx < 0.045;
    if (mortar) return [150, 145, 135, 0];
    const k = tones[(row * 7 + col * 13) & 63] * (0.92 + N.t(u * 60, v * 60, 60) * 0.08);
    return [126 * k + 20, 64 * k + 10, 50 * k + 8, 1];
  }, { strength: 2 });
}
function tileTex() {
  const r = rng(121), tones = [...Array(64)].map(() => 0.75 + r() * 0.4);
  return surface(256, 256, (x, y, u, v) => {
    const by = v * 10, row = Math.floor(by), bx = u * 8 + (row % 2) * 0.5, col = Math.floor(bx), fy = by - row, fx = bx - col;
    const k = tones[(row * 5 + col * 11) & 63] * (0.75 + 0.25 * fy) * (fx < 0.04 ? 0.6 : 1);
    return [88 * k, 56 * k, 44 * k, fy];
  }, { strength: 3 });
}
function chequerTex(header) {
  return canvasTex(512, 320, (g, w, h) => {
    const top = header ? 64 : 0;
    g.fillStyle = '#f4f4f2'; g.fillRect(0, 0, w, h);
    const n = 8, m = 5, cw = w / n, chh = (h - top) / m;
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) if ((i + j) % 2) { g.fillStyle = '#121214'; g.fillRect(i * cw, top + j * chh, cw, chh); }
    if (header) {
      g.fillStyle = '#e8e8e6'; g.fillRect(0, 0, w, top);
      g.fillStyle = '#c8102e'; g.font = 'italic 900 44px Manrope, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('WHILTON MILL', w / 2, top / 2 + 2);
    }
  }, { aniso: 4 });
}
function clubhouse(M) {
  const G = { red: [], grey: [], roof: [], brick: [], tiles: [], glass: [], frame: [], gable: [], dark: [], timber: [] };
  // the two-storey block: grey below, red profiled cladding above, a shallow gabled roof
  const X0 = -22.5, X1 = -10.8, Z0 = 1.5, Z1 = 23.5, H1 = 3.3, H2 = 7.0;
  G.grey.push(boxM(X0, X1, 0, H1, Z0, Z1));
  G.red.push(boxM(X0, X1, H1, H2, Z0, Z1));
  G.dark.push(boxM(X0 - 0.05, X1 + 0.05, H1 - 0.06, H1 + 0.06, Z0 - 0.05, Z1 + 0.05));   // flashing
  // roof: ridge along z, gable ends
  const ridge = 1.3, rp = (x0, x1) => {
    const g = new THREE.BufferGeometry(), xm = (x0 + x1) / 2;
    const v = [x0 - 0.3, H2, Z0 - 0.3, xm, H2 + ridge, Z0 - 0.3, xm, H2 + ridge, Z1 + 0.3, x0 - 0.3, H2, Z1 + 0.3,
      x1 + 0.3, H2, Z0 - 0.3, x1 + 0.3, H2, Z1 + 0.3, xm, H2 + ridge, Z1 + 0.3, xm, H2 + ridge, Z0 - 0.3];
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 6, 0, 6, 22, 0, 22, 0, 0, 0, 22, 6, 22, 6, 0], 2));
    g.setIndex([0, 2, 1, 0, 3, 2, 4, 6, 5, 4, 7, 6]); g.computeVertexNormals(); return g;
  };
  G.roof.push(rp(X0, X1));
  // gable triangles (red)
  for (const z of [Z0, Z1]) {
    const g = new THREE.BufferGeometry(), xm = (X0 + X1) / 2;
    g.setAttribute('position', new THREE.Float32BufferAttribute([X0, H2, z, X1, H2, z, xm, H2 + ridge, z], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, H2, 11.7, H2, 5.85, H2 + ridge], 2));
    g.setIndex(z === Z0 ? [0, 2, 1] : [0, 1, 2]); g.computeVertexNormals(); G.red.push(g);
  }
  // windows: a row upstairs, wider ones and doors below, on the side facing the track (+x)
  const win = (z0, z1, y0, y1, x = X1) => {
    G.glass.push(boxAt(x + 0.02, (y0 + y1) / 2, (z0 + z1) / 2, 0.04, y1 - y0, z1 - z0));
    for (const [a, b, c, d] of [[z0, z1, y0 - 0.05, y0 + 0.03], [z0, z1, y1 - 0.03, y1 + 0.05]]) G.frame.push(boxM(x, x + 0.1, c, d, a, b));
    for (const zz of [z0, z1, (z0 + z1) / 2]) G.frame.push(boxM(x, x + 0.1, y0, y1, zz - 0.04, zz + 0.04));
  };
  for (const z of [3.2, 6.2, 9.2, 13.6, 16.6, 19.6]) win(z, z + 1.5, 4.6, 5.8);
  win(2.6, 5.2, 0.9, 2.4); win(14.5, 17.5, 0.9, 2.4); win(19, 21.5, 0.9, 2.4);
  G.dark.push(boxAt(X1 + 0.03, 1.1, 7.0, 0.06, 2.2, 1.0), boxAt(X1 + 0.03, 1.1, 18.2, 0.06, 2.2, 1.0));   // doors
  // windows on the gable end that faces the straight
  for (const x of [-20.5, -16.0, -13.2]) { G.glass.push(boxAt(x, 5.2, Z0 - 0.02, 1.2, 1.1, 0.04)); G.frame.push(boxAt(x, 5.2, Z0 - 0.05, 1.32, 1.22, 0.03)); }
  // downpipes
  for (const z of [Z0 + 0.25, Z1 - 0.25]) G.dark.push(boxAt(X1 + 0.1, H2 / 2, z, 0.1, H2, 0.1));
  // the chequered flag board on the grey wall
  const chq = new THREE.PlaneGeometry(2.8, 1.6); chq.rotateY(Math.PI / 2); chq.translate(X1 + 0.03, 1.75, 11.2);

  // the annex: brick, a hipped roof of brown tiles, and a red gable porch with black timbers
  const A0 = -21.5, A1 = -11.3, B0 = -21.5, B1 = 1.5, AH = 3.0;
  G.brick.push(boxM(A0, A1, 0, AH, B0, B1));
  const hip = new THREE.BufferGeometry(), ah = 2.6, o = 0.4;
  const xm = (A0 + A1) / 2, zr0 = B0 + (A1 - A0) / 2, zr1 = B1 - (A1 - A0) / 2;
  hip.setAttribute('position', new THREE.Float32BufferAttribute([
    A0 - o, AH, B0 - o, A1 + o, AH, B0 - o, A1 + o, AH, B1 + o, A0 - o, AH, B1 + o, xm, AH + ah, zr0, xm, AH + ah, zr1], 3));
  hip.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 11, 0, 11, 24, 0, 24, 5.5, 3, 5.5, 21], 2));
  hip.setIndex([0, 4, 1, 1, 4, 5, 1, 5, 2, 2, 5, 3, 3, 5, 4, 3, 4, 0]); hip.computeVertexNormals();
  // tiles: uvs along the slope
  const hp = hip.attributes.position, huv = hip.attributes.uv;
  for (let i = 0; i < hp.count; i++) huv.setXY(i, hp.getZ(i) * 0.5 + hp.getX(i) * 0.5, hp.getY(i) * 1.4);
  G.tiles.push(hip);
  // the porch: projects towards the pit lane
  const P0 = -11.3, P1 = -8.6, Q0 = -7.4, Q1 = -2.0, PH = 2.8, ph = 2.6, qm = (Q0 + Q1) / 2;
  G.brick.push(boxM(P0, P1, 0, 0.9, Q0, Q0 + 0.4), boxM(P0, P1, 0, 0.9, Q1 - 0.4, Q1));
  for (const z of [Q0 + 0.2, Q1 - 0.2]) G.timber.push(boxAt(P1 - 0.15, (0.9 + PH) / 2, z, 0.2, PH - 0.9, 0.2));
  G.timber.push(boxAt(P1 - 0.15, PH - 0.1, qm, 0.24, 0.2, Q1 - Q0));
  const pr = new THREE.BufferGeometry();
  pr.setAttribute('position', new THREE.Float32BufferAttribute([
    P0 - 1, PH, Q0 - 0.35, P1 + 0.3, PH, Q0 - 0.35, P1 + 0.3, PH + ph, qm, P0 - 1, PH + ph, qm,
    P1 + 0.3, PH, Q1 + 0.35, P0 - 1, PH, Q1 + 0.35, P0 - 1, PH + ph, qm, P1 + 0.3, PH + ph, qm], 3));
  pr.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 4, 0, 4, 4, 0, 4, 0, 0, 4, 0, 4, 4, 0, 4], 2));
  pr.setIndex([0, 2, 1, 0, 3, 2, 4, 6, 5, 4, 7, 6]); pr.computeVertexNormals();
  G.tiles.push(pr);
  // the gable face: red infill, black bargeboards and a king post
  const gf = new THREE.BufferGeometry();
  gf.setAttribute('position', new THREE.Float32BufferAttribute([P1 + 0.05, PH, Q0 - 0.2, P1 + 0.05, PH, Q1 + 0.2, P1 + 0.05, PH + ph - 0.1, qm], 3));
  gf.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
  gf.setIndex([0, 2, 1]); gf.computeVertexNormals(); G.gable.push(gf);
  const barge = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); const g = new THREE.BoxGeometry(0.1, 0.24, l); g.rotateX(-Math.atan2(b[1] - a[1], b[0] - a[0])); g.translate(P1 + 0.32, (a[1] + b[1]) / 2, (a[0] + b[0]) / 2); return g; };
  G.timber.push(barge([Q0 - 0.4, PH - 0.05], [qm, PH + ph + 0.05]), barge([Q1 + 0.4, PH - 0.05], [qm, PH + ph + 0.05]));
  G.timber.push(boxAt(P1 + 0.12, PH + ph * 0.45, qm, 0.08, ph * 0.9, 0.16), boxAt(P1 + 0.12, PH + 0.1, qm, 0.08, 0.14, Q1 - Q0));
  // annex windows and door
  for (const z of [-19.5, -16.0, -12.5]) { G.glass.push(boxAt(A1 + 0.02, 1.6, z, 0.04, 1.1, 1.6)); G.frame.push(boxM(A1, A1 + 0.09, 1.0, 2.2, z - 0.86, z + 0.86)); }
  G.glass.push(boxAt(A1 + 0.02, 1.2, qm, 0.04, 2.1, 1.6));
  // the podium: three brick steps with stone tops, under a chequered board on the wall
  const pz = -11.2;
  for (const [dz, h] of [[-1.3, 0.42], [0, 0.72], [1.3, 0.3]]) {
    G.brick.push(boxM(A1, A1 + 1.1, 0, h, pz + dz - 0.62, pz + dz + 0.62));
    G.frame.push(boxAt(A1 + 0.58, h + 0.03, pz + dz, 1.24, 0.06, 1.3));
  }
  const pb = new THREE.PlaneGeometry(4.6, 2.9); pb.rotateY(Math.PI / 2); pb.translate(A1 + 0.03, 2.25 - 0.2, pz);

  const out = new THREE.Group();
  for (const [k, list] of Object.entries(G)) if (list.length) { const me = new THREE.Mesh(merge(list), M[k]); me.name = 'Clubhouse'; out.add(me); }
  out.add(new THREE.Mesh(chq, M.chequer), new THREE.Mesh(pb, M.podium));
  return out;
}

// ------------------------------------------------------------------ karts
function liveryTex(kind) {
  return canvasTex(512, 512, (g, w, h) => {
    const r = rng(kind === 'teal' ? 131 : 132);
    if (kind === 'teal') {
      const cols = ['#0f2f3a', '#1b5866', '#2a7f8d', '#3fa1ac', '#7ac7cc', '#14414e', '#0b1f27'];
      const s = 64;
      for (let y = 0; y < h; y += s) for (let x = 0; x < w; x += s) for (const t of [[[x, y], [x + s, y], [x, y + s]], [[x + s, y], [x + s, y + s], [x, y + s]]]) {
        g.fillStyle = cols[Math.floor(r() * cols.length)]; g.beginPath(); g.moveTo(...t[0]); g.lineTo(...t[1]); g.lineTo(...t[2]); g.fill();
      }
    } else {
      g.fillStyle = '#b3141c'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#f2f2f0'; for (let k = -2; k < 6; k++) { g.beginPath(); g.moveTo(k * 110, 0); g.lineTo(k * 110 + 40, 0); g.lineTo(k * 110 + 240, h); g.lineTo(k * 110 + 200, h); g.fill(); }
      g.fillStyle = '#111'; for (let k = -2; k < 6; k++) { g.beginPath(); g.moveTo(k * 110 + 48, 0); g.lineTo(k * 110 + 60, 0); g.lineTo(k * 110 + 260, h); g.lineTo(k * 110 + 248, h); g.fill(); }
    }
  }, { aniso: 4 });
}
function numberAtlas(nums) {
  return canvasTex(128 * nums.length, 128, (g) => {
    nums.forEach((n, i) => {
      g.fillStyle = '#f5f5f3'; g.fillRect(i * 128, 0, 128, 128);
      g.fillStyle = '#d0111b'; g.font = '900 84px Manrope, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 6; g.strokeStyle = '#111'; g.strokeText(String(n), i * 128 + 64, 70); g.fillText(String(n), i * 128 + 64, 70);
    });
  }, { aniso: 4 });
}
/** One kart's parts by material, in kart space: front towards -z, ground at y = 0. */
function kartParts() {
  const P = { body: [], pod: [], frame: [], tyre: [], rim: [], alu: [], engine: [], tank: [] };
  const top = (pts, y0, h, bev = 0.02) => {
    const s = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, z)));
    const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 2, curveSegments: 6 });
    g.rotateX(Math.PI / 2); g.translate(0, y0 + h, 0); return g;
  };
  const side = (pts, w, bev = 0.015) => {
    const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
    const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 2 });
    g.rotateY(-Math.PI / 2); g.translate(w / 2, 0, 0); return g;
  };
  // mirrored across x, with the triangles turned back the right way round
  const mirror = (g) => {
    const m = (g.index ? g.toNonIndexed() : g.clone()); m.scale(-1, 1, 1);
    for (const a of Object.values(m.attributes)) for (let i = 0; i < a.count; i += 3) for (let c = 0; c < a.itemSize; c++) {
      const t = a.getComponent(i + 1, c); a.setComponent(i + 1, c, a.getComponent(i + 2, c)); a.setComponent(i + 2, c, t);
    }
    return m;
  };
  // bumpers and nose
  P.body.push(top([[-0.5, -0.98], [0.5, -0.98], [0.44, -0.74], [-0.44, -0.74]], 0.05, 0.1));
  P.body.push(side([[-0.88, 0.1], [-0.88, 0.17], [-0.58, 0.31], [-0.4, 0.31], [-0.4, 0.1]], 0.5));
  P.body.push(top([[-0.7, 0.62], [0.7, 0.62], [0.73, 0.78], [0.66, 0.93], [-0.66, 0.93], [-0.73, 0.78]], 0.05, 0.14));
  P.body.push(top([[-0.66, 0.84], [0.66, 0.84], [0.66, 0.9], [-0.66, 0.9]], 0.19, 0.08, 0.01));
  // side pods (livery)
  const pod = top([[0.38, -0.5], [0.62, -0.44], [0.69, -0.2], [0.69, 0.3], [0.62, 0.44], [0.38, 0.44]], 0.06, 0.16, 0.025);
  P.pod.push(pod, mirror(pod));
  // frame and floor
  const fr = (pts, r = 0.014) => P.frame.push(tube(pts.map(([x, y, z]) => [x, y, z, r]), 6));
  for (const s of [-1, 1]) { fr([[0.24 * s, 0.07, -0.8], [0.27 * s, 0.07, -0.35], [0.3 * s, 0.07, 0.6]]); fr([[0.24 * s, 0.07, -0.6], [0.5 * s, 0.11, -0.6]]); fr([[0.3 * s, 0.07, 0.2], [0.24 * s, 0.33, 0.45]]); }
  fr([[-0.24, 0.07, -0.8], [0.24, 0.07, -0.8]]); fr([[-0.3, 0.07, 0.3], [0.3, 0.07, 0.3]]);
  P.alu.push(boxAt(0, 0.06, -0.36, 0.46, 0.008, 0.76));
  P.alu.push(tube([[-0.62, 0.14, 0.56, 0.02], [0.62, 0.14, 0.56, 0.02]], 8));
  // wheels
  const wheel = (x, z, R, w) => {
    const prof = [new THREE.Vector2(R * 0.62, -w / 2), new THREE.Vector2(R - 0.02, -w / 2), new THREE.Vector2(R, -w / 2 + 0.02), new THREE.Vector2(R, w / 2 - 0.02), new THREE.Vector2(R - 0.02, w / 2), new THREE.Vector2(R * 0.62, w / 2)];
    const t = new THREE.LatheGeometry(prof, 18); t.rotateZ(Math.PI / 2); t.translate(x, R, z); P.tyre.push(t);
    const rim = new THREE.CylinderGeometry(R * 0.63, R * 0.63, w * 0.84, 14); rim.rotateZ(Math.PI / 2); rim.translate(x, R, z); P.rim.push(rim);
  };
  for (const s of [-1, 1]) { wheel(0.56 * s, -0.6, 0.13, 0.12); wheel(0.6 * s, 0.56, 0.14, 0.19); }
  // seat: a moulded bucket, tilted back
  const seatPts = [];
  for (let k = 0; k <= 12; k++) { const a = Math.PI * k / 12; seatPts.push([0.2 * Math.cos(a), 0.17 * Math.sin(a)]); }
  const inner = seatPts.slice().reverse().map(([x, z]) => [x * 0.9, z * 0.88]);
  const shell = top([[0.2, -0.12], ...seatPts, [-0.2, -0.12], [-0.18, -0.12], ...inner, [0.18, -0.12]], 0.0, 0.42, 0.008);
  shell.rotateX(0.3); shell.translate(0, 0.08, 0.2); P.body.push(shell);
  const base = top([[-0.18, -0.1], [0.18, -0.1], [0.18, 0.12], [-0.18, 0.12]], 0.07, 0.03, 0.01); base.translate(0, 0, 0.2); P.body.push(base);
  // steering
  P.body.push(tube([[0, 0.1, -0.56, 0.014], [0, 0.38, -0.23, 0.014]], 6));
  const wh = new THREE.TorusGeometry(0.14, 0.016, 6, 22), d = new THREE.Vector3(0, 0.28, 0.33).normalize();
  wh.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d)); wh.translate(0, 0.39, -0.22); P.body.push(wh);
  P.body.push(boxAt(0, 0.39, -0.22, 0.26, 0.03, 0.04));
  P.alu.push(boxAt(-0.08, 0.12, -0.74, 0.06, 0.12, 0.02), boxAt(0.08, 0.12, -0.74, 0.06, 0.12, 0.02));
  // engine on the right, fuel tank in front of it, exhaust can
  P.engine.push(boxAt(0.4, 0.22, 0.4, 0.24, 0.22, 0.24), boxAt(0.4, 0.38, 0.4, 0.2, 0.1, 0.2));
  P.body.push(new THREE.CylinderGeometry(0.08, 0.08, 0.1, 12).rotateZ(Math.PI / 2).translate(0.58, 0.3, 0.36));
  P.tank.push(boxAt(0.4, 0.3, 0.15, 0.2, 0.2, 0.14));
  P.alu.push(new THREE.CylinderGeometry(0.055, 0.055, 0.32, 10).rotateX(Math.PI / 2).translate(0.27, 0.28, 0.64));
  P.body.push(boxAt(0.2, 0.16, 0.52, 0.04, 0.14, 0.2));
  const panel = new THREE.PlaneGeometry(0.42, 0.29); panel.rotateZ(Math.PI); panel.rotateX(-Math.PI / 2 - Math.atan2(0.14, 0.3)); panel.translate(0, 0.258, -0.738);
  return { P, panel };
}
function karts(M, nums, liveries) {
  const { P, panel } = kartParts(), out = { teal: [], red: [] }, lists = {}, panels = [];
  const spots = [];
  for (let i = 0; i < nums.length; i++) spots.push([-5.1 + (i % 2) * 0.25, -6.4 + i * 2.3, -0.42 + (i % 3 - 1) * 0.06]);
  spots.forEach(([x, z, ry], i) => {
    _m.compose(_v.set(x, 0, z), _q.setFromAxisAngle(_up, ry), _s.set(1, 1, 1));
    for (const [k, list] of Object.entries(P)) {
      const key = k === 'pod' ? 'pod_' + liveries[i] : k;
      (lists[key] = lists[key] || []).push(...list.map((g) => g.clone().applyMatrix4(_m)));
    }
    const pg = panel.clone(), uv = pg.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setX(k, (i + uv.getX(k)) / nums.length);
    panels.push(pg.applyMatrix4(_m).translate(0, 0.004, 0));
  });
  const g = new THREE.Group();
  for (const [k, list] of Object.entries(lists)) { const me = new THREE.Mesh(merge(list), M[k]); me.name = 'Karts'; g.add(me); }
  const pn = new THREE.Mesh(mergeGeometries(panels), M.numbers); pn.name = 'Karts'; g.add(pn);
  return { group: g, out };
}

// ------------------------------------------------------------------ trees
function* treesGen(renderer, W, DF, L) {
  const group = new THREE.Group(), M = treeMaterials();
  const kinds = [['oak', 1, 2], ['oak', 2, 2], ['oak', 3, 3], ['oak', 4, 2], ['oak', 5, 3], ['pine', 6, 0], ['sugi', 7, 1]];
  const V = kinds.map(([k, s, c]) => ({ kind: k, ...makeTree(k, s, c) }));
  const r = rng(141), near = V.map(() => []);
  yield;
  const add = (vi, x, z, s) => {
    _q.setFromAxisAngle(_up, r() * Math.PI * 2);
    _m.compose(_v.set(x, L.H(x, z) - 0.2, z), _q, _s.set(s, s * (0.9 + r() * 0.2), s));
    near[vi].push(_m.clone());
  };
  const oak = () => Math.floor(r() * 5);
  // belts of trees round the site: along the mill race (north and east), the west edge and behind
  // the clubhouse
  const belts = [
    [[40, 120], [260, 110], [520, 120], [820, 130], [1010, 190], [1180, 330], [1330, 470], [1420, 640], [1460, 900]],
    [[20, 150], [10, 420], [20, 700], [40, 940]],
    [[700, 1060], [900, 1040], [1150, 1010], [1400, 980]],
    [[-60, 1000], [120, 1120], [300, 1230], [640, 1260]],
  ];
  for (const b of belts) for (const [x, z] of along(atPx(W, b), 7.5)) {
    const jx = x + (r() - 0.5) * 6, jz = z + (r() - 0.5) * 6;
    if (DF.at(jx, jz) < HW + 6) continue;
    if (jx > -26 && jx < -4 && jz > -26 && jz < 28) continue;   // the clubhouse and paddock
    add(r() < 0.08 ? 5 + Math.floor(r() * 2) : oak(), jx, jz, 0.85 + r() * 0.4);
    if (r() < 0.5) { const kx = jx + (r() - 0.5) * 12, kz = jz + (r() - 0.5) * 12; if (DF.at(kx, kz) > HW + 6 && !(kx > -26 && kx < -4 && kz > -26 && kz < 28)) add(oak(), kx, kz, 0.75 + r() * 0.4); }
  }
  // the big oaks in the infield (one wears a skirt of tyres under a blue sheet)
  const big = [W(398, 716), W(602, 786), W(236, 560)];
  big.forEach((v, i) => add(i % 5, v.x, v.z, 1.15 + i * 0.05));
  V.forEach((v, i) => {
    const list = near[i]; if (!list.length) return;
    const w = new THREE.InstancedMesh(v.wood, M.wood, list.length), l = new THREE.InstancedMesh(v.leaf, M.leaf, list.length);
    list.forEach((m, k) => { w.setMatrixAt(k, m); l.setMatrixAt(k, m); });
    w.computeBoundingSphere(); l.computeBoundingSphere();
    group.add(w, l);
  });
  yield;
  // far: hedgerow trees along the field boundaries and copses, as impostors
  const imp = bakeImpostors(renderer, V.slice(0, 5));
  yield;
  const quads = imp.cells.map((c) => impostorQuad(c)), geos = [], tmp = new THREE.Matrix4();
  const c = DF.centre;
  const NC = noise(5);
  for (let tries = 0, placed = 0; tries < 60000 && placed < 3800; tries++) {
    const rad = 150 + Math.pow(r(), 1.3) * 1300, a = r() * Math.PI * 2;
    const x = c.x + Math.cos(a) * rad, z = c.y + Math.sin(a) * rad;
    const fx = (x * 0.93 + z * 0.37) / 170, fz = (-x * 0.37 + z * 0.93) / 125;
    const e = Math.min(Math.abs(fx - Math.round(fx)) * 170, Math.abs(fz - Math.round(fz)) * 125);
    const copse = NC.fbm(x / 120, z / 120, 2) > 0.38;
    if (e > 4 && !copse) continue;
    if (!copse && r() < 0.35) continue;
    const s = 0.8 + r() * 0.5;
    _q.setFromAxisAngle(_up, r() * Math.PI);
    tmp.compose(new THREE.Vector3(x, L.H(x, z) - 0.6, z), _q, new THREE.Vector3(s, s * (0.9 + r() * 0.25), s));
    geos.push(quads[Math.floor(r() * quads.length)].clone().applyMatrix4(tmp));
    placed++;
  }
  const bigG = mergeGeometries(geos), nrm = bigG.attributes.normal;
  for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, nrm.getX(i), 1, nrm.getZ(i));
  const im = atmo(new THREE.MeshStandardMaterial({ color: 0x8a8a8a, map: imp.texture, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 1, metalness: 0, envMapIntensity: 0.2 }));
  im.alphaToCoverage = true; im.userData.key = 'impostor';
  const farMesh = new THREE.Mesh(bigG, im); farMesh.name = 'Hedgerows';
  group.add(farMesh);
  return { group, big };
}

// ------------------------------------------------------------------ the scene
export function* buildWhiltonGen(renderer, sky) {
  const t0 = performance.now();
  const g = new THREE.Group(); g.add(sky);
  const Lay = layout(), { W } = Lay;
  const DF = distanceField(Lay.F); yield;
  const L = landform(DF);
  const T = yield* texturesGen(); yield;
  const ground = new THREE.Mesh(groundMesh(L, DF), groundMaterial(T, DF)); ground.name = 'Ground';
  // the start line, a few metres behind the car
  const startS = (Lay.F[Lay.carIndex].s + 9 * (Lay.F[(Lay.carIndex + 1) % Lay.F.length].p.z > Lay.F[Lay.carIndex].p.z ? 1 : -1) + Lay.len) % Lay.len;
  const R = puddleReflector();
  const track = new THREE.Mesh(trackRibbon(Lay), trackMaterial(T, startS, R)); track.name = 'Ground';
  track.onBeforeRender = R.before; track.userData.dispose = R.dispose;
  g.add(ground, track); yield;

  const conc = atmo(new THREE.MeshStandardMaterial({ map: T.concrete.map, normalMap: T.concrete.normal, normalScale: new THREE.Vector2(0.5, 0.5), color: 0xe4e2dc, roughness: 0.88, metalness: 0 }));
  conc.map = T.concrete.map.clone(); conc.map.repeat.set(1 / 3, 1 / 3); conc.map.needsUpdate = true;
  conc.normalMap = T.concrete.normal.clone(); conc.normalMap.repeat.set(1 / 3, 1 / 3); conc.normalMap.needsUpdate = true;
  conc.polygonOffset = true; conc.polygonOffsetFactor = -1; conc.polygonOffsetUnits = -2;
  // the pit apron and paddock, from the track's edge back to the clubhouse
  const apron = new THREE.Mesh(merge([boxM(-24, -2.25, -0.2, -0.008, -30, 30)]), conc); apron.name = 'Ground';
  g.add(apron);

  const wood = woodTex();
  const mk = (o) => atmo(new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0, ...o }));
  const redC = cladTex([170, 30, 34], true), greyC = cladTex([150, 154, 158], false, 0.25), roofC = cladTex([92, 96, 100], true, 0.3);
  const brick = brickTex(), tiles = tileTex();
  const rep = (t, k) => { const c = t.clone(); c.repeat.set(k, k); c.needsUpdate = true; return c; };
  const M = {
    red: mk({ map: redC.map, normalMap: redC.normal, roughness: 0.55, metalness: 0.3 }),
    grey: mk({ map: greyC.map, normalMap: greyC.normal, roughness: 0.6, metalness: 0.3 }),
    roof: mk({ map: roofC.map, normalMap: roofC.normal, roughness: 0.7, metalness: 0.3 }),
    brick: mk({ map: rep(brick.map, 0.5), normalMap: rep(brick.normal, 0.5), roughness: 0.9 }),
    tiles: mk({ map: rep(tiles.map, 0.6), normalMap: rep(tiles.normal, 0.6), roughness: 0.85 }),
    glass: mk({ color: 0x1b2228, roughness: 0.06, metalness: 0.9 }),
    frame: mk({ color: 0xd9dad6, roughness: 0.5 }),
    gable: mk({ color: 0xa11f22, roughness: 0.8 }),
    dark: mk({ color: 0x2a2b2e, roughness: 0.6, metalness: 0.4 }),
    timber: mk({ color: 0x1c1a19, roughness: 0.8 }),
    chequer: mk({ map: chequerTex(false), roughness: 0.5 }),
    podium: mk({ map: chequerTex(true), roughness: 0.45 }),
    wood: mk({ map: wood.map, normalMap: wood.normal, roughness: 0.92 }),
    steel: mk({ color: 0xa7abb0, roughness: 0.38, metalness: 0.85 }),
    mast: mk({ color: 0x9fa3a8, roughness: 0.45, metalness: 0.8 }),
    lampGlass: mk({ color: 0xe8ecf0, emissive: 0x303030, roughness: 0.2 }),
    rubber: mk({ color: 0x1a1a1b, roughness: 0.82 }),
    banner: mk({ map: bannerTex(), roughness: 0.5 }),
    tarp: mk({ color: 0x3a78a8, roughness: 0.55 }),
    cone: mk({ color: 0xff6a13, roughness: 0.55 }),
    // karts
    body: mk({ color: 0x131416, roughness: 0.3 }),
    pod_teal: mk({ map: rep(liveryTex('teal'), 1.4), roughness: 0.32 }),
    pod_red: mk({ map: rep(liveryTex('red'), 1.4), roughness: 0.32 }),
    frame: mk({ color: 0xb3161c, roughness: 0.4, metalness: 0.4 }),
    tyre: mk({ color: 0x161617, roughness: 0.75 }),
    rim: mk({ color: 0xb8bcc0, roughness: 0.3, metalness: 0.8 }),
    alu: mk({ color: 0xc4c7ca, roughness: 0.3, metalness: 0.85 }),
    engine: mk({ color: 0xc21d1d, roughness: 0.45, metalness: 0.3 }),
    tank: mk({ color: 0xe8e6de, roughness: 0.5, transparent: false }),
  };
  M.frame.name = 'kartframe';
  // a clubhouse frame material distinct from the kart frame (white window frames)
  const clubM = { ...M, frame: mk({ color: 0xdcdcd8, roughness: 0.5 }) };
  const club = clubhouse(clubM); g.add(club);
  yield;

  const nums = [9, 7, 12, 3, 15, 4];
  M.numbers = mk({ map: numberAtlas(nums), roughness: 0.4 });
  const K = karts(M, nums, ['teal', 'teal', 'red', 'teal', 'red', 'teal']); g.add(K.group);

  // tyre walls
  const tyreMats = tyreWalls(Lay, DF, W, L);
  const tyres = new THREE.InstancedMesh(tyreGeometry(), M.rubber, tyreMats.length); tyres.name = 'Tyres';
  const tr = rng(151), tc = new THREE.Color();
  tyreMats.forEach((m, i) => { tyres.setMatrixAt(i, m); tc.setScalar(0.8 + tr() * 0.5); if (tr() < 0.05) tc.setRGB(1.8, 1.8, 1.75); tyres.setColorAt(i, tc); });
  tyres.computeBoundingSphere();
  g.add(tyres);
  // fences, the barrier, masts, a sponsor board, cones and the tyre skirt round the big oak
  const fenceMesh = new THREE.Mesh(fences(W, L), M.wood); fenceMesh.name = 'Fences'; g.add(fenceMesh);
  const AR = armco(W, L); const ar1 = new THREE.Mesh(AR.steel, M.steel), ar2 = new THREE.Mesh(AR.wood, M.wood); g.add(ar1, ar2);
  const MG = mastGeometry(), FL = floodlights(MG.H), masts = new THREE.Group();
  for (const [px, py] of [[330, 640], [592, 420], [1040, 700], [870, 236], [1250, 890]]) {
    const v = W(px, py), m = new THREE.Group();
    m.add(new THREE.Mesh(MG.frame, M.mast), new THREE.Mesh(FL.housing, M.dark || M.body), new THREE.Mesh(FL.glass, M.lampGlass));
    m.position.set(v.x, L.H(v.x, v.z), v.z);
    // the lamps face the middle of the circuit
    m.rotation.y = Math.atan2(DF.centre.x - v.x, DF.centre.y - v.z);
    masts.add(m);
  }
  g.add(masts);
  const bn = W(1180, 420), bp = new THREE.Group();
  const board = new THREE.Mesh(new THREE.BoxGeometry(7.5, 1.0, 0.06), M.banner); board.position.y = 1.15; bp.add(board);
  for (const x of [-3.4, 3.4]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.7, 0.1), M.steel); p.position.set(x, 0.85, -0.05); bp.add(p); }
  bp.position.set(bn.x, L.H(bn.x, bn.z), bn.z); bp.rotation.y = Math.atan2(DF.centre.x - bn.x, DF.centre.y - bn.z); g.add(bp);
  const cones = [];
  for (const [px, py] of [[548, 280], [994, 596], [262, 948]]) { const v = W(px, py); cones.push(new THREE.ConeGeometry(0.16, 0.45, 14).translate(v.x, L.H(v.x, v.z) + 0.25, v.z), boxAt(v.x, L.H(v.x, v.z) + 0.015, v.z, 0.36, 0.03, 0.36)); }
  g.add(new THREE.Mesh(merge(cones), M.cone));
  yield;

  const TR = yield* treesGen(renderer, W, DF, L);
  g.add(TR.group);
  const sk = TR.big[0];
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.25, 0.72, 20, 1, true), M.tarp); skirt.position.set(sk.x, L.H(sk.x, sk.z) + 0.34, sk.z);
  const skTop = new THREE.Mesh(new THREE.RingGeometry(0.45, 1.15, 20).rotateX(-Math.PI / 2), M.tarp); skTop.position.set(sk.x, L.H(sk.x, sk.z) + 0.7, sk.z);
  g.add(skirt, skTop);
  // a farm shed beyond the west fence (dark green cladding)
  const shedC = cladTex([46, 70, 52], true, 0.25);
  const shedM = mk({ map: shedC.map, normalMap: shedC.normal, roughness: 0.6, metalness: 0.3 });
  const sv = W(-60, 470), shed = new THREE.Mesh(merge([boxM(-7, 7, 0, 6, -14, 14)]), shedM);
  shed.position.set(sv.x - 12, L.H(sv.x, sv.z), sv.z); g.add(shed);
  const sroof = new THREE.Mesh(gableRoof(-7, 7, -14, 14, 6, 1.8, 0.35), M.roof); sroof.position.copy(shed.position); g.add(sroof);
  yield;

  // light: the same rig as the other outdoor scene (sun or moon casting shadows, sky fill)
  const hemi = new THREE.HemisphereLight(0xcfe0ff, 0x5b5a48, 1.3); g.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe0bb, 2.6); sun.position.set(-50, 45, 70); g.add(sun);
  const fill = new THREE.DirectionalLight(0x9fb4ff, 0.5); fill.position.set(30, 20, -40); g.add(fill);
  const moon = new THREE.DirectionalLight(0x9fb6ff, 0); g.add(moon);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 40, far: 180 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.camera.layers.enable(1); sun.shadow.camera.layers.enable(2);
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  for (const o of [ground, track, apron]) o.receiveShadow = true;
  const castRecv = [club, K.group, tyres, fenceMesh, ar1, ar2, masts, bp, shed];
  for (const o of castRecv) o.traverse((x) => { if (x.isMesh) { x.castShadow = true; x.receiveShadow = true; } });
  TR.group.traverse((o) => { if (o.isInstancedMesh) { o.castShadow = true; o.receiveShadow = true; } });
  const seen = new Set();
  g.traverse((o) => { const m = o.isMesh && o.material; if (m && m.isMeshStandardMaterial && !seen.has(m)) { seen.add(m); if (m !== M.glass) m.envMapIntensity = 0.45; } });
  g.userData.buildMs = Math.round(performance.now() - t0);
  g.userData.tyres = tyreMats.length;
  return { group: g, rig: { hemi, sun, fill, moon } };
}
