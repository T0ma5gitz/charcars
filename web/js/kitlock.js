// The Body kit chip starts behind frosted glass. Each of the first four taps cracks it a little more
// (a knock, a wobble, the cracks growing from where it was tapped); the fifth shatters it, the shards
// fly off the screen, and a splash explains what kits do. The tab itself never changes while the
// glass is on. Unlocked once, for good (localStorage). Test browsers skip it unless the URL has ?kitlock.
const KEY = 'charcars.kitsUnlocked';
const TAPS = 5;
const st = { taps: 0, w: 0, h: 0, px: 0, py: 0, segs: null, busy: false };

export function kitsUnlocked() {
  if (new URLSearchParams(location.search).has('kitlock')) return localStorage.getItem(KEY) === '1';
  if (navigator.webdriver) return true;
  try { return localStorage.getItem(KEY) === '1'; } catch { return true; }
}
export function unlockKits() { try { localStorage.setItem(KEY, '1'); } catch { /* private mode */ } }

const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };

// a small seeded random, so the cracks are the same each time the panel is rebuilt
function rnd(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// Cracks radiating from the tap: jagged rays that lengthen with each tap, branches, then rings.
// Every segment carries the tap (1..4) from which it shows.
function makeCracks(w, h, px, py) {
  const R = rnd(Math.round(px * 977 + py * 131 + w));
  const segs = [];
  const maxR = Math.hypot(Math.max(px, w - px), Math.max(py, h - py)) + 6;
  const rays = [];
  const n = 10;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2 + (R() - 0.5) * 0.45;
    const first = [1, 2, 1, 3, 2, 1, 3, 2, 4, 3][i];
    const pts = [[px, py]];
    let a = a0, r = 0;
    while (r < maxR) {
      r += 3 + R() * 5;
      a += (R() - 0.5) * 0.5;
      pts.push([px + Math.cos(a) * r, py + Math.sin(a) * r]);
    }
    rays.push({ pts, first, a0 });
    // split the ray into four lengths: each further tap pushes it out
    const q = pts.length;
    for (let j = 0; j < 4; j++) {
      const p = pts.slice(Math.floor((q * j) / 4), Math.floor((q * (j + 1)) / 4) + 1);
      if (p.length > 1) segs.push({ pts: p, stage: Math.min(4, first + j) });
    }
    // a branch or two
    for (let b = 0; b < 2; b++) {
      const k = 2 + Math.floor(R() * Math.max(1, q - 3)); if (k >= q) continue;
      const [bx, by] = pts[k]; let ba = a0 + (R() < 0.5 ? -1 : 1) * (0.5 + R() * 0.6), br = 0;
      const bp = [[bx, by]];
      const L = 6 + R() * 12;
      while (br < L) { br += 3 + R() * 3; ba += (R() - 0.5) * 0.5; bp.push([bx + Math.cos(ba) * br, by + Math.sin(ba) * br]); }
      segs.push({ pts: bp, stage: Math.min(4, first + Math.floor((k / q) * 4) + 1) });
    }
  }
  // rings joining neighbouring rays (taps 3 and 4)
  const ring = (rad, stage) => {
    for (let i = 0; i < n; i++) {
      if (R() < 0.25) continue;
      const A = rays[i], B = rays[(i + 1) % n];
      const near = (ray) => ray.pts.reduce((best, p) => (Math.abs(Math.hypot(p[0] - px, p[1] - py) - rad) < Math.abs(Math.hypot(best[0] - px, best[1] - py) - rad) ? p : best), ray.pts[0]);
      const a = near(A), b = near(B);
      const m = [(a[0] + b[0]) / 2 + (R() - 0.5) * 4, (a[1] + b[1]) / 2 + (R() - 0.5) * 4];
      segs.push({ pts: [a, m, b], stage });
    }
  };
  ring(9 + R() * 3, 3);
  ring(19 + R() * 5, 4);
  return segs;
}

function drawCracks(pane, stage, animateFrom) {
  let s = pane.querySelector('svg.crk');
  if (!s) { s = svg('svg', { class: 'crk', viewBox: `0 0 ${st.w} ${st.h}`, 'aria-hidden': 'true' }); pane.append(s); }
  s.replaceChildren();
  if (!stage) return;
  // the impact point
  s.append(svg('circle', { cx: st.px, cy: st.py, r: 1.2 + stage * 0.5, class: 'crk-hit' }));
  for (const g of st.segs) {
    if (g.stage > stage) continue;
    const d = 'M' + g.pts.map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' L');
    const fresh = animateFrom && g.stage >= animateFrom;
    for (const cls of ['crk-dk', 'crk-lt']) {
      const p = svg('path', { d, class: cls });
      s.append(p);
      if (fresh) {
        const L = p.getTotalLength ? p.getTotalLength() : 40;
        p.style.strokeDasharray = L; p.style.strokeDashoffset = L;
        p.animate([{ strokeDashoffset: L }, { strokeDashoffset: 0 }], { duration: 140 + L * 4, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'forwards' });
      }
    }
  }
}

