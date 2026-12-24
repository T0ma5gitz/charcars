// Stationary engine sounds, synthesised with Web Audio (no samples, no network).
// The AudioContext and mix buses are shared with sound.js (music, ambience, workshop effects).

// The engine's character comes from a set of settings that Charlie dials in on the Sound deck. They
// are independent of the exhaust tips, which are visual only. Each build saves its own settings.
//   cyl       cylinders (1 lawnmower .. 12): sets the firing pitch (rpm/60 x cyl/2) and smoothness
//   redline   rpm at full throttle; idle: tickover rpm; response: how fast it revs
//   bass      weight and boom; burble: lumpy, uneven tickover (big cam, cross-plane V8)
//   growl     honking mid-range; rasp: fizzy, ripping top end; bright: dark/muffled .. open
//   metal     tinny, metallic ring; drive: grit and distortion
export const ENGINE_KEYS = ['cyl', 'redline', 'idle', 'response', 'bass', 'burble', 'growl', 'rasp', 'bright', 'metal', 'drive'];
export const CYLS = [1, 2, 3, 4, 5, 6, 8, 10, 12];
export const ENGINE_PRESETS = [
  { id: 'mower', name: 'Lawnmower', cyl: 1, redline: 3800, idle: 2600, response: 0.3, bass: 0.1, burble: 0.15, growl: 0.2, rasp: 0.7, bright: 0.55, metal: 0.6, drive: 0.55 },
  { id: 'city', name: 'City triple', cyl: 3, redline: 6200, idle: 800, response: 0.45, bass: 0.25, burble: 0.35, growl: 0.45, rasp: 0.25, bright: 0.4, metal: 0.1, drive: 0.25 },
  { id: 'hatch', name: 'Hot hatch', cyl: 4, redline: 7200, idle: 850, response: 0.55, bass: 0.35, burble: 0.15, growl: 0.5, rasp: 0.4, bright: 0.55, metal: 0.2, drive: 0.35 },
  { id: 'roadster', name: 'Roadster', cyl: 4, redline: 7400, idle: 850, response: 0.6, bass: 0.3, burble: 0.2, growl: 0.4, rasp: 0.55, bright: 0.65, metal: 0.25, drive: 0.3 },
  { id: 'boxer', name: 'Boxer rumble', cyl: 4, redline: 7500, idle: 800, response: 0.5, bass: 0.55, burble: 0.7, growl: 0.55, rasp: 0.2, bright: 0.4, metal: 0.1, drive: 0.35 },
  { id: 'rally5', name: 'Rally five', cyl: 5, redline: 7500, idle: 900, response: 0.65, bass: 0.4, burble: 0.45, growl: 0.7, rasp: 0.5, bright: 0.6, metal: 0.25, drive: 0.5 },
  { id: 'v6', name: 'Smooth V6', cyl: 6, redline: 7000, idle: 700, response: 0.45, bass: 0.45, burble: 0.05, growl: 0.35, rasp: 0.1, bright: 0.35, metal: 0.05, drive: 0.15 },
  { id: 'i6', name: 'JDM straight six', cyl: 6, redline: 8000, idle: 850, response: 0.65, bass: 0.35, burble: 0.1, growl: 0.45, rasp: 0.6, bright: 0.7, metal: 0.35, drive: 0.45 },
  { id: 'v8', name: 'Muscle V8', cyl: 8, redline: 6200, idle: 650, response: 0.4, bass: 0.9, burble: 0.95, growl: 0.65, rasp: 0.25, bright: 0.3, metal: 0.1, drive: 0.6 },
  { id: 'v10', name: 'F1 V10', cyl: 10, redline: 18000, idle: 3800, response: 0.95, bass: 0.1, burble: 0, growl: 0.3, rasp: 0.9, bright: 0.95, metal: 0.55, drive: 0.7 },
  { id: 'v12', name: 'V12 GT', cyl: 12, redline: 9000, idle: 900, response: 0.7, bass: 0.3, burble: 0, growl: 0.4, rasp: 0.55, bright: 0.8, metal: 0.3, drive: 0.4 },
  { id: 'diesel', name: 'Farm diesel', cyl: 4, redline: 4800, idle: 700, response: 0.3, bass: 0.65, burble: 0.45, growl: 0.8, rasp: 0.15, bright: 0.35, metal: 0.45, drive: 0.55 },
];
export function enginePreset(id) {
  const p = ENGINE_PRESETS.find((x) => x.id === id) || ENGINE_PRESETS[2];
  const { name, ...e } = p;
  return { preset: p.id, ...e };
}
const lerp = (a, b, k) => a + (b - a) * k;
// settings -> synth voice
export function voiceOf(E) {
  const e = { ...enginePreset('hatch'), ...E };
  const cyl = Math.max(1, e.cyl);
  const idle = Math.max(400, Math.min(e.idle, e.redline - 600));
  return {
    cyl, idle, max: e.redline,
    rate: lerp(0.045, 0.22, e.response),
    drive: lerp(2, 70, e.drive * e.drive),
    gain: lerp(0.19, 0.15, e.drive) * lerp(1, 0.8, e.bass) * (cyl === 1 ? 1.2 : 1),
    open: lerp(0.08, 1, e.bright), q: lerp(0.9, 3.6, e.growl * 0.6 + e.rasp * 0.4),
    bodyF: lerp(230, 95, e.bass), bodyG: lerp(2, 13, e.bass),
    honkF: lerp(260, 1100, e.growl * 0.4 + e.rasp * 0.6), honkG: lerp(0, 10, e.growl), honkQ: lerp(1, 3, e.growl),
    hiG: lerp(-10, 7, e.rasp * 0.6 + e.bright * 0.4),
    sub: lerp(0.15, 0.8, e.bass), saw: lerp(0.4, 0.72, e.drive * 0.5 + e.rasp * 0.5), sq: lerp(0.04, 0.38, e.rasp),
    hi: lerp(0, 0.3, e.rasp * e.bright), noise: lerp(0.008, 0.12, e.rasp * 0.7 + e.drive * 0.3),
    lump: e.burble, crank: e.burble,
    ring: lerp(0, 0.58, e.metal), ringMs: lerp(6, 1, e.metal),
    crackle: lerp(0.2, 1.3, e.burble * 0.5 + e.drive * 0.5),
  };
}

