// Share card: the photo framed in a CharCars card (logo, profile picture, car and build name),
// drawn on a canvas so it can be sent as one image from the share sheet.
const W = 1080, H = 1440;
const ACC = '#FF842B', TX = '#F4F1EC', MUT = '#8e9199', BG = '#121316';
const PHOTO = { x: 40, y: 176, w: 1000, h: 884, r: 34 };

// the wordmark's letter outlines come from the splash logo, so the card always matches it
let WORDMARK = null;
const grabWordmark = () => {
  if (!WORDMARK) {
    const ps = [...document.querySelectorAll('.wm-svg path')];
    if (ps.length) WORDMARK = ps.map((p) => ({ d: p.getAttribute('d'), acc: p.classList.contains('acc') }));
  }
  return WORDMARK;
};
grabWordmark();

let profile = null;
function loadProfile() {
  if (!profile) {
    profile = new Promise((res) => {
      const img = new Image();
      img.onload = () => res(img); img.onerror = () => res(null);
      img.src = 'assets/profile.webp';
    });
  }
  return profile;
}

const FONTS = ['800 64px Unbounded', '600 30px Unbounded', '700 24px Manrope', '800 18px Manrope'];
const fontsReady = () => (document.fonts ? Promise.all(FONTS.map((f) => document.fonts.load(f).catch(() => null))) : Promise.resolve());

/** Warm up the fonts and the profile picture so the first card is quick. */
export function prepareCard() { grabWordmark(); return Promise.all([loadProfile(), fontsReady()]); }

function rr(g, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

// letter-spaced text (canvas letterSpacing is not everywhere yet); align 'left' | 'right' | 'center'
function spaced(g, text, x, y, sp, align = 'left') {
  const ws = [...text].map((c) => g.measureText(c).width);
  const total = ws.reduce((a, b) => a + b, 0) + sp * (ws.length - 1);
  let cx = align === 'right' ? x - total : align === 'center' ? x - total / 2 : x;
  g.textAlign = 'left';
  [...text].forEach((c, i) => { g.fillText(c, cx, y); cx += ws[i] + sp; });
  return total;
}

function fitFont(g, text, weight, family, size, min, maxW) {
  let s = size;
  for (; s > min; s -= 2) { g.font = `${weight} ${s}px ${family}`; if (g.measureText(text).width <= maxW) return s; }
  g.font = `${weight} ${min}px ${family}`;
  return min;
}

function ellipsize(g, text, maxW) {
  if (g.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && g.measureText(t + '…').width > maxW) t = t.slice(0, -1);
  return t.trimEnd() + '…';
}

// the gauge emblem from the splash (viewBox 120), drawn at x, y with size s
function emblem(g, x, y, s) {
  const k = s / 120;
  g.save(); g.translate(x, y); g.scale(k, k);
  const a0 = (135 * Math.PI) / 180, a1 = a0 + (207 / 44);
  g.lineCap = 'round';
  g.shadowColor = 'rgba(255,132,43,.55)'; g.shadowBlur = 18 / k;
  g.strokeStyle = ACC; g.lineWidth = 13;
  g.beginPath(); g.arc(60, 60, 44, a0, a1); g.stroke();
  g.shadowBlur = 0;
  g.strokeStyle = TX; g.lineWidth = 3;
  for (const [x1, y1, x2, y2] of [[25, 64, 33, 62], [34, 38, 39, 43], [60, 27, 60, 35], [86, 38, 81, 43]]) {
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
  }
  g.lineWidth = 6; g.beginPath(); g.moveTo(60, 60); g.lineTo(88, 40); g.stroke();
  g.fillStyle = TX; g.beginPath(); g.arc(60, 60, 8, 0, Math.PI * 2); g.fill();
  g.restore();
}

function wordmark(g, x, y, h) {
  const wm = grabWordmark();
  const k = h / 847;
  if (!wm || typeof Path2D === 'undefined') {   // fallback: the same name in the same font
    g.font = `800 ${Math.round(h * 0.95)}px Unbounded`; g.textBaseline = 'top';
    g.fillStyle = TX; g.fillText('Char', x, y);
    g.fillStyle = ACC; g.fillText('Cars', x + g.measureText('Char').width, y);
    g.textBaseline = 'alphabetic';
    return;
  }
  g.save(); g.translate(x + 30 * k, y - 195 * k); g.scale(k, k);
  for (const p of wm) { g.fillStyle = p.acc ? ACC : TX; g.fill(new Path2D(p.d)); }
  g.restore();
}

// the photo, cropped to the window around the car (focus: the car's box on screen, 0..1)
function drawPhoto(g, img, focus) {
  const { x, y, w, h, r } = PHOTO;
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  const a = w / h;
  let cw = Math.min(iw, ih * a), ch = cw / a;
  const fx = focus ? (focus.x0 + focus.x1) / 2 : 0.5, fy = focus ? (focus.y0 + focus.y1) / 2 : 0.5;
  const sx = Math.max(0, Math.min(iw - cw, fx * iw - cw / 2));
  const sy = Math.max(0, Math.min(ih - ch, fy * ih - ch / 2));
  g.save();
  g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 50; g.shadowOffsetY = 18;
  rr(g, x, y, w, h, r); g.fillStyle = '#0b0c0e'; g.fill();
  g.restore();
  g.save(); rr(g, x, y, w, h, r); g.clip();
  g.drawImage(img, sx, sy, cw, ch, x, y, w, h);
  const v = g.createLinearGradient(0, y + h * 0.62, 0, y + h);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.38)');
  g.fillStyle = v; g.fillRect(x, y, w, h);
  g.restore();
  rr(g, x + 1, y + 1, w - 2, h - 2, r - 1); g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,.10)'; g.stroke();
  // viewfinder corners, as in Photo Mode
  const i = 26, L = 46;
  g.strokeStyle = ACC; g.lineWidth = 6; g.lineCap = 'round'; g.lineJoin = 'round';
  for (const [cx, cy, dx, dy] of [[x + i, y + i, 1, 1], [x + w - i, y + i, -1, 1], [x + i, y + h - i, 1, -1], [x + w - i, y + h - i, -1, -1]]) {
    g.beginPath(); g.moveTo(cx, cy + dy * L); g.lineTo(cx, cy); g.lineTo(cx + dx * L, cy); g.stroke();
  }
}

