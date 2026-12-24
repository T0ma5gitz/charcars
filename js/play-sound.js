// The Playground's noises, all synthesised on the app's own mixer: tyres, wind, boost, knocks, bangs, fanfares
// and an up-tempo tune. The engine itself is the build's own (audio.js), driven by the car's gearbox.
import { keepNodes } from './audio.js';

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12), rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class PlaySound {
  constructor(audio) {
    this.a = audio; this.last = {}; this.on = false; if (!audio.ctx) return; const c = this.ctx = audio.ctx;
    keepNodes(() => {
      this.out = c.createGain(); this.out.gain.value = 0; this.out.connect(audio.bus.sfx); this.tune = c.createGain(); this.tune.gain.value = 0; this.tune.connect(audio.bus.music);
      const bed = (type, f, q) => { const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = audio.noiseBuf; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; s.connect(b).connect(g).connect(this.out); s.start(0, Math.random()); return { s, b, g }; };
      this.beds = { wind: bed('bandpass', 500, 0.6), dirt: bed('lowpass', 260, 0.8), hiss: bed('bandpass', 2600, 0.8), roar: bed('lowpass', 700, 1.2) };
      // a squeal is two wavering reeds through a tight filter
      const f = c.createBiquadFilter(), g = c.createGain(); f.type = 'bandpass'; f.frequency.value = 1150; f.Q.value = 5; g.gain.value = 0; f.connect(g).connect(this.out); this.sq = { f, g, o: [860, 1090].map((h) => { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = h; o.connect(f); o.start(); return o; }) };
    });
  }
  start() { if (!this.ctx || this.on) return; this.on = true; const t = this.ctx.currentTime; this.out.gain.setTargetAtTime(1, t, 0.2); this.tune.gain.setTargetAtTime(0.5, t, 0.8); this.step = 0; this.next = t + 0.2; this.timer = setInterval(() => this._sched(), 90); }
  stop() { if (!this.ctx) return; this.on = false; clearInterval(this.timer); const t = this.ctx.currentTime; this.out.gain.setTargetAtTime(0, t, 0.12); this.tune.gain.setTargetAtTime(0, t, 0.25); }
  free() { this.stop(); if (!this.ctx) return; setTimeout(() => { for (const b of Object.values(this.beds)) { try { b.s.stop(); } catch { /* */ } b.g.disconnect(); } this.sq.o.forEach((o) => { try { o.stop(); } catch { /* */ } }); this.sq.g.disconnect(); this.out.disconnect(); this.tune.disconnect(); }, 900); }
  /** Every frame: what the tyres and the air are doing. */
  drive(r, dt) {
    if (!this.on) return; if ((this.dt = (this.dt || 0) + dt) < 0.05) return; this.dt = 0; const t = this.ctx.currentTime, set = (p, v, k = 0.06) => p.setTargetAtTime(v, t, k), v = r.speed, B = this.beds, tar = r.ground ? r.surface * (1 - (r.ice || 0)) : 0, sl = r.ground ? r.slip : 0;
    set(B.wind.g.gain, clamp((v - 14) / 55, 0, 1) * 0.3); set(B.wind.b.frequency, 350 + v * 16);
    set(B.dirt.g.gain, r.ground ? (1 - r.surface) * clamp(v / 22, 0, 1) * 0.55 : 0); set(B.hiss.g.gain, sl * tar * clamp(v / 14, 0, 1) * 0.14 + (r.ice || 0) * clamp(v / 20, 0, 1) * 0.06);
    set(B.roar.g.gain, r.boosting ? 0.6 : 0, 0.05); set(B.roar.b.frequency, r.boosting ? 1300 : 300, 0.12);
    const q = sl > 0.3 && v > 4 ? clamp((sl - 0.3) * 1.6, 0, 1) * tar : 0; set(this.sq.g.gain, q * 0.085); this.sq.o.forEach((o, i) => set(o.frequency, [820, 1060][i] * (0.86 + clamp(v / 60, 0, 1) * 0.3 + Math.random() * 0.05), 0.04)); set(this.sq.f.frequency, 950 + v * 9);
  }
  ok(k, gap) { if (!this.on || this.ctx.state !== 'running') return false; const n = performance.now(); if (n - (this.last[k] || 0) < gap) return false; this.last[k] = n; return true; }
  n(type, f, q, amp, dur, to, at = 0) { const c = this.ctx, t = c.currentTime + 0.005 + at, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.a.noiseBuf; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, t); if (to) b.frequency.exponentialRampToValueAtTime(to, t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0008, t + dur); s.connect(b).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + dur + 0.05); }
  o(type, f, amp, dur, to, at = 0, dest = this.out) { const c = this.ctx, t = c.currentTime + 0.005 + at, s = c.createOscillator(), g = c.createGain(); s.type = type; s.frequency.setValueAtTime(f, t); if (to) s.frequency.exponentialRampToValueAtTime(to, t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0008, t + dur); s.connect(g).connect(dest); s.start(t); s.stop(t + dur + 0.05); }
  knock(kind, k) {
    if (k < 0.04 || !this.ok(kind, 45)) return; const a = 0.15 + k * 0.55, f = rnd(0.9, 1.12);
    if (kind === 'box' || kind === 'wood') { this.o('triangle', (kind === 'wood' ? 330 : 210) * f, a * 0.7, 0.11, 90); this.n('bandpass', 1300 * f, 1.4, a * 0.6, 0.07); }
    else if (kind === 'metal') { this.n('bandpass', 900 * f, 1, a * 0.9, 0.16); for (const [r, m] of [[1, 0.3], [2.76, 0.18], [5.4, 0.08]]) this.o('sine', 260 * r * f, a * m, 0.35 / r + 0.1); }
    else if (kind === 'pin') { this.o('triangle', 760 * f, a * 0.8, 0.12, 420); this.n('bandpass', 2400, 2, a * 0.5, 0.05); }
    else if (kind === 'ball') { this.o('sine', 150 * f, a * 1.1, 0.24, 60); this.n('lowpass', 900, 1, a * 0.5, 0.05); }
    else if (kind === 'stone') { this.o('sine', 95 * f, a, 0.3, 45); this.n('lowpass', 500, 1, a * 0.6, 0.15); }
    else if (kind === 'duck') { this.o('square', 620 * f, 0.16, 0.13, 900); this.o('square', 860 * f, 0.16, 0.16, 560, 0.13); }
    else if (kind === 'pop') this.o('sine', 420 * f, a * 0.4, 0.07, 800);
    else if (kind === 'leaf') this.n('highpass', 2600, 0.6, a * 0.5, 0.3, 1200);
    else { this.n('lowpass', 600 * f, 0.8, a * 0.8, 0.12); this.o('sine', 130 * f, a * 0.5, 0.1, 70); }
  }
  crash(k) { if (!this.ok('crash', 90)) return; const a = clamp(0.25 + k * 0.05, 0.3, 1); this.n('lowpass', 1800, 0.7, a, 0.35, 250); this.o('sine', 110, a * 0.9, 0.3, 38); this.n('bandpass', 3200, 1.5, a * 0.35, 0.18); for (const r of [1, 2.4, 4.1]) this.o('triangle', rnd(180, 260) * r, a * 0.14, 0.4 / r + 0.08); }
  boom() { if (!this.ok('boom', 70)) return; this.n('lowpass', 2400, 0.6, 1, 0.95, 90); this.o('sine', 90, 1, 0.8, 26); this.n('bandpass', 500, 0.8, 0.5, 1.4, 120); }
  glass() { if (!this.ok('glass', 60)) return; this.n('highpass', 3500, 0.8, 0.5, 0.35); for (let i = 0; i < 9; i++) this.o('sine', rnd(2200, 6200), 0.07, rnd(0.08, 0.35), null, rnd(0, 0.35)); }
  star() { if (!this.ok('star', 80)) return;[76, 81, 85, 88].forEach((m, i) => this.o('triangle', mtof(m), 0.2, 0.35, null, i * 0.06)); }
  win(big) { if (!this.ok('win', 300)) return; (big ? [60, 64, 67, 72, 67, 72, 76, 79] : [67, 72, 76, 79]).forEach((m, i) => { this.o('square', mtof(m), 0.09, 0.28, null, i * 0.1); this.o('triangle', mtof(m - 12), 0.16, 0.3, null, i * 0.1); }); if (big) for (let i = 0; i < 10; i++) this.n('bandpass', rnd(900, 2200), 0.5, 0.16, 0.8, null, 0.2 + i * 0.09); }
  sad() { if (!this.ok('sad', 300)) return;[67, 65, 63, 58].forEach((m, i) => this.o('triangle', mtof(m), 0.2, 0.3, mtof(m - 1), i * 0.17)); }
  beep(hi) { if (!this.ok('beep', 60)) return; this.o('square', hi ? 1320 : 660, 0.17, hi ? 0.7 : 0.18); }
  pad() { if (!this.ok('pad', 200)) return; this.o('sawtooth', 180, 0.2, 0.45, 1100); this.n('bandpass', 700, 1, 0.5, 0.5, 3500); }
  bounce() { if (!this.ok('bounce', 150)) return; this.o('sine', 150, 0.6, 0.5, 620); this.o('triangle', 220, 0.2, 0.4, 900, 0.03); }
  fuse() { this.n('highpass', 3500, 0.8, 0.22, 1.9); for (let i = 0; i < 8; i++) this.o('square', 440 + i * 60, 0.05, 0.05, null, i * 0.22); }
  fire() { this.last.boom = 0; this.boom(); this.o('sawtooth', 700, 0.12, 1.3, 180, 0.15); }
  splash() { if (!this.ok('splash', 400)) return; this.n('lowpass', 1400, 0.7, 0.9, 1.1, 260); this.n('highpass', 2400, 0.6, 0.35, 0.9, null, 0.08); }
  fix() { if (!this.ok('fix', 400)) return; for (let i = 0; i < 5; i++) this.n('bandpass', 2300, 6, 0.4, 0.07, null, i * 0.07);[72, 76, 79, 84].forEach((m, i) => this.o('triangle', mtof(m), 0.18, 0.3, null, 0.35 + i * 0.07)); }
  shift() { if (this.ok('shift', 120)) this.n('bandpass', 420, 1.2, 0.16, 0.06); }
  horn(on) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime;
    if (on && !this.hn && this.on) { const g = c.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(0.13, t, 0.01); g.connect(this.out); this.hn = { g, o: [415, 523, 622].map((f) => { const o = c.createOscillator(); o.type = 'square'; o.frequency.value = f; o.connect(g); o.start(); return o; }) }; }
    else if (!on && this.hn) { const { g, o } = this.hn; this.hn = null; g.gain.setTargetAtTime(0, t, 0.02); o.forEach((x) => x.stop(t + 0.15)); }
  }
  // a four-bar loop at 126: bass, beat and a bright arpeggio that opens up as the car gets going
  _sched() {
    if (this.ctx.state !== 'running') { this.next = this.ctx.currentTime + 0.1; return; } const sp = 60 / 126 / 4; if (this.next < this.ctx.currentTime - 0.3) this.next = this.ctx.currentTime + 0.05;
    while (this.next < this.ctx.currentTime + 0.35) { this._note(this.step++, this.next - this.ctx.currentTime, sp); this.next += sp; }
  }
  _note(s, at, sp) {
    const D = this.tune, b = Math.floor(s / 16) % 8, i = s % 16, root = [45, 45, 41, 43, 45, 48, 41, 43][b], ch = [0, 7, 12, b === 2 || b === 3 || b > 4 ? 16 : 15], sec = Math.floor(s / 128) % 4, hot = clamp(this.heat || 0, 0, 1), c = this.ctx, t = c.currentTime + at;
    const hit = (f, amp, dur, type = 'highpass') => { const n = c.createBufferSource(), q = c.createBiquadFilter(), g = c.createGain(); n.buffer = this.a.noiseBuf; q.type = type; q.frequency.value = f; g.gain.setValueAtTime(amp, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur); n.connect(q).connect(g).connect(D); n.start(t, Math.random()); n.stop(t + dur + 0.02); };
    if (i % 4 === 0) this.o('sine', 150, 0.75, 0.2, 42, at, D); if (i % 8 === 4) hit(1500, 0.3, 0.17, 'bandpass'); if (i % 4 === 2) hit(7500, 0.13, 0.06); else if (hot > 0.4) hit(9000, 0.05, 0.03);
    if ([0, 3, 6, 8, 11, 14].includes(i)) { const o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(); o.type = 'sawtooth'; o.frequency.value = mtof(root - 12 + (i === 14 ? 12 : 0)); f.type = 'lowpass'; f.Q.value = 6; f.frequency.setValueAtTime(300 + hot * 900, t); f.frequency.exponentialRampToValueAtTime(120, t + sp * 1.8); g.gain.setValueAtTime(0.34, t); g.gain.exponentialRampToValueAtTime(0.001, t + sp * 2.2); o.connect(f).connect(g).connect(D); o.start(t); o.stop(t + sp * 2.4); }
    if (sec !== 0 && (i % 2 === 0 || hot > 0.6)) this.o('square', mtof(root + 24 + ch[(i * 3 + b) % 4]), 0.035 + hot * 0.03, sp * 1.6, null, at, D);
    if (sec === 3 && i % 8 === 0) this.o('triangle', mtof(root + 36 + [12, 7, 10, 3][(b + i / 8) % 4]), 0.1, sp * 7, null, at, D);
  }
}
