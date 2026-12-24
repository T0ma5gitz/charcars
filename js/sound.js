import { keepNodes } from './audio.js';
// Background music, scene ambience and workshop sound effects, all synthesised live with
// Web Audio on the context and buses that EngineAudio owns. Nothing is downloaded.

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// ------------------------------------------------------------------ music
// A slow, warm loop: electric-piano chords, a soft pad and bass. The workshop version adds a
// brushed lo-fi beat; the Fuji version drops the beat for sparse pentatonic plucks.
const CHORDS = [
  [53, 57, 60, 64],   // Fmaj7
  [52, 55, 59, 62],   // Em7
  [50, 53, 57, 60],   // Dm7
  [48, 52, 55, 59],   // Cmaj7
  [46, 50, 53, 57],   // Bbmaj7
  [45, 48, 52, 55],   // Am7
  [50, 53, 57, 60],   // Dm7
  [43, 47, 50, 53],   // G7
];
const PENTA = [72, 74, 76, 79, 81, 84, 86];   // C major pentatonic, upper octave

class Music {
  constructor(a) {
    this.a = a; this.ctx = a.ctx;
    this.out = this.ctx.createGain(); this.out.gain.value = 0;
    this.lp = this.ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 2600;
    this.out.connect(this.lp).connect(a.bus.music);
    const send = this.ctx.createGain(); send.gain.value = 0.55; this.lp.connect(send).connect(a.verb);
    // the beat and the plucks have faders of their own, so a change of scene slides from one to the other
    this.beat = this.ctx.createGain(); this.beat.connect(this.out);
    this.koto = this.ctx.createGain(); this.koto.gain.value = 0; this.koto.connect(this.out);
    this.style = 'workshop'; this.until = 0;
    this.bpm = 70;
    this.step = 0; this.next = 0; this.timer = 0;
  }
  setStyle(id, dur) {
    const was = this.style === 'fuji', is = id === 'fuji'; this.style = id;
    if (was === is) return;
    const t = this.ctx.currentTime; fadeTo(this.beat.gain, is ? 0 : 1, t, dur); fadeTo(this.koto.gain, is ? 1 : 0, t, dur);
    this.until = t + dur;      // both play until the slide is over
  }
  start() {
    if (this.timer) return;
    const t = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setValueAtTime(this.out.gain.value, t);
    this.out.gain.linearRampToValueAtTime(0.26, t + 4);   // slow fade in
    this.next = t + 0.15;
    this.timer = setInterval(() => this._schedule(), 90);
  }
  stop() {
    clearInterval(this.timer); this.timer = 0;
    const t = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setTargetAtTime(0, t, 0.4);
  }
  _schedule() {
    const spb = 60 / this.bpm / 2;   // eighth notes
    while (this.next < this.ctx.currentTime + 0.4) { this._play(this.step, this.next, spb); this.step++; this.next += spb; }
  }
  _play(step, t, spb) {
    const bar = Math.floor(step / 8) % CHORDS.length, beat = step % 8;
    const ch = CHORDS[bar];
    const fuji = this.style === 'fuji';
    if (beat === 0) {
      ch.forEach((m, i) => this._keys(mtof(m + 12), t + i * 0.025, spb * 7.5, 0.05));
      this._pad(ch, t, spb * 8);
      this._bass(mtof(ch[0] - 12), t, spb * 3.5);
    }
    if (beat === 5 && !fuji) this._keys(mtof(ch[2] + 12), t, spb * 2, 0.03);
    if (beat === 4) this._bass(mtof(ch[(bar % 2) ? 2 : 0] - 12), t, spb * 3);
    const both = t < this.until;
    if (!fuji || both) {
      if (beat === 0 || beat === 5) this._kick(t);
      if (beat === 4) this._snare(t);
      if (beat % 2 === 1 || Math.random() < 0.25) this._hat(t, beat % 2 ? 0.022 : 0.012);
    }
    if ((fuji || both) && Math.random() < (beat % 2 ? 0.18 : 0.32)) {
      this._pluck(mtof(pick(PENTA)), t + rand(0, 0.04));
    }
  }
  _env(g, t, a, peak, dur) {
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setTargetAtTime(0, t + a, dur / 3);
  }
  _keys(f, t, dur, amp) {
    // electric piano: sine with a little FM bell, plus slow tremolo
    const c = this.ctx, o = c.createOscillator(), m = c.createOscillator(), mg = c.createGain(), g = c.createGain();
    o.frequency.value = f; m.frequency.value = f * 2; mg.gain.setValueAtTime(f * 0.9, t); mg.gain.setTargetAtTime(f * 0.05, t, 0.15);
    m.connect(mg).connect(o.frequency);
    this._env(g, t, 0.01, amp, dur);
    o.connect(g).connect(this.out);
    o.start(t); m.start(t); o.stop(t + dur + 1); m.stop(t + dur + 1);
  }
  _pad(ch, t, dur) {
    const c = this.ctx, g = c.createGain(), f = c.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 900;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.018, t + dur * 0.4); g.gain.linearRampToValueAtTime(0, t + dur * 1.05);
    f.connect(g).connect(this.out);
    for (const m of ch) for (const d of [-6, 6]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = d;
      o.connect(f); o.start(t); o.stop(t + dur * 1.1);
    }
  }
  _bass(f, t, dur) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle'; o.frequency.value = f;
    this._env(g, t, 0.02, 0.12, dur);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + dur + 0.6);
  }
  _kick(t) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    g.gain.setValueAtTime(0.16, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(g).connect(this.beat); o.start(t); o.stop(t + 0.32);
  }
  _noise(t, dur, type, freq, amp, q = 0.7) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.a.noiseBuf; f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(amp, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(f).connect(g).connect(this.beat); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.02);
  }
  _snare(t) { this._noise(t, 0.22, 'bandpass', 1800, 0.05, 0.6); }
  _hat(t, amp) { this._noise(t, 0.05, 'highpass', 7000, amp); }
  _pluck(f, t) {
    // koto-ish pluck: bright attack, quick decay
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), fl = c.createBiquadFilter();
    o.type = 'triangle'; o.frequency.value = f;
    fl.type = 'lowpass'; fl.frequency.setValueAtTime(f * 6, t); fl.frequency.exponentialRampToValueAtTime(f * 1.2, t + 0.5);
    g.gain.setValueAtTime(0.045, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1.6);
    o.connect(fl).connect(g).connect(this.koto); o.start(t); o.stop(t + 1.7);
  }
}

