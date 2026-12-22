// The workshop: a dark, clean studio bay with a hexagon LED ceiling, a turntable, and a working
// garage round it (tool cabinets, bench and pegboard, a two-post lift, tyre and wheel racks, a
// roller door). All geometry and textures are generated here. The car sits at the origin facing -z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, noise, clamp, mix, canvasTex, canvasSurface, atmo } from './scenekit.js';

const HALF = 16, HIGH = 9;

// ------------------------------------------------------------------ helpers
// static geometry is gathered per material and merged into one mesh each, to keep draw calls low
function buckets() {
  const map = new Map();
  const add = (mat, geo, m) => {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (m) g.applyMatrix4(m);
    if (!map.has(mat)) map.set(mat, []);
    map.get(mat).push(g);
  };
  const build = (group) => {
    for (const [mat, list] of map) { const mesh = new THREE.Mesh(mergeGeometries(list), mat); group.add(mesh); }
  };
  return { add, build };
}
const M4 = (x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(s, s, s));
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (r0, r1, h, n = 16) => new THREE.CylinderGeometry(r0, r1, h, n);

// a box with rounded vertical edges and bevelled faces (base at y = 0, centred in x and z)
function rbox(w, h, d, r = 0.03, bevel = 0.01) {
  const s = new THREE.Shape(), x = -w / 2 + bevel, y = -d / 2 + bevel, W = w - 2 * bevel, D = d - 2 * bevel, R = Math.min(r, W / 2, D / 2);
  s.moveTo(x + R, y); s.lineTo(x + W - R, y); s.quadraticCurveTo(x + W, y, x + W, y + R); s.lineTo(x + W, y + D - R); s.quadraticCurveTo(x + W, y + D, x + W - R, y + D);
  s.lineTo(x + R, y + D); s.quadraticCurveTo(x, y + D, x, y + D - R); s.lineTo(x, y + R); s.quadraticCurveTo(x, y, x + R, y);
  const g = new THREE.ExtrudeGeometry(s, { depth: h - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 4 });
  g.rotateX(-Math.PI / 2); g.translate(0, bevel, 0);
  return g;
}

// soft contact shadow under a prop
let BLOB = null;
function blobTex() {
  if (BLOB) return BLOB;
  BLOB = canvasTex(128, 128, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(0,0,0,0.75)'); g.addColorStop(0.55, 'rgba(0,0,0,0.4)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  });
  return BLOB;
}

// ------------------------------------------------------------------ textures
function floorSurface() {
  const r = rng(3), S = 1024;
  const N = noise(5);
  // speckle and trowel marks are drawn into both albedo and height from the same random stream
  const speck = []; for (let i = 0; i < 26000; i++) speck.push([r() * S, r() * S, 0.6 + r() * 2.2, r()]);
  const swirls = []; for (let i = 0; i < 60; i++) swirls.push([r() * S, r() * S, 60 + r() * 260, r() * Math.PI * 2, 0.6 + r() * 1.6]);
  const cracks = []; for (let i = 0; i < 5; i++) { const pts = []; let x = r() * S, y = r() * S, a = r() * Math.PI * 2; for (let k = 0; k < 40; k++) { a += (r() - 0.5) * 0.6; x += Math.cos(a) * 5; y += Math.sin(a) * 5; pts.push([x, y]); } cracks.push(pts); }
  const albedo = (c, w, h) => {
    c.fillStyle = '#44464c'; c.fillRect(0, 0, w, h);
    // broad cloudy variation from tiling noise
    const img = c.getImageData(0, 0, w, h), d = img.data;
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
      const v = N.tfbm(x / w * 4, y / h * 4, 4, 4) * 22 + N.t(x / w * 40, y / h * 40, 40) * 5, i = (y * w + x) * 4;
      d[i] += v; d[i + 1] += v; d[i + 2] += v * 1.05;
    }
    c.putImageData(img, 0, 0);
    for (const [x, y, s, t] of speck) { const v = t < 0.8 ? 34 + t * 40 : 96 + t * 50; c.fillStyle = `rgba(${v},${v},${v + 4},${t < 0.8 ? 0.3 : 0.28})`; c.fillRect(x, y, s, s); }
    c.lineCap = 'round';
    for (const [x, y, rad, a, wd] of swirls) { c.strokeStyle = 'rgba(255,255,255,0.035)'; c.lineWidth = wd * 14; c.beginPath(); c.arc(x, y, rad, a, a + 1.2); c.stroke(); }
    c.strokeStyle = 'rgba(10,10,12,0.55)'; c.lineWidth = 1.4;
    for (const pts of cracks) { c.beginPath(); pts.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); }
    // saw-cut joints at the tile edges (6 m)
    c.fillStyle = 'rgba(8,8,10,0.85)'; c.fillRect(0, 0, w, 3); c.fillRect(0, 0, 3, h);
    c.fillStyle = 'rgba(120,120,124,0.25)'; c.fillRect(0, 3, w, 2); c.fillRect(3, 0, 2, h);
  };
  const height = (c, w, h) => {
    c.fillStyle = '#808080'; c.fillRect(0, 0, w, h);
    for (const [x, y, s, t] of speck) if (t > 0.85) { c.fillStyle = 'rgba(40,40,40,0.6)'; c.fillRect(x, y, s * 0.7, s * 0.7); }
    c.strokeStyle = '#303030'; c.lineWidth = 1.6;
    for (const pts of cracks) { c.beginPath(); pts.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); }
    c.fillStyle = '#000'; c.fillRect(0, 0, w, 4); c.fillRect(0, 0, 4, h);
  };
  const s = canvasSurface(S, S, albedo, height, { strength: 4 });
  // roughness: polished, with duller scuffed patches
  const rough = canvasTex(512, 512, (c, w, h) => {
    const img = c.createImageData(w, h), d = img.data;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const v = clamp(0.46 + N.tfbm(x / w * 5 + 3, y / h * 5, 5, 4) * 0.3 + Math.max(0, N.t(x / w * 22, y / h * 22, 22)) * 0.12, 0.28, 0.9), i = (y * w + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = v * 255; d[i + 3] = 255;
    }
    c.putImageData(img, 0, 0);
  }, { srgb: false });
  return { ...s, rough };
}

