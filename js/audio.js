// Stationary engine sounds, synthesised with Web Audio (no samples, no network).
// The AudioContext and mix buses are shared with sound.js (music, ambience, workshop effects).

// One voice per exhaust tip, ex00 (OEM, subtle) to ex09 (unhinged). Each changes the whole
// character of the note, not just its volume.
export const EXHAUST_VOICES = {
  ex00: { desc: 'Quiet and refined. Barely there.', gain: 0.31, drive: 2, open: 0.12, q: 1.1, bodyF: 160, bodyG: 3, honkF: 300, honkG: 0, honkQ: 1, hiG: -9, sub: 0.22, saw: 0.42, sq: 0.06, hi: 0, noise: 0.01, lump: 0.06, ring: 0, ringMs: 3, idle: 820, rate: 0.065, max: 6500, crackle: 0.2 },
  ex01: { desc: 'Smooth, sporty hum.', gain: 0.17, drive: 6, open: 0.28, q: 1.5, bodyF: 170, bodyG: 5, honkF: 420, honkG: 2, honkQ: 1, hiG: -6, sub: 0.3, saw: 0.5, sq: 0.1, hi: 0, noise: 0.02, lump: 0.12, ring: 0, ringMs: 3, idle: 840, rate: 0.075, max: 6800, crackle: 0.3 },
  ex02: { desc: 'Crisp and eager, with a little rasp.', gain: 0.155, drive: 10, open: 0.4, q: 2, bodyF: 190, bodyG: 6, honkF: 520, honkG: 4, honkQ: 1.4, hiG: -3, sub: 0.3, saw: 0.5, sq: 0.16, hi: 0.04, noise: 0.03, lump: 0.16, ring: 0.1, ringMs: 3.2, idle: 860, rate: 0.085, max: 7000, crackle: 0.4 },
  ex03: { desc: 'Deep, booming quad drone.', gain: 0.14, drive: 16, open: 0.45, q: 2.2, bodyF: 130, bodyG: 9, honkF: 380, honkG: 3, honkQ: 1.4, hiG: -3, sub: 0.5, saw: 0.55, sq: 0.16, hi: 0.04, noise: 0.035, lump: 0.24, ring: 0.1, ringMs: 4, idle: 880, rate: 0.09, max: 7000, crackle: 0.5 },
  ex04: { desc: 'Bassy, resonant cruising drone.', gain: 0.158, drive: 20, open: 0.5, q: 2.6, bodyF: 150, bodyG: 8, honkF: 260, honkG: 6, honkQ: 3, hiG: -2, sub: 0.45, saw: 0.55, sq: 0.18, hi: 0.05, noise: 0.04, lump: 0.3, ring: 0.16, ringMs: 4.5, idle: 900, rate: 0.09, max: 7000, crackle: 0.55 },
  ex05: { desc: 'Rorty, honking mid-range.', gain: 0.178, drive: 26, open: 0.55, q: 2.8, bodyF: 200, bodyG: 7, honkF: 650, honkG: 8, honkQ: 2.5, hiG: 0, sub: 0.35, saw: 0.6, sq: 0.26, hi: 0.08, noise: 0.05, lump: 0.34, ring: 0.2, ringMs: 2.4, idle: 920, rate: 0.1, max: 7200, crackle: 0.65 },
  ex06: { desc: 'Raspy titanium snarl.', gain: 0.176, drive: 40, open: 0.72, q: 3, bodyF: 210, bodyG: 8, honkF: 1400, honkG: 7, honkQ: 2, hiG: 4, sub: 0.35, saw: 0.65, sq: 0.28, hi: 0.14, noise: 0.09, lump: 0.42, ring: 0.36, ringMs: 1.6, idle: 950, rate: 0.11, max: 7400, crackle: 0.8 },
  ex07: { desc: 'Huge cannon boom with a lumpy race-cam idle.', gain: 0.174, drive: 34, open: 0.6, q: 2.6, bodyF: 105, bodyG: 13, honkF: 300, honkG: 6, honkQ: 2, hiG: 0, sub: 0.78, saw: 0.6, sq: 0.22, hi: 0.06, noise: 0.07, lump: 0.72, ring: 0.22, ringMs: 6, idle: 1000, rate: 0.11, max: 7200, crackle: 1 },
  ex08: { desc: 'Screaming rally-car howl.', gain: 0.228, drive: 55, open: 0.9, q: 3.6, bodyF: 240, bodyG: 7, honkF: 2200, honkG: 9, honkQ: 3, hiG: 7, sub: 0.3, saw: 0.7, sq: 0.34, hi: 0.3, noise: 0.1, lump: 0.5, ring: 0.45, ringMs: 1.1, idle: 1050, rate: 0.14, max: 7900, crackle: 1.1 },
  ex09: { desc: 'Utterly unhinged: brutal, metallic and lumpy.', gain: 0.18, drive: 70, open: 0.95, q: 4, bodyF: 125, bodyG: 12, honkF: 900, honkG: 10, honkQ: 2.2, hiG: 6, sub: 0.66, saw: 0.75, sq: 0.38, hi: 0.26, noise: 0.12, lump: 0.88, ring: 0.55, ringMs: 2.8, idle: 1100, rate: 0.15, max: 7600, crackle: 1.3 },
};