// ------------------------------------------------------------------ ambience
// Every scene's sound plays in a room of its own: one fader for all of it, long one-shots (cicadas, a car
// going by) and reverb included. Changing scene fades one room out as the next fades in.
const fadeTo = (param, v, t, dur) => { const now = param.value; param.cancelScheduledValues(t); param.setValueAtTime(now, t); param.linearRampToValueAtTime(v, t + dur); };
class Ambience {
  constructor(a) {
    this.a = a; this.ctx = a.ctx;
    this.scene = null; this.room = null; this.beds = []; this.timers = [];
  }
  get out() { return this.room.out; }
  get send() { return this.room.send; }
  set(scene, dur = 1.4) {
    if (scene === this.scene) return;
    this.stop(dur);
    this.scene = scene;
    const t = this.ctx.currentTime;
    keepNodes(() => { this.room = { out: this.ctx.createGain(), send: this.ctx.createGain() }; });
    const { out, send } = this.room;
    out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(1, t + dur); out.connect(this.a.bus.amb);
    send.gain.setValueAtTime(0, t); send.gain.linearRampToValueAtTime(0.6, t + dur); send.connect(this.a.verb);
    if (scene === 'fuji') this._fuji(); else if (scene === 'whilton') this._whilton(); else if (scene === 'home') this._home(); else this._workshop();
  }
  stop(dur = 0.8) {
    this.timers.forEach((x) => clearTimeout(x.id)); this.timers = [];
    this.scene = null;
    const room = this.room, beds = this.beds; this.room = null; this.beds = [];
    if (!room) return;
    const t = this.ctx.currentTime;
    fadeTo(room.out.gain, 0, t, dur); fadeTo(room.send.gain, 0, t, dur * 0.8);   // (the reverb rings on a little)
    setTimeout(() => {
      for (const b of beds) b.nodes.forEach((n) => { try { n.stop(); } catch { /* done */ } });
      room.out.disconnect(); room.send.disconnect();
    }, dur * 1000 + 200);
  }
  _loop(fn, min, max) {
    // one timer per loop, re-armed each time (the list no longer grows while a scene is on)
    const slot = { id: 0 };
    const go = () => { fn(); slot.id = setTimeout(go, rand(min, max) * 1000); };
    slot.id = setTimeout(go, rand(min * 0.3, max * 0.5) * 1000);
    this.timers.push(slot);
  }
  _bed(type, freq, q, level, lfoRate = 0, lfoDepth = 0) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.a.noiseBuf; s.loop = true; s.playbackRate.value = rand(0.7, 1);
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.value = 0; g.gain.setTargetAtTime(level, c.currentTime, 0.15);   // (the room does the slow fade)
    s.connect(f).connect(g).connect(this.out);
    const nodes = [s];
    if (lfoRate) {
      const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = lfoRate; lg.gain.value = lfoDepth;
      l.connect(lg).connect(f.frequency); l.start(); nodes.push(l);
      const l2 = c.createOscillator(), lg2 = c.createGain(); l2.frequency.value = lfoRate * 0.61; lg2.gain.value = level * 0.6;
      l2.connect(lg2).connect(g.gain); l2.start(); nodes.push(l2);
    }
    s.start(0, Math.random());
    this.beds.push({ g, nodes });
  }
  // a short sound panned somewhere in the room, partly through the reverb
  _voice(build, pan, level, wet = 0.6) {
    const c = this.ctx, p = c.createStereoPanner ? c.createStereoPanner() : c.createGain(), g = c.createGain();
    if (p.pan) p.pan.value = pan;
    g.gain.value = level;
    p.connect(g); g.connect(this.out);
    const w = c.createGain(); w.gain.value = wet; g.connect(w).connect(this.send);
    build(p, c.currentTime + 0.02);
  }

  // ---- workshop: room tone, strip-light hum, and someone busy at the far end
  _workshop() {
    this._bed('lowpass', 320, 0.5, 0.05);
    this._bed('bandpass', 900, 0.4, 0.012, 0.05, 200);
    const c = this.ctx;
    const hum = c.createOscillator(), hg = c.createGain(), hf = c.createBiquadFilter();
    hum.type = 'sawtooth'; hum.frequency.value = 100; hf.type = 'lowpass'; hf.frequency.value = 400;
    hg.gain.value = 0; hg.gain.setTargetAtTime(0.004, c.currentTime, 0.15);
    hum.connect(hf).connect(hg).connect(this.out); hum.start();
    this.beds.push({ g: hg, nodes: [hum] });
    this._loop(() => {
      const r = Math.random(), pan = rand(-0.9, 0.9);
      if (r < 0.3) this._voice((d, t) => clank(this, d, t, rand(300, 700)), pan, rand(0.05, 0.1));
      else if (r < 0.52) this._voice((d, t) => ratchet(this, d, t, Math.floor(rand(6, 14))), pan, rand(0.05, 0.09));
      else if (r < 0.66) this._voice((d, t) => impactGun(this, d, t, rand(0.4, 0.9)), pan, rand(0.03, 0.05), 0.9);
      else if (r < 0.78) this._voice((d, t) => { clank(this, d, t, rand(500, 900)); clank(this, d, t + 0.18, rand(500, 900), 0.5); clank(this, d, t + 0.31, rand(500, 900), 0.25); }, pan, 0.06);
      else if (r < 0.9) this._voice((d, t) => compressor(this, d, t), pan, 0.05, 0.4);
      else this._voice((d, t) => drill(this, d, t, rand(0.5, 1.1)), pan, 0.03, 0.8);
    }, 2.5, 7);
  }

  // ---- Whilton Mill: a breeze across the fields, birdsong, rooks, and karts lapping somewhere out
  // on the big circuit
  _whilton() {
    this._bed('bandpass', 420, 0.5, 0.05, 0.07, 220);
    this._bed('highpass', 2800, 0.3, 0.005, 0.09, 700);
    this._loop(() => this._voice((d, t) => birdSong(this, d, t), rand(-0.9, 0.9), rand(0.035, 0.07), 0.5), 2, 6);
    this._loop(() => this._voice((d, t) => crow(this, d, t), rand(-1, 1), 0.025, 0.9), 10, 24);
    this._loop(() => this._voice((d, t) => kartPass(this, d, t, rand(5, 8)), 0, rand(0.02, 0.04), 0.7), 7, 16);
  }

  // ---- Home: a breeze through the trees, traffic far off down the valley, garden birds, wood pigeons
  _home() {
    this._bed('bandpass', 380, 0.5, 0.045, 0.06, 200);
    this._bed('lowpass', 160, 0.7, 0.03, 0.03, 40);
    this._bed('highpass', 3000, 0.3, 0.004, 0.08, 800);
    this._loop(() => this._voice((d, t) => birdSong(this, d, t), rand(-0.9, 0.9), rand(0.03, 0.06), 0.5), 2.5, 7);
    this._loop(() => this._voice((d, t) => woodPigeon(this, d, t), rand(-0.8, 0.8), rand(0.03, 0.05), 0.6), 9, 20);
    this._loop(() => this._voice((d, t) => crow(this, d, t), rand(-1, 1), 0.018, 0.9), 18, 40);
  }

  // ---- Fuji: mountain wind, birdsong, insects and the odd crow
  _fuji() {
    this._bed('bandpass', 500, 0.6, 0.05, 0.08, 260);
    this._bed('highpass', 2500, 0.3, 0.006, 0.11, 900);
    // cicadas: a buzzing band that swells and fades
    this._loop(() => this._voice((d, t) => cicada(this, d, t), rand(-0.8, 0.8), rand(0.012, 0.022), 0.3), 9, 20);
    this._loop(() => this._voice((d, t) => birdSong(this, d, t), rand(-0.9, 0.9), rand(0.04, 0.08), 0.5), 1.8, 5);
    this._loop(() => this._voice((d, t) => crow(this, d, t), rand(-1, 1), 0.03, 0.9), 14, 30);
    this._loop(() => this._voice((d, t) => higurashi(this, d, t), rand(-0.7, 0.7), 0.012, 0.6), 25, 50);
  }
}