// stains across the whole room (not tiled): oil under the lift and bench, tyre marks to the turntable
function stainTex() {
  const r = rng(17);
  return canvasTex(1024, 1024, (c, w, h) => {
    const P = (x, z) => [(x / (HALF * 2) + 0.5) * w, (1 - (z / (HALF * 2) + 0.5)) * h];   // world -> canvas (flipY)
    c.fillStyle = '#fff'; c.fillRect(0, 0, w, h);
    const blot = (x, z, rad, a) => {
      const [px, py] = P(x, z), R = rad / (HALF * 2) * w;
      for (let k = 0; k < 6; k++) {
        const ox = (r() - 0.5) * R, oy = (r() - 0.5) * R, rr = R * (0.4 + r() * 0.6);
        const g = c.createRadialGradient(px + ox, py + oy, 0, px + ox, py + oy, rr);
        g.addColorStop(0, `rgba(40,38,36,${a})`); g.addColorStop(1, 'rgba(40,38,36,0)');
        c.fillStyle = g; c.beginPath(); c.arc(px + ox, py + oy, rr, 0, Math.PI * 2); c.fill();
      }
    };
    blot(-9.5, -7, 1.6, 0.45); blot(-8.8, -6.2, 0.7, 0.5); blot(2.6, 13.8, 1.2, 0.3); blot(9.5, 12.5, 1.4, 0.25); blot(-13, 0.5, 2.0, 0.2);
    for (let i = 0; i < 26; i++) blot((r() - 0.5) * 28, (r() - 0.5) * 28, 0.2 + r() * 0.5, 0.2 + r() * 0.2);
    // tyre marks sweeping in from the roller door
    c.lineCap = 'round';
    for (const off of [-0.8, 0.8]) for (let k = 0; k < 3; k++) {
      c.strokeStyle = `rgba(20,20,22,${0.10 + r() * 0.08})`; c.lineWidth = 0.2 / (HALF * 2) * w;
      c.beginPath();
      for (let t = 0; t <= 1.0001; t += 0.05) {
        const x = mix(-15, -2.5, t) + Math.sin(t * Math.PI) * 0.5, z = off + Math.sin(t * 2.6) * 2.2 * (1 - t) + (r() - 0.5) * 0.05;
        const [px, py] = P(x, z); t ? c.lineTo(px, py) : c.moveTo(px, py);
      }
      c.stroke();
    }
    // wear around the turntable edge
    const [cx, cy] = P(0, 0), R = 3.4 / (HALF * 2) * w;
    const g = c.createRadialGradient(cx, cy, R * 0.85, cx, cy, R * 1.3); g.addColorStop(0, 'rgba(60,60,62,0)'); g.addColorStop(0.5, 'rgba(60,60,62,0.18)'); g.addColorStop(1, 'rgba(60,60,62,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  }, { aniso: 4 });
}

function claddingSurface() {
  // insulated metal wall panels: ribs every 25 cm, a panel joint every metre
  const S = 512;
  const albedo = (c, w, h) => {
    c.fillStyle = '#4a4d55'; c.fillRect(0, 0, w, h);
    const r = rng(8);
    for (let i = 0; i < 8; i++) { const x = (i + 0.5) * w / 8; const g = c.createLinearGradient(x - 20, 0, x + 20, 0); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(255,255,255,0.05)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(x - 20, 0, 40, h); }
    for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(0,0,0,${0.03 + r() * 0.05})`; c.fillRect(r() * w, r() * h, 2 + r() * 6, 30 + r() * 200); }
    c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(0, 0, 3, h); c.fillRect(w / 2, 0, 3, h);
  };
  const height = (c, w, h) => {
    c.fillStyle = '#202020'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) {
      const x = (i + 0.5) * w / 8, g = c.createLinearGradient(x - 18, 0, x + 18, 0);
      g.addColorStop(0, '#202020'); g.addColorStop(0.25, '#e0e0e0'); g.addColorStop(0.75, '#e0e0e0'); g.addColorStop(1, '#202020');
      c.fillStyle = g; c.fillRect(x - 18, 0, 36, h);
    }
    c.fillStyle = '#000'; c.fillRect(0, 0, 4, h); c.fillRect(w / 2, 0, 4, h);
  };
  return canvasSurface(S, S, albedo, height, { strength: 5 });
}

function rollerSurface() {
  const S = 256;
  const albedo = (c, w, h) => { c.fillStyle = '#3a3d44'; c.fillRect(0, 0, w, h); for (let i = 0; i < 8; i++) { c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(0, i * h / 8, w, 2); c.fillStyle = 'rgba(255,255,255,0.06)'; c.fillRect(0, i * h / 8 + 3, w, 3); } };
  const height = (c, w, h) => { for (let i = 0; i < 8; i++) { const y = i * h / 8, g = c.createLinearGradient(0, y, 0, y + h / 8); g.addColorStop(0, '#000'); g.addColorStop(0.15, '#c0c0c0'); g.addColorStop(0.5, '#ffffff'); g.addColorStop(0.85, '#c0c0c0'); g.addColorStop(1, '#000'); c.fillStyle = g; c.fillRect(0, y, w, h / 8); } };
  return canvasSurface(S, S, albedo, height, { strength: 6 });
}

function hazardTex() {
  return canvasTex(256, 64, (c, w, h) => {
    c.fillStyle = '#f2c21c'; c.fillRect(0, 0, w, h); c.fillStyle = '#141414';
    for (let x = -h; x < w + h; x += 48) { c.beginPath(); c.moveTo(x, h); c.lineTo(x + 24, h); c.lineTo(x + 24 + h, 0); c.lineTo(x + h, 0); c.fill(); }
  });
}

function pegboardTex() {
  return canvasTex(1024, 512, (c, w, h) => {
    c.fillStyle = '#6b5a45'; c.fillRect(0, 0, w, h);
    const r = rng(4);
    for (let i = 0; i < 600; i++) { c.fillStyle = `rgba(${r() > 0.5 ? 255 : 0},${r() > 0.5 ? 220 : 0},180,0.03)`; c.fillRect(r() * w, r() * h, 20 + r() * 60, 2 + r() * 4); }
    c.fillStyle = '#1b1712';
    for (let y = 12; y < h; y += 24) for (let x = 12; x < w; x += 24) { c.beginPath(); c.arc(x, y, 3.4, 0, Math.PI * 2); c.fill(); }
    // painted tool outlines (where each tool hangs)
    c.strokeStyle = '#ff842b'; c.lineWidth = 3; c.globalAlpha = 0.65;
    const sp = (x, y, l, wd) => { c.beginPath(); c.roundRect(x - wd / 2, y, wd, l, wd / 2); c.stroke(); };
    for (let i = 0; i < 9; i++) sp(70 + i * 36, 60, 120 + i * 14, 18);
    for (let i = 0; i < 6; i++) sp(470 + i * 44, 70, 170, 26);
    c.beginPath(); c.arc(860, 140, 60, 0, Math.PI * 2); c.stroke();
    c.globalAlpha = 1;
  });
}

function boxTex() {
  return canvasTex(512, 256, (c, w, h) => {
    c.fillStyle = '#a07a4e'; c.fillRect(0, 0, w, h);
    const r = rng(12);
    for (let i = 0; i < 300; i++) { c.fillStyle = `rgba(80,50,20,${r() * 0.08})`; c.fillRect(r() * w, r() * h, 2, 10 + r() * 30); }
    c.fillStyle = 'rgba(70,45,20,0.6)'; c.fillRect(0, h * 0.46, w, h * 0.08);
    c.fillStyle = '#f4f1ec'; c.fillRect(w * 0.08, h * 0.12, w * 0.3, h * 0.22);
    c.fillStyle = '#121316'; c.font = '700 22px Manrope, Arial'; c.fillText('CC-PARTS', w * 0.1, h * 0.2); c.font = '500 16px Manrope, Arial'; c.fillText('FRAGILE', w * 0.1, h * 0.29);
    c.fillStyle = '#ff842b'; c.fillRect(w * 0.7, h * 0.7, w * 0.2, h * 0.12);
  });
}

function treadSurface() {
  const albedo = (c, w, h) => { c.fillStyle = '#1a1a1c'; c.fillRect(0, 0, w, h); c.fillStyle = '#121214'; for (let y = 0; y < h; y += 16) { c.fillRect(w * 0.15, y, w * 0.7, 6); } };
  const height = (c, w, h) => {
    c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.fillStyle = '#000';
    for (let y = 0; y < h; y += 16) { c.fillRect(w * 0.1, y, w * 0.08, 10); c.fillRect(w * 0.82, y + 8, w * 0.08, 10); c.save(); c.translate(w * 0.5, y); c.rotate(0.5); c.fillRect(-w * 0.2, 0, w * 0.4, 4); c.restore(); }
    c.fillRect(w * 0.3, 0, 4, h); c.fillRect(w * 0.7, 0, 4, h);
  };
  return canvasSurface(128, 256, albedo, height, { strength: 4 });
}

function signTexture() {
  return canvasTex(1024, 256, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.font = '800 150px Unbounded, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.shadowColor = '#FF842B'; c.shadowBlur = 30;
    c.fillStyle = '#F4F1EC'; const tw = c.measureText('CharCars').width;
    c.fillText('Char', w / 2 - tw / 2 + c.measureText('Char').width / 2, h / 2);
    c.fillStyle = '#FF842B'; c.fillText('Cars', w / 2 + tw / 2 - c.measureText('Cars').width / 2, h / 2);
  });
}

function floorTextTex(text) {
  return canvasTex(512, 128, (c, w, h) => {
    c.clearRect(0, 0, w, h); c.font = '800 96px Unbounded, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = 'rgba(244,241,236,0.55)'; c.fillText(text, w / 2, h / 2 + 4);
  });
}

function glowTex() {
  return canvasTex(128, 128, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  });
}

// ------------------------------------------------------------------ props
function toolCabinet(B, M, x, z, ry, tall) {
  const m = M4(x, 0, z, ry);
  const W = 1.3, H = tall ? 1.02 : 0.95, D = 0.56;
  B.add(M.chest, rbox(W, H - 0.13, D, 0.04, 0.012), new THREE.Matrix4().multiplyMatrices(m, M4(0, 0.13, 0)));
  const drawers = [0.09, 0.09, 0.09, 0.12, 0.12, 0.16, 0.16];
  let y = H - 0.06;
  for (const dh of drawers) {
    y -= dh;
    if (y < 0.16) break;
    B.add(M.gap, box(W - 0.06, 0.008, 0.012), new THREE.Matrix4().multiplyMatrices(m, M4(0, y, D / 2 + 0.002)));
    B.add(M.chrome, cyl(0.008, 0.008, W - 0.2, 8), new THREE.Matrix4().multiplyMatrices(m, M4(0, y + dh - 0.03, D / 2 + 0.03, 0, 0, Math.PI / 2)));
    for (const sx of [-1, 1]) B.add(M.chrome, box(0.012, 0.02, 0.03), new THREE.Matrix4().multiplyMatrices(m, M4(sx * (W / 2 - 0.1), y + dh - 0.03, D / 2 + 0.015)));
  }
  // top mat, side handle and casters
  B.add(M.rubber, box(W - 0.04, 0.012, D - 0.04), new THREE.Matrix4().multiplyMatrices(m, M4(0, H + 0.006, 0)));
  B.add(M.chrome, cyl(0.012, 0.012, D - 0.1, 8), new THREE.Matrix4().multiplyMatrices(m, M4(W / 2 + 0.05, H - 0.15, 0, 0, Math.PI / 2)));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    B.add(M.steel, box(0.07, 0.04, 0.07), new THREE.Matrix4().multiplyMatrices(m, M4(sx * (W / 2 - 0.08), 0.115, sz * (D / 2 - 0.08))));
    B.add(M.rubber, cyl(0.045, 0.045, 0.035, 12), new THREE.Matrix4().multiplyMatrices(m, M4(sx * (W / 2 - 0.08), 0.05, sz * (D / 2 - 0.08), 0, 0, Math.PI / 2)));
  }
  if (tall) {   // a top chest with a lid
    B.add(M.chest, rbox(W - 0.04, 0.42, D - 0.08, 0.03, 0.01), new THREE.Matrix4().multiplyMatrices(m, M4(0, H + 0.012, -0.02)));
    for (let k = 0; k < 3; k++) B.add(M.gap, box(W - 0.12, 0.006, 0.01), new THREE.Matrix4().multiplyMatrices(m, M4(0, H + 0.1 + k * 0.09, D / 2 - 0.055)));
    B.add(M.chrome, cyl(0.008, 0.008, 0.4, 8), new THREE.Matrix4().multiplyMatrices(m, M4(0, H + 0.44, D / 2 - 0.08, 0, 0, Math.PI / 2)));
  }
}

function tyreGeo(rOut = 0.32, rIn = 0.21, wd = 0.22, seg = 40) {
  const pts = [];
  const sw = wd / 2;
  const prof = [[rIn, -sw * 0.8], [rIn + 0.02, -sw], [rOut - 0.03, -sw * 1.02], [rOut - 0.005, -sw * 0.8], [rOut, -sw * 0.4], [rOut, sw * 0.4], [rOut - 0.005, sw * 0.8], [rOut - 0.03, sw * 1.02], [rIn + 0.02, sw], [rIn, sw * 0.8]];
  for (const [r, y] of prof) pts.push(new THREE.Vector2(r, y));
  const g = new THREE.LatheGeometry(pts, seg);
  // tread u along the circumference, v across
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * 1.0, uv.getX(i) * 18);
  return g;
}

function alloyGeo(r = 0.23) {
  const parts = [];
  const lip = new THREE.LatheGeometry([new THREE.Vector2(r * 0.86, -0.09), new THREE.Vector2(r, -0.08), new THREE.Vector2(r, 0.08), new THREE.Vector2(r * 0.9, 0.09), new THREE.Vector2(r * 0.88, 0.02)].reverse(), 36);
  lip.rotateX(Math.PI / 2); parts.push(lip);
  const hub = cyl(r * 0.22, r * 0.25, 0.06, 20); hub.rotateX(Math.PI / 2); hub.translate(0, 0, 0.03); parts.push(hub);
  for (let k = 0; k < 10; k++) {
    const sp = box(0.035, r * 0.68, 0.035); sp.translate(0, r * 0.52, 0.04 + (k % 2 ? 0.0 : 0.01));
    sp.rotateZ((k / 10) * Math.PI * 2 + (k % 2) * 0.18); parts.push(sp);
  }
  return mergeGeometries(parts.map((p) => { const q = p.index ? p.toNonIndexed() : p; q.deleteAttribute('uv'); return q; }));
}

// ------------------------------------------------------------------ the scene
export function* buildWorkshopGen() {
  const t0 = performance.now();
  const g = new THREE.Group();
  const B = buckets();
  const layer = (m, k) => { m.polygonOffset = true; m.polygonOffsetFactor = -k; m.polygonOffsetUnits = -2 * k; return m; };

  // ---- floor: polished, sealed concrete with joints, stains and scuffs
  const F = floorSurface(); yield;
  const stains = stainTex();
  const rep = (HALF * 4) / 6;
  for (const t of [F.map, F.normal, F.rough]) t.repeat.set(rep, rep);
  const floorM = new THREE.MeshStandardMaterial({ map: F.map, normalMap: F.normal, normalScale: new THREE.Vector2(0.35, 0.35), roughnessMap: F.rough, roughness: 1, metalness: 0, envMapIntensity: 0.55 });
  floorM.userData.key = 'wsfloor';
  atmo(floorM, (sh) => {
    sh.uniforms.tStain = { value: stains };
    sh.vertexShader = 'varying vec2 vFloor;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n vFloor = (modelMatrix * vec4(position, 1.)).xz;');
    sh.fragmentShader = 'uniform sampler2D tStain; varying vec2 vFloor;\n' + sh.fragmentShader
      .replace('#include <map_fragment>', '#include <map_fragment>\n vec3 stn = texture2D(tStain, vFloor / 32. * vec2(1., -1.) + .5).rgb; diffuseColor.rgb *= stn;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.22, (1. - stn.r) * 0.8);');
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 4, HALF * 4), floorM);
  floor.rotation.x = -Math.PI / 2; floor.name = 'Ground';
  g.add(floor);
  // bay markings and turntable (floor layers sit mm apart and use polygon offsets: no flicker)
  const lineM = layer(new THREE.MeshStandardMaterial({ color: 0xff842b, roughness: 0.45, emissive: 0xff842b, emissiveIntensity: 0.15 }), 2);
  const addLine = (x, z, w, d) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), lineM); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.006, z); g.add(m); };
  addLine(-1.75, 0, 0.07, 5.6); addLine(1.75, 0, 0.07, 5.6); addLine(0, 2.8, 3.57, 0.07);
  const discM = layer(new THREE.MeshStandardMaterial({ color: 0x5a5d64, roughness: 0.34, metalness: 0.3 }), 1);
  // a brushed, ringed turntable plate
  discM.map = canvasTex(512, 512, (c, w, h) => {
    c.fillStyle = '#7c7f86'; c.fillRect(0, 0, w, h);
    for (let r = 4; r < w / 2; r += 3) { c.strokeStyle = `rgba(${r % 2 ? 255 : 0},${r % 2 ? 255 : 0},${r % 2 ? 255 : 0},0.05)`; c.beginPath(); c.arc(w / 2, h / 2, r, 0, Math.PI * 2); c.stroke(); }
    c.strokeStyle = 'rgba(0,0,0,0.5)'; c.lineWidth = 3; for (const rr of [0.62, 0.92]) { c.beginPath(); c.arc(w / 2, h / 2, rr * w / 2, 0, Math.PI * 2); c.stroke(); }
  });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(2.9, 96), discM);
  disc.rotation.x = -Math.PI / 2; disc.position.y = 0.003; g.add(disc);
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.88, 2.95, 128), lineM);
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.006; g.add(ring);
  {
    const t = floorTextTex('BAY 01');
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), layer(new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.5, depthWrite: false }), 2));
    m.rotation.x = -Math.PI / 2; m.position.set(0, 0.006, -3.7); g.add(m);
  }
  yield;

  // ---- materials
  const clad = claddingSurface();
  clad.map.repeat.set(HALF, HIGH / 2); clad.normal.repeat.set(HALF, HIGH / 2);
  const roller = rollerSurface(); roller.map.repeat.set(3, 3); roller.normal.repeat.set(3, 3);
  const tread = treadSurface();
  const M = {
    wall: atmo(new THREE.MeshStandardMaterial({ map: clad.map, normalMap: clad.normal, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.55, metalness: 0.15, envMapIntensity: 0.6, emissive: 0xffffff, emissiveIntensity: 0.0 })),
    wains: atmo(new THREE.MeshStandardMaterial({ color: 0x232429, roughness: 0.45, metalness: 0.2 })),
    kick: atmo(new THREE.MeshStandardMaterial({ color: 0x8a8d93, roughness: 0.35, metalness: 0.9 })),
    orange: atmo(new THREE.MeshStandardMaterial({ color: 0xff842b, roughness: 0.4, metalness: 0.1 })),
    steel: atmo(new THREE.MeshStandardMaterial({ color: 0x24262b, roughness: 0.45, metalness: 0.7 })),
    steelL: atmo(new THREE.MeshStandardMaterial({ color: 0x5d6068, roughness: 0.4, metalness: 0.8 })),
    ceiling: atmo(new THREE.MeshStandardMaterial({ color: 0x101114, roughness: 0.9, metalness: 0.2 })),
    hazard: atmo(new THREE.MeshStandardMaterial({ map: hazardTex(), roughness: 0.6 })),
    roller: atmo(new THREE.MeshStandardMaterial({ map: roller.map, normalMap: roller.normal, roughness: 0.45, metalness: 0.6 })),
    chest: new THREE.MeshPhysicalMaterial({ color: 0xff842b, roughness: 0.32, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.12 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xe6e8ec, roughness: 0.12, metalness: 1 }),
    gap: new THREE.MeshStandardMaterial({ color: 0x0b0b0d, roughness: 0.8 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.85 }),
    tyre: new THREE.MeshStandardMaterial({ map: tread.map, normalMap: tread.normal, roughness: 0.82, metalness: 0 }),
    alloy: new THREE.MeshStandardMaterial({ color: 0xb9bcc2, roughness: 0.22, metalness: 1 }),
    alloyD: new THREE.MeshStandardMaterial({ color: 0x2a2b2f, roughness: 0.3, metalness: 0.9 }),
    wood: atmo(new THREE.MeshStandardMaterial({ roughness: 0.6, map: canvasTex(512, 128, (c, w, h) => {
      c.fillStyle = '#9b6b3e'; c.fillRect(0, 0, w, h); const r = rng(9);
      for (let i = 0; i < 9; i++) { c.fillStyle = `rgba(${90 + r() * 60},${55 + r() * 30},${25 + r() * 20},0.55)`; c.fillRect(0, i * h / 9, w, h / 9 - 1); }
      for (let i = 0; i < 200; i++) { c.fillStyle = 'rgba(60,35,15,0.12)'; c.fillRect(r() * w, r() * h, 30 + r() * 120, 1); }
    }) })),
    peg: atmo(new THREE.MeshStandardMaterial({ map: pegboardTex(), roughness: 0.8 })),
    card: atmo(new THREE.MeshStandardMaterial({ map: boxTex(), roughness: 0.9 })),
    red: new THREE.MeshStandardMaterial({ color: 0xc4161c, roughness: 0.35, metalness: 0.2 }),
    blue: new THREE.MeshStandardMaterial({ color: 0x1f4fa8, roughness: 0.4, metalness: 0.3 }),
    green: new THREE.MeshStandardMaterial({ color: 0x1d7a3e, roughness: 0.4, metalness: 0.3 }),
    yellow: new THREE.MeshStandardMaterial({ color: 0xf2c21c, roughness: 0.45 }),
    black: atmo(new THREE.MeshStandardMaterial({ color: 0x0e0f11, roughness: 0.6, metalness: 0.3 })),
  };

  M.wall.emissiveMap = canvasTex(4, 256, (c, w, h) => {
    const gr = c.createLinearGradient(0, 0, 0, h);   // top of the panel (9 m) to its foot (1.2 m)
    gr.addColorStop(0, '#000'); gr.addColorStop(0.35, '#2a2a2a'); gr.addColorStop(0.75, '#5a5a5a'); gr.addColorStop(1, '#3a3a3a');
    c.fillStyle = gr; c.fillRect(0, 0, w, h);
  }, { repeat: 1 });
  M.wall.emissiveMap.repeat.set(1, 1); M.wall.emissiveIntensity = 0.12;
  // ---- walls: ribbed cladding above a dark wainscot with an orange line and a steel kick plate
  const cladPlane = (len, h) => { const p = new THREE.PlaneGeometry(len, h); const uv = p.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * len / (HALF * 2)); return p; };
  const wall = (len, x, z, ry) => {
    const p = cladPlane(len, HIGH - 1.2); p.translate(0, 1.2 + (HIGH - 1.2) / 2, 0);
    B.add(M.wall, p, M4(x, 0, z, ry));
    const w2 = new THREE.PlaneGeometry(len, 1.12); w2.translate(0, 0.56, 0); B.add(M.wains, w2, M4(x, 0, z, ry));
    const k = new THREE.PlaneGeometry(len, 0.22); k.translate(0, 0.11, 0.004); B.add(M.kick, k, M4(x, 0, z, ry));
    const o = box(len, 0.07, 0.02); o.translate(0, 1.15, 0.01); B.add(M.orange, o, M4(x, 0, z, ry));
  };
  wall(HALF * 2, 0, HALF, Math.PI); wall(HALF * 2, 0, -HALF, 0);
  wall(HALF * 2, HALF, 0, -Math.PI / 2);
  // the door wall: cladding with an opening for the roller door
  {
    const x = -HALF, ry = Math.PI / 2;
    for (const [z0, z1] of [[-HALF, -3.3], [3.3, HALF]]) {
      const len = z1 - z0, cz = (z0 + z1) / 2;
      const p = cladPlane(len, HIGH - 1.2); p.translate(0, 1.2 + (HIGH - 1.2) / 2, 0); B.add(M.wall, p, M4(x, 0, cz, ry));
      const w2 = new THREE.PlaneGeometry(len, 1.12); w2.translate(0, 0.56, 0); B.add(M.wains, w2, M4(x, 0, cz, ry));
      const k = new THREE.PlaneGeometry(len, 0.22); k.translate(0, 0.11, 0.004); B.add(M.kick, k, M4(x, 0, cz, ry));
      const o = box(len, 0.07, 0.02); o.translate(0, 1.15, 0.01); B.add(M.orange, o, M4(x, 0, cz, ry));
    }
    const top = cladPlane(6.6, HIGH - 4.6); top.translate(0, 4.6 + (HIGH - 4.6) / 2, 0); B.add(M.wall, top, M4(x, 0, 0, ry));
    // roller door, guides, header box and drum
    const d = new THREE.PlaneGeometry(6.4, 4.4); d.translate(0, 2.2, 0); B.add(M.roller, d, M4(x + 0.12, 0, 0, ry));
    B.add(M.steelL, box(0.06, 0.06, 6.4), M4(x + 0.16, 0.03, 0));
    for (const sz of [-1, 1]) B.add(M.steel, box(0.16, 4.6, 0.16), M4(x + 0.1, 2.3, sz * 3.28));
    B.add(M.steel, box(0.55, 0.6, 6.9), M4(x + 0.3, 4.9, 0));
    B.add(M.hazard, box(0.02, 0.16, 6.9), M4(x + 0.585, 4.67, 0));
    B.add(M.steelL, cyl(0.12, 0.12, 0.3, 16), M4(x + 0.35, 4.9, 3.6, 0, Math.PI / 2));
    // pedestrian door with an exit sign
    B.add(M.steel, box(0.08, 2.2, 1.05), M4(x + 0.04, 1.1, 6.2));
    B.add(M.chrome, box(0.06, 0.04, 0.6), M4(x + 0.12, 1.05, 6.4));
  }
  yield;

  // ---- structure: I-beam columns with hazard tape, roof trusses, deck
  const ibeam = (() => {
    const s = new THREE.Shape(), f = 0.3, d = 0.36, tf = 0.022, tw = 0.014;
    s.moveTo(-f / 2, -d / 2); s.lineTo(f / 2, -d / 2); s.lineTo(f / 2, -d / 2 + tf); s.lineTo(tw / 2, -d / 2 + tf); s.lineTo(tw / 2, d / 2 - tf); s.lineTo(f / 2, d / 2 - tf); s.lineTo(f / 2, d / 2);
    s.lineTo(-f / 2, d / 2); s.lineTo(-f / 2, d / 2 - tf); s.lineTo(-tw / 2, d / 2 - tf); s.lineTo(-tw / 2, -d / 2 + tf); s.lineTo(-f / 2, -d / 2 + tf); s.lineTo(-f / 2, -d / 2);
    const g2 = new THREE.ExtrudeGeometry(s, { depth: HIGH, bevelEnabled: false }); g2.rotateX(-Math.PI / 2);
    return g2;
  })();
  const cols = [];
  for (const x of [-12.8, -6.4, 6.4, 12.8]) { cols.push([x, HALF - 0.2, 0]); cols.push([x, -HALF + 0.2, 0]); }
  for (const z of [-12.8, -6.4, 6.4, 12.8]) { cols.push([HALF - 0.2, z, Math.PI / 2]); cols.push([-HALF + 0.2, z, Math.PI / 2]); }
  for (const [x, z, ry] of cols) {
    B.add(M.steel, ibeam, M4(x, 0, z, ry));
    B.add(M.hazard, box(0.32, 0.9, 0.38), M4(x, 0.45, z, ry));
    B.add(M.steelL, box(0.5, 0.03, 0.5), M4(x, 0.015, z, ry));
  }
  // trusses across the room, above the light grid
  for (const z of [-9.6, -3.2, 3.2, 9.6]) {
    B.add(M.steel, box(HALF * 2, 0.14, 0.18), M4(0, 8.7, z));
    B.add(M.steel, box(HALF * 2, 0.12, 0.16), M4(0, 7.5, z));
    for (let x = -HALF + 0.8; x < HALF; x += 1.6) {
      const k = Math.round((x + HALF) / 1.6) % 2 ? 1 : -1;
      const len = Math.hypot(1.6, 1.2), a = Math.atan2(1.2, 1.6 * k);
      B.add(M.steelL, cyl(0.035, 0.035, len, 6), M4(x, 8.1, z, 0, 0, a - Math.PI / 2));
      B.add(M.steelL, cyl(0.03, 0.03, 1.2, 6), M4(x - 0.8, 8.1, z));
    }
  }
  // purlins and the roof deck
  for (let x = -HALF + 2; x < HALF; x += 4) B.add(M.steel, box(0.12, 0.2, HALF * 2), M4(x, 8.88, 0));
  {
    const deck = new THREE.PlaneGeometry(HALF * 2, HALF * 2); deck.rotateX(Math.PI / 2); B.add(M.ceiling, deck, M4(0, HIGH, 0));
  }
  // high windows along the far side wall: the night outside, behind mullions
  const winM = new THREE.MeshBasicMaterial({ color: 0x1a2740, toneMapped: true });
  {
    const pane = new THREE.PlaneGeometry(24, 1.4); B.add(winM, pane, M4(HALF - 0.02, 6.9, 0, -Math.PI / 2));
    for (let z = -12; z <= 12; z += 1.6) B.add(M.steel, box(0.08, 1.5, 0.07), M4(HALF - 0.05, 6.9, z));
    B.add(M.steel, box(0.1, 0.08, 24.2), M4(HALF - 0.06, 6.18, 0)); B.add(M.steel, box(0.1, 0.08, 24.2), M4(HALF - 0.06, 7.62, 0));
    B.add(M.steel, box(0.08, 0.05, 24), M4(HALF - 0.05, 6.9, 0));
  }
  yield;

  // ---- the back wall: tool cabinets, bench and pegboard, wheel display, shelving, tyre rack
  const back = HALF - 0.35;
  toolCabinet(B, M, -10.6, back - 0.05, Math.PI, true);
  toolCabinet(B, M, -9.2, back - 0.05, Math.PI, false);
  toolCabinet(B, M, -7.8, back - 0.05, Math.PI, true);
  {
    // workbench: steel frame, wooden top, lower shelf; pegboard above with hanging tools
    const x0 = 2.6, w = 3.0, d = 0.75, zc = back - d / 2 + 0.25;
    B.add(M.wood, box(w, 0.06, d), M4(x0, 0.93, zc));
    B.add(M.steel, box(w - 0.1, 0.03, d - 0.1), M4(x0, 0.25, zc));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.add(M.steel, box(0.05, 0.9, 0.05), M4(x0 + sx * (w / 2 - 0.06), 0.45, zc + sz * (d / 2 - 0.06)));
    B.add(M.steel, box(w, 0.08, 0.03), M4(x0, 0.86, zc - d / 2 + 0.02));
    const pb = new THREE.PlaneGeometry(w, 1.5); B.add(M.peg, pb, M4(x0, 1.85, HALF - 0.04, Math.PI));
    B.add(M.steel, box(w + 0.06, 0.04, 0.05), M4(x0, 2.62, HALF - 0.06)); B.add(M.steel, box(w + 0.06, 0.04, 0.05), M4(x0, 1.08, HALF - 0.06));
    // spanners hanging in their outlines
    for (let i = 0; i < 9; i++) {
      const L = (120 + i * 14) / 512 * 1.5, px = x0 + w / 2 - (70 + i * 36) / 1024 * w, py = 1.85 + 0.75 - (60 / 512) * 1.5 - L / 2;
      B.add(M.chrome, box(0.025, L, 0.008), M4(px, py, HALF - 0.06));
      B.add(M.chrome, cyl(0.022, 0.022, 0.01, 10), M4(px, py + L / 2, HALF - 0.06, 0, Math.PI / 2));
    }
    for (let i = 0; i < 6; i++) {
      const px = x0 + w / 2 - (470 + i * 44) / 1024 * w, py = 1.85 + 0.75 - (70 / 512) * 1.5 - 0.25;
      B.add(i % 2 ? M.red : M.orange, cyl(0.016, 0.02, 0.2, 10), M4(px, py + 0.1, HALF - 0.07));
      B.add(M.chrome, cyl(0.004, 0.004, 0.22, 6), M4(px, py - 0.1, HALF - 0.07));
    }
    // a vice, a toolbox and a lamp on the bench
    B.add(M.blue, box(0.18, 0.12, 0.26), M4(x0 - 1.1, 1.02, zc - 0.15));
    B.add(M.steelL, cyl(0.012, 0.012, 0.3, 8), M4(x0 - 1.1, 1.02, zc - 0.33, 0, Math.PI / 2));
    B.add(M.red, rbox(0.5, 0.22, 0.24, 0.02, 0.008), M4(x0 + 0.7, 0.96, zc));
    B.add(M.black, cyl(0.06, 0.08, 0.04, 14), M4(x0 + 1.2, 0.98, zc + 0.15));
    B.add(M.black, cyl(0.012, 0.012, 0.5, 6), M4(x0 + 1.2, 1.24, zc + 0.15, 0, 0.3));
  }
  // wheel display behind the car: alloys on wall hooks
  {
    const aG = alloyGeo(0.23), tG = tyreGeo(0.33, 0.235, 0.22);
    tG.rotateX(Math.PI / 2);
    let k = 0;
    for (const y of [1.35, 2.35]) for (const x of [-6.4, -5.2, -4.0, -2.8]) {
      const z = HALF - 0.22, m = M4(x, y, z, Math.PI);
      B.add(k % 3 === 1 ? M.alloyD : M.alloy, aG, m);
      B.add(M.tyre, tG, m);
      B.add(M.steelL, cyl(0.02, 0.02, 0.2, 8), M4(x, y + 0.16, HALF - 0.1, 0, Math.PI / 2));
      k++;
    }
  }
  // shelving with boxes and cans
  {
    const x0 = 6.9, w = 3.2, d = 0.6, zc = back - 0.05;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.add(M.steelL, box(0.05, 2.4, 0.05), M4(x0 + sx * w / 2, 1.2, zc + sz * d / 2));
    for (const y of [0.12, 0.85, 1.6, 2.35]) B.add(M.orange, box(w + 0.05, 0.04, d + 0.05), M4(x0, y, zc));
    const r = rng(41);
    for (const y of [0.14, 0.87, 1.62]) {
      let x = x0 - w / 2 + 0.1;
      while (x < x0 + w / 2 - 0.4) {
        const bw = 0.35 + r() * 0.35, bh = 0.25 + r() * 0.35;
        if (r() < 0.35) {   // a row of oil cans
          const mat = [M.red, M.blue, M.green, M.yellow][Math.floor(r() * 4)];
          for (let c = 0; c < 3 && x < x0 + w / 2 - 0.15; c++, x += 0.13) B.add(mat, cyl(0.055, 0.055, 0.22, 14), M4(x + 0.06, y + 0.13, zc - 0.05 + (c % 2) * 0.1));
          x += 0.06;
        } else {
          B.add(M.card, box(bw, bh, d - 0.12), M4(x + bw / 2, y + bh / 2 + 0.02, zc, Math.PI + (r() - 0.5) * 0.08));
          x += bw + 0.04;
        }
      }
    }
  }
  // tyre rack and a loose stack
  {
    const tG = tyreGeo(0.32, 0.21, 0.22); tG.rotateZ(Math.PI / 2);
    const x0 = 10.9, zc = back - 0.15;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.add(M.steel, box(0.06, 2.0, 0.06), M4(x0 + sx * 1.1, 1.0, zc + sz * 0.3));
    for (const y of [0.42, 1.25]) {
      for (const sz of [-1, 1]) B.add(M.steel, box(2.26, 0.05, 0.05), M4(x0, y, zc + sz * 0.22));
      for (let i = 0; i < 5; i++) B.add(M.tyre, tG, M4(x0 - 0.88 + i * 0.44, y + 0.33, zc));
    }
    const sG = tyreGeo(0.32, 0.21, 0.22); sG.rotateX(Math.PI / 2);
    for (let i = 0; i < 4; i++) B.add(M.tyre, sG, M4(12.6 + (i % 2) * 0.03, 0.12 + i * 0.235, back - 0.5, i * 0.7, Math.PI / 2));
    for (let i = 0; i < 3; i++) B.add(M.tyre, sG, M4(13.35, 0.12 + i * 0.235, back - 1.1, i * 1.1, Math.PI / 2));
  }
  yield;

  // ---- a two-post lift in the next bay, with hazard markings on the floor
  {
    const lx = -9.4, lz = -6.4;
    for (const sx of [-1, 1]) {
      const x = lx + sx * 1.75;
      B.add(M.steel, box(0.34, 4.1, 0.34), M4(x, 2.05, lz));
      B.add(M.orange, box(0.345, 0.1, 0.345), M4(x, 2.8, lz)); B.add(M.orange, box(0.345, 0.1, 0.345), M4(x, 3.0, lz));
      B.add(M.steelL, box(0.6, 0.03, 0.6), M4(x, 0.015, lz));
      B.add(M.steelL, box(0.26, 0.5, 0.42), M4(x - sx * 0.25, 0.55, lz));   // carriage
      for (const a of [0.55, -0.55]) {   // swing arms reaching in
        const arm = box(1.1, 0.07, 0.12); arm.translate(-sx * 0.55, 0, 0);
        B.add(M.steel, arm, M4(x - sx * 0.25, 0.36, lz, a * sx));
        const pad = cyl(0.08, 0.08, 0.05, 14), th = a * sx;
        B.add(M.rubber, pad, M4(x - sx * 0.25 - sx * 1.05 * Math.cos(th), 0.42, lz + sx * 1.05 * Math.sin(th)));
      }
      B.add(M.black, cyl(0.012, 0.012, 3.8, 6), M4(x + sx * 0.2, 1.9, lz + 0.18));
    }
    B.add(M.steel, box(3.84, 0.2, 0.26), M4(lx, 4.2, lz));
    B.add(M.black, box(0.3, 0.4, 0.22), M4(lx + 1.75 + 0.3, 1.4, lz));   // control box
    // hazard lines framing the lift bay
    const hz = layer(new THREE.MeshStandardMaterial({ map: hazardTex(), roughness: 0.55 }), 2);
    hz.map.repeat.set(8, 1);
    for (const sz of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(5, 0.12), hz); p.rotation.x = -Math.PI / 2; p.position.set(lx, 0.006, lz + sz * 2.8); g.add(p); }
  }
  // rolling jack, cones, compressor, hose reel, fire point
  {
    B.add(M.red, rbox(0.38, 0.16, 0.9, 0.03, 0.01), M4(-6.0, 0.06, -10.5, 0.4));
    B.add(M.chrome, cyl(0.015, 0.015, 1.1, 8), M4(-6.0 + Math.sin(0.4) * 0.8, 0.55, -10.5 + Math.cos(0.4) * 0.8, 0.4, 0.95));
    for (const [x, z] of [[-13.2, -4.0], [-13.2, 4.0], [-12.5, -4.4]]) {
      B.add(M.orange, cyl(0.03, 0.16, 0.6, 18), M4(x, 0.32, z));
      B.add(M.black, box(0.38, 0.03, 0.38), M4(x, 0.015, z));
      B.add(M.chrome, cyl(0.085, 0.11, 0.08, 18), M4(x, 0.3, z));
    }
    B.add(M.red, cyl(0.3, 0.3, 1.0, 22), M4(HALF - 0.9, 0.55, -12.0, 0, 0, Math.PI / 2));
    B.add(M.black, rbox(0.45, 0.35, 0.35, 0.03, 0.01), M4(HALF - 0.9, 1.05, -12.0));
    B.add(M.black, cyl(0.25, 0.25, 0.14, 24), M4(-HALF + 0.12, 2.0, -6.0, 0, 0, Math.PI / 2));
    B.add(M.orange, cyl(0.26, 0.26, 0.02, 24), M4(-HALF + 0.2, 2.0, -6.0, 0, 0, Math.PI / 2));
    B.add(M.red, cyl(0.09, 0.09, 0.55, 16), M4(-HALF + 0.15, 0.62, 8.2));
    B.add(M.black, cyl(0.03, 0.04, 0.08, 10), M4(-HALF + 0.15, 0.93, 8.2));
  }
  B.build(g);
  yield;

  // ---- soft contact shadows under props, and a darkened band where floor meets wall
  {
    const sm = new THREE.MeshBasicMaterial({ map: blobTex(), transparent: true, depthWrite: false, toneMapped: false });
    layer(sm, 3);
    const shadows = [[-10.6, back - 0.05, 1.7, 0.9], [-9.2, back - 0.05, 1.7, 0.9], [-7.8, back - 0.05, 1.7, 0.9], [2.6, back - 0.1, 3.6, 1.2], [6.9, back - 0.05, 3.8, 1.0], [10.9, back - 0.15, 2.8, 1.0], [12.8, back - 0.7, 1.6, 1.6], [-9.4, -6.4, 5, 2.2], [-6, -10.5, 1.0, 1.4], [HALF - 0.9, -12, 1.6, 1.0]];
    const geos = shadows.map(([x, z, w, d]) => { const p = new THREE.PlaneGeometry(w, d); p.rotateX(-Math.PI / 2); p.translate(x, 0.004, z); return p; });
    const msh = new THREE.Mesh(mergeGeometries(geos), sm); msh.renderOrder = 1; g.add(msh);
    const edge = canvasTex(4, 64, (c, w, h) => { const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, h); });
    const em = layer(new THREE.MeshBasicMaterial({ map: edge, transparent: true, depthWrite: false, toneMapped: false }), 3);
    const eg = [];
    for (const [x, z, ry] of [[0, HALF - 0.6, Math.PI], [0, -HALF + 0.6, 0], [HALF - 0.6, 0, -Math.PI / 2], [-HALF + 0.6, 0, Math.PI / 2]]) {
      const p = new THREE.PlaneGeometry(HALF * 2, 1.2); p.rotateX(-Math.PI / 2); p.applyMatrix4(M4(x, 0.004, z, ry)); eg.push(p);
    }
    const e = new THREE.Mesh(mergeGeometries(eg), em); e.renderOrder = 1; g.add(e);
  }

  // ---- light: the hexagon LED grid in black housings, wall light blades, the neon sign
  const tubeM = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const housingM = atmo(new THREE.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.5, metalness: 0.5 }));
  {
    const R = 1.1, tubes = [], houses = [], placed = new Set();
    for (let q = -4; q <= 4; q++) for (let r = -4; r <= 4; r++) {
      const cx = R * Math.sqrt(3) * (q + r / 2), cz = R * 1.5 * r;
      if (Math.hypot(cx, cz * 1.15) > 5.6) continue;
      for (let i = 0; i < 6; i++) {
        const a0 = Math.PI / 6 + i * Math.PI / 3, a1 = a0 + Math.PI / 3;
        const x0 = cx + R * Math.cos(a0), z0 = cz + R * Math.sin(a0), x1 = cx + R * Math.cos(a1), z1 = cz + R * Math.sin(a1);
        const key = [Math.round((x0 + x1) * 50), Math.round((z0 + z1) * 50)].join(',');
        if (placed.has(key)) continue; placed.add(key);
        const m = M4((x0 + x1) / 2, 5.4, (z0 + z1) / 2, -Math.atan2(z1 - z0, x1 - x0));
        tubes.push(box(R - 0.06, 0.03, 0.05).applyMatrix4(m));
        houses.push(box(R + 0.02, 0.05, 0.09).translate(0, 0.035, 0).applyMatrix4(m));
      }
    }
    g.add(new THREE.Mesh(mergeGeometries(tubes), tubeM), new THREE.Mesh(mergeGeometries(houses), housingM));
    // hangers up to the trusses
    const hang = []; for (const [x, z] of [[-3, -3.2], [3, -3.2], [-3, 3.2], [3, 3.2], [0, 0]]) hang.push(cyl(0.008, 0.008, 2.1, 4).translate(x, 6.45, z));
    g.add(new THREE.Mesh(mergeGeometries(hang), M.steelL));
  }
  const bladeM = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  {
    const bl = [];
    for (const z of [HALF - 0.03, -HALF + 0.03]) for (const x of [-5.2, -4.6, 4.6, 5.2]) bl.push(box(0.06, 3.2, 0.02).translate(x, 4.4, z));
    g.add(new THREE.Mesh(mergeGeometries(bl), bladeM));
  }
  {
    const sign = signTexture();
    const backing = atmo(new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.35, metalness: 0.8 }));
    const bg = rbox(7.8, 2.2, 0.06, 0.08, 0.01);
    for (const [z, ry] of [[HALF - 0.1, Math.PI], [-HALF + 0.1, 0]]) {
      const b = new THREE.Mesh(bg, backing); b.position.set(0, 4.5, z); g.add(b);
      const s = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.8), new THREE.MeshBasicMaterial({ map: sign, transparent: true, toneMapped: false }));
      s.position.set(0, 5.6, z + (ry ? -0.05 : 0.05)); s.rotation.y = ry; g.add(s);
    }
    // the EXIT sign
    const ex = canvasTex(256, 96, (c, w, h) => { c.fillStyle = '#0f7a3a'; c.fillRect(0, 0, w, h); c.fillStyle = '#eafff2'; c.font = '800 56px Manrope, Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('EXIT', w / 2, h / 2 + 3); });
    const e = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.22), new THREE.MeshBasicMaterial({ map: ex, toneMapped: false }));
    e.position.set(-HALF + 0.06, 2.5, 6.2); e.rotation.y = Math.PI / 2; g.add(e);
  }
  // daylight leaking under the roller door, and its spill on the floor
  const gapM = new THREE.MeshBasicMaterial({ color: 0xffd6a0, toneMapped: false });
  {
    const gp = new THREE.Mesh(new THREE.PlaneGeometry(6.3, 0.03), gapM); gp.position.set(-HALF + 0.115, 0.015, 0); gp.rotation.y = Math.PI / 2; g.add(gp);
    const sp = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 6.8), layer(new THREE.MeshBasicMaterial({ map: canvasTex(64, 64, (c, w, h) => { const gr = c.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, 'rgba(255,214,160,0.35)'); gr.addColorStop(1, 'rgba(255,214,160,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, h); }), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), 3));
    sp.rotation.x = -Math.PI / 2; sp.position.set(-HALF + 0.9, 0.005, 0); g.add(sp);
  }
  // a faint shaft of light under the hexagon grid
  {
    const cone = new THREE.CylinderGeometry(5.2, 6.4, 5.3, 48, 1, true); cone.translate(0, 2.7, 0);
    const shaft = new THREE.ShaderMaterial({
      uniforms: { col: { value: new THREE.Color(1, 1, 1) } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'varying float vY; varying vec3 vN, vV; void main(){ vY = position.y / 5.3; vec4 wp = modelMatrix * vec4(position, 1.); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }',
      fragmentShader: 'uniform vec3 col; varying float vY; varying vec3 vN, vV; void main(){ float f = pow(1. - abs(dot(normalize(vN), normalize(vV))), 2.); gl_FragColor = vec4(col * 0.05 * f * smoothstep(0., 1., vY), 1.); }',
    });
    const m = new THREE.Mesh(cone, shaft); m.renderOrder = 3; g.add(m);
    g.userData.shaft = shaft;
  }

  const hemi = new THREE.HemisphereLight(0xdfe6ff, 0x2a2622, 0.6); g.add(hemi);
  const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(3, 7, -4); g.add(key);
  // the key light throws the car's shadow across the turntable (soft: a small map over a small box)
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 2, far: 20 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.camera.layers.enable(1); key.shadow.camera.layers.enable(2);   // the car lives on layers 1-2 (photo mask)
  key.shadow.bias = -0.0005; key.shadow.normalBias = 0.03; key.shadow.intensity = 0.75;
  g.traverse((o) => { if (o.isMesh && !o.material.isMeshBasicMaterial && !o.material.isShaderMaterial) o.receiveShadow = true; });
  const rim = new THREE.DirectionalLight(0xffb070, 0.8); rim.position.set(-5, 3, 6); g.add(rim);
  yield;

  // ---- reflections: a simplified copy of the room with the lights bright, so paint and floor
  // reflect the actual hexagon grid, blades, sign and door
  const env = new THREE.Scene();
  const envG = new THREE.Group(); envG.position.y = -1.0; env.add(envG);
  const eWall = new THREE.MeshBasicMaterial({ color: 0x1a1b1f, side: THREE.BackSide });
  const room = new THREE.Mesh(new THREE.BoxGeometry(HALF * 2, HIGH, HALF * 2), [eWall, eWall, new THREE.MeshBasicMaterial({ color: 0x0c0d10, side: THREE.BackSide }), new THREE.MeshBasicMaterial({ color: 0x2a2b30, side: THREE.BackSide }), eWall, eWall]);
  room.position.y = HIGH / 2; envG.add(room);
  const eTube = new THREE.MeshBasicMaterial({ color: 0xffffff }), eBlade = new THREE.MeshBasicMaterial({ color: 0xffffff });
  {
    const R = 1.1, parts = [], placed = new Set();
    for (let q = -4; q <= 4; q++) for (let r = -4; r <= 4; r++) {
      const cx = R * Math.sqrt(3) * (q + r / 2), cz = R * 1.5 * r;
      if (Math.hypot(cx, cz * 1.15) > 5.6) continue;
      for (let i = 0; i < 6; i++) {
        const a0 = Math.PI / 6 + i * Math.PI / 3, a1 = a0 + Math.PI / 3;
        const x0 = cx + R * Math.cos(a0), z0 = cz + R * Math.sin(a0), x1 = cx + R * Math.cos(a1), z1 = cz + R * Math.sin(a1);
        const key2 = [Math.round((x0 + x1) * 50), Math.round((z0 + z1) * 50)].join(',');
        if (placed.has(key2)) continue; placed.add(key2);
        parts.push(box(R, 0.1, 0.14).applyMatrix4(M4((x0 + x1) / 2, 5.4, (z0 + z1) / 2, -Math.atan2(z1 - z0, x1 - x0))));
      }
    }
    envG.add(new THREE.Mesh(mergeGeometries(parts), eTube));
    const bl = []; for (const z of [HALF - 0.05, -HALF + 0.05]) for (const x of [-5.2, -4.6, 4.6, 5.2]) bl.push(box(0.12, 3.2, 0.05).translate(x, 4.4, z));
    envG.add(new THREE.Mesh(mergeGeometries(bl), eBlade));
    const sgn = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff842b).multiplyScalar(1.6) });
    for (const z of [HALF - 0.1, -HALF + 0.1]) envG.add(new THREE.Mesh(box(6.5, 1.2, 0.05).translate(0, 5.6, z), sgn));
    envG.add(new THREE.Mesh(box(0.05, 1.4, 24).translate(HALF - 0.05, 6.9, 0), new THREE.MeshBasicMaterial({ color: 0x1a2740 })));
    envG.add(new THREE.Mesh(box(0.05, 4.4, 6.4).translate(-HALF + 0.1, 2.2, 0), new THREE.MeshBasicMaterial({ color: 0x3a3d44 })));
    envG.add(new THREE.Mesh(box(0.05, 0.06, 6.4).translate(-HALF + 0.12, 0.03, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd6a0).multiplyScalar(3) })));
    // the orange cabinets and the turntable read in the paint, darkly
    envG.add(new THREE.Mesh(box(4.4, 1.4, 0.6).translate(-9.2, 0.7, back), new THREE.MeshBasicMaterial({ color: 0x6a3410 })));
    envG.add(new THREE.Mesh(new THREE.CylinderGeometry(2.9, 2.9, 0.02, 48).translate(0, 0.01, 0), new THREE.MeshBasicMaterial({ color: 0x202226 })));
  }

  // the light rig, driven by the photo-mode light controls
  const apply = (c, bright) => {
    tubeM.color.copy(c).multiplyScalar(0.35 + 0.65 * bright);
    M.wall.emissive.copy(c); M.wall.emissiveIntensity = 0.14 * bright;
    bladeM.color.copy(c).multiplyScalar(0.25 + 0.6 * bright);
    eTube.color.copy(c).multiplyScalar(5.5 * (0.3 + 0.7 * bright));
    eBlade.color.copy(c).multiplyScalar(3.0 * (0.3 + 0.7 * bright));
    g.userData.shaft.uniforms.col.value.copy(c).multiplyScalar(0.4 + 0.6 * bright);
  };
  g.userData.buildMs = Math.round(performance.now() - t0);
  return {
    group: g, envScene: env, background: new THREE.Color(0x111215), fog: null, exposure: 1.0,
    rig: { tubeM, hemi, key, rim, apply },
    atmo: { fog: new THREE.Color(0x0f1013), sun: new THREE.Color(0, 0, 0), dir: new THREE.Vector3(0, 1, 0), density: 0.022, fall: 0.02, glow: 0 },
  };
}
