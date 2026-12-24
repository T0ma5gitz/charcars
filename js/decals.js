// Stickers: words, shapes and pictures wrapped over the car's painted skin (js/surface.js). A sticker is
// saved by the panel its middle is on, the spot and the direction it faces (in that panel's own space),
// its width and its turn. `wrap` lets it run over the gaps onto the panels around it; stickers from before
// v4.28 don't have it and stay cut to their own panel until they are moved.
import * as THREE from 'three';
import { Surface } from './surface.js';
import { pic, loadPic } from './pics.js';

export const SHAPES = [
  ['text', 'Text'], ['stripes', 'Twin stripes'], ['flames', 'Flames'], ['roundel', 'Number roundel'], ['star', 'Star'],
  ['bolt', 'Lightning'], ['chequer', 'Chequers'], ['swoosh', 'Swoosh'], ['heart', 'Heart'], ['sun', 'Rising sun'],
];
export const CUTS = [['full', 'Full'], ['soft', 'Rounded'], ['round', 'Circle']];   // how a picture is trimmed
export const DECAL_FONTS = [['Unbounded', 'Block'], ['Manrope', 'Clean'], ['Georgia', 'Serif'], ['Snell Roundhand, Brush Script MT, cursive', 'Script']];

function drawShape(g, kind, w, h, color, d) {
  g.fillStyle = color; g.strokeStyle = color;
  switch (kind) {
    case 'stripes': {
      const sw = h * 0.36, gap = h * 0.12;
      g.fillRect(0, h / 2 - gap / 2 - sw, w, sw); g.fillRect(0, h / 2 + gap / 2, w, sw); break;
    }
    case 'flames': {
      g.beginPath(); g.moveTo(0, h * 0.25);
      const n = 5;
      for (let i = 0; i < n; i++) {
        const x0 = w * (0.1 + i * 0.17), len = w * (0.32 + 0.12 * Math.sin(i * 2.1));
        const yc = h * (0.18 + i * 0.16);
        g.quadraticCurveTo(x0 + len * 0.5, yc - h * 0.12, x0 + len, yc + h * 0.02);
        g.quadraticCurveTo(x0 + len * 0.55, yc + h * 0.06, x0 + len * 0.35, yc + h * 0.1);
      }
      g.lineTo(0, h * 0.85); g.closePath(); g.fill(); break;
    }
    case 'roundel': {
      const r = Math.min(w, h) / 2;
      g.beginPath(); g.arc(w / 2, h / 2, r * 0.96, 0, Math.PI * 2); g.fill();
      g.globalCompositeOperation = 'destination-out';
      g.beginPath(); g.arc(w / 2, h / 2, r * 0.8, 0, Math.PI * 2); g.fill();
      g.globalCompositeOperation = 'source-over';
      g.font = `800 ${r * 1.0}px Unbounded, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText((d.text || '7').slice(0, 3), w / 2, h / 2 + r * 0.06); break;
    }
    case 'star': {
      const r = Math.min(w, h) / 2 * 0.95; g.beginPath();
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.42 : r; g.lineTo(w / 2 + rr * Math.cos(a), h / 2 + rr * Math.sin(a)); }
      g.closePath(); g.fill(); break;
    }
    case 'bolt': {
      const P = [[0.58, 0], [0.18, 0.56], [0.46, 0.56], [0.34, 1], [0.84, 0.38], [0.54, 0.38], [0.7, 0]];
      g.beginPath(); P.forEach(([x, y]) => g.lineTo(x * w, y * h)); g.closePath(); g.fill(); break;
    }
    case 'chequer': {
      const n = 8, m = 4, s = Math.min(w / n, h / m);
      for (let y = 0; y < m; y++) for (let x = 0; x < n; x++) if ((x + y) % 2 === 0) g.fillRect(x * s, y * s, s, s);
      break;
    }
    case 'swoosh': {
      g.beginPath(); g.moveTo(0, h * 0.8);
      g.bezierCurveTo(w * 0.3, h * 0.95, w * 0.7, h * 0.5, w, h * 0.08);
      g.bezierCurveTo(w * 0.65, h * 0.62, w * 0.3, h * 0.78, w * 0.05, h * 0.62); g.closePath(); g.fill(); break;
    }
    case 'heart': {
      const s = Math.min(w, h);
      g.save(); g.translate(w / 2, h / 2); g.scale(s / 100, s / 100); g.beginPath();
      g.moveTo(0, 35); g.bezierCurveTo(-60, -5, -45, -55, 0, -25); g.bezierCurveTo(45, -55, 60, -5, 0, 35); g.fill(); g.restore(); break;
    }
    case 'sun': {
      const cx = w / 2, cy = h, r = h * 0.36;
      for (let i = 0; i < 9; i++) {
        const a0 = Math.PI + i * Math.PI / 9, a1 = a0 + Math.PI / 18;
        g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, w, a0, a1); g.closePath(); g.fill();
      }
      g.beginPath(); g.arc(cx, cy, r, Math.PI, 0); g.fill(); break;
    }
    default: break;
  }
}

// Returns {canvas, aspect}
export function renderDecal(d) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  if (d.kind === 'image') {
    const p = pic(d.pic);
    if (!p) { c.width = c.height = 4; return { canvas: c, aspect: 1 }; }     // still loading: nothing shows
    const w = p.img.naturalWidth, h = p.img.naturalHeight, s = Math.min(w, h);
    if (d.cut === 'round') {
      c.width = c.height = s;
      g.beginPath(); g.arc(s / 2, s / 2, s / 2 - 1, 0, Math.PI * 2); g.clip();
      g.drawImage(p.img, (s - w) / 2, (s - h) / 2);
    } else {
      c.width = w; c.height = h;
      if (d.cut === 'soft') { g.beginPath(); g.roundRect(1, 1, w - 2, h - 2, s * 0.14); g.clip(); }
      g.drawImage(p.img, 0, 0);
    }
  } else if (d.kind === 'text') {
    const fs = 160;
    const font = `${d.font === 'Manrope' ? 800 : d.font === 'Unbounded' ? 800 : 700} ${fs}px ${d.font || 'Unbounded'}, sans-serif`;
    g.font = font;
    const txt = d.text || 'CharCars';
    const tw = Math.ceil(g.measureText(txt).width);
    c.width = Math.min(2048, tw + 60); c.height = 220;
    g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
    const sx = Math.min(1, 1988 / tw);
    g.save(); g.translate(c.width / 2, c.height / 2 + 6); g.scale(sx, 1);
    if (d.outline) { g.lineJoin = 'round'; g.lineWidth = 18; g.strokeStyle = d.outline; g.strokeText(txt, 0, 0); }
    g.fillStyle = d.color; g.fillText(txt, 0, 0); g.restore();
  } else {
    const asp = { stripes: 4, flames: 2.2, chequer: 2, swoosh: 2.6, sun: 2, bolt: 0.7 }[d.kind] || 1;
    c.height = 256; c.width = Math.round(256 * asp);
    drawShape(g, d.kind, c.width, c.height, d.color, d);
  }
  return { canvas: c, aspect: c.width / c.height };
}

// ---- both sides: a decal with `mirror` set is drawn again on the car's other side
export const otherSide = (panel) => panel.endsWith('_l') ? panel.slice(0, -1) + 'r' : panel.endsWith('_r') ? panel.slice(0, -1) + 'l' : panel;
// how a decal must turn to look the same from the other side: it leans the other way and a shape is
// flipped, so flames still trail back; words, numbers and pictures (which may have words in them) are
// never flipped, so they still read
export function mirrorLook(d) {
  return { rot: -(d.rot || 0), flip: d.kind === 'text' || d.kind === 'roundel' || d.kind === 'image' ? !!d.flip : !d.flip };
}
// (the hinges and the body mirror each other, so this holds in each panel's own space)
export const mirrored = (d) => ({ ...d, ...mirrorLook(d), panel: otherSide(d.panel), p: [-d.p[0], d.p[1], d.p[2]], n: [-d.n[0], d.n[1], d.n[2]] });

const V = (a) => new THREE.Vector3().fromArray(a), DEG = Math.PI / 180;
const r4 = (v) => v.toArray().map((x) => Math.round(x * 1e4) / 1e4);
export const onTop = (n) => Math.abs(n[1]) > 0.8;      // a flat panel: "up" is towards the nose there

export class DecalManager {
  constructor(car, requestRender) {
    this.car = car;
    this.items = new Map(); // id -> {data, meshes:[]}
    this.requestRender = requestRender;
    this.surf = new Surface(car);
  }

  clear() {
    for (const id of [...this.items.keys()]) this.remove(id);
  }
  _strip(it) { for (const m of it.meshes) { m.parent && m.parent.remove(m); m.geometry.dispose(); } it.meshes = []; }

  remove(id) {
    const it = this.items.get(id);
    if (!it) return;
    this._strip(it);
    if (it.mat) { it.mat.map && it.mat.map.dispose(); it.mat.dispose(); }
    this.items.delete(id);
  }

  // Build or rebuild the decal from its data
  set(d) {
    let it = this.items.get(d.id);
    if (!it) { it = { data: d, meshes: [], mat: null, key: '' }; this.items.set(d.id, it); }
    it.data = d;
    const texKey = [d.kind, d.text, d.color, d.font, d.outline, d.pic, d.cut, d.pic && !!pic(d.pic)].join('|');
    if (d.pic && !pic(d.pic)) loadPic(d.pic).then((p) => { if (p && this.items.get(d.id) === it) this.set(it.data); });
    if (!it.mat || it.key !== texKey) {
      const { canvas, aspect } = renderDecal(d);
      const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
      if (!it.mat) {
        it.mat = new THREE.MeshPhysicalMaterial({
          map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
          roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.05, metalness: 0.05,
        });
      } else { it.mat.map.dispose(); it.mat.map = t; it.mat.needsUpdate = true; }
      it.aspect = aspect; it.key = texKey;
    }
    this._project(it);
  }

  rebuildAll() { const list = this.surf.list(true); for (const it of this.items.values()) this._project(it, list); }

  _project(it, list = this.surf.list(true)) {
    this._strip(it);
    this._place(it, it.data, list);
    if (it.data.mirror) this._place(it, mirrored(it.data), list, true);
    this._order(); this.requestRender();
  }
  // later stickers lie over earlier ones
  _order() { let i = 0; for (const it of this.items.values()) { i++; for (const m of it.meshes) m.renderOrder = 2 + i * 0.001; } }
  // put one on top of the pile
  raise(id) { const it = this.items.get(id); if (it) { this.items.delete(id); this.items.set(id, it); this._order(); } }

  // where a sticker lies: its middle and axes in rest space (z out of the car), and its size
  frame(d) {
    const it = this.items.get(d.id), rest = this.surf.rest(this.car.framePivot(d.panel));
    const c = V(d.p).applyMatrix4(rest), z = V(d.n).transformDirection(rest);
    const up = (onTop(d.n) ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0)).transformDirection(rest);
    const x = new THREE.Vector3().crossVectors(up, z).normalize(), y = new THREE.Vector3().crossVectors(z, x), a = -(d.rot || 0) * DEG;
    x.applyAxisAngle(z, a); y.applyAxisAngle(z, a);
    return { c, x, y, z, w: d.size, h: d.size / ((it && it.aspect) || 1) };
  }
  // set a sticker down at a spot in rest space
  put(d, panel, p, n) {
    const inv = this.surf.rest(this.car.framePivot(panel)).invert();
    d.panel = panel; d.p = r4(p.clone().applyMatrix4(inv)); d.n = r4(n.clone().transformDirection(inv)); d.wrap = true;
  }

  _place(it, d, list, copy = false) {
    const F = this.frame(d), car = this.car;
    // one on the centre line would lie over its own copy: it stays single until it's clear of the middle
    if (copy && (d.wrap || car.framePivot(d.panel) === car.framePivot(it.data.panel)) && Math.abs(F.c.x) < (Math.abs(F.x.x) * F.w + Math.abs(F.y.x) * F.h) / 2) return;
    const big = Math.max(F.w, F.h);
    if (d.wrap) { F.front = 0.06 + 0.12 * big; F.back = 0.1 + 0.28 * big; }
    else { F.front = F.back = Math.max(0.12, Math.min(F.w, F.h) * 0.8) / 2; list = list.filter((q) => q.mesh.material.name === 'paint_' + d.panel); }
    for (const { mesh: on, geometry } of this.surf.wrap(F, list, { flip: !!d.flip, minZ: d.wrap ? 0.25 : 0.01 })) {
      const mesh = new THREE.Mesh(geometry, it.mat); mesh.receiveShadow = true;   // decals darken with the body in shadow
      mesh.name = 'Decal_' + d.id; mesh.userData.decal = d.id;
      on.add(mesh); mesh.updateMatrixWorld(true);
      it.meshes.push(mesh);
    }
  }

  // the topmost sticker at a spot on the skin (from surf.cast): { d, copy } (copy: its mirrored twin)
  at(hit, pad = 0.015) {
    const v = new THREE.Vector3();
    for (const it of [...this.items.values()].reverse()) {
      if (!it.meshes.length) continue;
      for (const copy of it.data.mirror ? [false, true] : [false]) {
        const F = this.frame(copy ? mirrored(it.data) : it.data); v.copy(hit.p).sub(F.c);
        if (hit.n.dot(F.z) > 0.2 && Math.abs(v.dot(F.x)) < F.w / 2 + pad && Math.abs(v.dot(F.y)) < F.h / 2 + pad && Math.abs(v.dot(F.z)) < 0.12 + 0.28 * Math.max(F.w, F.h)) return { d: it.data, copy };
      }
    }
    return null;
  }

  setVisible(v) { for (const it of this.items.values()) for (const m of it.meshes) m.visible = v; }
}