// ------------------------------------------------------------------ sound builders
// each takes (owner with .a/.ctx, destination node, start time, ...)
function noiseHit(o, dest, t, { type = 'bandpass', freq = 1000, q = 1, amp = 0.5, dur = 0.1, attack = 0.002, sweepTo } = {}) {
  const c = o.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = o.a.noiseBuf; f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp, t + attack); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  s.connect(f).connect(g).connect(dest); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
}
function tone(o, dest, t, { type = 'sine', freq = 440, to, amp = 0.3, dur = 0.2, attack = 0.003 } = {}) {
  const c = o.ctx, os = c.createOscillator(), g = c.createGain();
  os.type = type; os.frequency.setValueAtTime(freq, t); if (to) os.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp, t + attack); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  os.connect(g).connect(dest); os.start(t); os.stop(t + dur + 0.05);
}
// struck metal: inharmonic partials
function clank(o, dest, t, f0, amp = 1) {
  [[1, 0.5, 0.5], [2.76, 0.32, 0.3], [5.4, 0.2, 0.18], [8.93, 0.12, 0.1]].forEach(([r, a, d]) => tone(o, dest, t, { freq: f0 * r * rand(0.98, 1.02), amp: a * amp, dur: d * rand(0.7, 1.4) }));
  noiseHit(o, dest, t, { type: 'highpass', freq: 3000, amp: 0.25 * amp, dur: 0.03 });
}
function ratchet(o, dest, t, n, rate = 16) {
  for (let i = 0; i < n; i++) {
    const tt = t + i / rate * rand(0.92, 1.08);
    noiseHit(o, dest, tt, { type: 'bandpass', freq: 3200, q: 3, amp: 0.6, dur: 0.025 });
    tone(o, dest, tt, { freq: 2400, amp: 0.08, dur: 0.02 });
  }
}
function impactGun(o, dest, t, dur, amp = 1) {
  // pneumatic rattle: ~22 hits a second with a motor whine riding on top
  const hits = Math.floor(dur * 22);
  for (let i = 0; i < hits; i++) {
    const tt = t + i / 22;
    noiseHit(o, dest, tt, { type: 'bandpass', freq: rand(1600, 2200), q: 2, amp: 0.7 * amp, dur: 0.03 });
    tone(o, dest, tt, { type: 'square', freq: 180, amp: 0.05 * amp, dur: 0.025 });
  }
  const c = o.ctx, w = c.createOscillator(), wg = c.createGain(), wf = c.createBiquadFilter();
  w.type = 'sawtooth'; w.frequency.setValueAtTime(320, t); w.frequency.linearRampToValueAtTime(520, t + dur);
  wf.type = 'bandpass'; wf.frequency.value = 900; wf.Q.value = 1.5;
  wg.gain.setValueAtTime(0, t); wg.gain.linearRampToValueAtTime(0.1 * amp, t + 0.04); wg.gain.setValueAtTime(0.1 * amp, t + dur - 0.05); wg.gain.linearRampToValueAtTime(0, t + dur);
  w.connect(wf).connect(wg).connect(dest); w.start(t); w.stop(t + dur + 0.05);
  noiseHit(o, dest, t, { type: 'highpass', freq: 4000, amp: 0.25 * amp, dur: dur + 0.15, attack: 0.02 });   // air
}
function drill(o, dest, t, dur) {
  const c = o.ctx, w = c.createOscillator(), g = c.createGain(), am = c.createOscillator(), amg = c.createGain();
  w.type = 'sawtooth'; w.frequency.setValueAtTime(140, t); w.frequency.linearRampToValueAtTime(260, t + 0.15);
  am.frequency.value = 38; amg.gain.value = 0.04; am.connect(amg).connect(g.gain);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.08, t + 0.05); g.gain.setValueAtTime(0.08, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + 0.12);
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1100; f.Q.value = 1;
  w.connect(f).connect(g).connect(dest); w.start(t); am.start(t); w.stop(t + dur + 0.2); am.stop(t + dur + 0.2);
}
function compressor(o, dest, t) {
  const c = o.ctx, w = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
  w.type = 'sawtooth'; w.frequency.setValueAtTime(30, t); w.frequency.linearRampToValueAtTime(48, t + 0.8);
  f.type = 'lowpass'; f.frequency.value = 260;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.35, t + 0.6); g.gain.setValueAtTime(0.35, t + 2.4); g.gain.linearRampToValueAtTime(0, t + 3.2);
  w.connect(f).connect(g).connect(dest); w.start(t); w.stop(t + 3.3);
}
// a kart in the distance: a buzzy single-cylinder that swells, dopplers past and fades, its revs
// dipping for each bend
function kartPass(o, dest, t, dur) {
  const c = o.ctx, os = c.createOscillator(), os2 = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
  const p = c.createStereoPanner ? c.createStereoPanner() : null;
  os.type = 'sawtooth'; os2.type = 'square';
  const base = rand(95, 125);
  os.frequency.setValueAtTime(base * 0.9, t);
  for (let k = 1; k <= 6; k++) os.frequency.linearRampToValueAtTime(base * (k % 2 ? 1.15 : 0.82) * (k < 3 ? 1.06 : 0.94), t + dur * k / 6);
  os2.frequency.value = base * 0.5; os2.detune.value = 8;
  const g2 = c.createGain(); g2.gain.value = 0.35; os2.connect(g2).connect(f);
  f.type = 'lowpass'; f.frequency.value = 900; f.Q.value = 2;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + dur * 0.45); g.gain.linearRampToValueAtTime(0, t + dur);
  os.connect(f).connect(g);
  if (p) { const side = Math.random() < 0.5 ? -1 : 1; p.pan.setValueAtTime(-0.8 * side, t); p.pan.linearRampToValueAtTime(0.8 * side, t + dur); g.connect(p).connect(dest); } else g.connect(dest);
  os.start(t); os2.start(t); os.stop(t + dur + 0.1); os2.stop(t + dur + 0.1);
}
// a tuned car going by flat out: revs climbing through two gears, tyres singing in the bends, the note dropping as it passes
function carBy(o, dest, t, close, v) {
  const c = o.ctx, end = close + 6.5, N = 64, os = c.createOscillator(), os2 = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner ? c.createStereoPanner() : null;
  const F = new Float32Array(N), F2 = new Float32Array(N), G = new Float32Array(N), T = new Float32Array(N), P = new Float32Array(N), S = new Float32Array(N), base = rand(150, 185), gear = rand(1.9, 2.5), ph = rand(0, 1), side = Math.random() < 0.5 ? -1 : 1;
  for (let i = 0; i < N; i++) {
    const s = i / (N - 1) * end, d = (s - close) * v, q = ((s / gear + ph) % 1), rev = 0.78 + 0.42 * q - (q > 0.93 ? (q - 0.93) * 4 : 0);
    F[i] = base * rev * (1 - 0.075 * d / Math.hypot(d, 9)); F2[i] = F[i] * 0.5;
    const near = 1 / (1 + (d / 13) ** 2) ** 0.62, edge = Math.min(1, s / 1.2, (end - s) / 1.5); G[i] = near * edge * (q > 0.93 ? 0.45 : 1);
    T[i] = 500 + 2600 * near; P[i] = Math.max(-0.9, Math.min(0.9, side * d / 22)); S[i] = Math.max(0, edge) * near ** 0.7 * Math.max(0, Math.min(1, (Math.abs(d + 8) - 22) / 22)) * 0.5;
  }
  os.type = 'sawtooth'; os2.type = 'square'; os.frequency.setValueCurveAtTime(F, t, end); os2.frequency.setValueCurveAtTime(F2, t, end);
  f.type = 'lowpass'; f.Q.value = 1.6; f.frequency.setValueCurveAtTime(T, t, end); g.gain.setValueCurveAtTime(G, t, end);
  const g2 = c.createGain(); g2.gain.value = 0.55; os.connect(f); os2.connect(g2).connect(f); f.connect(g);
  const n = c.createBufferSource(), nf = c.createBiquadFilter(), ng = c.createGain(); n.buffer = o.a.noiseBuf; n.loop = true; nf.type = 'bandpass'; nf.frequency.value = rand(950, 1250); nf.Q.value = 14; ng.gain.setValueCurveAtTime(S, t, end); n.connect(nf).connect(ng);
  if (p) { p.pan.setValueCurveAtTime(P, t, end); g.connect(p); ng.connect(p); p.connect(dest); } else { g.connect(dest); ng.connect(dest); }
  for (const x of [os, os2, n]) { x.start(t); x.stop(t + end + 0.05); }
}
function birdSong(o, dest, t) {
  const kind = Math.floor(Math.random() * 4);
  if (kind === 0) { // warbler: fast descending twitters
    const n = Math.floor(rand(5, 10)), f = rand(3200, 4200);
    for (let i = 0; i < n; i++) tone(o, dest, t + i * 0.075, { freq: f * (1 - i * 0.025), to: f * (1 - i * 0.025) * 0.82, amp: 0.4, dur: 0.06 });
  } else if (kind === 1) { // uguisu-like long whistle then a flourish
    tone(o, dest, t, { freq: 1600, to: 1700, amp: 0.35, dur: 0.6, attack: 0.15 });
    tone(o, dest, t + 0.75, { freq: 2600, to: 3600, amp: 0.4, dur: 0.12 });
    tone(o, dest, t + 0.9, { freq: 3400, to: 2200, amp: 0.4, dur: 0.22 });
  } else if (kind === 2) { // two-note call, repeated
    const f = rand(2400, 3000), reps = Math.floor(rand(2, 4));
    for (let i = 0; i < reps; i++) { tone(o, dest, t + i * 0.45, { freq: f, amp: 0.35, dur: 0.12 }); tone(o, dest, t + i * 0.45 + 0.16, { freq: f * 0.8, amp: 0.3, dur: 0.16 }); }
  } else { // chirps
    const n = Math.floor(rand(2, 5));
    for (let i = 0; i < n; i++) tone(o, dest, t + i * rand(0.1, 0.2), { freq: rand(4200, 5200), to: rand(2600, 3400), amp: 0.3, dur: 0.05 });
  }
}
function cicada(o, dest, t) {
  const c = o.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), am = c.createOscillator(), amg = c.createGain();
  const dur = rand(4, 8);
  s.buffer = o.a.noiseBuf; s.loop = true; f.type = 'bandpass'; f.frequency.value = rand(4200, 5600); f.Q.value = 6;
  am.frequency.value = rand(45, 70); amg.gain.value = 0.5; am.connect(amg).connect(g.gain);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.6, t + dur * 0.35); g.gain.linearRampToValueAtTime(0, t + dur);
  s.connect(f).connect(g).connect(dest); s.start(t); am.start(t); s.stop(t + dur + 0.1); am.stop(t + dur + 0.1);
}
function higurashi(o, dest, t) {
  // evening cicada: falling "kana-kana-kana"
  const c = o.ctx, w = c.createOscillator(), g = c.createGain(), am = c.createOscillator(), amg = c.createGain();
  const dur = rand(2.5, 4);
  w.frequency.setValueAtTime(4600, t); w.frequency.linearRampToValueAtTime(3900, t + dur);
  am.frequency.setValueAtTime(14, t); am.frequency.linearRampToValueAtTime(9, t + dur); amg.gain.value = 0.5; am.connect(amg).connect(g.gain);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5, t + 0.3); g.gain.linearRampToValueAtTime(0, t + dur);
  w.connect(g).connect(dest); w.start(t); am.start(t); w.stop(t + dur + 0.1); am.stop(t + dur + 0.1);
}
// wood pigeon: a soft, hollow "coo-COO-coo, coo-coo"
function woodPigeon(o, dest, t) {
  const phrase = [[0, 0.32, 0.55], [0.4, 0.5, 1], [0.98, 0.3, 0.7], [1.42, 0.26, 0.6], [1.78, 0.26, 0.5]];
  const reps = Math.floor(rand(1, 3)), f0 = rand(330, 370);
  for (let r = 0; r < reps; r++) for (const [dt, dur, amp] of phrase) {
    const tt = t + r * 2.6 + dt, c = o.ctx, w = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    w.type = 'triangle'; w.frequency.setValueAtTime(f0 * 0.92, tt); w.frequency.linearRampToValueAtTime(f0, tt + dur * 0.4); w.frequency.linearRampToValueAtTime(f0 * 0.9, tt + dur);
    f.type = 'lowpass'; f.frequency.value = 900; f.Q.value = 0.7;
    g.gain.setValueAtTime(0, tt); g.gain.linearRampToValueAtTime(amp * 0.5, tt + dur * 0.35); g.gain.linearRampToValueAtTime(0, tt + dur);
    w.connect(f).connect(g).connect(dest); w.start(tt); w.stop(tt + dur + 0.05);
  }
}
function crow(o, dest, t) {
  const n = Math.floor(rand(2, 4));
  for (let i = 0; i < n; i++) {
    const tt = t + i * 0.42, c = o.ctx, w = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    w.type = 'sawtooth'; w.frequency.setValueAtTime(620, tt); w.frequency.linearRampToValueAtTime(480, tt + 0.28);
    f.type = 'bandpass'; f.frequency.value = 1300; f.Q.value = 2;
    g.gain.setValueAtTime(0, tt); g.gain.linearRampToValueAtTime(0.4, tt + 0.03); g.gain.exponentialRampToValueAtTime(0.001, tt + 0.3);
    w.connect(f).connect(g).connect(dest); w.start(tt); w.stop(tt + 0.32);
  }
}

