// The Playground's screens: the splash, the car picker, the driving controls, the map and the pause menu.
// No 3D in here: play.js asks for things and listens (on.*).
import { PLACES, HALF, GRASS, TAR, SAND, DIRT, ICE } from './play-world.js';

const NS = 'http://www.w3.org/2000/svg';
export function el(tag, attrs = {}, ...kids) { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (v === undefined || v === null) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'html') e.innerHTML = v; else e.setAttribute(k, v); } e.append(...kids.flat().filter((x) => x !== null && x !== undefined)); return e; }
const ico = (d) => { const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = d; return s; };
const I = {
  pause: '<path d="M8.5 5.500v13M15.5 5.500v13"/>', cam: '<rect x="3.5" y="7" width="12" height="10" rx="2.5"/><path d="m15.5 11 5-3v8l-5-3"/>', flip: '<path d="M4.5 12a7.5 7.5 0 1 0 2.3-5.4"/><path d="M4.5 4v4h4"/>', horn: '<path d="M4 10v4h3l7 4V6l-7 4z"/><path d="M17 9.500a4 4 0 0 1 0 5M19.5 7a8 8 0 0 1 0 10"/>',
  play: '<path d="M8 5.500v13l10.5-6.500z" fill="currentColor"/>', back: '<path d="M14.5 5.5 8 12l6.5 6.5"/>', star: '<path d="M12 3.500l2.6 5.3 5.9.900-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.900z" fill="currentColor"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>',
};
const CAR = '<g class="ps-w"><path d="M6 30c1-8 8-10 18-11l14-11c3-2 7-3 12-3h22c8 0 13 3 18 9l5 6c9 1 15 4 16 10v4c0 2-1 3-3 3H9c-3 0-4-2-3-7z" fill="#FF842B"/><path d="M43 18 53 10h12v9H41zM70 10h8c4 0 7 3 10 8l-1 1H70z" fill="#1d1f24"/><path d="M8 26h9v4H7zM106 25h6v4h-6z" fill="#fff3c4"/><circle cx="30" cy="36" r="9" fill="#17181b"/><circle cx="30" cy="36" r="4" fill="#d9dce1"/><circle cx="88" cy="36" r="9" fill="#17181b"/><circle cx="88" cy="36" r="4" fill="#d9dce1"/></g>';

const LINES = ['Stacking the crates', 'Pumping up the football', 'Loading the cannon', 'Polishing the bowling ball', 'Freezing the ice rink', 'Hiding the stars', 'Bouncing on the trampolines', 'Parking the buses'];