const MIX_KEY = 'charcars.mix';
export const MIX_DEFAULT = { music: 0.45, amb: 0.6, sfx: 0.8, engine: 1 };

// ------------------------------------------------------------------ the janitor
// Every one-shot sound (a click, a whoosh, a bird, the starter, the engine itself) plays through a
// small chain of gains and filters plugged into the mix. When its sources end, the chain must be
// unplugged too: Safari keeps processing anything still connected, even silence, so left alone they
// pile up (a few hundred per car swap, a few every second from the ambience) until the phone chokes.
// So connections are recorded, and when a source ends it is unplugged, then every node downstream of
// it that has no other input left, as far as the long-lived nodes (the buses, the reverb, the music
// and ambience outputs), which are made inside keepNodes() and never swept.
const KEEP = { depth: 0 };
export function keepNodes(fn) { KEEP.depth++; try { return fn(); } finally { KEEP.depth--; } }
if (typeof AudioNode !== 'undefined' && !AudioNode.prototype.__janitor) {
  const P = AudioNode.prototype, conn = P.connect, disc = P.disconnect;
  P.__janitor = true;
  P.connect = function (dst, ...a) {
    const r = conn.call(this, dst, ...a);
    if (dst instanceof AudioNode) { (this.__out || (this.__out = new Set())).add(dst); (dst.__in || (dst.__in = new Set())).add(this); }
    return r;
  };
  P.disconnect = function (...a) {
    const r = disc.apply(this, a);
    if (this.__out) {
      if (a[0] instanceof AudioNode) { this.__out.delete(a[0]); if (a[0].__in) a[0].__in.delete(this); }
      else if (!a.length) { for (const d of this.__out) if (d.__in) d.__in.delete(this); this.__out.clear(); }
    }
    return r;
  };
  const sweep = (n) => {
    const outs = n.__out ? [...n.__out] : [];
    try { n.disconnect(); } catch { /* already */ }
    for (const d of outs) {
      if (d.__keep || (d.__in && d.__in.size) || d instanceof AudioDestinationNode) continue;
      if (typeof AudioScheduledSourceNode !== 'undefined' && d instanceof AudioScheduledSourceNode) continue;
      sweep(d);
    }
  };
  // buffer sources have a start() of their own, so both are hooked
  const protos = new Set([typeof AudioScheduledSourceNode !== 'undefined' && AudioScheduledSourceNode.prototype,
    typeof AudioBufferSourceNode !== 'undefined' && AudioBufferSourceNode.prototype,
    typeof OscillatorNode !== 'undefined' && OscillatorNode.prototype].filter(Boolean));
  for (const S of protos) {
    if (!Object.prototype.hasOwnProperty.call(S, 'start')) continue;
    const start = S.start;
    S.start = function (...a) { if (!this.__swept) { this.__swept = true; this.addEventListener('ended', () => sweep(this)); } return start.apply(this, a); };
  }
  // nodes made while keepNodes() runs are long-lived
  const BA = (typeof BaseAudioContext !== 'undefined' ? BaseAudioContext : (window.AudioContext || window.webkitAudioContext)).prototype;
  for (const k of ['createGain', 'createBiquadFilter', 'createDelay', 'createWaveShaper', 'createStereoPanner', 'createConvolver', 'createDynamicsCompressor', 'createPanner', 'createChannelMerger', 'createChannelSplitter']) {
    const f = BA[k]; if (!f) continue;
    BA[k] = function (...a) { const n = f.apply(this, a); if (KEEP.depth) n.__keep = true; return n; };
  }
}