function avatar(g, img, cx, cy, r) {
  // ring: orange sweep with a dark gap, like the profile button
  const ring = g.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  ring.addColorStop(0, '#FFB27A'); ring.addColorStop(0.5, ACC); ring.addColorStop(1, '#c85f14');
  g.save();
  g.shadowColor = 'rgba(255,132,43,.45)'; g.shadowBlur = 34;
  g.beginPath(); g.arc(cx, cy, r + 10, 0, Math.PI * 2); g.fillStyle = ring; g.fill();
  g.restore();
  g.beginPath(); g.arc(cx, cy, r + 3, 0, Math.PI * 2); g.fillStyle = BG; g.fill();
  g.save(); g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.clip();
  if (img) {
    const s = Math.min(img.naturalWidth, img.naturalHeight);
    g.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, cx - r, cy - r, r * 2, r * 2);
  } else { g.fillStyle = '#232429'; g.fillRect(cx - r, cy - r, r * 2, r * 2); }
  g.restore();
}

function chip(g, x, y, text, dot) {
  g.font = '700 24px Manrope';
  const pad = 20, dw = dot ? 30 : 0;
  const tw = [...text].reduce((a, c) => a + g.measureText(c).width, 0) + 1.6 * (text.length - 1);
  const w = pad * 2 + dw + tw, h = 50;
  rr(g, x, y, w, h, h / 2); g.fillStyle = 'rgba(255,255,255,.05)'; g.fill();
  g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,.10)'; g.stroke();
  if (dot) {
    g.beginPath(); g.arc(x + pad + 10, y + h / 2, 10, 0, Math.PI * 2); g.fillStyle = dot; g.fill();
    g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,.35)'; g.stroke();
  }
  g.fillStyle = '#c9ccd2'; g.textBaseline = 'middle';
  spaced(g, text, x + pad + dw, y + h / 2 + 1, 1.6);
  g.textBaseline = 'alphabetic';
  return w;
}