export class PlayUI {
  constructor(on) {
    this.on = on; const r = this.root = el('div', { id: 'play' });
    // ---- splash
    const word = (w, k) => el('div', { class: 'ps-row' }, ...[...w].map((c, i) => el('span', { style: `--i:${k + i};--c:var(--p${(k + i) % 6})` }, el('i', {}, c))));
    this.line = el('div', { class: 'ps-line' });
    this.splash = el('div', { class: 'ps', hidden: '' }, el('div', { class: 'ps-rays' }), el('div', { class: 'ps-word', role: 'img', 'aria-label': 'Playground' }, word('PLAY', 0), word('GROUND', 4)),
      el('div', { class: 'ps-stage', html: `<svg class="ps-ramp" viewBox="0 0 400 120" preserveAspectRatio="none"><path d="M0 100h110c36 0 52-22 74-62l6-10v92H0z" fill="#26282e"/><path d="M0 100h110c36 0 52-22 74-62l6-10" fill="none" stroke="#FF842B" stroke-width="5"/><path d="M190 120h210V104H190z" fill="#1c1d21"/></svg><svg class="ps-car" viewBox="0 0 118 46">${CAR}</svg><b class="ps-crate a"></b><b class="ps-crate b"></b><b class="ps-crate c"></b><b class="ps-ball"></b>` }), this.line);
    // ---- picker
    this.cards = el('div', { class: 'pk-row' }); this.pick = el('div', { class: 'pk', hidden: '' }, el('div', { class: 'pk-head' }, el('button', { class: 'pb', 'aria-label': 'Back to the garage', onclick: () => on.leave() }, ico(I.back)), el('h2', {}, 'Pick a car')), this.cards, this.go = el('button', { class: 'pk-go', onclick: () => { if (this.sel) on.drive(this.sel); } }, ico(I.play), 'Drive'));
    this.none = el('div', { class: 'pk none', hidden: '' }, el('div', { class: 'pn-car', html: `<svg viewBox="0 0 118 46">${CAR}</svg><i>?</i>` }), el('h2', {}, 'No cars yet, Charlie!'), el('p', {}, 'The Playground is for cars you’ve built yourself. Make your first one in the garage, then bring it here to race, jump and crash.'), el('button', { class: 'pk-go', onclick: () => on.make() }, 'Build a car'), el('button', { class: 'pn-back', onclick: () => on.leave() }, 'Back'));
    // ---- driving
    const btn = (k, t) => el('div', { class: `dv-b b-${k}`, 'data-k': k, role: 'button', 'aria-label': t }, k === 'boost' ? el('i', { class: 'ring' }) : null, el('span', {}, t));
    this.speed = el('b', {}, '0'); this.score = el('div', { class: 'dv-score' }); this.panel = el('div', { class: 'dv-panel', hidden: '' }); this.pops = el('div', { class: 'dv-pops', 'aria-live': 'polite' }); this.big = el('div', { class: 'dv-big' });
    this.mini = el('canvas', { width: 220, height: 220 }); this.stars = el('div', { class: 'dv-stars' }, ico(I.star), el('b', {}, '0'));
    this.stick = el('div', { class: 'dv-stick' }, el('i', {})); this.hint = el('div', { class: 'dv-hint', hidden: '' }, el('i', {}));
    this.hud = el('div', { class: 'dv', hidden: '' }, this.lines = el('div', { class: 'dv-rush' }), this.touch = el('div', { class: 'dv-touch' }), this.hint, this.stick, el('div', { class: 'dv-btns' }, btn('go', 'GO'), btn('brake', 'BRAKE'), btn('drift', 'DRIFT'), btn('boost', 'BOOST')),
      el('div', { class: 'dv-tl' }, el('button', { class: 'pb', 'aria-label': 'Pause', onclick: () => on.pause() }, ico(I.pause)), el('div', { class: 'dv-speed' }, this.speed, 'MPH')),
      el('div', { class: 'dv-tc' }, this.score, this.panel), el('div', { class: 'dv-tr' }, el('button', { class: 'dv-map', 'aria-label': 'Map', onclick: () => this.openMap(true) }, this.mini), this.stars, el('button', { class: 'pb s', 'aria-label': 'Change camera', onclick: () => on.camera() }, ico(I.cam)), el('button', { class: 'pb s', 'aria-label': 'Back on its wheels', onclick: () => on.reset() }, ico(I.flip)), this.hornB = el('button', { class: 'pb s', 'aria-label': 'Horn' }, ico(I.horn))), this.pops, this.big, this.fade = el('div', { class: 'dv-fade' }));
    // ---- map and pause
    this.mapC = el('canvas', { width: 900, height: 900 }); this.mapP = el('div', { class: 'mp-pins' }); this.map = el('div', { class: 'ov', id: 'mpv', hidden: '' }, el('div', { class: 'mp' }, this.mapC, this.mapP), this.mapL = el('div', { class: 'mp-list' }), el('button', { class: 'pb ov-x', 'aria-label': 'Close', onclick: () => this.openMap(false) }, ico(I.x)));
    this.rec = el('div', { class: 'pz-rec' }); const B = (t, f, c = '') => el('button', { class: 'pz-b ' + c, onclick: f }, t);
    this.moonB = B('Moon gravity', () => on.moon()); this.pz = el('div', { class: 'ov', hidden: '' }, el('div', { class: 'pz' }, el('h2', {}, 'Paused'), B('Keep driving', () => on.pause(false), 'main'), el('div', { class: 'pz-g' }, B('Fix the car', () => on.repair()), B('Tidy the toys', () => on.tidy()), this.moonB, B('Swap car', () => on.swap())), this.rec, B('Back to the garage', () => on.leave(), 'quiet')));
    r.append(this.hud, this.map, this.pz, this.pick, this.none, this.splash); document.body.append(r);
    this.I = { steer: 0, sx: 0, sy: 0, go: false, brake: false, drift: false, boost: false }; this.keys = new Set(); this._touch(); this._keys();
  }
  // ---- controls: a stick wherever the left thumb lands; the right thumb can slide between the buttons
  _touch() {
    const P = new Map(), T = this.touch, H = this.hud, btns = [...H.querySelectorAll('.dv-b')], hit = (x, y) => { let b = null, bd = 1.32; for (const e of btns) { const r = e._r || (e._r = e.getBoundingClientRect()), d = Math.hypot(x - r.left - r.width / 2, y - r.top - r.height / 2) / (r.width / 2); if (d < bd) { bd = d; b = e; } } return b; };
    this.remeasure = () => btns.forEach((b) => { b._r = null; });
    const sync = () => { const on = new Set([...P.values()].map((p) => p.b && p.b.dataset.k)); for (const b of btns) { const k = b.dataset.k, v = on.has(k); if (this.I['t_' + k] !== v) { this.I['t_' + k] = v; b.classList.toggle('on', v); } } };
    const stick = (p) => { let dx = p.x - p.ox, dy = p.y - p.oy; const R = 56, l = Math.hypot(dx, dy); if (l > R * 1.25) { const k = (l - R * 1.25) / l; p.ox += dx * k; p.oy += dy * k; dx = p.x - p.ox; dy = p.y - p.oy; } const m = Math.max(1, Math.hypot(dx, dy) / R), sx = dx / m / R, sy = -dy / m / R; this.st = { x: sx, y: sy }; this.stick.style.transform = `translate(${p.ox}px,${p.oy}px)`; this.stick.firstChild.style.transform = `translate(${dx / m}px,${dy / m}px)`; };
    const down = (e) => { if (e.target.closest('button')) return; e.preventDefault(); try { H.setPointerCapture(e.pointerId); } catch { /* gone */ } const b = hit(e.clientX, e.clientY), p = { x: e.clientX, y: e.clientY, ox: e.clientX, oy: e.clientY, b }; if (!b && e.clientX < innerWidth * 0.56 && ![...P.values()].some((q) => q.s)) { p.s = true; this.stick.classList.add('on'); this.hint.hidden = true; stick(p); } P.set(e.pointerId, p); sync(); };
    const move = (e) => { const p = P.get(e.pointerId); if (!p) return; p.x = e.clientX; p.y = e.clientY; if (p.s) stick(p); else { const b = hit(p.x, p.y); if (b && b !== p.b) { p.b = b; sync(); } } };
    const up = (e) => { const p = P.get(e.pointerId); if (!p) return; P.delete(e.pointerId); if (p.s) { this.st = null; this.stick.classList.remove('on'); } sync(); };
    H.addEventListener('pointerdown', down); H.addEventListener('pointermove', move); for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) H.addEventListener(k, up);
    for (const k of ['touchstart', 'touchmove']) this.root.addEventListener(k, (e) => { if (!e.target.closest('button, .pk, .ov')) e.preventDefault(); }, { passive: false });
    this.root.addEventListener('contextmenu', (e) => e.preventDefault()); void T;
    this.release = () => { P.clear(); this.st = null; this.stick.classList.remove('on'); this.keys.clear(); sync(); this.on.horn(false); };
    const h = this.hornB; h.addEventListener('pointerdown', (e) => { e.preventDefault(); this.on.horn(true); }); for (const k of ['pointerup', 'pointercancel', 'pointerleave']) h.addEventListener(k, () => this.on.horn(false));
  }
  _keys() {
    const K = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'go', KeyW: 'go', ArrowDown: 'brake', KeyS: 'brake', Space: 'drift', ShiftLeft: 'boost', ShiftRight: 'boost' };
    this._kd = (e) => { if (this.hud.hidden || e.repeat && K[e.code]) { if (!this.hud.hidden) e.preventDefault(); return; } if (K[e.code]) { this.keys.add(K[e.code]); e.preventDefault(); this.hint.hidden = true; } else if (e.code === 'KeyR') this.on.reset(); else if (e.code === 'KeyC') this.on.camera(); else if (e.code === 'KeyM') this.openMap(this.map.hidden); else if (e.code === 'KeyH') this.on.horn(true); else if (e.code === 'Escape') { if (!this.map.hidden) this.openMap(false); else this.on.pause(); } };
    this._ku = (e) => { if (K[e.code]) this.keys.delete(K[e.code]); if (e.code === 'KeyH') this.on.horn(false); }; addEventListener('keydown', this._kd); addEventListener('keyup', this._ku);
  }
  input() {
    const I = this.I, k = this.keys, s = this.st, kx = (k.has('r') ? 1 : 0) - (k.has('l') ? 1 : 0), ky = (k.has('go') ? 1 : 0) - (k.has('brake') ? 1 : 0), c = (v) => { const a = Math.max(0, Math.abs(v) - 0.08) / 0.92; return Math.sign(v) * Math.pow(a, 1.25); };
    I.steer = s ? c(s.x) : kx; I.sx = s ? s.x : kx; I.sy = s ? s.y : ky; for (const b of ['go', 'brake', 'drift', 'boost']) I[b] = !!I['t_' + b] || k.has(b); return I;
  }
  // ---- splash
  async showSplash(line) { const s = this.splash; clearInterval(this.lt); s.hidden = false; s.classList.remove('out'); s.classList.remove('run'); void s.offsetWidth; s.classList.add('run'); let i = Math.floor(Math.random() * LINES.length); const set = (t) => { this.line.textContent = t; this.line.classList.remove('in'); void this.line.offsetWidth; this.line.classList.add('in'); }; set(line || LINES[i]); this.lt = setInterval(() => set(LINES[++i % LINES.length]), 1700); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); }
  hideSplash() { clearInterval(this.lt); this.splash.classList.add('out'); setTimeout(() => { if (this.splash.classList.contains('out')) this.splash.hidden = true; }, 480); }
  // ---- picker
  showPick(list, cur) {
    this.none.hidden = true; this.cards.replaceChildren(); this.sel = null;
    for (const b of list) this.cards.append(el('button', { class: 'pk-c', 'data-id': b.id, onclick: (e) => e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }) }, b.pic ? el('img', { src: b.pic, alt: '' }) : el('i', { class: 'pk-0' }), el('div', { class: 'pk-n' }, b.name), el('div', { class: 'pk-k' }, b.car), el('div', { class: 'pk-s' }, ...b.stats.map(([n, v]) => el('div', {}, el('span', {}, n), el('i', { style: `--v:${v.toFixed(3)}` }))))));
    this.pick.hidden = false; const mark = () => { const m = this.cards.getBoundingClientRect(), x = m.left + m.width / 2; let b = null, d = 1e9; for (const c of this.cards.children) { const r = c.getBoundingClientRect(), q = Math.abs(r.left + r.width / 2 - x); if (q < d) { d = q; b = c; } } for (const c of this.cards.children) c.classList.toggle('on', c === b); this.sel = b && b.dataset.id; };
    this.cards.onscroll = mark; const c = [...this.cards.children].find((q) => q.dataset.id === cur) || this.cards.children[0]; if (c) this.cards.scrollLeft = c.offsetLeft - (this.cards.clientWidth - c.offsetWidth) / 2; mark();
  }
  // ---- HUD
  show(which) { this.hud.hidden = which !== 'drive'; this.pick.hidden = which !== 'pick'; this.none.hidden = which !== 'none'; this.pz.hidden = this.map.hidden = true; if (which === 'drive') this.remeasure(); else this.release(); }
  pop(text, sub, cls = '') { const p = el('div', { class: 'pp ' + cls }, el('b', {}, text), sub ? el('span', {}, sub) : null); this.pops.append(p); while (this.pops.children.length > 3) this.pops.firstChild.remove(); setTimeout(() => p.remove(), 1700); }
  shout(text, cls = '') { this.big.replaceChildren(el('b', { class: cls }, text)); clearTimeout(this.bt); this.bt = setTimeout(() => this.big.replaceChildren(), 1500); }
  setPanel(kids) { if (!kids) { if (!this.panel.hidden) this.panel.hidden = true; return; } this.panel.hidden = false; this.panel.replaceChildren(...kids); }
  tick(r, st) {
    const mph = Math.round(r.speed * 2.237); if (mph !== this._m) this.speed.textContent = this._m = mph; const b = Math.round((st.endless ? 1 : r.boost) * 50) / 50; if (b !== this._b) this.hud.style.setProperty('--boost', this._b = b);
    const rush = Math.round(Math.max(0, Math.min(1, (r.boosting ? 0.75 : 0) + (r.speed - 45) / 60)) * 10) / 10; if (rush !== this._r) this.lines.style.opacity = this._r = rush; if (st.score !== this._s) { this._s = st.score; this.score.textContent = st.score ? st.score.toLocaleString('en-GB') : ''; } if (st.stars !== this._n) { this._n = st.stars; this.stars.lastChild.textContent = `${st.stars}/${st.of}`; }
  }
  blink() { this.fade.classList.remove('go'); void this.fade.offsetWidth; this.fade.classList.add('go'); }
  // ---- maps
  buildMap(W) {
    const n = 600, c = el('canvas', { width: n, height: n }), g = c.getContext('2d'), d = g.createImageData(n, n), col = { [GRASS]: [116, 184, 80], [TAR]: [70, 74, 84], [SAND]: [236, 214, 160], [DIRT]: [180, 126, 74], [ICE]: [205, 238, 250] }; for (let i = 0; i < n * n; i++) { const k = col[W.F.mask[i]]; d.data.set(k ? [...k, 255] : [42, 150, 176, 255], i * 4); } g.putImageData(d, 0, 0);
    g.strokeStyle = '#ff842b'; g.lineWidth = 3; g.fillStyle = '#ff842b'; const R = (x, z, w, h, f) => { g.fillStyle = f; g.fillRect(x + 300 - w / 2, z + 300 - h / 2, w, h); }; R(-20, -127, 10, 18, '#ff842b'); R(-20, -194, 13, 32, '#3585e0'); R(-62, -118, 17, 18, '#ff842b'); R(-120, -169, 32, 114, '#39a9c4'); R(45, -86, 11, 80, '#8256d0'); R(50, -268, 14, 9, '#22242a'); for (const z of [-72, -94, -116]) { g.fillStyle = '#ff6fa8'; g.beginPath(); g.arc(315, z + 300, 6, 0, 7); g.fill(); } R(-45, 260, 14, 24, '#c08c4e');
    this.mapI = c; const go = (p) => { this.openMap(false); this.on.goto(p); }; this.mapL.replaceChildren(...PLACES.map((p, i) => el('button', { onclick: () => go(p) }, el('i', {}, String(i + 1)), p.name))); const G = this.mapC.getContext('2d'); G.drawImage(c, 0, 0, 900, 900); this.mapP.replaceChildren(...PLACES.map((p) => el('button', { style: `left:${(p.x + HALF) / 6}%;top:${(p.z + HALF) / 6}%`, 'aria-label': p.name, onclick: () => go(p) }, el('i', {}, String(PLACES.indexOf(p) + 1)))), this.me = el('b', { class: 'mp-me' }));
  }
  drawMini(r, dir, stars, ghost) {
    const g = this.mini.getContext('2d'), S = 220, z = 1.15; g.clearRect(0, 0, S, S); g.save(); g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 3, 0, 7); g.clip(); g.fillStyle = '#2a96b0'; g.fillRect(0, 0, S, S); g.translate(S / 2, S / 2); g.rotate(-dir); g.scale(z, z); g.translate(-r.pos.x - 300, -r.pos.z - 300); g.drawImage(this.mapI, 0, 0); g.fillStyle = '#ffd23a'; for (const s of stars) if (!s.got) { g.beginPath(); g.arc(s.x + 300, s.z + 300, 4.5, 0, 7); g.fill(); } if (ghost) { g.fillStyle = '#fff'; g.beginPath(); g.arc(ghost.x + 300, ghost.z + 300, 5, 0, 7); g.fill(); } g.restore();
    g.fillStyle = '#ff842b'; g.strokeStyle = '#1a0f06'; g.lineWidth = 3; g.beginPath(); g.moveTo(S / 2, S / 2 - 14); g.lineTo(S / 2 + 10, S / 2 + 11); g.lineTo(S / 2, S / 2 + 5); g.lineTo(S / 2 - 10, S / 2 + 11); g.closePath(); g.stroke(); g.fill();
  }
  openMap(on) { if (on === !this.map.hidden) return; if (on) { const p = this.on.where(); this.me.style.left = `${(p.x + HALF) / 6}%`; this.me.style.top = `${(p.z + HALF) / 6}%`; } this.map.hidden = !on; this.release(); this.on.mapped(on); }
  openPause(on, rec, moon) { this.pz.hidden = !on; this.release(); if (on) { this.moonB.classList.toggle('on', moon); this.rec.replaceChildren(...rec.map(([k, v]) => el('div', {}, el('span', {}, k), el('b', {}, v)))); } }
  free() { clearInterval(this.lt); removeEventListener('keydown', this._kd); removeEventListener('keyup', this._ku); this.root.remove(); }
}