export class EngineAudio {
  constructor() {
    this.ctx = null;
    this.muted = false; try { localStorage.removeItem('charcars.muted'); } catch { /* ignore */ }   // no mute button any more
    this.running = false;
    this.borrowed = false;   // running only for a car swap or a preview, not because the player started it
    this.rpm = 900; this.target = 900;
    this.engine = enginePreset('hatch');
    this.V = voiceOf(this.engine);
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
    keepNodes(() => this._initNodes());
  }
  _initNodes() {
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

  // new settings: applied live while it runs (a short glide, so dragging a fader sounds smooth)
  setEngine(E) {
    this.engine = { ...E };
    const V = this.V = voiceOf(E);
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
    if (!this.cranking) this.out.gain.setTargetAtTime(V.gain, t, 0.08);
    if (this.target < this.V.idle + 900) this.target = V.idle;
  }

  setMuted(m) {
    this.muted = m; localStorage.setItem('charcars.muted', m ? '1' : '0');
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.03);
  }

  // Start the engine. With crank (the default) the starter motor turns it over first and it fires up
  // after a moment; the promise resolves once it has caught. Without, it is simply running (a car
  // arriving in the bay).
  // borrow: the app wants the sound for a moment and will switch it off again; a start by the player
  // makes the engine theirs, and it stays on
  async start({ crank = true, borrow = false } = {}) {
    await this.unlock();
    clearTimeout(this._previewT);
    if (this.running) { if (!borrow) this.borrowed = false; return this._caught; }
    this.borrowed = borrow; this._toned = null;
    const ctx = this.ctx, V = this.V;
    this.running = true;
    // Firing pulse train: sawtooth + square at firing frequency, sub-harmonic burble and a high
    // harmonic for the screamers
    this.oA = ctx.createOscillator(); this.oA.type = 'sawtooth';
    this.oB = ctx.createOscillator(); this.oB.type = 'square';
    this.oSub = ctx.createOscillator(); this.oSub.type = 'triangle';
    this.oHi = ctx.createOscillator(); this.oHi.type = 'sawtooth';
    // once per crank turn: the uneven, loping pulse under a big-cam or cross-plane idle
    this.oCr = ctx.createOscillator(); this.oCr.type = 'sawtooth';
    this.gCr = ctx.createGain(); this.gCr.gain.value = 0;
    this.oCr.connect(this.gCr);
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
    // after the voice: a level and a pan the car swap uses to drive the sound across
    this.vol = ctx.createGain(); this.vol.gain.value = 1;
    this.pan = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
    // AM wobble for idle lumpiness, and a slow pitch lope for race cams
    this.lfo = ctx.createOscillator(); this.lfo.frequency.value = 7;
    this.lfoG = ctx.createGain(); this.lfoG.gain.value = 0.25;
    this.lfo.connect(this.lfoG).connect(this.gA.gain);
    this.cam = ctx.createOscillator(); this.cam.type = 'triangle'; this.cam.frequency.value = 0.9 + V.lump * 1.4;
    this.camG = ctx.createGain(); this.camG.gain.value = 0;
    for (const o of [this.oA, this.oB, this.oSub, this.oHi, this.oCr]) this.cam.connect(this.camG).connect(o.detune);
    // intake / exhaust noise
    this.nz = ctx.createBufferSource(); this.nz.buffer = this.noiseBuf; this.nz.loop = true;
    this.nzF = ctx.createBiquadFilter(); this.nzF.type = 'bandpass'; this.nzF.Q.value = 0.8;
    this.nzG = ctx.createGain(); this.nzG.gain.value = 0.02;
    // turbo whistle
    this.wh = ctx.createOscillator(); this.wh.type = 'sine';
    this.whG = ctx.createGain(); this.whG.gain.value = 0;
    this.oA.connect(this.gA).connect(this.pre); this.oB.connect(this.gB).connect(this.pre);
    this.oSub.connect(this.gSub).connect(this.pre); this.oHi.connect(this.gHi).connect(this.pre);
    this.gCr.connect(this.pre);
    const tone = this.pre.connect(this.shaper).connect(this.lp).connect(this.body).connect(this.honk).connect(this.hs);
    tone.connect(this.out);
    tone.connect(this.comb); this.comb.connect(this.combLp).connect(this.combFb).connect(this.comb);
    this.comb.connect(this.combWet).connect(this.out);
    this.nz.connect(this.nzF).connect(this.nzG).connect(this.out);
    this.out.connect(this.vol).connect(this.pan).connect(this.bus.engine);
    this.wh.connect(this.whG).connect(this.vol);
    this._osc = [this.oA, this.oB, this.oSub, this.oHi, this.oCr, this.lfo, this.cam, this.nz, this.wh];
    this._chain = [this.gCr, this.gA, this.gB, this.gSub, this.gHi, this.pre, this.lp, this.body, this.honk, this.hs, this.comb, this.combFb, this.combLp, this.combWet, this.out, this.vol, this.pan, this.lfoG, this.camG, this.nzF, this.nzG, this.whG];
    for (const o of this._osc) o.start();
    const caughtAt = crank ? this._starter() : 0;
    this.cranking = !!crank;
    // it catches with a flare of revs, then drops to tickover
    this.rpm = crank ? V.idle * 0.3 : V.idle + 600; this.target = crank ? V.idle * 0.3 : V.idle;
    this._tone();
    this._tick();
    if (!crank) { this.out.gain.setTargetAtTime(V.gain, ctx.currentTime, 0.08); this._caught = Promise.resolve(); return this._caught; }
    this._caught = new Promise((res) => {
      this._catchT = setTimeout(() => {
        if (!this.running) return res();
        this.cranking = false;
        const t = this.ctx.currentTime;
        this.out.gain.cancelScheduledValues(t); this.out.gain.setValueAtTime(0, t); this.out.gain.linearRampToValueAtTime(this.V.gain, t + 0.04);
        this.rpm = this.V.idle * 0.7; this.target = Math.min(this.V.max * 0.6, this.V.idle + 1300);
        setTimeout(() => { if (this.running && !this._held && this.target > this.V.idle) this.target = this.V.idle; }, 260);
        res();
      }, caughtAt * 1000);
    });
    return this._caught;
  }

