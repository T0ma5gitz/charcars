// Stationary engine sounds, synthesised with Web Audio (no samples, no network).
export class EngineAudio {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem('charcars.muted') === '1';
    this.running = false;
    this.rpm = 900; this.target = 900;
    this.rasp = 0.5;     // 0 quiet OEM .. 1 straight-through
    this.turbo = true; this.pops = true;
    this.onPop = () => {};
    this.onRpm = () => {};
    this._lift = 0;
  }

  _init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.9;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5;
    this.master.connect(comp).connect(ctx.destination);
    // noise buffer
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = nb;
    // rasp waveshaper
    this.shaper = ctx.createWaveShaper(); this._setCurve();
    this.shaper.oversample = '2x';
  }

  _setCurve() {
    const k = 2 + this.rasp * 60, n = 1024, c = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = (1 + k) * x / (1 + k * Math.abs(x)); }
    this.shaper.curve = c;
  }

  setRasp(v) { this.rasp = v; if (this.ctx) { this._setCurve(); if (this.lp) this._tone(); } }

  setMuted(m) {
    this.muted = m; localStorage.setItem('charcars.muted', m ? '1' : '0');
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.03);
  }

  async start() {
    this._init();
    if (this.ctx.state !== 'running') await this.ctx.resume();
    if (this.running) return;
    const ctx = this.ctx;
    this.running = true;
    // Firing pulse train: sawtooth + square at firing frequency, plus sub-harmonic burble
    this.oA = ctx.createOscillator(); this.oA.type = 'sawtooth';
    this.oB = ctx.createOscillator(); this.oB.type = 'square';
    this.oSub = ctx.createOscillator(); this.oSub.type = 'triangle';
    this.gA = ctx.createGain(); this.gB = ctx.createGain(); this.gSub = ctx.createGain();
    this.gA.gain.value = 0.5; this.gB.gain.value = 0.18; this.gSub.gain.value = 0.35;
    this.pre = ctx.createGain(); this.pre.gain.value = 0.6;
    this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.Q.value = 2.2;
    this.body = ctx.createBiquadFilter(); this.body.type = 'peaking'; this.body.frequency.value = 180; this.body.gain.value = 6;
    this.out = ctx.createGain(); this.out.gain.value = 0;
    // AM wobble for idle lumpiness
    this.lfo = ctx.createOscillator(); this.lfo.frequency.value = 7;
    this.lfoG = ctx.createGain(); this.lfoG.gain.value = 0.25;
    this.lfo.connect(this.lfoG).connect(this.gA.gain);
    // intake / exhaust noise
    this.nz = ctx.createBufferSource(); this.nz.buffer = this.noiseBuf; this.nz.loop = true;
    this.nzF = ctx.createBiquadFilter(); this.nzF.type = 'bandpass'; this.nzF.Q.value = 0.8;
    this.nzG = ctx.createGain(); this.nzG.gain.value = 0.05;
    // turbo whistle
    this.wh = ctx.createOscillator(); this.wh.type = 'sine';
    this.whG = ctx.createGain(); this.whG.gain.value = 0;
    this.oA.connect(this.gA).connect(this.pre); this.oB.connect(this.gB).connect(this.pre); this.oSub.connect(this.gSub).connect(this.pre);
    this.pre.connect(this.shaper).connect(this.lp).connect(this.body).connect(this.out).connect(this.master);
    this.nz.connect(this.nzF).connect(this.nzG).connect(this.out);
    this.wh.connect(this.whG).connect(this.master);
    for (const o of [this.oA, this.oB, this.oSub, this.lfo, this.nz, this.wh]) o.start();
    this.rpm = 1400; this.target = 900;
    this._tone();
    this.out.gain.setTargetAtTime(0.55, ctx.currentTime, 0.08);
    // starter crank
    this._burst(0.25, 300, 0.3, 'bandpass');
    this._tick();
  }

  stop() {
    if (!this.running) return;
    const ctx = this.ctx, t = ctx.currentTime;
    this.out.gain.setTargetAtTime(0, t, 0.12); this.whG.gain.setTargetAtTime(0, t, 0.1);
    const nodes = [this.oA, this.oB, this.oSub, this.lfo, this.nz, this.wh];
    setTimeout(() => nodes.forEach((o) => { try { o.stop(); } catch (e) { /* already stopped */ } }), 700);
    this.running = false; this.target = 0;
    cancelAnimationFrame(this._raf);
    this.onRpm(0);
  }

  _tone() {
    const t = this.ctx.currentTime, r = this.rpm;
    const fire = r / 60 * 2; // 4-cylinder, 4-stroke
    this.oA.frequency.setTargetAtTime(fire, t, 0.02);
    this.oB.frequency.setTargetAtTime(fire * 2.01, t, 0.02);
    this.oSub.frequency.setTargetAtTime(fire / 2, t, 0.02);
    this.lfo.frequency.setTargetAtTime(3 + r / 900, t, 0.05);
    this.lfoG.gain.setTargetAtTime(Math.max(0.03, 0.32 - r / 12000), t, 0.05);
    const open = 0.35 + this.rasp * 0.65;
    this.lp.frequency.setTargetAtTime(250 + r * (0.35 + open * 0.55), t, 0.03);
    this.nzF.frequency.setTargetAtTime(400 + r * 0.6, t, 0.05);
    this.nzG.gain.setTargetAtTime(0.02 + this.rasp * 0.05 + r / 90000, t, 0.05);
    this.body.gain.setTargetAtTime(4 + this.rasp * 8, t, 0.05);
    if (this.turbo) {
      const boost = Math.max(0, (r - 2500) / 4500);
      this.wh.frequency.setTargetAtTime(2200 + boost * 4200, t, 0.15);
      this.whG.gain.setTargetAtTime(boost * 0.03, t, 0.2);
    } else this.whG.gain.setTargetAtTime(0, t, 0.05);
  }

  _tick() {
    const step = () => {
      if (!this.running) return;
      const prev = this.rpm;
      const up = this.target > this.rpm;
      this.rpm += (this.target - this.rpm) * (up ? 0.09 : 0.045);
      if (!up && this.target <= 1000 && prev > 3200 && this.rpm <= 3200) this._overrun();
      this._tone();
      this.onRpm(this.rpm);
      this._raf = requestAnimationFrame(step);
    };
    step();
  }

  throttle(on) {
    if (!this.running) return;
    this.target = on ? 7000 : 900;
    if (!on && this.rpm > 3000) {
      if (this.turbo) this.flutter();
      this._lift = performance.now();
    }
  }

  blip() {
    if (!this.running) return;
    this.target = 5200;
    setTimeout(() => this.throttle(false), 220);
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
    src.connect(bp).connect(g).connect(this.master);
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
    src.connect(f).connect(g).connect(this.master);
    src.start(t0, Math.random()); src.stop(t0 + dur + 0.05);
  }

  // pops and bangs on the overrun
  _overrun() {
    if (!this.pops) return;
    const n = 3 + Math.floor(Math.random() * 4);
    let t = 0;
    for (let i = 0; i < n; i++) {
      t += 60 + Math.random() * 170;
      setTimeout(() => this.bang(i === 0 || Math.random() < 0.4), t);
    }
  }

  bang(big) {
    if (!this.ctx) return;
    const ctx = this.ctx, t0 = ctx.currentTime;
    const amp = (big ? 1.0 : 0.55) * (0.6 + this.rasp * 0.6);
    // crack
    this._burst(big ? 0.18 : 0.09, big ? 900 : 1600, amp, 'lowpass');
    // thump
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(big ? 120 : 160, t0); o.frequency.exponentialRampToValueAtTime(40, t0 + 0.12);
    const g = ctx.createGain(); g.gain.setValueAtTime(amp * 0.9, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.15);
    o.connect(g).connect(this.master); o.start(t0); o.stop(t0 + 0.2);
    this.onPop(big);
  }

  popsNow() {
    // Manual pops button: works with or without the engine running
    this._init(); this.ctx.resume();
    const n = 4 + Math.floor(Math.random() * 3); let t = 0;
    for (let i = 0; i < n; i++) { t += 70 + Math.random() * 150; setTimeout(() => this.bang(i % 2 === 0), t); }
  }

  flutterNow() { this._init(); this.ctx.resume(); this.flutter(); }
}