/**
 * info: { photo: HTMLImageElement|ImageBitmap, focus, model: 'KITSUNE', name: "Charlie's Kitsune",
 *         paint: '#hex', chips: ['GLOSS', '20" ALLOYS', ...], date: Date }
 * Returns a JPEG Blob.
 */
export async function makeCard(info) {
  const [img] = await Promise.all([loadProfile(), fontsReady()]);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');

  // background: charcoal, an orange glow top right and the car's own colour low on the left
  g.fillStyle = BG; g.fillRect(0, 0, W, H);
  let gl = g.createRadialGradient(W * 0.92, 40, 0, W * 0.92, 40, 760);
  gl.addColorStop(0, 'rgba(255,132,43,.26)'); gl.addColorStop(1, 'rgba(255,132,43,0)');
  g.fillStyle = gl; g.fillRect(0, 0, W, H);
  const pc = info.paint || ACC;
  gl = g.createRadialGradient(80, H - 120, 0, 80, H - 120, 620);
  gl.addColorStop(0, hexA(pc, 0.22)); gl.addColorStop(1, hexA(pc, 0));
  g.fillStyle = gl; g.fillRect(0, 0, W, H);
  // speed stripes behind the header
  g.save(); g.globalAlpha = 0.09; g.fillStyle = ACC;
  for (let i = 0; i < 3; i++) {
    const x0 = 700 + i * 70;
    g.beginPath(); g.moveTo(x0, 0); g.lineTo(x0 + 34, 0); g.lineTo(x0 - 96, 150); g.lineTo(x0 - 130, 150); g.closePath(); g.fill();
  }
  g.restore();

  // header: emblem + wordmark, date on the right
  emblem(g, 48, 44, 96);
  wordmark(g, 156, 70, 52);
  g.font = '700 22px Manrope'; g.fillStyle = MUT; g.textBaseline = 'middle';
  const d = info.date || new Date();
  const ds = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase();
  const tw = spaced(g, ds, W - 64, 97, 3, 'right');
  rr(g, W - 64 - tw - 26, 72, tw + 52, 50, 25); g.lineWidth = 2; g.strokeStyle = 'rgba(255,132,43,.45)'; g.stroke();
  g.textBaseline = 'alphabetic';

  drawPhoto(g, info.photo, info.focus);

  // the plate: profile picture, car, build name, a few specs
  const cy = 1222;
  avatar(g, img, 148, cy, 86);
  const tx = 282, maxW = W - tx - 56;
  g.font = '600 28px Unbounded'; g.fillStyle = ACC;
  spaced(g, (info.model || '').toUpperCase(), tx, cy - 70, 7);
  const size = fitFont(g, info.name || '', 800, 'Unbounded', 62, 38, maxW);
  g.fillStyle = TX;
  g.fillText(ellipsize(g, info.name || '', maxW), tx - 2, cy - 70 + 18 + size);
  let x = tx;
  (info.chips || []).forEach((t, i) => {
    if (x > W - 140) return;
    x += chip(g, x, cy + 34, t, i === 0 ? pc : null) + 12;
  });

  // footer
  g.strokeStyle = 'rgba(255,255,255,.07)'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(64, 1372); g.lineTo(W - 64, 1372); g.stroke();
  g.font = '800 18px Manrope'; g.fillStyle = '#5d6068'; g.textBaseline = 'middle';
  spaced(g, 'A WARDSTAR GAMES APP', W / 2, 1405, 6, 'center');
  g.textBaseline = 'alphabetic';

  return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.93));
}

function hexA(hex, a) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  const n = m ? parseInt(m[1], 16) : 0xff842b;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