// ------------------------------------------------------------------ the public sound system
export class Sound {
  constructor(engine) {
    this.a = engine;
    this.musicOn = localStorage.getItem('charcars.music') !== '0';
    this.ambOn = localStorage.getItem('charcars.amb') !== '0';
    this.scene = 'workshop';
    this._last = {};
  }
  get ctx() { return this.a.ctx; }
  // called once audio is unlocked by the first touch
  ready() {
    if (this.music) return;
    keepNodes(() => {
      this.music = new Music(this.a);
      this.amb = new Ambience(this.a);
      this.fxOut = this.ctx.createGain(); this.fxOut.connect(this.a.bus.sfx);
      const w = this.ctx.createGain(); w.gain.value = 0.25; this.fxOut.connect(w).connect(this.a.verb);
    });
    // during the launch sequence the music and ambience wait (releaseBg starts them)
    if (this.holdBg) return;
    this.setScene(this.scene);
    if (this.musicOn) this.music.start();
  }
  // the launch sequence is over: bring the ambience and music in gently
  releaseBg() {
    if (!this.holdBg) return;
    this.holdBg = false;
    if (!this.music) return;   // audio never unlocked: ready() starts them on the first touch
    const amb = this.a.bus.amb.gain, t = this.ctx.currentTime;
    amb.cancelScheduledValues(t); amb.setValueAtTime(0, t); amb.linearRampToValueAtTime(this.a.mix.amb, t + 3);
    this.setScene(this.scene);
    if (this.musicOn) this.music.start();   // fades in over 4 s
  }
  // dur: seconds to slide from the last scene's sound to this one's (the picture's cross-fade)
  setScene(id, dur = 1.4) {
    this.scene = id;
    if (!this.music || this.holdBg) return;
    this.music.setStyle(id, dur);
    if (this.ambOn) this.amb.set(id, dur);
  }
  setMusic(on) {
    this.musicOn = on; localStorage.setItem('charcars.music', on ? '1' : '0');
    if (this.music && !this.holdBg) on ? this.music.start() : this.music.stop();
  }
  setAmbience(on) {
    this.ambOn = on; localStorage.setItem('charcars.amb', on ? '1' : '0');
    if (this.amb && !this.holdBg) on ? this.amb.set(this.scene) : this.amb.stop();
  }
  // a car runs past on the pass, nearest in `close` seconds
  carPass(close, n = 1, v = 20) {
    if (!this.amb || this.amb.scene !== 'fuji' || !this.ambOn || this.ctx.state !== 'running') return;
    for (let i = 0; i < n; i++) this.amb._voice((d, t) => carBy(this.amb, d, t, Math.max(0.5, close + i * 0.45), v), 0, i ? 0.05 : 0.075, 0.45);
  }
  // pause everything while the app is hidden
  suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); }
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); }

  // ---- mod effects
  _ok(key, gap) {
    if (!this.fxOut || this.ctx.state !== 'running') return false;
    const now = performance.now();
    if (now - (this._last[key] || 0) < gap) return false;
    this._last[key] = now; return true;
  }
  _t() { return this.ctx.currentTime + 0.01; }
  spray(live) {
    // spray gun: a quick trigger click, then a hiss of air and paint
    if (!this._ok('spray', live ? 380 : 120)) return;
    const t = this._t(), d = this.fxOut, dur = live ? 0.3 : rand(0.5, 0.65);
    if (!live) noiseHit(this, d, t, { type: 'highpass', freq: 2500, amp: 0.2, dur: 0.02 });
    noiseHit(this, d, t + 0.03, { type: 'bandpass', freq: rand(5200, 6400), q: 0.6, amp: 0.32, dur, attack: 0.05 });
    noiseHit(this, d, t + 0.03, { type: 'highpass', freq: 9000, amp: 0.12, dur: dur * 0.9, attack: 0.04 });
  }
  wheelGun() {
    if (!this._ok('wheel', 200)) return;
    const t = this._t(), d = this.fxOut;
    impactGun(this, d, t, 0.42, 0.9);
    impactGun(this, d, t + 0.62, 0.3, 0.8);
  }
  part(slot, level = 5) {
    if (!this._ok('part', 120)) return;
    const t = this._t(), d = this.fxOut, heavy = level / 10;
    if (slot === 'alloy') return this.wheelGun();
    if (slot === 'exhaust') {   // pipe clank and a tightened clamp
      clank(this, d, t, rand(520, 640), 0.3);
      ratchet(this, d, t + 0.22, 5, 18);
      return;
    }
    if (slot === 'grille') {    // clips snapping home
      for (let i = 0; i < 3; i++) noiseHit(this, d, t + i * 0.09, { type: 'bandpass', freq: 2600, q: 2, amp: 0.5, dur: 0.03 });
      tone(this, d, t + 0.28, { freq: 140, to: 80, amp: 0.25, dur: 0.12 });
      return;
    }
    if (slot === 'splitter' || slot === 'skirts' || slot === 'diffuser') {   // cordless driver, then the panel settles
      drill(this, d, t, 0.28);
      drill(this, d, t + 0.42, 0.22);
      tone(this, d, t + 0.75, { freq: 160, to: 90, amp: 0.3, dur: 0.14 });
      return;
    }
    // bumpers, bonnet, arches, spoiler: ratchet the bolts, then a solid panel clunk
    ratchet(this, d, t, 6 + Math.round(heavy * 4), 17);
    const tc = t + 0.5;
    tone(this, d, tc, { freq: slot === 'bonnet' ? 95 : 120, to: 55, amp: 0.45, dur: 0.22 });
    noiseHit(this, d, tc, { type: 'bandpass', freq: 700, q: 1, amp: 0.35, dur: 0.12 });
    if (slot === 'spoiler' || slot === 'bonnet') clank(this, d, tc + 0.02, 380, 0.25);
  }
  decal() {   // backing paper peeled off, then smoothed down with a squeegee
    if (!this._ok('decal', 200)) return;
    const t = this._t(), d = this.fxOut;
    noiseHit(this, d, t, { type: 'bandpass', freq: 4500, q: 1.2, amp: 0.25, dur: 0.28, attack: 0.08, sweepTo: 2200 });
    for (let i = 0; i < 3; i++) noiseHit(this, d, t + 0.36 + i * 0.14, { type: 'bandpass', freq: 1400, q: 1.5, amp: 0.18, dur: 0.12, attack: 0.04 });
  }
  plate() {   // two screws driven home
    if (!this._ok('plate', 200)) return;
    const t = this._t(), d = this.fxOut;
    ratchet(this, d, t, 4, 15); ratchet(this, d, t + 0.4, 4, 15);
  }
  key() { if (this._ok('key', 40)) noiseHit(this, this.fxOut, this._t(), { type: 'bandpass', freq: 3000, q: 3, amp: 0.12, dur: 0.02 }); }
  tint() {   // film being stretched on
    if (!this._ok('tint', 260)) return;
    noiseHit(this, this.fxOut, this._t(), { type: 'bandpass', freq: 2200, q: 2, amp: 0.1, dur: 0.22, attack: 0.06, sweepTo: 3200 });
  }
  trim() {   // leather and trim: a soft pat
    if (!this._ok('trim', 150)) return;
    const t = this._t();
    noiseHit(this, this.fxOut, t, { type: 'lowpass', freq: 500, amp: 0.35, dur: 0.1 });
    tone(this, this.fxOut, t, { freq: 180, to: 110, amp: 0.15, dur: 0.08 });
  }
  hinge(open, heavy) {
    if (!this._ok('hinge', 80)) return;
    const t = this._t(), d = this.fxOut;
    if (open) { noiseHit(this, d, t, { type: 'bandpass', freq: 2000, q: 2, amp: 0.3, dur: 0.04 }); tone(this, d, t + 0.02, { freq: 900, amp: 0.05, dur: 0.06 }); }
    else { tone(this, d, t + 0.25, { freq: heavy ? 85 : 110, to: 50, amp: 0.3, dur: 0.2 }); noiseHit(this, d, t + 0.25, { type: 'lowpass', freq: 900, amp: 0.22, dur: 0.12 }); }
  }
  click() { if (this._ok('click', 60)) noiseHit(this, this.fxOut, this._t(), { type: 'bandpass', freq: 2400, q: 2, amp: 0.18, dur: 0.025 }); }
  lights() {
    if (!this._ok('lights', 100)) return;
    const t = this._t();
    noiseHit(this, this.fxOut, t, { type: 'bandpass', freq: 1800, q: 3, amp: 0.3, dur: 0.03 });
    tone(this, this.fxOut, t + 0.03, { freq: 120, amp: 0.06, dur: 0.12 });
  }
  air(down = true) {   // air ride: a valve click and a hiss of air as the bags fill or dump
    if (!this._ok('air', 260)) return;
    const t = this._t(), d = this.fxOut;
    noiseHit(this, d, t, { type: 'bandpass', freq: 1900, q: 3, amp: 0.2, dur: 0.03 });
    noiseHit(this, d, t + 0.03, { type: 'bandpass', freq: down ? 3800 : 2600, q: 0.9, amp: 0.22, dur: 0.42, attack: 0.03, sweepTo: down ? 1800 : 4200 });
  }
  glow(on = true) {    // underglow: a relay click and the tubes striking
    if (!this._ok('glow', 120)) return;
    const t = this._t(), d = this.fxOut;
    noiseHit(this, d, t, { type: 'bandpass', freq: 2200, q: 3, amp: 0.25, dur: 0.025 });
    if (on) { tone(this, d, t + 0.02, { freq: 100, amp: 0.05, dur: 0.18 }); noiseHit(this, d, t + 0.02, { type: 'highpass', freq: 7000, amp: 0.05, dur: 0.15, attack: 0.02 }); }
  }
  roofMotor(dur = 2.2) {   // the convertible top's motor whirring, then the latch
    if (!this._ok('roof', 400)) return;
    const t = this._t(), d = this.fxOut;
    tone(this, d, t, { freq: 190, to: 230, amp: 0.05, dur });
    noiseHit(this, d, t, { type: 'bandpass', freq: 900, q: 2, amp: 0.06, dur, attack: 0.15 });
    noiseHit(this, d, t + dur, { type: 'bandpass', freq: 1600, q: 2, amp: 0.3, dur: 0.04 });
    tone(this, d, t + dur, { freq: 120, to: 70, amp: 0.2, dur: 0.12 });
  }
  whoosh() {
    if (!this._ok('whoosh', 300)) return;
    noiseHit(this, this.fxOut, this._t(), { type: 'bandpass', freq: 300, q: 0.8, amp: 0.25, dur: 0.9, attack: 0.35, sweepTo: 2400 });
  }
  // ---- car swap (main.js switchCar): the engines are the real engine (audio.js); these add the
  // tyres pulling away, the brakes, and a soft clunk as the next car settles on its springs
  driveOff() {   // the tyres scrabbing as it pulls away (the engine itself is the real engine)
    if (!this.fxOut || this.ctx.state !== 'running') return;
    noiseHit(this, this.fxOut, this._t() + 0.02, { type: 'bandpass', freq: 2600, q: 4, amp: 0.05, dur: 0.22, attack: 0.03 });
  }
  driveIn() {    // the brakes as it pulls up
    if (!this.fxOut || this.ctx.state !== 'running') return;
    noiseHit(this, this.fxOut, this._t() + 0.75, { type: 'bandpass', freq: 900, q: 1.2, amp: 0.06, dur: 0.4, attack: 0.08 });
  }
  settle() {
    if (!this.fxOut || this.ctx.state !== 'running') return;
    const t = this._t();
    tone(this, this.fxOut, t, { freq: 70, to: 48, amp: 0.22, dur: 0.3 });
    noiseHit(this, this.fxOut, t, { type: 'lowpass', freq: 500, amp: 0.15, dur: 0.08 });
  }
  // ---- launch sequence (js/splash.js): the draw-in, the rev, the thud ('dumm') and the whoosh.
  // Times are in seconds from now, so the sounds line up with what the splash shows.
  // plan: times from the tap; elapsed: how long ago the tap was
  launchDraw(plan, elapsed = 0) {
    if (!this.fxOut || this.ctx.state !== 'running') return;
    const c = this.ctx, t0 = this._t(), out = c.createGain();
    out.gain.value = 1.5; out.connect(this.fxOut);
    const at = (s) => t0 + Math.max(0, s - elapsed);
    const panned = (p) => { if (!c.createStereoPanner) return out; const n = c.createStereoPanner(); n.pan.value = p; n.connect(out); return n; };
    // the dial: a soft rising hum as the arc sweeps round
    tone(this, out, at(plan.arc[0]), { type: 'triangle', freq: 98, to: 196, amp: 0.04, dur: plan.arc[1] + 0.25, attack: plan.arc[1] * 0.7 });
    // the pen: an airy, bright trace that runs left to right across the lettering
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), pn = c.createStereoPanner ? c.createStereoPanner() : null;
    const [w0, w1] = plan.trace, ts = at(w0), te = at(w1);
    s.buffer = this.a.noiseBuf; f.type = 'bandpass'; f.Q.value = 7;
    f.frequency.setValueAtTime(1500, ts); f.frequency.exponentialRampToValueAtTime(6500, te);
    g.gain.setValueAtTime(0, ts); g.gain.linearRampToValueAtTime(0.07, ts + 0.12); g.gain.setValueAtTime(0.07, te - 0.2); g.gain.linearRampToValueAtTime(0, te);
    let n = s.connect(f).connect(g);
    if (pn) { pn.pan.setValueAtTime(-0.6, ts); pn.pan.linearRampToValueAtTime(0.6, te); n = n.connect(pn); }
    n.connect(out); s.start(ts, Math.random()); s.stop(te + 0.05);
    // each letter lands with a glassy pluck, climbing a pentatonic scale
    const notes = [69, 72, 74, 76, 79, 81, 84, 86];
    plan.letters.forEach((lt, i) => {
      const d = panned(-0.6 + 1.2 * i / Math.max(1, plan.letters.length - 1)), tt = at(lt);
      tone(this, d, tt, { freq: mtof(notes[i % notes.length]), amp: 0.07, dur: 0.5, attack: 0.004 });
      tone(this, d, tt, { type: 'triangle', freq: mtof(notes[i % notes.length] + 12), amp: 0.025, dur: 0.18, attack: 0.002 });
    });
    // the ticks click into place, then the hub
    plan.ticks.forEach((tk) => noiseHit(this, out, at(tk), { type: 'bandpass', freq: 3200, q: 2, amp: 0.12, dur: 0.035 }));
    noiseHit(this, out, at(plan.hub), { type: 'bandpass', freq: 1800, q: 1.5, amp: 0.16, dur: 0.05 });
    tone(this, out, at(plan.hub), { freq: 330, to: 220, amp: 0.06, dur: 0.12 });
  }
  // A short engine rev that follows rpmAt(t) for dur seconds, starting in `delay` seconds.
  // cuts: times of rev-limiter cuts. Returns a clock (seconds into the rev, as heard), so the
  // needle can be drawn from the same curve.
  launchRev(rpmAt, dur, { delay = 0.05, cuts = [], fadeAt = dur } = {}) {
    if (!this.fxOut || this.ctx.state !== 'running') return null;
    const c = this.ctx, t0 = c.currentTime + delay, N = Math.ceil(dur * 120) + 1;
    const fire = new Float32Array(N), cut = new Float32Array(N), amp = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const t = i / 120, r = rpmAt(t), prev = rpmAt(Math.max(0, t - 0.03));
      fire[i] = r / 30;                                     // four cylinders: rpm / 30 firings a second
      cut[i] = 280 + r * 0.42 + Math.max(0, r - prev) * 1.6; // brighter as it climbs, and under load
      let a = 0.42 + 0.58 * Math.min(1, (r - 800) / 6800) + (r > prev ? 0.18 : -0.1);
      for (const k of cuts) if (Math.abs(t - k) < 0.022) a *= 0.25;
      a *= Math.min(1, t / 0.05) * Math.max(0, Math.min(1, 1 - (t - fadeAt) / 0.5));
      amp[i] = Math.max(0, a);
    }
    const out = c.createGain(); out.gain.value = 0.36;
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 38;
    const sh = c.createWaveShaper(); const curve = new Float32Array(512);
    for (let i = 0; i < 512; i++) { const x = i / 256 - 1; curve[i] = Math.tanh(2.6 * x); }
    sh.curve = curve;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2.2;
    const env = c.createGain(); env.gain.value = 0;
    const mix = c.createGain(); mix.gain.value = 0.5;
    mix.connect(sh).connect(lp).connect(hp).connect(env).connect(out).connect(this.fxOut);
    const end = t0 + dur + 0.05, nodes = [];
    // the firing note, a growl an octave below and a rasp above
    for (const [type, mul, g, det] of [['sawtooth', 1, 0.6, 0], ['square', 0.5, 0.35, 0], ['sawtooth', 2, 0.28, 7]]) {
      const o = c.createOscillator(), og = c.createGain(); o.type = type; o.detune.value = det; og.gain.value = g;
      o.frequency.setValueCurveAtTime(fire.map((v) => v * mul), t0, dur);
      o.connect(og).connect(mix); o.start(t0); o.stop(end); nodes.push(o);
    }
    // intake roar: noise tuned to the revs
    const ns = c.createBufferSource(), nb = c.createBiquadFilter(), ng = c.createGain();
    ns.buffer = this.a.noiseBuf; ns.loop = true; nb.type = 'bandpass'; nb.Q.value = 3; ng.gain.value = 0.22;
    nb.frequency.setValueCurveAtTime(fire.map((v) => 300 + v * 7), t0, dur);
    ns.connect(nb).connect(ng).connect(env); ns.start(t0); ns.stop(end);
    lp.frequency.setValueCurveAtTime(cut, t0, dur);
    env.gain.setValueCurveAtTime(amp, t0, dur);
    const lat = c.outputLatency || c.baseLatency || 0;
    return () => c.currentTime - lat - t0;
  }
  launchBoom(at) {
    if (!this.fxOut || this.ctx.state !== 'running') return;
    const c = this.ctx, t = at || this._t(), out = c.createGain();
    out.gain.value = 0.68; out.connect(this.fxOut);
    // sub: a sine dropping in pitch, the weight of the hit
    const sub = c.createOscillator(), sg = c.createGain();
    sub.type = 'sine'; sub.frequency.setValueAtTime(92, t); sub.frequency.exponentialRampToValueAtTime(41, t + 0.55);
    sg.gain.setValueAtTime(0, t); sg.gain.linearRampToValueAtTime(0.95, t + 0.008);
    sg.gain.setTargetAtTime(0.5, t + 0.05, 0.12); sg.gain.exponentialRampToValueAtTime(0.0008, t + 1.7);
    sub.connect(sg).connect(out); sub.start(t); sub.stop(t + 1.8);
    // body: a warm, softly saturated octave above that gives it its 'dumm' on small speakers
    const body = c.createOscillator(), sh = c.createWaveShaper(), lp = c.createBiquadFilter(), bg = c.createGain();
    const curve = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(2.2 * x); }
    sh.curve = curve; body.type = 'triangle';
    body.frequency.setValueAtTime(184, t); body.frequency.exponentialRampToValueAtTime(82, t + 0.4);
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(1400, t); lp.frequency.exponentialRampToValueAtTime(220, t + 0.5);
    bg.gain.setValueAtTime(0, t); bg.gain.linearRampToValueAtTime(0.32, t + 0.006); bg.gain.exponentialRampToValueAtTime(0.0008, t + 0.9);
    body.connect(sh).connect(lp).connect(bg).connect(out); body.start(t); body.stop(t + 1);
    // the soft felt-mallet click at the front of the hit
    noiseHit(this, out, t, { type: 'lowpass', freq: 2200, amp: 0.22, dur: 0.04 });
    // a faint shimmer in the brand's key, so it rings rather than just thuds
    for (const [f, a] of [[mtof(69), 0.035], [mtof(76), 0.025], [mtof(81), 0.015]]) tone(this, out, t + 0.02, { freq: f, amp: a, dur: 1.6, attack: 0.05 });
  }
  launchWhoosh(dur = 0.75) {
    if (!this.fxOut || this.ctx.state !== 'running') return;
    const c = this.ctx, t = this._t();
    // air: noise through a band-pass that sweeps up, panning across as it passes
    const s = c.createBufferSource(), f = c.createBiquadFilter(), f2 = c.createBiquadFilter(), g = c.createGain();
    const pan = c.createStereoPanner ? c.createStereoPanner() : null;
    s.buffer = this.a.noiseBuf;
    f.type = 'bandpass'; f.Q.value = 1.1; f.frequency.setValueAtTime(260, t); f.frequency.exponentialRampToValueAtTime(3800, t + dur * 0.85);
    f2.type = 'highpass'; f2.frequency.value = 120;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.55, t + dur * 0.62);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    let node = s.connect(f).connect(f2).connect(g);
    if (pan) { pan.pan.setValueAtTime(-0.55, t); pan.pan.linearRampToValueAtTime(0.55, t + dur); node = node.connect(pan); }
    node.connect(this.fxOut);
    s.start(t, Math.random() * 1); s.stop(t + dur + 0.05);
    // a low swell underneath that rises with it
    tone(this, this.fxOut, t, { freq: 55, to: 150, amp: 0.16, dur, attack: dur * 0.6 });
  }
  // ---- the Body kit glass (js/kitlock.js): a knock and a crack that gets worse each tap (n = 1..4)
  glassCrack(n) {
    if (!this.fxOut || this.ctx.state !== 'running') return;
    const t = this._t(), d = this.fxOut, k = n / 4;
    // the knuckle on the glass
    tone(this, d, t, { freq: 1500 - n * 120, to: 900, amp: 0.12, dur: 0.06 });
    noiseHit(this, d, t, { type: 'bandpass', freq: 2200, q: 1.5, amp: 0.18, dur: 0.03 });
    // the crack itself: a sharp snap, then a crackle running out along the cracks
    noiseHit(this, d, t + 0.006, { type: 'highpass', freq: 3800, amp: 0.25 + k * 0.3, dur: 0.035 + k * 0.03 });
    const runs = 2 + n * 3;
    for (let i = 0; i < runs; i++) {
      const tt = t + 0.012 + i * rand(0.006, 0.018) * (1 + k);
      noiseHit(this, d, tt, { type: 'bandpass', freq: rand(3000, 7500), q: 6, amp: rand(0.05, 0.12) * (0.6 + k), dur: rand(0.008, 0.02) });
    }
    // the pane rings for a moment (inharmonic, like a sheet of glass)
    for (const r of [1, 2.32, 4.25]) tone(this, d, t + 0.01, { freq: 2400 * r * rand(0.97, 1.03), amp: 0.025 * (1 + k), dur: 0.25 + k * 0.2 });
    // a low groan from the last taps
    if (n >= 3) tone(this, d, t, { type: 'triangle', freq: 180, to: 120, amp: 0.05 * n, dur: 0.18 });
  }
  glassShatter() {
    if (!this.fxOut || this.ctx.state !== 'running') return;
    const t = this._t(), d = this.fxOut;
    tone(this, d, t, { freq: 90, to: 40, amp: 0.35, dur: 0.35 });                                    // the blow
    noiseHit(this, d, t, { type: 'highpass', freq: 1800, amp: 0.55, dur: 0.18 });                     // the break
    noiseHit(this, d, t + 0.01, { type: 'bandpass', freq: 5200, q: 0.8, amp: 0.35, dur: 0.6, attack: 0.01 });
    // shards: bright inharmonic tinkles scattered over a second, thinning out as they fall
    for (let i = 0; i < 34; i++) {
      const tt = t + 0.03 + Math.pow(Math.random(), 1.7) * 1.15, f = rand(2600, 9000);
      tone(this, d, tt, { freq: f, amp: rand(0.02, 0.06), dur: rand(0.05, 0.2) });
      tone(this, d, tt, { freq: f * 2.7, amp: rand(0.01, 0.025), dur: rand(0.03, 0.1) });
      noiseHit(this, d, tt, { type: 'bandpass', freq: rand(4000, 9000), q: 5, amp: rand(0.04, 0.1), dur: 0.015 });
    }
  }
  kitUnlock() {
    if (!this.fxOut || this.ctx.state !== 'running') return;
    const t = this._t(), d = this.fxOut;
    noiseHit(this, d, t, { type: 'bandpass', freq: 250, q: 0.7, amp: 0.25, dur: 0.5, attack: 0.3, sweepTo: 3200 });   // the rush in
    tone(this, d, t + 0.32, { freq: 60, to: 38, amp: 0.5, dur: 0.7 });                                              // the slam
    noiseHit(this, d, t + 0.32, { type: 'lowpass', freq: 700, amp: 0.3, dur: 0.25 });
    // a bright power chord that rings out
    [[146.8, 0.1], [220, 0.08], [293.7, 0.07], [440, 0.05], [587.3, 0.035]].forEach(([f, a], i) =>
      tone(this, d, t + 0.32 + i * 0.012, { type: 'sawtooth', freq: f, amp: a * 0.55, dur: 1.6, attack: 0.01 }));
    [880, 1318.5, 1760].forEach((f, i) => tone(this, d, t + 0.5 + i * 0.09, { freq: f, amp: 0.05, dur: 0.9 }));
  }
  shutter() {
    if (!this._ok('shutter', 100)) return;
    const t = this._t();
    noiseHit(this, this.fxOut, t, { type: 'highpass', freq: 2000, amp: 0.35, dur: 0.03 });
    noiseHit(this, this.fxOut, t + 0.07, { type: 'bandpass', freq: 1500, q: 1.5, amp: 0.3, dur: 0.05 });
  }
}
