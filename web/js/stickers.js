// Handling stickers on the car like stickers in a story: tap one to pick it up, drag it anywhere over the
// car, pinch and twist it, and the car turns by itself when it is carried to the edge. Drags that don't
// start on the picked-up sticker still turn the car.
import * as THREE from 'three';
import { mirrored, onTop } from './decals.js';

const V2 = THREE.Vector2, V3 = THREE.Vector3, DEG = Math.PI / 180;
export const MIN = 0.05, MAX = 1.8;
const norm = (a) => { a = ((a + 180) % 360 + 360) % 360 - 180; return Math.round(a * 10) / 10; };
const clampSize = (s) => Math.round(THREE.MathUtils.clamp(s, MIN, MAX) * 1000) / 1000;

// A: { canvas, camera, controls, car(), decals(), list() (the build's decals), on() (stickers can be handled),
//      changed() (a move is finished), picked() (another one, or none, is picked up), draw(), turned() }
export function initStickers(A) {
  const { canvas, camera, controls } = A;
  const hud = document.getElementById('stk'), poly = hud.querySelector('polygon'), grip = document.getElementById('stkGrip');
  let sel = null, g = null, taken = false, dirty = false;
  const fingers = new Map();        // every finger on the 3D view
  const ray = new THREE.Raycaster(), nd = new V2();
  const cur = () => sel && A.list().find((d) => d.id === sel);

  const rayAt = (x, y) => { const r = canvas.getBoundingClientRect(); nd.set((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2); ray.setFromCamera(nd, camera); return ray.ray; };
  const toScreen = (v) => { const r = canvas.getBoundingClientRect(), q = v.clone().project(camera); return new V2(r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height); };
  // rest space -> the world, as the sticker's panel stands now
  const live = (d) => A.decals().surf.toWorld(A.car().framePivot(d.panel));
  const middle = (d) => toScreen(A.decals().frame(d).c.applyMatrix4(live(d)));
  const refresh = () => { A.car().root.updateMatrixWorld(true); camera.updateMatrixWorld(); };

  // is a finger on the picked-up sticker (or its twin on the other side)? With some room round small ones
  function onSticker(d, x, y, room = 14) {
    const R = rayAt(x, y), M = live(d);
    const F = A.decals().frame(d), c = F.c.clone().applyMatrix4(M), z = F.z.clone().transformDirection(M);
    const s = toScreen(c);
    if (z.dot(camera.position.clone().sub(c)) > 0) {
      const px = c.distanceTo(camera.position) * 2 * Math.tan(camera.fov * DEG / 2) / (camera.view && camera.view.enabled ? camera.view.fullHeight : canvas.clientHeight);
      const p = R.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(z, c), new V3());
      if (p) { p.sub(c); const pad = (h) => Math.max(h / 2 + room * px, 26 * px); if (Math.abs(p.dot(F.x.transformDirection(M))) < pad(F.w) && Math.abs(p.dot(F.y.transformDirection(M))) < pad(F.h)) return true; }
      if (Math.hypot(s.x - x, s.y - y) < 26) return true;
    }
    return false;
  }
  // work from whichever side the finger is on
  function swapSides(d) { Object.assign(d, mirrored(d)); }

  // ---- one move: drag, pinch, or the corner grip
  function begin(d, mode, pts) {
    A.decals().raise(d.id);
    const L = A.list(), i = L.indexOf(d); if (i >= 0 && i < L.length - 1) { L.splice(i, 1); L.push(d); }
    const top = onTop(d.n), k = top ? Math.round((d.rot || 0) / 90) * 90 : 0;
    g = { d, mode, moved: false, turn: 0, k, u: (d.rot || 0) - k };      // u: its own turn, k: which way is up on a flat panel
    controls.enabled = false;
    anchor(pts);
  }
  // measure from here (again whenever a finger is added or lifted)
  function anchor(pts) {
    refresh();
    const c = middle(g.d), [a, b] = pts;
    g.start = pts.map((p) => p.clone()); g.pts = pts;
    g.size0 = g.d.size; g.u0 = g.u; g.t0 = performance.now();
    const m = b ? a.clone().add(b).multiplyScalar(0.5) : a;
    g.off = g.mode === 'grip' ? null : c.clone().sub(m); g.c0 = c;
    const from = g.mode === 'grip' ? c : b; if (from) { g.len0 = Math.max(12, a.distanceTo(from)); g.ang0 = Math.atan2(a.y - from.y, a.x - from.x); }
  }
  function follow() {
    const [a, b] = g.pts;
    if (!g.moved && g.pts.every((p, i) => p.distanceTo(g.start[i]) < 5)) return;
    g.moved = true; dirty = true;
  }

  // the first spot of skin on the way from a finger back to where the sticker is
  function find(x, y, list) {
    const S = A.decals().surf, at = (p) => { const h = S.cast(rayAt(p.x, p.y), list); return h; };
    const to = new V2(x, y), h = at(to);
    if (h && h.skin) return { h, off: false };
    const from = middle(g.d), p = new V2(); let lo = null, k = 0;
    for (let i = 1; i <= 12 && !lo; i++) { k = 1 - i / 12; const q = at(p.lerpVectors(from, to, k)); if (q && q.skin) lo = q; }
    if (!lo) return { h: null, off: !h };
    let a = k, b = k + 1 / 12;
    for (let i = 0; i < 4; i++) { const m = (a + b) / 2, q = at(p.lerpVectors(from, to, m)); if (q && q.skin) { a = m; lo = q; } else b = m; }
    return { h: lo, off: !h };
  }
  // the way the skin faces under the whole sticker, not just its middle, so it lies flat over creases
  function facing(h, d, list) {
    const S = A.decals().surf, F = A.decals().frame(d), n = h.n.clone(), sum = n.clone().multiplyScalar(2);
    const t = new V3().crossVectors(Math.abs(n.y) > 0.8 ? new V3(0, 0, 1) : new V3(0, 1, 0), n).normalize(), s = new V3().crossVectors(n, t);
    const big = Math.max(F.w, F.h), up = 0.08 + 0.1 * big, o = new V3(), back = n.clone().negate();
    for (const [i, j] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) {
      o.copy(h.p).addScaledVector(t, i * F.w * 0.36).addScaledVector(s, j * F.h * 0.36).addScaledVector(n, up);
      const q = S.castRest(o, back, list, up * 2 + 0.2 * big); if (q && q.n.dot(n) > 0.3) sum.add(q.n);
    }
    const flat = sum.length() / 10; sum.normalize(); sum.flat = flat;      // 1: flat skin all the way under it
    return sum;
  }
  const baseUp = (n, deg) => {   // "up" on a flat panel, turned
    const x = new V3().crossVectors(new V3(0, 0, -1), n).normalize(); return new V3().crossVectors(n, x).applyAxisAngle(n, -deg * DEG);
  };
  // going over an edge onto a flat panel, keep whichever way up it had
  function upright(n, was) { let best = 0, m = -2; for (const k of [0, 90, 180, -90]) { const v = baseUp(n, k).dot(was); if (v > m) { m = v; best = k; } } return best; }

  function lay(d, h, n) {
    const top0 = onTop(d.n), F = A.decals().frame(d), was = F.y.clone().applyAxisAngle(F.z, g.u * DEG).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(F.z, n));
    A.decals().put(d, h.mesh.material.name.slice(6), h.p, n);
    const top = onTop(d.n); if (top && !top0) g.k = upright(n, was); else if (!top) g.k = 0;
  }

  function place() {
    const d = g.d, [a, b] = g.pts; refresh();
    if (g.mode === 'grip' || b) {
      const from = g.mode === 'grip' ? middle(d) : b, len = Math.max(12, a.distanceTo(from)), ang = Math.atan2(a.y - from.y, a.x - from.x);
      d.size = clampSize(g.size0 * len / g.len0);
      let u = norm(g.u0 + (ang - g.ang0) / DEG); const sq = Math.round(u / 90) * 90; if (Math.abs(u - sq) < 4) u = sq;    // clicks into place when it's level
      g.u = u;
    }
    if (g.mode !== 'grip') {
      const list = A.decals().surf.list(), m = b ? a.clone().add(b).multiplyScalar(0.5) : a, { h, off } = find(m.x + g.off.x, m.y + g.off.y, list);
      if (h) lay(d, h, facing(h, d, list));
      turning(m, off, !!b);
    }
    d.rot = norm(g.u + g.k);
    A.decals().set(d); A.draw();
  }

  // carried to the edge of the car: turn the car that way
  function turning(m, off, two) {
    g.turn = 0; if (two || performance.now() - g.t0 < 250) return;
    const d = g.d, M = live(d), F = A.decals().frame(d), c = F.c.applyMatrix4(M), z = F.z.transformDirection(M), e = camera.matrixWorld.elements;
    const see = z.dot(camera.position.clone().sub(c).normalize()), dir = new V2(z.x * e[0] + z.y * e[1] + z.z * e[2], z.x * e[4] + z.y * e[5] + z.z * e[6]);
    let w = THREE.MathUtils.clamp((0.5 - see) / 0.35, 0, 1);
    if (dir.length() > 1e-3) dir.normalize();
    const W = window.innerWidth, s = toScreen(c);
    if (off) { const to = new V2(m.x + g.off.x - s.x, s.y - m.y - g.off.y); if (to.length() > 18 && w < 0.7) { w = 0.7; dir.copy(to.normalize()); if (dir.y < 0) dir.y = 0; } }
    else if (m.x < 26 || m.x > W - 26) { w = Math.max(w, 0.7); dir.set(m.x < 26 ? -1 : 1, 0); }
    g.turn = w; g.dir = dir;
  }

  // once a frame. Returns true while the car is turning
  function tick(dt) {
    if (!g) return false;
    if (g.turn > 0.02) {
      const T = controls.target, s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(T)), v = 1.5 * g.turn * dt, was = s.phi;
      s.theta += g.dir.x * v;
      s.phi = THREE.MathUtils.clamp(s.phi - g.dir.y * v * 0.8, Math.min(0.3, was), Math.max(1.5, was));
      camera.position.copy(T).add(new V3().setFromSpherical(s)); camera.lookAt(T); A.turned(); place(); return true;
    }
    if (dirty) { dirty = false; place(); return false; }
    return false;
  }

  function finish() {
    if (!g) return; const moved = g.moved; if (dirty) place(); dirty = false; g = null; hud.classList.remove('busy');
    if (moved) { A.changed(); }
  }

  // ---- fingers on the 3D view (ahead of the camera's own handling)
  const cap = { capture: true };
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button) return;
    if (e.isPrimary) { fingers.clear(); taken = false; }
    const p = new V2(e.clientX, e.clientY); fingers.set(e.pointerId, p);
    if (!A.on()) return;
    const d = cur(); if (!d) return;
    refresh();
    if (g) { if (fingers.size === 2) { g.mode = 'drag'; anchor([...fingers.values()]); } taken = true; return; }
    const F = [...fingers.values()]; if (F.length > 2) return;
    const mid = F.length === 2 ? F[0].clone().add(F[1]).multiplyScalar(0.5) : p, spots = F.length === 2 ? [...F, mid] : F, room = F.length === 2 ? 50 : 14;
    let hit = spots.some((q) => onSticker(d, q.x, q.y, room));
    if (!hit && d.mirror) { const t = mirrored(d); if (spots.some((q) => onSticker(t, q.x, q.y, room))) { swapSides(d); hit = true; } }
    if (!hit) return;
    begin(d, 'drag', F); taken = true; hud.classList.add('busy');
    try { canvas.setPointerCapture(e.pointerId); } catch { /* gone already */ }
  }, cap);
  canvas.addEventListener('pointermove', (e) => {
    const p = fingers.get(e.pointerId); if (!p) return;
    p.set(e.clientX, e.clientY); if (g && g.mode !== 'grip') follow();
  }, cap);
  const up = (e) => {
    if (!fingers.delete(e.pointerId)) return;
    if (g && g.mode !== 'grip') { if (fingers.size) { if (dirty) { place(); dirty = false; } anchor([...fingers.values()].slice(0, 2)); } else finish(); }
    if (!fingers.size) controls.enabled = true;
  };
  canvas.addEventListener('pointerup', up, cap); canvas.addEventListener('pointercancel', up, cap);

  // ---- the corner grip: size and turn with one finger
  grip.addEventListener('pointerdown', (e) => {
    const d = cur(); if (!d || !A.on() || g) return;
    e.preventDefault(); grip.setPointerCapture(e.pointerId); begin(d, 'grip', [new V2(e.clientX, e.clientY)]); g.id = e.pointerId; hud.classList.add('busy');
  });
  grip.addEventListener('pointermove', (e) => { if (g && g.mode === 'grip' && e.pointerId === g.id) { g.pts[0].set(e.clientX, e.clientY); follow(); } });
  const gripUp = (e) => { if (g && g.mode === 'grip' && e.pointerId === g.id) { finish(); controls.enabled = true; } };
  grip.addEventListener('pointerup', gripUp); grip.addEventListener('pointercancel', gripUp);

  function select(id) {
    if (g) finish();
    controls.enabled = true;
    if (sel === (id || null)) return;
    sel = id || null; A.picked(sel); draw(); A.draw();
  }

  // a tap: picks up the sticker under it, or puts down the one in hand. Returns true if it was used
  function tap(x, y) {
    if (taken) return true;
    refresh();
    const D = A.decals(), h = D.surf.cast(rayAt(x, y)), at = h && h.skin && D.at(h);
    if (at) { if (at.copy) { swapSides(at.d); D.set(at.d); } select(at.d.id); return true; }
    if (sel) { select(null); return true; }
    return false;
  }

  // a spot for a new sticker: near the middle of the view, flat all round, and facing the player
  function spot(d, x, y) {
    refresh();
    const S = A.decals().surf, list = S.list(); let best = null, bs = Infinity;
    for (let r = 0; r <= 150 && bs > r / 250; r += 30) for (let i = 0; i < (r ? 10 : 1); i++) {
      const a = i / 10 * Math.PI * 2, R = rayAt(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.8), h = S.cast(R, list);
      if (!h || !h.skin) continue;
      const s = r / 250 + (1 - facing(h, d, list).flat) * 2.5 + Math.max(0, 0.45 + h.n.dot(R.direction)) * 3; if (s < bs) { bs = s; best = h; }
    }
    return best;
  }
  function drop(d, x, y) {
    const h = spot(d, x, y); if (!h) return false;
    A.decals().put(d, h.mesh.material.name.slice(6), h.p, facing(h, d, A.decals().surf.list(true)));
    const e = camera.matrixWorld.elements; d.rot = onTop(d.n) ? norm(upright(A.decals().frame(d).z, new V3(e[4], e[5], e[6]))) : 0;
    return true;
  }

  // the outline: after each drawn frame
  function draw() {
    const d = A.on() && cur(); let show = false;
    if (d && A.decals().items.get(d.id)) {
      const F = A.decals().frame(d), M = live(d), c = F.c.clone().applyMatrix4(M), z = F.z.clone().transformDirection(M);
      if (z.dot(camera.position.clone().sub(c)) > 0) {
        const P = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([i, j]) => toScreen(F.c.clone().addScaledVector(F.x, i * F.w / 2).addScaledVector(F.y, j * F.h / 2).applyMatrix4(M)));
        const m = toScreen(c); for (const p of P) { const v = p.clone().sub(m), l = v.length() || 1; p.addScaledVector(v, (Math.max(l, 24) + 8 - l) / l); }
        poly.setAttribute('points', P.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '));
        // the grip rides on whichever corner is lowest and furthest right on screen (clear of a small sticker,
        // so there's room to take hold of it), and keeps to that corner during a move
        if (!g || g.corner == null) { let k = 0; P.forEach((p, i) => { if (p.x + p.y > P[k].x + P[k].y) k = i; }); if (g) g.corner = k; draw.k = k; }
        const q = P[draw.k].clone().sub(m); q.setLength(Math.max(q.length(), 62)).add(m); grip.style.transform = `translate(${q.x.toFixed(1)}px,${q.y.toFixed(1)}px)`; show = true;
      }
    }
    hud.classList.toggle('on', show); grip.classList.toggle('on', show);
  }

  return { get id() { return sel; }, get held() { return !!g; }, current: cur, select, tap, tick, draw, drop, cancel() { if (g) { g.moved = g.moved || false; finish(); } controls.enabled = true; } };
}
