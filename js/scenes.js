// Backdrops. Each builder returns { group, envScene, background, fog, exposure }.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ATMO } from './scenekit.js';
import { buildFujiGen, drain } from './scene-fuji.js';
import { buildWorkshopGen } from './scene-workshop.js';
import { buildWhiltonGen } from './scene-whilton.js';
import { buildHomeGen } from './scene-home.js';

export const SCENES = [
  { id: 'workshop', name: 'Workshop', note: 'Studio bay, LED ceiling', ready: true },
  { id: 'fuji', name: 'Mount Fuji pass', note: 'Mountain road at golden hour', ready: true },
  { id: 'whilton', name: 'Whilton Mill', note: 'Junior circuit, pit straight', ready: true },
  { id: 'home', name: 'Home', note: 'On the drive', ready: true },
  { id: 'silverstone', name: 'Silverstone', note: 'Planned for a later version', ready: false },
  { id: 'london', name: 'London', note: 'Planned for a later version', ready: false },
];

function tex(w, h, draw, rep = 1) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = 8;
  return t;
}

function rng(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }

// ------------------------------------------------------------------ Fuji pass
const SKY_UNIFORMS = {
  sunDir: { value: new THREE.Vector3(-0.5, 0.35, 0.7).normalize() }, moonDir: { value: new THREE.Vector3(0.5, 0.6, -0.6).normalize() },
  zen: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, gnd: { value: new THREE.Color() }, sunCol: { value: new THREE.Color() },
  sunVis: { value: 1 }, moonVis: { value: 0 }, night: { value: 0 },
  fogc: ATMO.aFogCol, cloudLit: { value: new THREE.Color(1, 1, 1) }, cloudDark: { value: new THREE.Color(0.5, 0.55, 0.6) }, cover: { value: 0 },
};
let skyMat = null;
function skyMaterial() {
  if (skyMat) return skyMat;
  skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: SKY_UNIFORMS,
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize((modelMatrix*vec4(position,1.)).xyz - cameraPosition); gl_Position = projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); gl_Position.z = gl_Position.w; }',
    fragmentShader: `varying vec3 vD; uniform vec3 sunDir, moonDir, zen, hor, gnd, sunCol, fogc, cloudLit, cloudDark; uniform float sunVis, moonVis, night, cover;
      float hash(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(h2(i), h2(i + vec2(1., 0.)), f.x), mix(h2(i + vec2(0., 1.)), h2(i + vec2(1.)), f.x), f.y); }
      float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * vn(p); p = p * 2.03 + vec2(1.7, 9.2); a *= .5; } return s; }
      void main(){
        vec3 d = normalize(vD); float y = d.y;
        vec3 c = y > 0. ? mix(hor, zen, pow(smoothstep(0., 1., y), .5)) : mix(hor, gnd, smoothstep(0., -.12, y));
        float s = max(dot(d, sunDir), 0.);
        c += sunCol * (pow(s, 5.) * .16 + pow(s, 40.) * .5) * max(sunVis, .15);
        c += sunCol * smoothstep(.99945, .9997, s) * 16. * sunVis * smoothstep(-.02, .01, y);
        float m = max(dot(d, moonDir), 0.);
        c += vec3(.85, .9, 1.) * smoothstep(.99955, .99972, m) * 2.2 * moonVis;
        c += vec3(.35, .45, .7) * (pow(m, 90.) * .12 + pow(m, 12.) * .02) * moonVis;
        if (night > .01 && y > -.02) {
          vec3 q = d * 210.; vec3 id = floor(q); float h = hash(id);
          if (h > .972) {
            vec3 off = vec3(hash(id + 1.), hash(id + 2.), hash(id + 3.)) - .5;
            float dd = length(fract(q) - .5 - off * .5);
            float b = smoothstep(.24, 0., dd) * (.3 + pow((h - .972) / .028, 2.) * 1.4);
            c += mix(vec3(.75, .85, 1.), vec3(1., .9, .75), hash(id + 7.)) * b * 2.6 * night * smoothstep(-.02, .2, y);
          }
          // a faint band of the Milky Way
          float band = exp(-pow(dot(d, normalize(vec3(.35, .55, -.75))) * 3.2, 2.));
          c += vec3(.12, .13, .2) * band * night * .25 * (.6 + .4 * hash(floor(d * 60.)));
        }
        // a layer of broken cloud: flat, so it bunches up towards the horizon
        if (y > .0) {
          vec2 cp = d.xz / (y + .06) * .9 + vec2(3.1, 7.4);
          float n = fbm(cp * .55) * .75 + fbm(cp * 2.1 + 4.) * .25;
          float cov = smoothstep(.5 - cover * .3, .72 - cover * .2, n) * smoothstep(.0, .08, y) * (1. - smoothstep(.55, .9, y) * .7 * (1. - cover));
          float wisp = smoothstep(.55, .8, fbm(vec2(cp.x * .25, cp.y * 1.6) + 11.)) * .45 * smoothstep(.02, .3, y);
          float a = max(cov, wisp);
          float lit = pow(max(dot(d, sunDir), 0.), 3.) * sunVis;
          float thick = smoothstep(.55, .85, n);
          vec3 cc = mix(cloudLit, cloudDark, thick * .7) + sunCol * lit * (1. - thick) * .9;
          c = mix(c, cc, a * .9);
        }
        // aerial haze at the horizon, matching the land's
        c = mix(c, fogc + sunCol * pow(max(dot(d, sunDir), 0.), 8.) * .3 * sunVis, exp(-max(y, 0.) * 16.) * .82);
        if (y < 0.) c = mix(fogc, gnd, smoothstep(0., -.3, y) * .5);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return skyMat;
}

// Whilton Mill: the same sky and outdoor light as Fuji, a softer English haze and more cloud
function* whiltonGen(renderer) {
  const sky = new THREE.Mesh(new THREE.SphereGeometry(5600, 48, 24), skyMaterial());
  sky.name = 'Sky'; sky.frustumCulled = false;
  const s = yield* buildWhiltonGen(renderer, sky);
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMaterial()));
  const egM = new THREE.MeshBasicMaterial({ color: 0x3a4030 });
  const eg = new THREE.Mesh(new THREE.CircleGeometry(48, 32), egM);
  eg.rotation.x = -Math.PI / 2; eg.position.y = -1; envScene.add(eg);
  // a ring of trees, lower than Fuji's hills, and the clubhouse's red block on one side
  const hillM = new THREE.MeshBasicMaterial({ color: 0x2c3a2c, side: THREE.BackSide });
  const hp = [];
  for (let i = 0; i <= 64; i++) { const a = i / 64 * Math.PI * 2; hp.push(Math.cos(a) * 46, -1, Math.sin(a) * 46, Math.cos(a) * 46, 3 + 2.5 * Math.abs(Math.sin(a * 5.3 + 1)) + 1.5 * Math.abs(Math.sin(a * 13.1)), Math.sin(a) * 46); }
  const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(hp, 3));
  const hi = []; for (let i = 0; i < 64; i++) { const k = i * 2; hi.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } hg.setIndex(hi);
  envScene.add(new THREE.Mesh(hg, hillM));
  const club = new THREE.Mesh(new THREE.BoxGeometry(4, 8, 30), new THREE.MeshBasicMaterial({ color: 0x5a1a1a }));
  club.position.set(-30, 3, 8); envScene.add(club);
  return { group: s.group, envScene, background: null, fog: null, exposure: 1.05, cloudCover: 0.45, rig: { ...s.rig, egM, hillM },
    atmo: { fog: new THREE.Color(0xc8d0d8), sun: new THREE.Color(1, 0.85, 0.7), dir: new THREE.Vector3(0, 0.3, 1).normalize(), density: 0.0006, fall: 0.004, glow: 0.4 } };
}

// Home: the same sky and light again, an autumn haze down the valley, the sun turned to light the drive
function* homeGen(renderer) {
  const sky = new THREE.Mesh(new THREE.SphereGeometry(5600, 48, 24), skyMaterial());
  sky.name = 'Sky'; sky.frustumCulled = false;
  const s = yield* buildHomeGen(renderer, sky);
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMaterial()));
  const egM = new THREE.MeshBasicMaterial({ color: 0x3a4030 });
  const eg = new THREE.Mesh(new THREE.CircleGeometry(48, 32), egM);
  eg.rotation.x = -Math.PI / 2; eg.position.y = -1; envScene.add(eg);
  // rooftops and trees all round, lower towards the valley
  const hillM = new THREE.MeshBasicMaterial({ color: 0x2c3a2c, side: THREE.BackSide });
  const hp = [];
  for (let i = 0; i <= 64; i++) { const a = i / 64 * Math.PI * 2; hp.push(Math.cos(a) * 46, -1, Math.sin(a) * 46, Math.cos(a) * 46, 2 + 4 * Math.abs(Math.sin(a * 4.3 + 1)) * (0.6 + 0.4 * Math.cos(a - 0.5)), Math.sin(a) * 46); }
  const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(hp, 3));
  const hi = []; for (let i = 0; i < 64; i++) { const k = i * 2; hi.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } hg.setIndex(hi);
  envScene.add(new THREE.Mesh(hg, hillM));
  const brickM = new THREE.MeshBasicMaterial({ color: 0x5a2a20 });
  for (const [x, z, w, d] of [[20, 4, 8, 9], [0, 12, 7, 6], [-12, 2, 8, 9]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, 8, d), brickM); b.position.set(x, 3, z); envScene.add(b); }
  return { group: s.group, envScene, background: null, fog: null, exposure: 1.05, cloudCover: 0.55, sunAz: 75, rig: { ...s.rig, egM, hillM },
    atmo: { fog: new THREE.Color(0xc8d0d8), sun: new THREE.Color(1, 0.85, 0.7), dir: new THREE.Vector3(0, 0.3, 1).normalize(), density: 0.00013, fall: 0.003, glow: 0.45 } };
}

function* fujiGen(renderer) {
  const sky = new THREE.Mesh(new THREE.SphereGeometry(5600, 48, 24), skyMaterial());
  sky.name = 'Sky'; sky.frustumCulled = false;
  const s = yield* buildFujiGen(renderer, sky);
  // reflections: sky, a dark ring of hills and the road
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMaterial()));
  const egM = new THREE.MeshBasicMaterial({ color: 0x3a4030 });
  const eg = new THREE.Mesh(new THREE.CircleGeometry(48, 32), egM);
  eg.rotation.x = -Math.PI / 2; eg.position.y = -1; envScene.add(eg);
  const hillM = new THREE.MeshBasicMaterial({ color: 0x2c3a2c, side: THREE.BackSide });
  const hp = [];
  for (let i = 0; i <= 64; i++) { const a = i / 64 * Math.PI * 2; hp.push(Math.cos(a) * 46, -1, Math.sin(a) * 46, Math.cos(a) * 46, 2 + 3 * Math.abs(Math.sin(a * 3.1 + 1)) + 2 * Math.abs(Math.sin(a * 7.3)), Math.sin(a) * 46); }
  const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(hp, 3));
  const hi = []; for (let i = 0; i < 64; i++) { const k = i * 2; hi.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } hg.setIndex(hi);
  envScene.add(new THREE.Mesh(hg, hillM));
  // after dark the lit teahouse, vending machines and lay-by lamp show in the car's paint
  const lampPanels = [[14, 1.7, 17.5, 8, 2.1, 1.0, 0.5, 0.2, 2.6], [16.6, 1.0, 12, 3.2, 1.8, 0.6, 0.82, 1, 3.2], [8.9, 5.7, -1.4, 1.4, 0.7, 1, 0.78, 0.48, 9]].map(([x, y, z, w, h, r, gg, b, k]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0.8, 0); m.visible = false; envScene.add(m);
    return { m, c: new THREE.Color(r, gg, b).multiplyScalar(k) };
  });
  const onLight = ({ el, day, rig }) => {
    const night = 1 - THREE.MathUtils.smoothstep(el, -3, 5); s.X.night.value = night;
    for (const p of lampPanels) { p.m.visible = night > 0.01; p.m.material.color.copy(p.c).multiplyScalar(night); }
    rig.hemi.intensity *= 1 + 0.7 * night;      // moonlit haze, so the hills and Fuji still read
    s.life.setLight(night, day);
  };
  return { group: s.group, envScene, background: null, fog: null, exposure: 1.1, rig: { ...s.rig, egM, hillM }, onLight, hazeTint: new THREE.Color(0.8, 0.93, 1.1), life: s.life, ground: s.ground, solids: s.solids,
    atmo: { fog: new THREE.Color(0xd0d6e0), sun: new THREE.Color(1, 0.8, 0.6), dir: new THREE.Vector3(0, 0.3, 1).normalize(), density: 0.00016, fall: 0.0018, glow: 0.6 } };
}

// ------------------------------------------------------------------ lighting
// Colour temperature in kelvin to RGB (after Tanner Helland), normalised so 6500 K is white
function kelvin(k) {
  const t = k / 100; let r, g, b;
  if (t <= 66) { r = 255; g = 99.4708025861 * Math.log(t) - 161.1195681661; b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307; }
  else { r = 329.698727446 * Math.pow(t - 60, -0.1332047592); g = 288.1221695283 * Math.pow(t - 60, -0.0755148492); b = 255; }
  const c = new THREE.Color().setRGB(Math.min(255, Math.max(0, r)) / 255, Math.min(255, Math.max(0, g)) / 255, Math.min(255, Math.max(0, b)) / 255, THREE.SRGBColorSpace);
  const w = new THREE.Color().setRGB(1, 0.9937, 0.9813, THREE.SRGBColorSpace);   // 6500 K
  return new THREE.Color(c.r / w.r, c.g / w.g, c.b / w.b);
}
export const LIGHT_COLOURS = [
  { id: 'none', name: 'White', hex: null },
  { id: 'orange', name: 'Orange', hex: 0xff842b }, { id: 'red', name: 'Red', hex: 0xff2a2a }, { id: 'pink', name: 'Pink', hex: 0xff3fa8 },
  { id: 'purple', name: 'Purple', hex: 0x8a4dff }, { id: 'blue', name: 'Blue', hex: 0x2f6bff }, { id: 'cyan', name: 'Cyan', hex: 0x20d4ff }, { id: 'green', name: 'Green', hex: 0x2cff7a },
];
export const LIGHT_DEFAULT = { temp: 6500, colour: 'none', amount: 0.7, bright: 1, time: 16.75 };

// sky and light keyframes by the sun's elevation (degrees); colours are sRGB
const SKY_KEYS = [
  { el: -18, zen: 0x03050c, hor: 0x0a0e1c, gnd: 0x04050a, fog: 0x080b16, hemi: 0x24304c, hemiI: 0.16, sun: 0xff5a20, exp: 1.65 },
  { el: -8, zen: 0x0f1a3a, hor: 0x3a3a62, gnd: 0x101320, fog: 0x232742, hemi: 0x45507a, hemiI: 0.32, sun: 0xff5a20, exp: 1.55 },
  { el: -3, zen: 0x22346a, hor: 0x9a6a86, gnd: 0x2a2630, fog: 0x6a5a72, hemi: 0x7a7aa8, hemiI: 0.55, sun: 0xff6a2a, exp: 1.4 },
  { el: 1, zen: 0x3a5a96, hor: 0xff9a5c, gnd: 0x4a3f40, fog: 0xc48a70, hemi: 0xb9b4cf, hemiI: 0.8, sun: 0xff7a3a, exp: 1.2 },
  { el: 7, zen: 0x4778cc, hor: 0xffcc9e, gnd: 0x8c8c94, fog: 0xd9c8bc, hemi: 0xcfe0ff, hemiI: 1.1, sun: 0xffb070, exp: 1.1 },
  { el: 20, zen: 0x4a7ed6, hor: 0xc9d6ea, gnd: 0x8c8f96, fog: 0xd6dae2, hemi: 0xcfe0ff, hemiI: 1.3, sun: 0xffe0bb, exp: 1.05 },
  { el: 62, zen: 0x3b72d9, hor: 0xb8cfee, gnd: 0x90949c, fog: 0xd0dbe8, hemi: 0xd8e6ff, hemiI: 1.4, sun: 0xfff4e6, exp: 1.0 },
];
function skyAt(el) {
  let i = 0; while (i < SKY_KEYS.length - 2 && el > SKY_KEYS[i + 1].el) i++;
  const a = SKY_KEYS[i], b = SKY_KEYS[i + 1];
  const k = THREE.MathUtils.clamp((el - a.el) / (b.el - a.el), 0, 1), e = k * k * (3 - 2 * k);
  const col = (n) => new THREE.Color(a[n]).lerp(new THREE.Color(b[n]), e);   // Color(hex) is linear
  const num = (n) => a[n] + (b[n] - a[n]) * e;
  return { zen: col('zen'), hor: col('hor'), gnd: col('gnd'), fog: col('fog'), hemi: col('hemi'), sun: col('sun'), hemiI: num('hemiI'), exp: num('exp') };
}
export function timeLabel(h) {
  const hh = Math.floor(h) % 24, mm = Math.round((h - Math.floor(h)) * 60 / 5) * 5;
  const el = sunElevation(h);
  const name = el < -10 ? 'Night' : el < -3 ? (h < 12 ? 'Before dawn' : 'Blue hour') : el < 2 ? (h < 12 ? 'Sunrise' : 'Sunset') : el < 14 ? (h < 12 ? 'Morning gold' : 'Golden hour') : el > 50 ? 'Midday' : h < 12 ? 'Morning' : 'Afternoon';
  return { clock: `${String(hh).padStart(2, '0')}:${String(mm % 60).padStart(2, '0')}`, name };
}
export function sunElevation(h) { return 62 * Math.sin(Math.PI * (h - 6) / 12); }
// builders are step generators: set() runs one to the end at once, buildAll() (the launch) steps through
// it with a pause between steps so the loading ring keeps updating
const BUILDERS = { workshop: buildWorkshopGen, fuji: fujiGen, whilton: whiltonGen, home: homeGen };

export class Backdrops {
  constructor(renderer, scene) {
    this.renderer = renderer; this.scene = scene;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.cache = {};
    this.current = null;
  }

  // fade: seconds to cross-fade from the scene on show (renderFade() draws both while it runs)
  set(id, fade = 0) {
    if (!BUILDERS[id]) id = 'workshop';
    this._pendingId = id;
    const prev = this.current ? { s: this.current, exposure: this.renderer.toneMappingExposure } : null;
    if (this.current) this.scene.remove(this.current.group);
    let s = this.cache[id];
    if (!s) {
      s = this._finish(id, drain(this._building && this._building.id === id ? this._building.it : BUILDERS[id](this.renderer)));
    }
    this.scene.add(s.group);
    this._useAtmo(s);
    this.renderer.shadowMap.needsUpdate = true;
    this.scene.environment = s.env;
    this.scene.background = s.background;
    this.scene.fog = s.fog;
    this.current = s; this.id = id;
    if (this.light) this.applyLight(this.light, true);
    this.renderer.toneMappingExposure = s.exposure;
    this.fade = fade && prev && prev.s !== s ? { from: prev, k: 0, last: 0, dur: fade } : null;
    if (this.onSet) this.onSet();
    return s;
  }

  // Build every backdrop now (the launch's loading screen), a step at a time so the page can breathe
  async buildAll(onStep, gate = () => new Promise((res) => setTimeout(res, 0))) {
    for (const id of Object.keys(BUILDERS)) {
      if (this.cache[id]) continue;
      const it = BUILDERS[id](this.renderer);
      let r;
      while (!(r = it.next()).done) { if (onStep) onStep(id); await gate(); }
      this._finish(id, r.value);
    }
  }

  // the atmosphere uniforms are shared: each scene keeps its own values, put in place before drawing
  _useAtmo(s) {
    const a = s && s.atmo; if (!a) return;
    ATMO.aFogCol.value.copy(a.fog); ATMO.aSunCol.value.copy(a.sun); ATMO.aSunDir.value.copy(a.dir);
    ATMO.aDensity.value = a.density; ATMO.aFall.value = a.fall; ATMO.aGlow.value = a.glow;
  }

  _finish(id, s) {
    this._setEnv(s, s.envScene === 'room' ? this.pmrem.fromScene(new RoomEnvironment(), 0.04) : this.pmrem.fromScene(s.envScene, 0.02));
    this.cache[id] = s;
    return s;
  }

  // give a scene its environment map and free the last one. (The render target has to be disposed:
  // disposing its texture frees nothing, and at 6 MB a scene change that filled the phone's memory)
  _setEnv(s, rt) {
    const old = s.envRT;
    s.envRT = rt; s.env = rt.texture;
    if (old) old.dispose();
  }

  // free what only the scenes off show and the cross-fade were using; it is all made again when needed
  trim() {
    if (this._rt) this._rt.dispose();
    for (const s of Object.values(this.cache)) {
      if (s === this.current) continue;
      s.group.traverse((o) => { if (o.isLight && o.shadow && o.shadow.map) { o.shadow.map.dispose(); o.shadow.map = null; } });
    }
  }

  // Cross-fade between two backdrops, live: the old scene (with the car lit by its lights) is drawn
  // into a target, the new one to the screen, and the old one laid over it, fading out. Both follow
  // the camera, so light and scenery change while the camera moves. Returns false once it is over.
  renderFade(camera) {
    const f = this.fade; if (!f) return false;
    // advance by frame time, at most 1/30 s a frame, so a slow first frame (shaders compiling) never
    // eats the fade
    const now = performance.now();
    if (f.last) f.k += Math.min(now - f.last, 33) / 1000 / f.dur;
    f.last = now;
    const k = f.k;
    if (k >= 1) { this.fade = null; this.trim(); return false; }
    const r = this.renderer, S = this.scene, cur = this.current, A = f.from.s;
    const size = r.getDrawingBufferSize(new THREE.Vector2());
    if (!this._rt) {
      this._rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
      this._fq = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
        uniforms: { tex: { value: null }, a: { value: 1 }, gain: { value: 1 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
        fragmentShader: `uniform sampler2D tex; uniform float a, gain; varying vec2 vUv;
          void main(){ gl_FragColor = vec4(texture2D(tex, vUv).rgb * gain, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          }`,
        transparent: true, depthTest: false, depthWrite: false,
      }));
      this._fq.frustumCulled = false;
      this._fs = new THREE.Scene(); this._fs.add(this._fq);
      this._fc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    }
    if (this._rt.width !== size.x || this._rt.height !== size.y) this._rt.setSize(size.x, size.y);
    r.shadowMap.needsUpdate = true;
    const env = S.environment, bg = S.background, fog = S.fog;
    // the old scene, into the target
    S.remove(cur.group); S.add(A.group);
    S.environment = A.env; S.background = A.background; S.fog = A.fog;
    this._useAtmo(A);
    r.setRenderTarget(this._rt); r.render(S, camera);
    // the new scene, to the screen
    S.remove(A.group); S.add(cur.group);
    S.environment = env; S.background = bg; S.fog = fog;
    this._useAtmo(cur);
    r.shadowMap.needsUpdate = true;
    r.setRenderTarget(null); r.render(S, camera);
    // the old one over it, fading out (each at its own exposure)
    const u = this._fq.material.uniforms, e = k * k * (3 - 2 * k);
    u.tex.value = this._rt.texture; u.a.value = 1 - e; u.gain.value = f.from.exposure / (r.toneMappingExposure || 1);
    const ac = r.autoClear; r.autoClear = false; r.render(this._fs, this._fc); r.autoClear = ac;
    return true;
  }

  // light: { temp, colour, amount, bright } for the workshop, { time } (hours) outdoors (Fuji, Whilton, Home).
  // The environment map is rebuilt too (throttled), so reflections follow the light.
  applyLight(light, now = false) {
    this.light = { ...LIGHT_DEFAULT, ...light };
    const s = this.current; if (!s || !s.rig) return;
    if (this.id === 'workshop') this._workshopLight(s); else this._fujiLight(s);
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.toneMappingExposure = s.exposure;
    // (going back to a scene under the same light: its environment map still holds)
    if (s.envKey === JSON.stringify(this.light)) { this._envDirty = false; return; }
    this._envDirty = true;
    if (now) this._rebuildEnv(); else this._throttleEnv();
  }
  _workshopLight(s) {
    const L = this.light, { tubeM, hemi, key, rim } = s.rig;
    const c = kelvin(L.temp);
    const hue = LIGHT_COLOURS.find((x) => x.id === L.colour);
    if (hue && hue.hex != null) c.lerp(new THREE.Color(hue.hex), L.amount);
    this._wsColour = c.clone(); this._wsBright = L.bright;
    tubeM.color.copy(c).multiplyScalar(0.35 + 0.65 * L.bright);
    key.color.copy(c); key.intensity = 1.6 * L.bright;
    hemi.color.copy(c).lerp(new THREE.Color(0xdfe6ff), 0.25); hemi.intensity = 0.25 + 0.45 * L.bright;
    rim.color.copy(new THREE.Color(0xffb070)).lerp(c, 0.5); rim.intensity = 0.8 * L.bright;
    s.background.setHex(0x111215).lerp(c.clone().multiplyScalar(0.06), 0.35);
    if (s.rig.apply) s.rig.apply(c, L.bright);
    if (s.atmo) { s.atmo.fog.setHex(0x0f1013).lerp(c.clone().multiplyScalar(0.05 * L.bright), 0.5); this._useAtmo(s); }
    s.exposure = 1.0;
  }
  _fujiLight(s) {
    const h = this.light.time, el = sunElevation(h), rad = THREE.MathUtils.degToRad;
    const az = rad(43 + (s.sunAz || 0) + (h - 12) * 15);
    const sd = new THREE.Vector3(Math.cos(rad(el)) * Math.cos(az), Math.sin(rad(el)), Math.cos(rad(el)) * Math.sin(az));
    const mel = THREE.MathUtils.clamp(-el * 0.85, -30, 58), maz = az + Math.PI;
    const md = new THREE.Vector3(Math.cos(rad(mel)) * Math.cos(maz), Math.sin(rad(mel)), Math.cos(rad(mel)) * Math.sin(maz));
    const k = skyAt(el), U = SKY_UNIFORMS, r = s.rig;
    U.cover.value = s.cloudCover || 0;
    U.sunDir.value.copy(sd); U.moonDir.value.copy(md);
    U.zen.value.copy(k.zen); U.hor.value.copy(k.hor); U.gnd.value.copy(k.gnd); U.sunCol.value.copy(k.sun);
    const day = THREE.MathUtils.smoothstep(el, -2, 10);
    U.sunVis.value = THREE.MathUtils.smoothstep(el, -1.5, 1.5);
    U.night.value = THREE.MathUtils.smoothstep(-el, 4, 14);
    U.moonVis.value = THREE.MathUtils.smoothstep(mel, -3, 6) * THREE.MathUtils.smoothstep(-el, 0, 8);
    // one shadow-casting light: the sun while it is up, then the moon, so the car, rails, trees and
    // cliffs throw shadows that swing and stretch with the time of day, and fade with the light
    if (el > -1.5) {
      r.sun.position.copy(sd).multiplyScalar(100); r.sun.color.copy(k.sun); r.sun.intensity = 3.8 * day;
      r.moon.intensity = 0.5 * U.moonVis.value;
    } else {
      r.sun.position.copy(md).multiplyScalar(100); r.sun.color.copy(r.moon.color); r.sun.intensity = 0.5 * U.moonVis.value;
      r.moon.intensity = 0;
    }
    // shadows soften as the light gets low and weak (more sky light fills them)
    r.sun.shadow.intensity = 0.35 + 0.6 * THREE.MathUtils.smoothstep(el, 2, 25) * (el > -1.5 ? 1 : 0.4);
    r.hemi.color.copy(k.hemi); r.hemi.groundColor.copy(k.gnd).multiplyScalar(0.8); r.hemi.intensity = k.hemiI * (1 - 0.4 * day);   // by day the sun does more of the work, so shadows read
    r.fill.intensity = 0.5 * day;
    const lit = 0.15 + 0.85 * THREE.MathUtils.smoothstep(el, -8, 8);
    r.egM.color.setHex(0x3a4030).multiplyScalar(lit); r.hillM.color.setHex(0x2c3a2c).multiplyScalar(lit);
    // the atmosphere: haze takes the horizon's colour and glows towards the sun
    const A = s.atmo;
    A.fog.copy(k.fog).lerp(k.hor, 0.35);
    if (s.hazeTint) A.fog.multiply(new THREE.Color(1, 1, 1).lerp(s.hazeTint, day));
    A.sun.copy(k.sun).multiplyScalar(U.sunVis.value * 0.9 + 0.1 * day);
    A.dir.copy(sd);
    A.glow = 0.35 + 0.65 * (1 - THREE.MathUtils.smoothstep(el, 5, 35));
    this._useAtmo(s);
    U.cloudLit.value.copy(k.hor).lerp(new THREE.Color(1, 1, 1), 0.5 * day).multiplyScalar(0.35 + 0.75 * day + 0.15 * U.moonVis.value);
    U.cloudDark.value.copy(k.zen).lerp(k.hor, 0.4).multiplyScalar(0.55 + 0.2 * day);
    s.exposure = k.exp;
    if (s.onLight) s.onLight({ el, day, rig: r });
  }
  _throttleEnv() {
    if (this._envT) return;
    this._envT = setTimeout(() => { this._envT = null; if (this._envDirty) this._rebuildEnv(); }, 140);
  }
  _rebuildEnv() {
    this._envDirty = false;
    const s = this.current; if (!s) return;
    let rt;
    if (this.id === 'workshop' && s.envScene && s.envScene.isScene) {
      rt = this.pmrem.fromScene(s.envScene, 0.015);
    } else if (this.id === 'workshop') {
      if (!this._room) {
        this._room = new RoomEnvironment();
        this._room.traverse((o) => { if (o.isMesh && o.material.isMeshBasicMaterial) o.userData.base = o.material.color.r; });
      }
      const c = this._wsColour || new THREE.Color(1, 1, 1), b = this._wsBright ?? 1;
      this._room.traverse((o) => {
        if (o.isMesh && o.userData.base != null) o.material.color.copy(c).multiplyScalar(o.userData.base * (0.3 + 0.7 * b));
        if (o.isPointLight) { o.color.copy(c); o.intensity = 900 * (0.3 + 0.7 * b); }
      });
      rt = this.pmrem.fromScene(this._room, 0.04);
    } else rt = this.pmrem.fromScene(s.envScene, 0.02);
    this._setEnv(s, rt); s.envKey = JSON.stringify(this.light);
    this.scene.environment = s.env;
    if (this.onChange) this.onChange();
  }

}
Backdrops.prototype.atmo = ATMO;