/** Dress a chip in frosted glass. onUnlock() runs once the glass is gone; sfx is the sound system. */
export function glassChip(chip, { sfx, onUnlock, onOpen }) {
  chip.classList.add('glass');
  chip.setAttribute('aria-label', 'Body kit (locked: keep tapping)');
  const pane = document.createElement('span');
  pane.className = 'glass-pane';
  pane.innerHTML = '<i class="glass-sheen"></i>';
  chip.append(pane);
  if (st.taps) { pane.style.setProperty('--frost', String(st.taps)); drawCracks(pane, Math.min(4, st.taps), 0); }
  chip.addEventListener('click', (e) => {
    e.stopImmediatePropagation(); e.preventDefault();
    if (st.busy) return;
    if (st.taps >= TAPS) { onOpen?.(); return; }   // already broken open: a normal chip now
    const r = chip.getBoundingClientRect();
    if (!st.taps) {
      st.w = r.width; st.h = r.height;
      st.px = Math.min(r.width - 10, Math.max(10, (e.clientX || r.left + r.width / 2) - r.left));
      st.py = Math.min(r.height - 6, Math.max(6, (e.clientY || r.top + r.height / 2) - r.top));
      st.segs = makeCracks(st.w, st.h, st.px, st.py);
    }
    st.taps++;
    if (st.taps < TAPS) {
      sfx.glassCrack?.(st.taps);
      pane.style.setProperty('--frost', String(st.taps));
      drawCracks(pane, st.taps, st.taps);
      chip.style.setProperty('--wob', String(0.6 + st.taps * 0.35));
      chip.classList.remove('wob'); void chip.offsetWidth; chip.classList.add('wob');
      navigator.vibrate?.(12 + st.taps * 6);
      return;
    }
    st.busy = true;
    sfx.glassShatter?.();
    navigator.vibrate?.([30, 30, 60]);
    shatter(r);
    pane.remove();
    chip.classList.remove('glass', 'wob');
    chip.classList.add('unveil');
    chip.setAttribute('aria-label', 'Body kit');
    unlockKits();
    setTimeout(() => { st.busy = false; onUnlock?.(); }, 950);
  }, true);
}