const MIX_KEY = 'charcars.mix';
export const MIX_DEFAULT = { music: 0.45, amb: 0.6, sfx: 0.8, engine: 1 };

export class EngineAudio {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem('charcars.muted') === '1';
    this.running = false;
    this.rpm = 900; this.target = 900;
    this.code = 'ex00';
    this.V = EXHAUST_VOICES.ex00;
    this.turbo = false; this.pops = false;
    this.onPop = () => {};
    this.onRpm = () => {};
    this.onUnlock = () => {};
    this._lift = 0;
    let mix = {};
    try { mix = JSON.parse(localStorage.getItem(MIX_KEY) || '{}'); } catch { mix = {}; }
    this.mix = { ...MIX_DEFAULT, ...mix };
  }

  _init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.9;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5;
    this.master.connect(comp).connect(ctx.destination);
    // mix buses
    this.bus = {};
    for (const k of Object.keys(MIX_DEFAULT)) {
      const g = ctx.createGain(); g.gain.value = this.mix[k]; g.connect(this.master); this.bus[k] = g;
    }
    // shared room reverb for music, ambience and effects
    this.verb = ctx.createConvolver();
    this.verb.buffer = this._impulse(2.4, 2.6);
    this.verbOut = ctx.createGain(); this.verbOut.gain.value = 0.5;
    this.verb.connect(this.verbOut).connect(this.master);
    // noise buffer
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = nb;
    // exhaust waveshaper
    this.shaper = ctx.createWaveShaper(); this._setCurve();
    this.shaper.oversample = '2x';
  }

  _impulse(sec, decay) {
    const ctx = this.ctx, n = Math.floor(ctx.sampleRate * sec);
    const b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay);
    }
    return b;
  }

  // Resume audio from inside a user gesture (iOS needs this before anything can play)
  async unlock() {
    this._init();
    if (this.ctx.state !== 'running') { try { await this.ctx.resume(); } catch { /* not allowed yet */ } }
    if (this.ctx.state === 'running' && !this._unlocked) { this._unlocked = true; this.onUnlock(); }
    return this.ctx.state === 'running';
  }

  setMix(k, v) {
    this.mix[k] = v;
    try { localStorage.setItem(MIX_KEY, JSON.stringify(this.mix)); } catch { /* ignore */ }
    if (this.ctx) this.bus[k].gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  _setCurve() {
    const k = this.V.drive, n = 1024, c = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = (1 + k) * x / (1 + k * Math.abs(x)); }
    this.shaper.curve = c;
  }

  setVoice(code) {
    const V = EXHAUST_VOICES[code] || EXHAUST_VOICES.ex00;
    this.code = code in EXHAUST_VOICES ? code : 'ex00';
    this.V = V;
    if (!this.ctx) return;
    this._setCurve();
    if (!this.running) return;
    const t = this.ctx.currentTime;
    this.gA.gain.setTargetAtTime(V.saw, t, 0.05);
    this.gB.gain.setTargetAtTime(V.sq, t, 0.05);
    this.gSub.gain.setTargetAtTime(V.sub, t, 0.05);
    this.gHi.gain.setTargetAtTime(V.hi, t, 0.05);
    this.lp.Q.setTargetAtTime(V.q, t, 0.05);
    this.body.frequency.setTargetAtTime(V.bodyF, t, 0.05); this.body.gain.setTargetAtTime(V.bodyG, t, 0.05);
    this.honk.frequency.setTargetAtTime(V.honkF, t, 0.05); this.honk.gain.setTargetAtTime(V.honkG, t, 0.05); this.honk.Q.setTargetAtTime(V.honkQ, t, 0.05);
    this.hs.gain.setTargetAtTime(V.hiG, t, 0.05);
    this.comb.delayTime.setTargetAtTime(V.ringMs / 1000, t, 0.05);
    this.combFb.gain.setTargetAtTime(Math.min(0.6, V.ring), t, 0.05);
    this.combWet.gain.setTargetAtTime(V.ring * 0.8, t, 0.05);
    this.cam.frequency.setTargetAtTime(0.9 + V.lump * 1.4, t, 0.1);
    this.out.gain.setTargetAtTime(V.gain, t, 0.08);
    if (this.target < 1500) this.target = V.idle;
  }

  setMuted(m) {
    this.muted = m; localStorage.setItem('charcars.muted', m ? '1' : '0');
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.03);
  }

  async start() {
    await this.unlock();
    clearTimeout(this._previewT);
    if (this.running) return;
    const ctx = this.ctx, V = this.V;
    this.running = true;
    // Firing pulse train: sawtooth + square at firing frequency, sub-harmonic burble and a high
    // harmonic for the screamers
    this.oA = ctx.createOscillator(); this.oA.type = 'sawtooth';
    this.oB = ctx.createOscillator(); this.oB.type = 'square';
    this.oSub = ctx.createOscillator(); this.oSub.type = 'triangle';
    this.oHi = ctx.createOscillator(); this.oHi.type = 'sawtooth';
    this.gA = ctx.createGain(); this.gB = ctx.createGain(); this.gSub = ctx.createGain(); this.gHi = ctx.createGain();
    this.gA.gain.value = V.saw; this.gB.gain.value = V.sq; this.gSub.gain.value = V.sub; this.gHi.gain.value = V.hi;
    this.pre = ctx.createGain(); this.pre.gain.value = 0.6;
    this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.Q.value = V.q;
    this.body = ctx.createBiquadFilter(); this.body.type = 'peaking'; this.body.frequency.value = V.bodyF; this.body.gain.value = V.bodyG;
    this.honk = ctx.createBiquadFilter(); this.honk.type = 'peaking'; this.honk.frequency.value = V.honkF; this.honk.gain.value = V.honkG; this.honk.Q.value = V.honkQ;
    this.hs = ctx.createBiquadFilter(); this.hs.type = 'highshelf'; this.hs.frequency.value = 2800; this.hs.gain.value = V.hiG;
    // metallic resonance: a short feedback comb, damped in the loop
    this.comb = ctx.createDelay(0.05); this.comb.delayTime.value = V.ringMs / 1000;
    this.combFb = ctx.createGain(); this.combFb.gain.value = Math.min(0.6, V.ring);
    this.combLp = ctx.createBiquadFilter(); this.combLp.type = 'lowpass'; this.combLp.frequency.value = 5000;
    this.combWet = ctx.createGain(); this.combWet.gain.value = V.ring * 0.8;
    this.out = ctx.createGain(); this.out.gain.value = 0;
    // AM wobble for idle lumpiness, and a slow pitch lope for race cams
    this.lfo = ctx.createOscillator(); this.lfo.frequency.value = 7;
    this.lfoG = ctx.createGain(); this.lfoG.gain.value = 0.25;
    this.lfo.connect(this.lfoG).connect(this.gA.gain);
    this.cam = ctx.createOscillator(); this.cam.type = 'triangle'; this.cam.frequency.value = 0.9 + V.lump * 1.4;
    this.camG = ctx.createGain(); this.camG.gain.value = 0;
    for (const o of [this.oA, this.oB, this.oSub, this.oHi]) this.cam.connect(this.camG).connect(o.detune);
    // intake / exhaust noise
    this.nz = ctx.createBufferSource(); this.nz.buffer = this.noiseBuf; this.nz.loop = true;
    this.nzF = ctx.createBiquadFilter(); this.nzF.type = 'bandpass'; this.nzF.Q.value = 0.8;
    this.nzG = ctx.createGain(); this.nzG.gain.value = 0.02;
    // turbo whistle
    this.wh = ctx.createOscillator(); this.wh.type = 'sine';
    this.whG = ctx.createGain(); this.whG.gain.value = 0;
    this.oA.connect(this.gA).connect(this.pre); this.oB.connect(this.gB).connect(this.pre);
    this.oSub.connect(this.gSub).connect(this.pre); this.oHi.connect(this.gHi).connect(this.pre);
    const tone = this.pre.connect(this.shaper).connect(this.lp).connect(this.body).connect(this.honk).connect(this.hs);
    tone.connect(this.out);
    tone.connect(this.comb); this.comb.connect(this.combLp).connect(this.combFb).connect(this.comb);
    this.comb.connect(this.combWet).connect(this.out);
    this.nz.connect(this.nzF).connect(this.nzG).connect(this.out);
    this.out.connect(this.bus.engine);
    this.wh.connect(this.whG).connect(this.bus.engine);
    this._osc = [this.oA, this.oB, this.oSub, this.oHi, this.lfo, this.cam, this.nz, this.wh];
    for (const o of this._osc) o.start();
    this.rpm = V.idle + 600; this.target = V.idle;
    this._tone();
    this.out.gain.setTargetAtTime(V.gain, ctx.currentTime, 0.08);
    // starter crank
    this._burst(0.25, 300, 0.3, 'bandpass');
    this._tick();
  }

  stop() {
    clearTimeout(this._previewT);
    if (!this.running) return;
    const ctx = this.ctx, t = ctx.currentTime;
    this.out.gain.setTargetAtTime(0, t, 0.12); this.whG.gain.setTargetAtTime(0, t, 0.1);
    const nodes = this._osc;
    setTimeout(() => nodes.forEach((o) => { try { o.stop(); } catch { /* already stopped */ } }), 700);
    this.running = false; this.target = 0;
    cancelAnimationFrame(this._raf);
    this.onRpm(0);
  }

  _tone() {
    const t = this.ctx.currentTime, r = this.rpm, V = this.V;
    const fire = r / 60 * 2; // 4-cylinder, 4-stroke
    this.oA.frequency.setTargetAtTime(fire, t, 0.02);
    this.oB.frequency.setTargetAtTime(fire * 2.01, t, 0.02);
    this.oSub.frequency.setTargetAtTime(fire / 2, t, 0.02);
    this.oHi.frequency.setTargetAtTime(fire * 3.02, t, 0.02);
    const idleness = Math.max(0, 1 - (r - V.idle) / 2200);   // 1 at idle, 0 once revving
    this.lfo.frequency.setTargetAtTime(3 + r / 900, t, 0.05);
    this.lfoG.gain.setTargetAtTime(Math.max(0.03, (0.18 + V.lump * 0.45) * idleness), t, 0.05);
    this.camG.gain.setTargetAtTime(V.lump * 70 * idleness, t, 0.1);
    this.lp.frequency.setTargetAtTime(220 + r * (0.3 + V.open * 0.75), t, 0.03);
    this.nzF.frequency.setTargetAtTime(400 + r * 0.6, t, 0.05);
    this.nzG.gain.setTargetAtTime(V.noise + r / 120000, t, 0.05);
    if (this.turbo) {
      const boost = Math.max(0, (r - 2500) / 4500);
      this.wh.frequency.setTargetAtTime(2200 + boost * 4200, t, 0.15);
      this.whG.gain.setTargetAtTime(boost * 0.03, t, 0.2);
    } else this.whG.gain.setTargetAtTime(0, t, 0.05);
  }

  _tick() {
    const step = () => {
      if (!this.running) return;
      const prev = this.rpm, V = this.V;
      const up = this.target > this.rpm;
      this.rpm += (this.target - this.rpm) * (up ? V.rate : V.rate * 0.5);
      if (!up && this.target <= 1200 && prev > 3200 && this.rpm <= 3200) this._overrun();
      this._tone();
      this.onRpm(this.rpm);
      this._raf = requestAnimationFrame(step);
    };
    step();
  }

  throttle(on) {
    if (!this.running) return;
    clearTimeout(this._previewT);
    this.target = on ? this.V.max : this.V.idle;
    if (!on && this.rpm > 3000) {
      if (this.turbo) this.flutter();
      this._lift = performance.now();
    }
  }

  blip(to = 0.72) {
    if (!this.running) return;
    this.target = this.V.max * to;
    setTimeout(() => { if (this.running) { this.target = this.V.idle; if (this.rpm > 3000 && this.turbo) this.flutter(); } }, 240);
  }

  // Hear a tip without leaving the engine running: start, blip twice, then switch off again
  async preview() {
    const was = this.running;
    await this.start();
    if (!this.running) return;
    setTimeout(() => this.blip(0.7), was ? 0 : 650);
    setTimeout(() => this.blip(0.85), was ? 700 : 1500);
    if (!was) { clearTimeout(this._previewT); this._previewT = setTimeout(() => { this.stop(); this.onPreviewEnd?.(); }, 3600); }
  }

  // turbo flutter: rapid chopped noise as the compressor surges
  flutter() {
    const ctx = this.ctx, t0 = ctx.currentTime + 0.02;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 1.3;
    const g = ctx.createGain(); g.gain.value = 0;
    const n = 9;
    for (let i = 0; i < n; i++) {
      const tt = t0 + i * 0.045, a = 0.42 * (1 - i / n);
      g.gain.setValueAtTime(0, tt); g.gain.linearRampToValueAtTime(a, tt + 0.008); g.gain.exponentialRampToValueAtTime(0.002, tt + 0.04);
    }
    bp.frequency.setValueAtTime(1800, t0); bp.frequency.exponentialRampToValueAtTime(700, t0 + n * 0.045);
    src.connect(bp).connect(g).connect(this.bus.engine);
    src.start(t0); src.stop(t0 + n * 0.045 + 0.1);
    // blow-off hiss
    this._burst(0.35, 3200, 0.12, 'highpass', t0);
  }

  _burst(dur, freq, amp, type = 'lowpass', at) {
    const ctx = this.ctx, t0 = at || ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(amp, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(f).connect(g).connect(this.bus.engine);
    src.start(t0, Math.random()); src.stop(t0 + dur + 0.05);
  }

  // pops and bangs on the overrun: more of them, and louder, on the wilder tips
  _overrun() {
    if (!this.pops) return;
    const c = this.V.crackle;
    const n = 2 + Math.floor(c * 3 + Math.random() * (1 + c * 3));
    let t = 0;
    for (let i = 0; i < n; i++) {
      t += 50 + Math.random() * 170;
      setTimeout(() => this.bang(i === 0 || Math.random() < 0.25 + c * 0.25), t);
    }
  }

  bang(big) {
    if (!this.ctx) return;
    const ctx = this.ctx, t0 = ctx.currentTime;
    const amp = (big ? 1.0 : 0.55) * (0.45 + this.V.crackle * 0.5);
    // crack
    this._burst(big ? 0.18 : 0.09, big ? 900 : 1600, amp, 'lowpass');
    // thump
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(big ? 120 : 160, t0); o.frequency.exponentialRampToValueAtTime(40, t0 + 0.12);
    const g = ctx.createGain(); g.gain.setValueAtTime(amp * 0.9, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.15);
    o.connect(g).connect(this.bus.engine); o.start(t0); o.stop(t0 + 0.2);
    this.onPop(big);
  }

  async popsNow() {
    // Manual pops button: works with or without the engine running
    await this.unlock();
    const n = 4 + Math.floor(Math.random() * 3); let t = 0;
    for (let i = 0; i < n; i++) { t += 70 + Math.random() * 150; setTimeout(() => this.bang(i % 2 === 0), t); }
  }

  async flutterNow() { await this.unlock(); this.flutter(); }
}