  // The starter motor: a geared whine that labours through each compression stroke (chugs at the
  // cranking rate), a solenoid clack at the start. Bigger engines crank a touch longer and slower.
  // Returns the seconds until the engine catches.
  _starter() {
    const ctx = this.ctx, t0 = ctx.currentTime + 0.02, V = this.V;
    const dur = 0.55 + Math.min(0.35, V.cyl * 0.03) + Math.random() * 0.15;
    const chug = Math.max(3, 8.5 - V.cyl * 0.35);   // compression pulses a second
    const out = ctx.createGain(); out.gain.value = 0.9; out.connect(this.bus.engine);
    // solenoid
    this._burst(0.05, 2400, 0.25, 'bandpass', t0);
    // motor whine: two gear tones, rising a little as it spins up
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.11, t0 + 0.05);
    g.gain.setValueAtTime(0.11, t0 + dur - 0.05); g.gain.exponentialRampToValueAtTime(0.001, t0 + dur + 0.12);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.9;
    g.connect(bp).connect(out);
    for (const [type, f0, f1, a] of [['sawtooth', 95, 130, 0.7], ['square', 380, 520, 0.18], ['sine', 1150, 1500, 0.12]]) {
      const o = ctx.createOscillator(); o.type = type;
      o.frequency.setValueAtTime(f0, t0); o.frequency.linearRampToValueAtTime(f1, t0 + dur);
      const og = ctx.createGain(); og.gain.value = a; o.connect(og).connect(g); o.start(t0); o.stop(t0 + dur + 0.15);
    }
    // the labouring: amplitude dips with each compression stroke
    const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.setValueAtTime(chug, t0); lfo.frequency.linearRampToValueAtTime(chug * 1.35, t0 + dur);
    const lg = ctx.createGain(); lg.gain.value = 0.06; lfo.connect(lg).connect(g.gain); lfo.start(t0); lfo.stop(t0 + dur + 0.15);
    // and a low chuff from the engine itself on each stroke
    const nz = ctx.createBufferSource(); nz.buffer = this.noiseBuf; nz.loop = true;
    const nf = ctx.createBiquadFilter(); nf.type = 'lowpass'; nf.frequency.value = 260;
    const ng = ctx.createGain(); ng.gain.setValueAtTime(0, t0); ng.gain.linearRampToValueAtTime(0.14, t0 + 0.08); ng.gain.setValueAtTime(0.14, t0 + dur - 0.05); ng.gain.linearRampToValueAtTime(0, t0 + dur + 0.05);
    const lg2 = ctx.createGain(); lg2.gain.value = 0.13; lfo.connect(lg2).connect(ng.gain);
    nz.connect(nf).connect(ng).connect(out); nz.start(t0, Math.random()); nz.stop(t0 + dur + 0.1);
    return dur + 0.02;
  }

  // the car swap: pan the engine across and set its level (seconds to get there)
  sweep(pan, level, dur) {
    if (!this.running) return;
    const t = this.ctx.currentTime;
    if (this.pan.pan) { this.pan.pan.cancelScheduledValues(t); this.pan.pan.setValueAtTime(this.pan.pan.value, t); this.pan.pan.linearRampToValueAtTime(pan, t + dur); }
    this.vol.gain.cancelScheduledValues(t); this.vol.gain.setValueAtTime(this.vol.gain.value, t); this.vol.gain.linearRampToValueAtTime(level, t + dur);
  }
  place(pan, level) {
    if (!this.running) return;
    const t = this.ctx.currentTime;
    if (this.pan.pan) { this.pan.pan.cancelScheduledValues(t); this.pan.pan.setValueAtTime(pan, t); }
    this.vol.gain.cancelScheduledValues(t); this.vol.gain.setValueAtTime(level, t);
  }
  // hold the revs at a fraction of the redline (the car swap's pull-away)
  hold(frac) { if (this.running && !this.cranking) this.target = this.V.idle + (this.V.max - this.V.idle) * frac; }

  stop() {
    clearTimeout(this._previewT); clearTimeout(this._catchT);
    if (!this.running) return;
    this.cranking = false;
    const ctx = this.ctx, t = ctx.currentTime;
    this.out.gain.setTargetAtTime(0, t, 0.12); this.whG.gain.setTargetAtTime(0, t, 0.1);
    // once it has faded, stop the voice and unplug every node this start made. The waveshaper is
    // shared by every start, so without this each start's filter chain (and its feedback comb) stayed
    // wired to it and kept being processed, silently, for good: a few quick car swaps stacked up
    // enough of them to drag the whole phone down
    const nodes = this._osc, chain = this._chain, lp = this.lp;
    setTimeout(() => {
      nodes.forEach((o) => { try { o.stop(); } catch { /* already stopped */ } });
      try { this.shaper.disconnect(lp); } catch { /* not connected */ }
      for (const n of [...nodes, ...chain]) { try { n.disconnect(); } catch { /* already */ } }
    }, 700);
    this.running = false; this.borrowed = false; this.target = 0;
    cancelAnimationFrame(this._raf);
    this.onRpm(0);
  }

  _tone() {
    const t = this.ctx.currentTime, r = this.rpm, V = this.V, T = this._toned;
    // steady revs need no new automation: a dozen events every frame add up on the audio thread
    if (T && T.V === V && T.turbo === this.turbo && Math.abs(T.r - r) < r * 0.0015) return;
    this._toned = { r, V, turbo: this.turbo };
    const fire = r / 60 * V.cyl / 2; // 4-stroke: each cylinder fires every other turn
    this.oA.frequency.setTargetAtTime(fire, t, 0.02);
    this.oB.frequency.setTargetAtTime(fire * 2.01, t, 0.02);
    this.oSub.frequency.setTargetAtTime(fire / 2, t, 0.02);
    this.oHi.frequency.setTargetAtTime(fire * 3.02, t, 0.02);
    this.oCr.frequency.setTargetAtTime(r / 120, t, 0.02);
    const idleness = Math.max(0, 1 - (r - V.idle) / Math.max(1500, (V.max - V.idle) * 0.35));   // 1 at idle, 0 once revving
    this.gCr.gain.setTargetAtTime(V.crank * (0.12 + 0.5 * idleness) * (V.cyl >= 3 ? 1 : 0.3), t, 0.05);
    this.lfo.frequency.setTargetAtTime(3 + r / 900, t, 0.05);
    this.lfoG.gain.setTargetAtTime(Math.max(0.03, (0.18 + V.lump * 0.45) * idleness), t, 0.05);
    this.camG.gain.setTargetAtTime(V.lump * 70 * idleness, t, 0.1);
    this.lp.frequency.setTargetAtTime(220 + r * (0.3 + V.open * 0.75), t, 0.03);
    this.nzF.frequency.setTargetAtTime(400 + r * 0.6, t, 0.05);
    this.nzG.gain.setTargetAtTime(V.noise + r / 120000, t, 0.05);
    if (this.turbo) {
      const boost = Math.max(0, Math.min(1.2, (r - V.idle - 1600) / Math.max(2000, V.max - V.idle - 2000)));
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
      const popAt = V.idle + (V.max - V.idle) * 0.35;
      if (!up && this.target <= V.idle + 300 && prev > popAt && this.rpm <= popAt) this._overrun();
      this._tone();
      this.onRpm(this.rpm);
      this._raf = requestAnimationFrame(step);
    };
    step();
  }

  throttle(on) {
    if (!this.running) return;
    clearTimeout(this._previewT);
    if (on) this.borrowed = false;   // a foot on the pedal: it's the player's now
    if (this.cranking) { this._caught.then(() => this.throttle(on && this._held)); this._held = on; return; }
    this._held = on;
    this.target = on ? this.V.max : this.V.idle;
    if (!on && this.rpm > this.V.idle + (this.V.max - this.V.idle) * 0.3) {
      if (this.turbo) this.flutter();
      this._lift = performance.now();
    }
  }

  blip(to = 0.72) {
    if (!this.running || this.cranking) return;
    const V = this.V;
    this.target = V.idle + (V.max - V.idle) * to;
    setTimeout(() => { if (this.running) { this.target = this.V.idle; if (this.rpm > V.idle + (V.max - V.idle) * 0.3 && this.turbo) this.flutter(); } }, 240);
  }

  // Hear a tip without leaving the engine running: start, blip twice, then switch off again
  async preview() {
    const was = this.running && !this.borrowed;   // (a preview still running from the last tap isn't the player's)
    await this.start({ borrow: !was });
    if (!this.running) return;
    setTimeout(() => this.blip(0.7), was ? 0 : 450);
    setTimeout(() => this.blip(0.85), was ? 700 : 1300);
    if (!was) { clearTimeout(this._previewT); this._previewT = setTimeout(() => { this.stop(); this.onPreviewEnd?.(); }, 3400); }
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