// the pane breaks into shards that fly out from the tap and fall off the screen
function shatter(r) {
  const layer = document.createElement('div');
  layer.className = 'shards';
  document.body.append(layer);
  const cx = st.px, cy = st.py, w = r.width, h = r.height;
  const R = rnd(Math.round(cx * 31 + cy * 17));
  // points round the edge, in order
  const edge = [];
  const per = 2 * (w + h);
  const m = 14;
  for (let i = 0; i < m; i++) {
    let t = ((i + R() * 0.6) / m) * per;
    let p;
    if (t < w) p = [t, 0]; else if ((t -= w) < h) p = [w, t]; else if ((t -= h) < w) p = [w - t, h]; else p = [0, h - (t - w)];
    edge.push(p);
  }
  const pieces = [];
  for (let i = 0; i < m; i++) {
    const a = edge[i], b = edge[(i + 1) % m];
    // split each wedge once, part way out, so there are inner and outer shards
    const k = 0.35 + R() * 0.3;
    const a1 = [cx + (a[0] - cx) * k, cy + (a[1] - cy) * k], b1 = [cx + (b[0] - cx) * k, cy + (b[1] - cy) * k];
    pieces.push([[cx, cy], a1, b1], [a1, a, b, b1]);
  }
  const g = 2600;
  for (const poly of pieces) {
    const s = document.createElement('i');
    s.className = 'shard';
    s.style.cssText = `left:${r.left}px;top:${r.top}px;width:${w}px;height:${h}px;clip-path:polygon(${poly.map((p) => `${p[0].toFixed(1)}px ${p[1].toFixed(1)}px`).join(',')})`;
    const mx = poly.reduce((a, p) => a + p[0], 0) / poly.length, my = poly.reduce((a, p) => a + p[1], 0) / poly.length;
    s.style.transformOrigin = `${mx}px ${my}px`;
    let dx = mx - cx, dy = my - cy; const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
    const sp = 260 + R() * 420, vx = dx * sp + (R() - 0.5) * 120, vy = dy * sp * 0.7 - 380 - R() * 260;
    const vr = (R() - 0.5) * 1100, tilt = (R() - 0.5) * 2;
    const T = 1.25 + R() * 0.45, kf = [];
    for (let j = 0; j <= 16; j++) {
      const t = (j / 16) * T;
      kf.push({ transform: `translate(${(vx * t).toFixed(1)}px,${(vy * t + 0.5 * g * t * t).toFixed(1)}px) scale(${(1 + 1.1 * Math.min(1, t / 0.5)).toFixed(2)}) rotate(${(vr * t).toFixed(1)}deg) rotate3d(1,${tilt.toFixed(2)},0,${(vr * t * 0.6).toFixed(1)}deg)`, opacity: j > 13 ? 1 - (j - 13) / 3 : 1 });
    }
    s.animate(kf, { duration: T * 1000, easing: 'linear', fill: 'forwards' });
    layer.append(s);
  }
  // glints
  for (let i = 0; i < 16; i++) {
    const s = document.createElement('b');
    s.className = 'glint';
    const a = R() * Math.PI * 2, d = 30 + R() * 70;
    s.style.cssText = `left:${r.left + cx}px;top:${r.top + cy}px`;
    s.animate([{ transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(a) * d}px),calc(-50% + ${Math.sin(a) * d}px)) scale(.2)`, opacity: 0 }],
      { duration: 380 + R() * 300, easing: 'cubic-bezier(.1,.7,.3,1)', fill: 'forwards' });
    layer.append(s);
  }
  const flash = document.createElement('b');
  flash.className = 'shard-flash';
  flash.style.cssText = `left:${r.left + cx}px;top:${r.top + cy}px`;
  layer.append(flash);
  setTimeout(() => layer.remove(), 2000);
}

/** The "Body kits unlocked" splash. kits: [{label}], carName. onGo() opens the kits. */
export function kitSplash({ kits, carName, sfx, onGo }) {
  const el = document.createElement('div');
  el.id = 'kitSplash'; el.className = 'ks';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'ksTitle');
  const names = kits.map((k, i) => `<li style="--i:${i}"><b>${String(i + 1).padStart(2, '0')}</b>${k.label}</li>`).join('');
  el.innerHTML = `
    <div class="ks-bg"><i class="ks-rays"></i><i class="ks-stripe a"></i><i class="ks-stripe b"></i><i class="ks-stripe c"></i></div>
    <div class="ks-card">
      <div class="ks-kick"><span>UNLOCKED</span></div>
      <h1 id="ksTitle" class="ks-title"><span class="l1">BODY</span><span class="l2">KITS</span></h1>
      <ul class="ks-kits" aria-label="${carName} kits">${names}</ul>
      <div class="ks-pts">
        <div class="ks-pt" style="--i:0"><i class="ks-ic">${ICON.car}</i><div><b>A whole new car in one tap</b><p>A kit rebuilds the body in one go: bumpers, arches, skirts, bonnet, wing, lights and exhaust, all shaped to work together.</p></div></div>
        <div class="ks-pt" style="--i:1"><i class="ks-ic">${ICON.three}</i><div><b>Three for every car</b><p>Each one has its own attitude, from track weapon to rally legend. The wheels sit wider to fill the new arches.</p></div></div>
        <div class="ks-pt warn" style="--i:2"><i class="ks-ic">${ICON.warn}</i><div><b>Kits take over</b><p>Fitting one overrides the parts you've picked for the body. Your paint, wheels, stance and livery stay. Take the kit off and your parts come straight back.</p></div></div>
      </div>
      <div class="ks-acts"><button class="btn ghost ks-later" type="button">Later</button><button class="btn primary ks-go" type="button">Show me the kits</button></div>
    </div>`;
  document.body.append(el);
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('on')));
  setTimeout(() => sfx.kitUnlock?.(), 260);
  const close = (go) => {
    if (el.classList.contains('off')) return;
    sfx.click?.();
    el.classList.add('off');
    setTimeout(() => el.remove(), 520);
    if (go) onGo?.();
  };
  el.querySelector('.ks-go').addEventListener('click', () => close(true));
  el.querySelector('.ks-later').addEventListener('click', () => close(false));
  return el;
}

const ICON = {
  car: '<svg viewBox="0 0 24 24"><path d="M3 15.5V13l2-4.5h10l4 4h1.5a1.5 1.5 0 0 1 1.5 1.5v1.5"/><path d="M3 15.5h2.2M10.8 15.5h4.4M20.8 15.5H22"/><circle cx="8" cy="16" r="2.3"/><circle cx="18" cy="16" r="2.3"/><path d="M6.5 8.5l1-2h6l1.5 2"/></svg>',
  three: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="5" height="14" rx="1.5"/><rect x="9.5" y="5" width="5" height="14" rx="1.5"/><rect x="16" y="5" width="5" height="14" rx="1.5"/></svg>',
  warn: '<svg viewBox="0 0 24 24"><path d="M12 3.5l9.5 16.5h-19z"/><path d="M12 10v4.5M12 17.2v.3"/></svg>',
};
