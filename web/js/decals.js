// Text and shape decals projected onto a single paint panel. Each decal is parented to the
// panel's pivot (door/bonnet/boot hinge or car root), so it moves with hinges and stays in photos.
import * as THREE from 'three';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';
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

export class DecalManager {
  constructor(car, requestRender) {
    this.car = car;
    this.items = new Map(); // id -> {data, meshes:[]}
    this.requestRender = requestRender;
    this._o = new THREE.Object3D();
  }

  clear() {
    for (const id of [...this.items.keys()]) this.remove(id);
  }

  remove(id) {
    const it = this.items.get(id);
    if (!it) return;
    for (const m of it.meshes) { m.parent && m.parent.remove(m); m.geometry.dispose(); }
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

  rebuildAll() { for (const it of this.items.values()) this._project(it); }
  rebuildPanel(panel) { for (const it of this.items.values()) if (it.data.panel === panel || (it.data.mirror && otherSide(it.data.panel) === panel)) this._project(it); }

  _project(it) {
    for (const m of it.meshes) { m.parent && m.parent.remove(m); m.geometry.dispose(); }
    it.meshes = [];
    this.car.root.updateMatrixWorld(true);
    this._place(it, it.data);
    if (it.data.mirror) this._place(it, mirrored(it.data), true);
    this.requestRender();
  }

  _place(it, d, copy = false) {
    const car = this.car, pivot = car.framePivot(d.panel);
    const pos = new THREE.Vector3().fromArray(d.p).applyMatrix4(pivot.matrixWorld);
    const nrm = new THREE.Vector3().fromArray(d.n).transformDirection(pivot.matrixWorld).normalize();
    // orientation: decal +Z along the surface normal, up roughly world-up (or car-forward on flat panels)
    // (in the panel's own space, so an open door or bonnet makes no difference)
    const up = (Math.abs(d.n[1]) > 0.8 ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0)).transformDirection(pivot.matrixWorld);
    const mtx = new THREE.Matrix4().lookAt(new THREE.Vector3(), nrm.clone().negate(), up); // local +Z = surface normal
    const q = new THREE.Quaternion().setFromRotationMatrix(mtx);
    q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), THREE.MathUtils.degToRad(-(d.rot || 0))));
    if (d.flip) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));
    const e = new THREE.Euler().setFromQuaternion(q);
    const w = d.size, h = d.size / (it.aspect || 1);
    if (copy && pivot === car.framePivot(it.data.panel)) {
      // one on the centre line would lie over its own copy: it stays single until it's clear of the middle
      const ax = (v) => Math.abs(v.applyQuaternion(q).transformDirection(new THREE.Matrix4().copy(pivot.matrixWorld).invert()).x);
      if (Math.abs(d.p[0]) < (ax(new THREE.Vector3(1, 0, 0)) * w + ax(new THREE.Vector3(0, 1, 0)) * h) / 2) return;
    }
    const size = new THREE.Vector3(w, h, Math.max(0.12, Math.min(w, h) * 0.8));
    const inv = new THREE.Matrix4().copy(pivot.matrixWorld).invert();
    for (const target of car.meshesWith('paint_' + d.panel)) {
      let geo;
      try { geo = new DecalGeometry(target, pos, e, size); } catch (err) { continue; }
      if (!geo.attributes.position || geo.attributes.position.count === 0) { geo.dispose(); continue; }
      geo.applyMatrix4(inv);
      const mesh = new THREE.Mesh(geo, it.mat); mesh.receiveShadow = true;   // decals darken with the body in shadow
      mesh.renderOrder = 2; mesh.name = 'Decal_' + d.id; mesh.userData.decal = d.id;
      pivot.add(mesh);
      it.meshes.push(mesh);
    }
  }

  setVisible(v) { for (const it of this.items.values()) for (const m of it.meshes) m.visible = v; }
}

// Convert a world-space hit into pivot-local position/normal for storage
export function hitToLocal(car, panel, point, normalWorld) {
  const pivot = car.framePivot(panel);
  pivot.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(pivot.matrixWorld).invert();
  const p = point.clone().applyMatrix4(inv);
  const n = normalWorld.clone().transformDirection(inv).normalize();
  const r = (v) => Math.round(v * 10000) / 10000;
  return { p: [r(p.x), r(p.y), r(p.z)], n: [r(n.x), r(n.y), r(n.z)] };
}
