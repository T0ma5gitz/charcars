// CharCars garage: app entry.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Car, SLOTS } from './car.js';
import { PANELS, PANEL_KEYS, FINISHES, PAINT_SWATCHES, panelsFor, applyFinish } from './materials.js';
import { CARS, carSpec, mapPreset } from './cars.js';
import { DecalManager, SHAPES, CUTS, DECAL_FONTS, renderDecal, mirrored } from './decals.js';
import { initStickers } from './stickers.js';
import { sendPictures, healPictures } from './texcare.js';
import { EngineAudio, ENGINE_PRESETS, CYLS, enginePreset } from './audio.js';
import { Sound } from './sound.js';
import { Backdrops, LIGHT_DEFAULT, LIGHT_COLOURS, timeLabel, SCENES } from './scenes.js';
import { loadMeet } from './fuji-meet.js';
import { Garage, uid, stockBuild } from './garage.js';
import { runSplash } from './splash.js';
import { PhotoFX, Particles, PARTICLES, FILTERS, fishM, fishSS, fishScale } from './photofx.js';
import { initSheet } from './sheet.js';
import { Underglow } from './underglow.js';
import { makeCard, prepareCard } from './sharecard.js';
import { runTour, tourDue, resetTour } from './tour.js';
import { Pace } from './pace.js';
import { VERSION } from './version.js';
import { choosePic, addPic, pic, loadPics, tidyPics } from './pics.js';
import { kitsUnlocked, unlockKits, glassChip, kitSplash } from './kitlock.js';

const $ = (s) => document.querySelector(s);
const V3 = (a) => new THREE.Vector3().fromArray(a);

// ------------------------------------------------------------------ renderer
const canvas = $('#view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
renderer.localClippingEnabled = true;   // convertible door glass is clipped at the belt as it winds down
const DPR = Math.min(window.devicePixelRatio || 1, 2);
renderer.setPixelRatio(DPR);
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
// real shadows from each scene's main light (the sun or moon on the pass, the key light in the
// workshop). The shadow map is redrawn only when something other than the camera changes.
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 6500);
camera.position.set(4.4, 1.5, -5.0);
const backdrops = new Backdrops(renderer, scene);

// ------------------------------------------------------------------ state
const garage = new Garage();
let build = garage.current;
// the car on show, and every car loaded so far (kept, so switching back is instant)
let car = new Car(carSpec(build.car));
const carCache = {};
let decals = null;
let switching = false;
const audio = new EngineAudio();
const sfx = new Sound(audio);
audio.onUnlock = () => sfx.ready();
// iOS only lets audio start inside a user gesture: unlock on the first touch, key or click
const unlockAudio = () => audio.unlock().then((ok) => { if (ok) for (const ev of ['pointerup', 'touchend', 'click', 'keydown']) document.removeEventListener(ev, unlockAudio, true); });
for (const ev of ['pointerup', 'touchend', 'click', 'keydown']) document.addEventListener(ev, unlockAudio, true);
// launch: the Start tap unlocks audio, then the splash runs its sequence with sounds in sync;
// music and ambience wait until it has flown into the app
// boot choreography: nothing in the 3D view or the UI is shown half-ready. While the splash is up the
// scene is not drawn; the car is prepared behind it, then revealed with the UI sliding in.
let seqRunning = false, loadPct = 0, coverScene = true, isReady = false;
// the launch is over once the logo has zoomed away (into the garage, or onto the loading page)
let launchOver = () => {}; const launchOverP = new Promise((r) => { launchOver = r; });
let readyResolve; const appReady = new Promise((r) => { readyResolve = r; });
const splash = runSplash({
  onTap: () => { audio.unlock(); $('#ver').hidden = true; },
  onDraw: (plan, elapsed) => sfx.launchDraw(plan, elapsed),
  onRev: (rpmAt, rev) => sfx.launchRev(rpmAt, rev.dur, { cuts: rev.cuts, fadeAt: rev.thud + 0.05 }),
  onStart: () => { seqRunning = true; },
  onThud: () => sfx.launchBoom(),
  // the logo flies into the garage if everything is ready, otherwise onto the loading page
  onZoom: () => { sfx.launchWhoosh(0.75); if (isReady) revealApp(); else showLoadPage(); },
  onDone: () => { launchOver(); if (!coverScene) sfx.releaseBg(); },
});
const splashDone = splash.finished;
if (splash.shown) sfx.holdBg = true;
let dirty = true;
const requestRender = () => { dirty = true; renderer.shadowMap.needsUpdate = true; };
let tab = 'parts';
let livery = 'decals';   // the Livery tab shows decals or plates
let activeSlot = 'fbumper';
let paintPanel = 'body';

// ------------------------------------------------------------------ camera framing
const PRESETS = {
  overview: [[4.4, 1.5, -5.0], [0, 0.55, 0]],
  kit: [[4.6, 1.3, -4.6], [0, 0.5, 0]],
  hero_fuji: [[4.5, 0.7, -5.3], [0, 1.14, 0]],
  hero_whilton: [[3.4, 1.25, -7.0], [-1.7, 0.55, 0.9]],
  hero_home: [[-4.8, 1.75, -14.2], [3.6, 1.9, 0.4]],
  fbumper: [[2.0, 0.75, -4.6], [0, 0.45, -1.7]],
  splitter: [[2.1, 0.85, -4.0], [0, 0.22, -1.85]],
  grille: [[0.9, 0.85, -3.9], [0, 0.6, -1.95]],
  bonnet: [[1.5, 2.3, -3.8], [0, 0.9, -1.2]],
  arches: [[3.3, 0.75, -2.8], [0.75, 0.45, -1.1]],
  skirts: [[4.4, 0.45, -0.6], [0, 0.33, -0.1]],
  rbumper: [[2.0, 0.75, 4.6], [0, 0.5, 1.8]],
  diffuser: [[1.5, 0.30, 4.2], [0, 0.34, 1.9]],
  exhaust: [[1.0, 0.24, 3.6], [0, 0.3, 1.9]],
  spoiler: [[2.3, 2.4, 4.4], [0, 1.25, 1.4]],
  alloy: [[2.7, 0.33, -2.25], [0.8, 0.32, -1.29]],
  cabin: [[2.4, 1.3, -0.3], [0.2, 0.8, 0.15]],
  plate_front: [[0.6, 0.5, -3.8], [0, 0.42, -2.0]],
  headlight: [[1.75, 0.95, -3.95], [0.42, 0.66, -1.9]],
  taillight: [[1.95, 1.12, 3.85], [0.5, 0.84, 1.8]],
  plate_rear: [[0.6, 0.85, 3.8], [0, 0.75, 1.95]],
  under: [[2.3, -0.85, 2.3], [0, 0.25, 0]],
  stance: [[3.9, 0.5, -3.5], [0, 0.42, -0.1]],
  glow: [[3.6, 0.75, -4.0], [0, 0.2, 0.1]],
  side: [[6.4, 1.0, -0.2], [0, 0.55, 0]],
  front: [[0, 1.5, -6.2], [0, 0.55, 0]],
  back: [[0, 1.5, 6.2], [0, 0.55, 0]],
  top: [[0, 6.4, 1.3], [0, 0.6, 0.1]],
  back_home: [[0, 3.6, 4.4], [0, 0.75, 1.3]],     // from higher up: the garage wall is close behind the car
  roof: [[2.6, 3.2, 2.2], [0, 1.1, 0]],
  rear: [[2.6, 1.2, 4.6], [0, 0.6, 1.2]],
};
const PANEL_VIEW = { body: 'side', roof: 'roof', bonnet: 'bonnet', door_l: 'side', door_r: 'side', rdoor_l: 'side', rdoor_r: 'side', boot: 'rear', fbumper: 'fbumper', rbumper: 'rbumper', mirrors: 'side', skirts: 'skirts', arches: 'arches', spoiler: 'spoiler', splitter: 'splitter' };
const SIDE_LOCKED = { door_l: -1, door_r: 1, rdoor_l: -1, rdoor_r: 1 };
const HERO = { fuji: 'hero_fuji', whilton: 'hero_whilton', home: 'hero_home' };
const overviewKey = () => HERO[build.scene] || 'overview';
// scenes lit by the sky, with a time of day (the workshop has its own lights)
const OUTDOOR = new Set(['fuji', 'whilton', 'home']);
let tween = null;

// whole-car views keep the whole car in frame (their distance scales with its length); the rest
// look at one area, found on each car by its landmarks
const WHOLE = new Set(['front', 'back', 'top', 'showroom', 'kit', 'overview', 'hero_fuji', 'hero_whilton', 'hero_home', 'side', 'roof', 'under', 'rear', 'swap', 'stance', 'glow']);
PRESETS.swap = [[5.4, 1.35, -3.6], [0, 0.55, -0.3]];
PRESETS.showroom = [[4.3, 1.25, -4.9], [0, 0.5, 0]];   // the showroom: three-quarter front, the whole car   // the car swap: out past the camera's left, in from the right
const presetFor = (key) => PRESETS[key] && mapPreset(car.spec, PRESETS[key], WHOLE.has(key));
function frame(key, forceSide, instant, dur = 0.95) {
  const p = presetFor(key);
  if (!p) return;
  const side = forceSide || (key.startsWith('hero_') ? 1 : camera.position.x < -0.3 ? -1 : 1);
  const toP = V3(p[0]); const toT = V3(p[1]);
  toP.x *= side; toT.x *= side;
  const fromT = controls.target.clone();
  const sFrom = new THREE.Spherical().setFromVector3(camera.position.clone().sub(fromT));
  const sTo = new THREE.Spherical().setFromVector3(toP.clone().sub(toT));
  sTo.radius *= fitScale();
  homeFit(toT, sTo);
  let dθ = sTo.theta - sFrom.theta;
  while (dθ > Math.PI) dθ -= Math.PI * 2;
  while (dθ < -Math.PI) dθ += Math.PI * 2;
  tween = { t: instant ? 0.999 : 0, dur, fromT, toT, sFrom, sTo, dθ };
  requestRender();
}

// Home: the garage stands right behind the car (its front wall at z = 5.4), so views of the back
// of the car are drawn in towards the car rather than into the brickwork
const HOME_Z = 4.7, HOME_ZMAX = 4.95;
const _hd = new THREE.Vector3();
function homeFit(T, sph) {
  if (build.scene !== 'home') return;
  _hd.setFromSpherical(new THREE.Spherical(1, sph.phi, sph.theta));
  if (_hd.z > 0.05) sph.radius = Math.min(sph.radius, Math.max(1.2, (HOME_Z - T.z) / _hd.z));
}
function homeKeepOut() {
  if (build.scene !== 'home' || camera.position.z <= HOME_ZMAX) return;
  const T = controls.target, d = _hd.copy(camera.position).sub(T);
  if (d.z <= 0.05) return;
  camera.position.copy(T).addScaledVector(d, Math.max(0.2, (HOME_ZMAX - T.z) / d.z));
}

// Scenes with land of their own (Fuji) give the height of the ground anywhere and the boxes that stand on it.
// The camera stops short of both instead of going into the hillside, and once the way is clear again it eases
// back out to where it was.
const LAND_NEAR = 4.2, _ld = new THREE.Vector3();
const landCam = { want: 0, set: 0, busy: false };
function landLimit(T, dir, R) {
  const s = backdrops.current, G = s && s.ground; if (!G || R <= LAND_NEAR) return R;
  const hit = (r) => {
    const x = T.x + dir.x * r, y = T.y + dir.y * r, z = T.z + dir.z * r;
    if (y < G(x, z) + 0.45) return true;
    return !!s.solids && s.solids.some((b) => x > b[0] - 0.5 && x < b[1] + 0.5 && y < b[2] + 0.4 && z > b[3] - 0.5 && z < b[4] + 0.5);
  };
  for (let r = LAND_NEAR; r < R + 0.45; r += 0.45) {
    const q = Math.min(r, R); if (!hit(q)) continue;
    let a = Math.max(LAND_NEAR, q - 0.45), b = q; for (let i = 0; i < 4; i++) { const m = (a + b) / 2; if (hit(m)) b = m; else a = m; }
    return a;
  }
  return R;
}
function landKeepOut(ease = 0) {
  if (!backdrops.current || !backdrops.current.ground) { landCam.want = 0; return false; }
  const T = controls.target, d = _ld.copy(camera.position).sub(T), R = d.length(); if (R < 1e-3) return false;
  d.divideScalar(R);
  // zoomed by hand (or moved by a view button) since the last look: that is what is wanted now
  if (!landCam.want || Math.abs(R - landCam.set) > 0.004 * R) landCam.want = R;
  const lim = landLimit(T, d, landCam.want);
  let to = Math.min(R, lim);
  if (lim > R + 0.01) to = ease ? Math.min(lim, R + (lim - R) * (1 - Math.exp(-ease * 7)) + 0.004) : R;
  landCam.set = to;
  if (Math.abs(to - R) < 1e-4) return false;
  camera.position.copy(T).addScaledVector(d, to);
  return true;
}

// To another scene. Each scene has limits of its own (the workshop's walls, the garage at Home, Fuji's hillside)
// and the camera may be standing well outside the new one's. So the whole way there is worked out first: it eases
// inside the limits while the old scene still shows, and nothing else holds the camera until it arrives.
const PATH_N = 60, ease3 = (t) => t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
function sceneMove() {
  zoomLimit(); frame(overviewKey(), undefined, false, SCENE_FADE);
  const tw = tween; if (!tw) return;
  const T = V3([0, 0, 0]), d = V3([0, 0, 0]), S = new THREE.Spherical(), base = [], lim = [];
  for (let i = 0; i <= PATH_N; i++) {
    const k = ease3(i / PATH_N), R = THREE.MathUtils.lerp(tw.sFrom.radius, tw.sTo.radius, k);
    T.lerpVectors(tw.fromT, tw.toT, k);
    d.setFromSpherical(S.set(1, THREE.MathUtils.lerp(tw.sFrom.phi, tw.sTo.phi, k), tw.sFrom.theta + tw.dθ * k));
    let L = Math.min(R, zoomMax);
    if (build.scene === 'home' && d.z > 0.01) L = Math.min(L, Math.max(1.2, (HOME_ZMAX - T.z) / d.z));
    base.push(R); lim.push(landLimit(T, d, L));
  }
  // drawn in ahead of the tight spots and let out after them, rather than right at them
  const wide = (i) => Math.min(12, PATH_N - i);
  const over = (a, i, fn) => fn(a.slice(Math.max(0, i - wide(i)), i + wide(i) + 1));
  const low = lim.map((_, i) => over(lim, i, (w) => Math.min(...w)));
  const soft = low.map((_, i) => over(low, i, (w) => w.reduce((x, y) => x + y, 0) / w.length));
  tw.path = soft.map((v, i) => THREE.MathUtils.lerp(base[i], v, THREE.MathUtils.smoothstep(i / PATH_N, 0, 0.5)));
}

function stepTween(dt) {
  if (!tween) return false;
  tween.t = Math.min(1, tween.t + dt / tween.dur);
  const k = ease3(tween.t);
  const T = tween.fromT.clone().lerp(tween.toT, k);
  const s = new THREE.Spherical(
    THREE.MathUtils.lerp(tween.sFrom.radius, tween.sTo.radius, k),
    THREE.MathUtils.lerp(tween.sFrom.phi, tween.sTo.phi, k),
    tween.sFrom.theta + tween.dθ * k,
  );
  if (tween.path) {
    const x = tween.t * PATH_N, i = Math.min(PATH_N - 1, Math.floor(x));
    s.radius = THREE.MathUtils.lerp(tween.path[i], tween.path[i + 1], x - i);
  }
  controls.target.copy(T);
  camera.position.copy(T).add(new THREE.Vector3().setFromSpherical(s));
  camera.lookAt(T);
  if (tween.t >= 1) tween = null;
  return true;
}

// ------------------------------------------------------------------ input: taps, decal dragging
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let down = null;
function pick(clientX, clientY, filter) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const objs = [];
  car.root.traverseVisible((o) => { if (o.isMesh && !o.userData.decal && !o.userData.fx && (!filter || filter(o))) objs.push(o); });
  return ray.intersectObjects(objs, false)[0] || null;
}

canvas.addEventListener('pointerdown', (e) => {
  down = { x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId };
  tween = null;
});
const endPointer = (e) => {
  if (!down) return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
  const quick = e.timeStamp - down.t < 400;     // (when it happened, not when a slow frame got round to it)
  if (e.type === 'pointerup' && moved < 8 && quick) onTap(e.clientX, e.clientY);
  down = null;
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

function hingeOf(obj) {
  for (let o = obj; o; o = o.parent) {
    for (const [k, h] of Object.entries(car.hinge)) if (h.obj === o) return k;
  }
  return null;
}

function onTap(x, y) {
  if (!car.root || switching || document.body.classList.contains('photo')) return;
  if (tab === 'decals' && stickers.tap(x, y)) return;
  const hit = pick(x, y);
  if (!hit) return;
  const mat = hit.object.material.name;
  if (car.tops && car.tops.isTop(hit.object)) { toggleTop(); return; }
  if (tab === 'paint' && build.paint.mode === 'panels' && mat.startsWith('paint_')) {
    paintPanel = mat.slice(6); sfx.click(); renderPanel(); toast(panelName(paintPanel));
    return;
  }
  const hk = hingeOf(hit.object);
  if (hk) toggleHinge(hk);
}

// ------------------------------------------------------------------ controls
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.09;
controls.target.set(0, 0.55, 0);
controls.minDistance = 1.2; controls.maxDistance = 9;
let zoomMax = 9;   // put to work in the loop: a scene change holds it off until the camera has arrived
controls.maxPolarAngle = Math.PI * 0.64;
controls.enablePan = true; controls.panSpeed = 0.6; controls.rotateSpeed = 0.75;
controls.screenSpacePanning = true;
controls.addEventListener('start', () => { if (!(tween && tween.path)) tween = null; });   // a scene change always arrives
controls.addEventListener('change', () => { if (!(tween && tween.path)) { homeKeepOut(); landKeepOut(); } dirty = true; });   // the camera alone never changes the shadows

// stickers: picked up, dragged, pinched and turned right on the car (js/stickers.js)
const stickers = initStickers({
  canvas, camera, controls,
  car: () => car, decals: () => decals, list: () => build.decals,
  on: () => tab === 'decals' && !!decals && !switching && !coverScene && !document.body.classList.contains('photo'),
  changed: () => { sfx.decal(); commit(false); },
  picked: () => { sfx.click(); stickerBar(); if (tab === 'decals') { $('#panel').scrollTop = 0; renderPanel(); } },
  draw: () => { dirty = true; },
  turned: () => { homeKeepOut(); landKeepOut(); },
});

// ------------------------------------------------------------------ layout
let visW = 1, fullH = 1, playing = null;
function resize() {
  if (playing) return;      // (the Playground sizes its own view)
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  layout();
}
// camera framing for the current sheet size; cheap enough to run every frame while the sheet moves
function layout() {
  const w = window.innerWidth, h = window.innerHeight;
  const photo = document.body.classList.contains('photo');
  const sheet = $('#sheet');
  const docked = !photo && w > h && sheet.offsetLeft > 0;   // landscape: sheet docked on the right
  if (!photo) camera.fov = w < h ? 58 : 36;
  camera.clearViewOffset();
  if (photo) {
    camera.aspect = w / h; visW = w; fullH = h;
  } else if (docked) {
    // shift the view left so the car sits beside the sheet
    const offX = Math.round(sheet.offsetWidth * 0.5);
    camera.aspect = (w + 2 * offX) / h;
    camera.setViewOffset(w + 2 * offX, h, 2 * offX, 0, w, h);
    visW = w - sheet.offsetWidth; fullH = h;
  } else {
    // portrait: shift the view up so the car sits above the sheet
    const off = Math.round((sheetCtl ? sheetCtl.cameraHeight() : sheet.offsetHeight) * 0.42);
    camera.aspect = w / (h + 2 * off);
    if (off > 0) camera.setViewOffset(w, h + 2 * off, 0, 2 * off, w, h);
    visW = w; fullH = h + 2 * off;
  }
  camera.updateProjectionMatrix();
  const R = document.documentElement.style, b = docked ? 0 : sheet.offsetHeight;
  R.setProperty('--stk-b', `${b}px`); R.setProperty('--stk-x', `${sheet.offsetLeft / 2}px`);
  zoomLimit();
  requestRender();
}
// how far out the camera may pull: further outdoors, where there is a view to take in
function zoomLimit() {
  let out = false; try { out = OUTDOOR.has(build.scene); } catch { /* not set up yet */ }
  const photo = document.body.classList.contains('photo');
  zoomMax = (out ? (photo ? 42 : 30) : (photo ? 16 : 9)) * fitScale();
}
// Presets are composed for a landscape-ish frame; push the camera back on narrow screens
function fitScale() {
  const hf = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * (visW / fullH));
  return Math.max(1, Math.pow(Math.tan(THREE.MathUtils.degToRad(22)) / Math.tan(hf / 2), 0.8));
}
window.addEventListener('resize', resize);
let sheetCtl = null;
sheetCtl = initSheet({ onLayout: layout });

// ------------------------------------------------------------------ flames + pops
const flameTex = (() => {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 256, 0, 0);
  gr.addColorStop(0, 'rgba(180,210,255,1)'); gr.addColorStop(0.18, 'rgba(255,240,200,1)');
  gr.addColorStop(0.45, 'rgba(255,140,40,0.9)'); gr.addColorStop(0.8, 'rgba(255,60,10,0.4)'); gr.addColorStop(1, 'rgba(255,40,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const flameMat = new THREE.MeshBasicMaterial({ map: flameTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
// open cone: wide base at the tip of the exhaust (origin), point extending rearwards (+Z)
const flameGeo = (() => { const g = new THREE.ConeGeometry(1, 1, 14, 1, true); g.translate(0, 0.5, 0); g.rotateX(Math.PI / 2); return g; })();
let flameObjs = [];
const popLight = new THREE.PointLight(0xff7a2a, 0, 3, 2);
let flameUntil = 0;

function setupFlames() {
  for (const f of flameObjs) f.parent && f.parent.remove(f);
  flameObjs = [];
  const list = car.flames[car.exhaustKey] || [];
  const avg = new THREE.Vector3();
  for (const { obj, radius } of list) {
    const m = new THREE.Mesh(flameGeo, flameMat);
    m.userData.fx = true; m.userData.r = radius; m.visible = false; m.renderOrder = 3;
    const core = new THREE.Mesh(flameGeo, flameMat); core.scale.set(0.55, 0.55, 0.6); core.userData.fx = true; m.add(core);
    obj.add(m); flameObjs.push(m);
    avg.add(obj.getWorldPosition(new THREE.Vector3()));
  }
  // the pop light always rides on the car on show (dark until a pop), so the number of lights, and
  // with it every shader, is the same whatever exhaust is fitted (the launch compiled for that)
  car.body.add(popLight);
  if (list.length) { avg.divideScalar(list.length); popLight.position.copy(car.body.worldToLocal(avg)); popLight.position.z += 0.25; }
}

audio.onPop = (big, ms) => {
  if (!build.fx.flames) return;
  flameUntil = performance.now() + (ms || (big ? 150 : 90));
  for (const m of flameObjs) {
    const r = m.userData.r * (big ? 1.5 : 1.1);
    m.scale.set(r * (0.9 + Math.random() * 0.3), r * (0.9 + Math.random() * 0.3), (big ? 0.42 : 0.24) * (0.8 + Math.random() * 0.4));
    m.visible = true;
  }
  popLight.intensity = big ? 6 : 3;
  requestRender();
};

// ------------------------------------------------------------------ contact shadow
const shadow = (() => {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const g = c.getContext('2d');
  g.save(); g.translate(64, 128); g.scale(1, 2);
  const gr = g.createRadialGradient(0, 0, 8, 0, 0, 62);
  gr.addColorStop(0, 'rgba(0,0,0,0.78)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(-64, -64, 128, 128); g.restore();
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 5.0), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, toneMapped: false }));
  m.material.polygonOffset = true; m.material.polygonOffsetFactor = -3; m.material.polygonOffsetUnits = -6;
  m.rotation.x = -Math.PI / 2; m.position.y = 0.009; m.renderOrder = 1;
  return m;
})();
scene.add(shadow);

// ------------------------------------------------------------------ apply build
function applyBuild(full = true) {
  car.topDown = !!build.topDown;
  for (const [slot, code] of Object.entries(build.parts)) car.select(slot, code);
  car.setKit(build.kit || null);
  car.setStance(build.stance);
  car.applyPaint(build.paint);
  car.applyWheels(build.wheels);
  car.applyCabin(build.cabin);
  car.setPlate('front', build.plates.front);
  car.setPlate('rear', build.plates.rear);
  car.setLights(!!build.fx.lights, build.fx.tail ?? !!build.fx.lights);
  car.setSignature(build.fx.sig !== false);
  car.glow.set(build.glow);
  audio.setEngine(build.engine); audio.turbo = !!build.fx.turbo; audio.pops = !!build.fx.pops;
  sfx.setScene(build.scene);
  if (full) {
    decals.clear();
    tween = null;
    for (const d of build.decals) decals.set(d);
    if (backdrops.id !== build.scene) backdrops.set(build.scene, coverScene ? 0 : SCENE_FADE);
    updatePill();
  }
  setupFlames();
  requestRender();
}

let saveTimer = 0;
function commit(applyAll = true) {
  if (applyAll) applyBuild(false);
  clearTimeout(saveTimer);
  thumbDirty = true;
  saveTimer = setTimeout(() => garage.save(build), 350);
  requestRender();
}

// ------------------------------------------------------------------ UI helpers
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(c));
  return el;
}
const secLabel = (txt, extra) => h('div', { class: 'sec-label' }, txt, extra ? h('b', {}, extra) : null, h('span', { class: 'grow' }));

let toastT = 0;
// a short message; with an action ({label, fn}) it carries a button (e.g. Undo) and stays longer
function toast(msg, action) {
  const t = $('#toast'); t.replaceChildren(msg); t.classList.add('show');
  t.classList.toggle('act', !!action);
  if (action) t.append(h('button', { onclick: (e) => { e.stopPropagation(); t.classList.remove('show', 'act'); action.fn(); } }, action.label));
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show', 'act'), action ? 4500 : 1800);
}

function swatchRow(colors, current, onPick, prime) {
  const row = h('div', { class: 'swatches' + (prime ? ' prime' : '') });
  for (const c of colors) row.append(h('button', { class: 'sw' + (c.toLowerCase() === (current || '').toLowerCase() ? ' on' : ''), style: `background:${c}`, 'aria-label': c, onclick: () => onPick(c) }));
  const custom = h('label', { class: 'sw custom', 'aria-label': 'Custom colour' }, h('input', { type: 'color', value: current || '#ff842b', oninput: (e) => onPick(e.target.value, true), onchange: (e) => onPick(e.target.value) }));
  row.append(custom);
  return row;
}

function slider(label, min, max, step, value, fmt, onInput, cls = '') {
  const out = h('output', {}, fmt(value));
  const inp = h('input', { type: 'range', min, max, step, value, oninput: (e) => { const v = +e.target.value; out.textContent = fmt(v); onInput(v); } });
  return h('div', { class: 'row ' + cls }, h('label', {}, label), inp, out);
}

const INTENSITY = {
  fbumper: [1, 4, 5, 6, 5, 8, 3, 7, 8, 10], splitter: [1, 3, 4, 6, 7, 2, 7, 9, 5, 10], grille: [1, 4, 3, 5, 2, 3, 4, 6, 8, 7],
  bonnet: [1, 3, 6, 4, 6, 8, 7, 7, 5, 10], arches: [1, 3, 8, 6, 7, 9, 4, 9, 5, 10], skirts: [1, 3, 4, 5, 5, 6, 4, 6, 10, 7],
  rbumper: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], diffuser: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], exhaust: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],   // exhaust matches the voices
  spoiler: [1, 3, 4, 6, 8, 9, 9, 6, 10, 5], roof: [1, 3, 4, 7, 8, 6, 5, 4, 3, 5],
  headlight: [1, 3, 6, 8, 5, 7, 4, 7, 2, 9], taillight: [1, 6, 3, 7, 5, 8, 9, 6, 2, 10],
  alloy: [1, 2, 3, 4, 6, 5, 8, 6, 7, 7],
};

// each car rates its own designs; the shared kit (splitters, arches, skirts, exhausts, alloys) uses these
const intensity = (slot) => car.spec.intensity[slot] || INTENSITY[slot] || [];
function meter(level) {
  const m = h('div', { class: 'meter' });
  for (let i = 1; i <= 10; i++) m.append(h('i', { class: i <= level ? 'f' : '', style: `height:${30 + i * 7}%` }));
  return m;
}

// ------------------------------------------------------------------ panels
// Rebuilding the panel must never move what the player is looking at: remember the vertical
// scroll and every horizontal row's position per tab, and put them back after the rebuild.
const scrollMem = {};
const ROWS = '.hscroll,.swatches,.grid2', selMem = {};
function rowKey(r, i) { return r.dataset.key || `#${i}`; }
function renderPanel() {
  const P = $('#panel');
  if (P.dataset.tab) {
    const m = scrollMem[P.dataset.tab] = { top: P.scrollTop, rows: {} };
    P.querySelectorAll(ROWS).forEach((r, i) => { m.rows[rowKey(r, i)] = r.scrollLeft; });
  }
  P.replaceChildren();
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab || (b.dataset.tab === 'livery' && (tab === 'decals' || tab === 'plates'))));
  if (tab === 'decals' || tab === 'plates') panelLivery(P);
  ({ parts: panelParts, stance: panelStance, paint: panelPaint, decals: panelDecals, cabin: panelCabin, plates: panelPlates, lights: panelLights, sound: panelSound, scene: panelScene })[tab](P);
  P.dataset.tab = tab;
  const m = scrollMem[tab];
  P.querySelectorAll(ROWS).forEach((r, i) => {
    const k = rowKey(r, i);
    if (m && k in m.rows) r.scrollLeft = m.rows[k];
    const pick = [...r.children].findIndex((c) => c.classList.contains('on'));
    if (r.dataset.reveal != null && (pick !== selMem[k] || !m || !(k in m.rows))) {
      // never leave the selected item off-screen (a part picked by tapping the car, say)
      const on = r.querySelector('.on');
      if (on) {
        const x = on.getBoundingClientRect().left - r.getBoundingClientRect().left + r.scrollLeft;
        const L = r.scrollLeft, half = on.offsetWidth / 2;
        if (x + half < L || x + half > L + r.clientWidth) r.scrollLeft = Math.max(0, x - (r.clientWidth - on.offsetWidth) / 2);
      }
    }
    selMem[k] = pick;
  });
  P.scrollTop = m ? m.top : 0;
}

const LOCK = '\u{1F512}\uFE0E';
// a car can have its own names for its slots and panels (cars.js)
const slotName = (slot) => car.spec.names?.[slot] || SLOTS.find((s) => s[0] === slot)[1];
const panelName = (k) => car.spec.panels?.[k] || PANELS.find((p) => p[0] === k)?.[1] || k;
function panelParts(P) {
  const chips = h('div', { class: 'hscroll', 'data-key': 'slots', 'data-reveal': '' });
  const own = SLOTS.map(([s]) => [s, slotName(s)]);
  const list = car.kits.length ? [...own, ['kit', 'Body kit']] : own;
  if (activeSlot === 'kit' && !car.kits.length) activeSlot = SLOTS[0][0];
  if (build.kit) unlockKits();   // a build that already wears a kit has nothing left to unlock
  for (const [slot, name] of list) {
    const locked = car.hidden.has(slot);
    const go = () => { if (activeSlot === slot) return; activeSlot = slot; sfx.click(); frame(slot === 'kit' ? overviewKey() : slot); renderPanel(); };
    if (slot === 'kit' && !kitsUnlocked()) {
      // behind frosted glass until it has been tapped open (js/kitlock.js)
      const c = h('button', { class: 'chip kit', type: 'button' }, h('span', { class: 'chip-label' }, name));
      glassChip(c, { sfx, onOpen: go, onUnlock: () => kitSplash({ kits: car.kits, carName: car.spec.name, sfx, onGo: go }) });
      chips.append(c);
      continue;
    }
    chips.append(h('button', { class: 'chip' + (slot === activeSlot ? ' on' : '') + (slot === 'kit' ? ' kit' : '') + (locked ? ' locked' : ''), onclick: go }, locked ? LOCK + ' ' + name : name));
  }
  P.append(chips);
  if (activeSlot === 'kit') return panelKit(P);
  if (car.hidden.has(activeSlot)) {
    const k = car.kits.find((o) => o.code === car.kit);
    P.append(h('div', { class: 'kit-note' }, h('b', {}, LOCK + ' ' + (k ? k.label : 'Body kit')),
      h('button', { class: 'btn small', onclick: () => fitKit(null) }, 'Remove body kit')));
  }
  const opts = car.labels[activeSlot] || [];
  const cur = build.parts[activeSlot];
  const idx = opts.findIndex((o) => o.code === cur);
  P.append(secLabel(slotName(activeSlot).toUpperCase(), `${String(idx + 1).padStart(2, '0')} / ${opts.length}`));
  const row = h('div', { class: 'hscroll prime', 'data-key': `opts-${activeSlot}`, 'data-reveal': '' });
  opts.forEach((o, i) => {
    const lvl = intensity(activeSlot)[i] || i + 1;
    const card = h('button', {
      class: 'opt' + (o.code === cur ? ' on' : ''),
      onclick: () => {
        if (car.hidden.has(activeSlot)) { toast('Remove the body kit to change this'); return; }
        build.parts[activeSlot] = o.code; car.select(activeSlot, o.code); afterPartChange(activeSlot); sfx.part(activeSlot, lvl); commit(false); renderPanel();
      },
    }, h('div', { class: 'no' }, h('span', {}, String(i + 1).padStart(2, '0')), h('span', {}, o.code.toUpperCase())), h('div', { class: 'nm' }, o.label), meter(lvl), h('div', { class: 'meter-cap' }, h('span', {}, 'OEM'), h('span', {}, 'EXTREME')));
    row.append(card);
  });
  P.append(row);
  if (activeSlot === 'alloy') {
    P.append(secLabel('WHEEL FINISH'));
    const W = build.wheels;
    P.append(swatchRow(['#B9BCC1', '#4A4D52', '#111214', '#E8E6E1', '#D4AF37', '#8C6A3F', '#FF842B', '#2F7DE1', '#C8102E'], W.color, (c) => { W.color = c; car.applyWheels(W); sfx.spray(); commit(false); }));
    const seg = h('div', { class: 'seg', style: 'margin-top:10px' });
    for (const [f, n] of [['metallic', 'Metallic'], ['painted', 'Gloss'], ['satin', 'Satin'], ['matte', 'Matte'], ['polished', 'Polished']]) seg.append(h('button', { class: W.finish === f ? 'on' : '', onclick: () => { W.finish = f; car.applyWheels(W); sfx.spray(); commit(false); renderPanel(); } }, n));
    P.append(seg);
    const lip = h('div', { class: 'seg', style: 'margin-top:8px' });
    for (const [f, n] of [['polished', 'Polished lip'], ['match', 'Matching lip']]) lip.append(h('button', { class: W.lip === f ? 'on' : '', onclick: () => { W.lip = f; car.applyWheels(W); sfx.spray(); commit(false); renderPanel(); } }, n));
    P.append(lip);
    P.append(secLabel('BRAKE CALIPERS'));
    P.append(swatchRow(['#FF842B', '#C8102E', '#FFD400', '#2F7DE1', '#9ACD32', '#111214', '#E8E6E1'], W.caliper, (c) => { W.caliper = c; car.applyWheels(W); sfx.spray(); commit(false); }));
  }
}

// Body kits: the first card takes the kit off; each fit or removal offers Undo
const KIT_LEVEL = [9, 8, 7];
function panelKit(P) {
  const kits = car.kits, cur = car.kit;
  P.append(secLabel('BODY KIT', cur ? 'FITTED' : 'STOCK PANELS'));
  const row = h('div', { class: 'hscroll prime', 'data-key': 'opts-kit', 'data-reveal': '' });
  row.append(h('button', { class: 'opt' + (!cur ? ' on' : ''), onclick: () => fitKit(null) },
    h('div', { class: 'no' }, h('span', {}, '00'), h('span', {}, 'NONE')), h('div', { class: 'nm' }, 'Stock panels'), meter(1),
    h('div', { class: 'meter-cap' }, h('span', {}, 'OEM'), h('span', {}, 'EXTREME'))));
  kits.forEach((o, i) => row.append(h('button', { class: 'opt kitopt' + (o.code === cur ? ' on' : ''), onclick: () => fitKit(o.code) },
    h('div', { class: 'no' }, h('span', {}, String(i + 1).padStart(2, '0')), h('span', {}, 'KIT')), h('div', { class: 'nm' }, o.label), meter(KIT_LEVEL[i] || 10),
    h('div', { class: 'meter-cap' }, h('span', {}, 'OEM'), h('span', {}, 'EXTREME')))));
  P.append(row);
  if (cur) P.append(h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => fitKit(null) }, 'Remove body kit')));
}

function fitKit(code, undoable = true) {
  const prev = build.kit || null;
  if (prev === code) return;
  build.kit = code;
  car.setKit(code);
  afterKitChange();
  sfx.part('fbumper', 10);
  commit(false);
  renderPanel();
  frame(overviewKey());
  const k = car.kits.find((o) => o.code === code);
  const msg = code ? `${k.label} fitted` : 'Back to your parts';
  toast(msg, undoable ? { label: 'Undo', fn: () => fitKit(prev, false) } : undefined);
}

function afterKitChange() {
  car.setStance(build.stance);
  setupFlames();
  decals.rebuildAll();
  requestRender();
}

function afterPartChange(slot) {
  car.setStance(build.stance);   // the fitted parts set how low it can go
  if (slot === 'exhaust') setupFlames();
  if (slot === 'headlight') car.wink();
  decals.rebuildAll();
  if (slot === 'arches') requestRender();
}

function panelPaint(P) {
  const paint = build.paint;
  const seg = h('div', { class: 'seg' },
    h('button', { class: paint.mode === 'all' ? 'on' : '', onclick: () => { paint.mode = 'all'; commit(); renderPanel(); } }, 'Whole car'),
    h('button', { class: paint.mode === 'panels' ? 'on' : '', onclick: () => {
      paint.mode = 'panels';
      for (const k of PANEL_KEYS) if (!paint.panels[k]) paint.panels[k] = { ...paint.all };
      commit(); renderPanel(); toast('Tap a panel on the car, or pick one below');
    } }, 'Each panel'));
  P.append(seg);
  let target;
  if (paint.mode === 'panels') {
    const chips = h('div', { class: 'hscroll', style: 'margin-top:10px', 'data-key': 'panels', 'data-reveal': '' });
    for (const [k] of panelsFor(car)) chips.append(h('button', { class: 'chip' + (k === paintPanel ? ' on' : ''), onclick: () => { paintPanel = k; sfx.click(); frame(PANEL_VIEW[k], SIDE_LOCKED[k]); renderPanel(); } }, h('span', { class: 'sw', style: `width:14px;height:14px;border-width:1px;background:${(paint.panels[k] || paint.all).color}` }), panelName(k)));
    P.append(chips);
    target = paint.panels[paintPanel] || (paint.panels[paintPanel] = { ...paint.all });
    P.append(secLabel(panelName(paintPanel).toUpperCase(), FINISHES.find((f) => f[0] === target.finish)[1].toUpperCase()));
  } else {
    target = paint.all;
    P.append(secLabel('ALL BODY PANELS', FINISHES.find((f) => f[0] === target.finish)[1].toUpperCase()));
  }
  P.append(swatchRow(PAINT_SWATCHES, target.color, (c, live) => { target.color = c; car.applyPaint(paint); requestRender(); sfx.spray(live); if (!live) { commit(false); renderPanel(); } }, 'paint'));
  P.append(secLabel('FINISH'));
  const fin = h('div', { class: 'hscroll', 'data-key': 'finish' });
  for (const [f, n] of FINISHES) fin.append(h('button', { class: 'chip' + (target.finish === f ? ' on' : ''), onclick: () => { target.finish = f; car.applyPaint(paint); sfx.spray(); commit(false); renderPanel(); } }, n));
  P.append(fin);
  if (paint.mode === 'panels') {
    P.append(h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => { for (const k of PANEL_KEYS) paint.panels[k] = { ...target }; sfx.spray(); commit(); renderPanel(); toast('Copied to every panel'); } }, 'Copy to all panels')));
  }
  if (car.tops && car.tops.has) panelTopPaint(P, paint);
}

// The Kitsune's convertible tops: cloth colour for the soft top, paint for the hard top
const FABRICS = ['#1b1b1d', '#3a3b3f', '#5a4632', '#b59a72', '#5b1620', '#14223f', '#2d3a2a', '#d9d3c4'];
function panelTopPaint(P, paint) {
  const showTop = (code) => {
    if (build.parts.roof === code || !car.slots.roof?.[code]) return;
    build.parts.roof = code; car.select('roof', code); afterPartChange('roof'); frame('overview');
  };
  P.append(secLabel('SOFT TOP'));
  P.append(swatchRow(FABRICS, paint.softtop || FABRICS[0], (c, live) => {
    paint.softtop = c; car.applyPaint(paint); showTop('rf08'); requestRender(); sfx.spray(live);
    if (!live) { commit(false); renderPanel(); }
  }));
  const ht = paint.hardtop || (paint.hardtop = { match: true, color: '#111214', finish: 'gloss' });
  P.append(secLabel('HARD TOP', ht.match ? 'MATCHES ROOF' : FINISHES.find((f) => f[0] === ht.finish)[1].toUpperCase()));
  P.append(h('div', { class: 'seg' },
    h('button', { class: ht.match ? 'on' : '', onclick: () => { ht.match = true; car.applyPaint(paint); showTop('rf09'); sfx.spray(); commit(false); renderPanel(); } }, 'Match roof'),
    h('button', { class: ht.match ? '' : 'on', onclick: () => { ht.match = false; car.applyPaint(paint); showTop('rf09'); sfx.spray(); commit(false); renderPanel(); } }, 'Own colour')));
  if (!ht.match) {
    P.append(swatchRow(PAINT_SWATCHES, ht.color, (c, live) => {
      ht.color = c; car.applyPaint(paint); showTop('rf09'); requestRender(); sfx.spray(live);
      if (!live) { commit(false); renderPanel(); }
    }));
    const fin = h('div', { class: 'hscroll', 'data-key': 'htfinish', style: 'margin-top:8px' });
    for (const [f, n] of FINISHES) fin.append(h('button', { class: 'chip' + (ht.finish === f ? ' on' : ''), onclick: () => { ht.finish = f; car.applyPaint(paint); showTop('rf09'); sfx.spray(); commit(false); renderPanel(); } }, n));
    P.append(fin);
  }
}

function newDecal(kind, extra) {
  const d = { id: uid(), kind, text: kind === 'text' ? 'CHARLIE' : kind === 'roundel' ? '7' : '', font: 'Unbounded', color: kind === 'text' ? '#FFFFFF' : '#111214', outline: null, panel: 'door_r', p: [0.05, -0.12, 0.7], n: [1, 0, 0], size: kind === 'stripes' ? 1.2 : kind === 'text' ? 0.8 : kind === 'flames' ? 0.9 : 0.5, rot: 0, mirror: !!build.mirror, wrap: true, ...extra };
  decals.set(d);                       // (its shape is known once it's drawn)
  stickers.drop(d, ...viewCentre());   // on whichever part of the car faces the player
  if (kind === 'flames') d.flip = d.n[0] > 0.5;      // they trail towards the back of the car
  build.decals.push(d);
  decals.set(d); sfx.decal(); commit(false); stickers.select(d.id);
  try { const n = +localStorage.getItem('charcars.stkTip') || 0; if (n < 3) { localStorage.setItem('charcars.stkTip', n + 1); toast('Drag it anywhere. Pinch to resize'); } } catch { /* private mode */ }
}

async function takePicture(file) {
  const b = build;
  try {
    const { id, kept } = await addPic(file);
    if (build !== b || tab !== 'decals') return;     // moved on while it loaded
    newDecal('image', { pic: id, cut: 'full', size: 0.5 });
    if (!kept) toast('This picture will be gone when you close CharCars');
  } catch (e) { console.warn(e); toast('That picture won’t open. Try another'); }
}

// centre of the part of the screen the car is framed in (above the sheet, or beside it in landscape)
function viewCentre() {
  const r = canvas.getBoundingClientRect(), sr = $('#sheet').getBoundingClientRect();
  if (sr.left > r.left + 1) return [(r.left + sr.left) / 2, r.top + r.height * 0.5];
  return [r.left + r.width / 2, (r.top + Math.max(r.top + 120, Math.min(sr.top, r.bottom))) / 2 + 10];
}

// a sticker's own picture, small
const stamps = new Map();
function stamp(d, max = 112) {
  const key = [d.kind, d.text, d.color, d.font, d.outline, d.pic, d.cut, d.pic && !!pic(d.pic)].join('|');
  if (!stamps.has(key)) {
    if (stamps.size > 60) stamps.clear();
    const { canvas: c } = renderDecal(d), k = Math.min(1, max / Math.max(c.width, c.height)), o = document.createElement('canvas');
    o.width = Math.max(1, Math.round(c.width * k)); o.height = Math.max(1, Math.round(c.height * k));
    o.getContext('2d').drawImage(c, 0, 0, o.width, o.height); stamps.set(key, o.toDataURL());
    c.width = c.height = 0;
  }
  return stamps.get(key);
}
const tile = (d, label, onclick, attrs = {}) => h('button', { class: 'stk-tile', 'aria-label': label, onclick, ...attrs }, h('span', { class: 'pic', style: `background-image:url(${stamp(d)})` }), attrs.name === undefined ? h('b', {}, label) : null);
const decalName = (d) => d.kind === 'image' ? 'Your picture' : d.kind === 'text' ? d.text || 'Text' : SHAPES.find((s) => s[0] === d.kind)[1];

const VIEWS = [['left', 'Left'], ['front', 'Front'], ['top', 'Top'], ['back', 'Back'], ['right', 'Right']];
function lookAt(v) { if (v === 'left' || v === 'right') frame('side', v === 'left' ? -1 : 1, false, 0.7); else frame(v === 'back' && build.scene === 'home' ? 'back_home' : v, 1, false, 0.7); }
// the side of the car a sticker is on
function viewOf(d) {
  const z = decals.frame(d).z; if (z.y > 0.7) return 'top';
  return Math.abs(z.x) > Math.abs(z.z) ? (z.x > 0 ? 'right' : 'left') : z.z > 0 ? 'back' : 'front';
}

// the tools for the sticker in hand, just above the panel
function stickerBar() {
  const d = stickers.current(), bar = $('#stkBar');
  bar.classList.toggle('on', !!d && tab === 'decals'); if (!d) return;
  $('#stkSides').classList.toggle('on', !!d.mirror);
}
const tool = (id, fn) => { $(id).onclick = () => { const d = stickers.current(); if (d) { fn(d); stickerBar(); } }; };
tool('#stkFlip', (d) => { d.flip = !d.flip; decals.set(d); sfx.decal(); commit(false); });
tool('#stkSides', (d) => { d.mirror = build.mirror = !d.mirror; decals.set(d); sfx.decal(); commit(false); });      // (and new ones follow suit)
tool('#stkCopy', (d) => {
  const c = { ...JSON.parse(JSON.stringify(d)), id: uid() }, F = decals.frame(d);
  build.decals.push(c); c.p = c.p.map((v, i) => v + (F.x.getComponent(i) * 0.12 - F.y.getComponent(i) * 0.12) * Math.min(1, d.size * 1.5));
  decals.set(c); sfx.decal(); commit(false); stickers.select(c.id);
});
tool('#stkBin', (d) => {
  const b = build, i = build.decals.indexOf(d); build.decals.splice(i, 1); decals.remove(d.id); sfx.decal(); commit(false); stickers.select(null);
  toast(`${decalName(d)} removed`, { label: 'Undo', fn: () => { if (build !== b) return; build.decals.splice(i, 0, d); decals.set(d); sfx.decal(); commit(false); renderPanel(); } });
});
tool('#stkDone', () => stickers.select(null));

function panelDecals(P) {
  P.append(h('div', { class: 'seg', id: 'decalViews', style: 'margin-bottom:12px' }, ...VIEWS.map(([v, n]) => h('button', { onclick: () => { sfx.click(); lookAt(v); } }, n))));
  const d = stickers.current();
  if (d) { editDecal(P, d); return; }
  const add = h('div', { class: 'hscroll stk-row prime', 'data-key': 'add' });
  add.append(h('button', { class: 'stk-tile accent', id: 'addPic', onclick: () => { sfx.click(); choosePic({ sfx, onFile: takePicture }); } }, h('span', { class: 'pic', html: '<svg viewBox="0 0 24 24"><rect x="3" y="4.5" width="18" height="15" rx="3"/><circle cx="8.6" cy="10" r="1.7"/><path d="m4 17 5-4.4 3.2 2.7 3.6-3.8L20.5 16"/></svg>' }), h('b', {}, 'Your picture')));
  for (const [k, n] of SHAPES) add.append(tile({ kind: k, color: '#F4F1EC', text: k === 'text' ? 'Abc' : '7' }, n, () => newDecal(k), { 'data-kind': k }));
  P.append(add);
  if (!build.decals.length) return;
  P.append(secLabel('ON THE CAR', String(build.decals.length)));
  const row = h('div', { class: 'hscroll stk-row small', 'data-key': 'mine', id: 'decalMine' });
  for (const x of build.decals) row.append(tile(x, decalName(x), () => { lookAt(viewOf(x)); stickers.select(x.id); }, { name: '' }));
  P.append(row);
}
// the words, font and colour of the one in hand
function editDecal(P, d) {
  if (d.kind === 'text' || d.kind === 'roundel') {
    P.append(h('div', { class: 'row prime' }, h('input', { class: 'text-in', value: d.text, maxlength: d.kind === 'roundel' ? 3 : 24, 'aria-label': 'Decal text', oninput: (e) => { d.text = e.target.value; decals.set(d); commit(false); } })));
  }
  if (d.kind === 'text') {
    const fs = h('div', { class: 'seg', style: 'margin-bottom:10px' });
    for (const [f, n] of DECAL_FONTS) fs.append(h('button', { class: d.font === f ? 'on' : '', onclick: () => { d.font = f; decals.set(d); commit(false); renderPanel(); } }, n));
    P.append(fs);
  }
  if (d.kind === 'image') P.append(h('div', { class: 'seg', id: 'picCut' }, ...CUTS.map(([k, n]) => h('button', { class: (d.cut || 'full') === k ? 'on' : '', onclick: () => { d.cut = k; decals.set(d); sfx.decal(); commit(false); renderPanel(); } }, n))));
  else P.append(swatchRow(['#FFFFFF', '#111214', '#FF842B', '#C8102E', '#FFD400', '#2F7DE1', '#9ACD32', '#FF5FA2', '#B5A27A', '#8C9096'], d.color, (c, live) => { d.color = c; decals.set(d); sfx.spray(live); if (!live) { commit(false); renderPanel(); } }));
  if (d.kind === 'text') P.append(h('div', { class: 'row' }, h('button', { class: 'btn small' + (d.outline ? ' on' : ''), onclick: () => { d.outline = d.outline ? null : (d.color.toLowerCase() === '#111214' ? '#FFFFFF' : '#111214'); decals.set(d); commit(false); renderPanel(); } }, 'Outline')));
}

function panelCabin(P) {
  const C = build.cabin;
  P.append(secLabel('WINDOW TINT', `${Math.round(C.tint * 100)}%`));
  P.append(slider('Tint', 0, 1, 0.01, C.tint, (v) => (v < 0.15 ? 'Clear' : v > 0.85 ? 'Limo' : `${Math.round(v * 100)}%`), (v) => { C.tint = v; car.applyCabin(C); sfx.tint(); commit(false); }, 'prime'));
  const pal = ['#232427', '#111214', '#5A3A24', '#B5835A', '#E2D6C2', '#7A1020', '#C8102E', '#FF842B', '#1E3A6B', '#FF5FA2', '#2F5E3A'];
  P.append(secLabel('SEATS'));
  P.append(swatchRow(pal, C.main, (c, live) => { C.main = c; car.applyCabin(C); requestRender(); sfx.trim(); if (!live) { commit(false); renderPanel(); } }));
  P.append(secLabel('DASH & TRIM'));
  P.append(swatchRow(pal, C.trim, (c, live) => { C.trim = c; car.applyCabin(C); requestRender(); sfx.trim(); if (!live) { commit(false); renderPanel(); } }));
  P.append(secLabel('STITCHING & INSERTS'));
  P.append(swatchRow(['#FF842B', '#C8102E', '#FFD400', '#2F7DE1', '#E8E6E1', '#111214', '#9ACD32', '#FF5FA2'], C.accent, (c, live) => { C.accent = c; car.applyCabin(C); requestRender(); sfx.trim(); if (!live) { commit(false); renderPanel(); } }));
  P.append(h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => { if (car.hinge.door_r.target < 0.5) toggleHinge('door_r'); frame('cabin', 1); } }, 'Look inside')));
}

function panelPlates(P) {
  const clean = (v) => v.toUpperCase().replace(/[^A-Z0-9 ]/g, '').slice(0, 8);
  P.append(secLabel('FRONT PLATE'));
  P.append(h('div', { class: 'row prime' }, h('input', { class: 'text-in', value: build.plates.front, maxlength: 8, autocapitalize: 'characters', 'aria-label': 'Front plate text', onfocus: () => frame('plate_front', 1), oninput: (e) => { const v = clean(e.target.value); if (v !== e.target.value) e.target.value = v; build.plates.front = v; car.setPlate('front', v); sfx.key(); commit(false); } })));
  P.append(secLabel('REAR PLATE'));
  P.append(h('div', { class: 'row' }, h('input', { class: 'text-in', value: build.plates.rear, maxlength: 8, autocapitalize: 'characters', 'aria-label': 'Rear plate text', onfocus: () => frame('plate_rear', 1), oninput: (e) => { const v = clean(e.target.value); if (v !== e.target.value) e.target.value = v; build.plates.rear = v; car.setPlate('rear', v); sfx.key(); commit(false); } })));
  P.append(h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => { build.plates.rear = build.plates.front; car.setPlate('rear', build.plates.rear); sfx.plate(); commit(false); renderPanel(); } }, 'Match rear to front')));
}

// Livery: decals and number plates share a tab
function panelLivery(P) {
  P.append(h('div', { class: 'seg', style: 'margin-bottom:10px' },
    ...[['decals', 'Decals'], ['plates', 'Plates']].map(([k, n]) => h('button', { class: tab === k ? 'on' : '', 'data-livery': k, onclick: () => {
      if (tab === k) return;
      tab = livery = k; sfx.click();
      if (k === 'plates') { stickers.select(null); frame('plate_rear', 1); }
      renderPanel();
    } }, n))));
}

// ------------------------------------------------------------------ stance
const WHEEL_SIZES = [16, 17, 18, 19, 20, 21, 22];
const mm = (m) => `${Math.round(m * 1000)} mm`;
function stanceChanged(live, down) {
  car.setStance(build.stance); requestRender();
  if (!live) { sfx.air(down); commit(false); }
}
function panelStance(P) {
  const S = build.stance;
  const up = !!car.spec.lift;   // an off-roader goes up
  const fmtMM = (v) => (v > 0.005 ? (up ? '+' : '−') + mm(car.stance.max * v) : 'STOCK');
  const hOut = h('b', {}, fmtMM(S.height));
  P.append(h('div', { class: 'sec-label' }, 'RIDE HEIGHT', hOut, h('span', { class: 'grow' })));
  const fmtH = (v) => (v < 0.005 ? 'Stock' : v > 0.995 ? (up ? 'Sky high' : 'Slammed') : `${Math.round(v * 100)}%`);
  let last = S.height;
  P.append(slider(up ? 'Lift' : 'Drop', 0, 1, 0.01, S.height, fmtH, (v) => {
    S.height = v; stanceChanged(true);
    hOut.textContent = fmtMM(v);
    clearTimeout(stanceChanged.t); stanceChanged.t = setTimeout(() => { stanceChanged(false, v >= last !== up); last = v; }, 220);
  }, 'prime'));
  P.append(secLabel('STANCE'));
  const fmtR = (v) => (Math.abs(v) < 0.04 ? 'Level' : v > 0 ? `Nose ↓ ${Math.round(v * 100)}%` : `Nose ↑ ${Math.round(-v * 100)}%`);
  P.append(slider('Lean', -1, 1, 0.01, S.rake, fmtR, (v) => {
    S.rake = Math.abs(v) < 0.04 ? 0 : v; stanceChanged(true);
    clearTimeout(stanceChanged.r); stanceChanged.r = setTimeout(() => stanceChanged(false, false), 220);
  }));
  const CMAX = car.stanceInfo ? car.stanceInfo.cambers.at(-1) : 7;
  P.append(slider('Camber', 0, 1, 0.01, S.camber, (v) => (v < 0.005 ? '0°' : `−${(v * CMAX).toFixed(1)}°`), (v) => {
    S.camber = v; stanceChanged(true);
    clearTimeout(stanceChanged.c); stanceChanged.c = setTimeout(() => { stanceChanged(false, false); renderPanel(); }, 260);
  }));
  P.append(secLabel('WHEEL SIZE', `${S.size}"`));
  const row = h('div', { class: 'hscroll', 'data-key': 'wsize', 'data-reveal': '' });
  for (const n of WHEEL_SIZES) row.append(h('button', { class: 'chip' + (S.size === n ? ' on' : ''), onclick: () => { if (S.size === n) return; S.size = n; car.setStance(S); sfx.wheelGun(); frame('alloy'); commit(false); renderPanel(); } }, `${n}"` + (n === 18 ? ' stock' : '')));
  P.append(row);
  P.append(h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: () => { Object.assign(S, { height: 0, rake: 0, camber: 0, size: 18 }); car.setStance(S); sfx.air(false); commit(false); renderPanel(); requestRender(); } }, 'Back to stock')));
}

// ------------------------------------------------------------------ lights
const GLOW_COLOURS = ['#FF842B', '#FF2D55', '#B026FF', '#2F7DE1', '#00E5FF', '#39FF14', '#FFD400', '#FFFFFF'];
function setLamps() { car.setLights(!!build.fx.lights, build.fx.tail ?? !!build.fx.lights); car.setSignature(build.fx.sig !== false); requestRender(); }
function panelLights(P) {
  const fx = build.fx, G = build.glow;
  P.append(secLabel('LAMPS'));
  const lampBtn = (key, label) => {
    const on = key === 'tail' ? (fx.tail ?? fx.lights) : key === 'sig' ? fx.sig !== false : !!fx.lights;
    return h('button', { class: 'btn small' + (on ? ' on' : ''), 'data-lamp': key, onclick: () => {
      if (key === 'tail') fx.tail = !(fx.tail ?? fx.lights);
      else if (key === 'sig') fx.sig = !(fx.sig !== false);
      else fx.lights = !fx.lights;
      setLamps(); sfx.lights(); commit(false); renderPanel();
    } }, label);
  };
  P.append(h('div', { class: 'row three' }, lampBtn('head', 'Headlights'), lampBtn('tail', 'Taillights'), lampBtn('sig', 'Signature')));
  P.append(h('div', { class: 'sec-label' }, 'UNDERGLOW', h('b', {}, G.on ? 'ON' : 'OFF'), h('span', { class: 'grow' })));
  const zone = (k, n) => h('button', { class: 'chip' + (G[k] ? ' on' : ''), 'data-zone': k, onclick: () => { G[k] = !G[k]; if (G[k]) G.on = true; car.glow.set(G); sfx.glow(G[k]); commit(false); renderPanel(); requestRender(); } }, n);
  P.append(h('div', { class: 'row prime' },
    h('button', { class: 'btn' + (G.on ? ' on' : ''), id: 'glowBtn', onclick: () => { G.on = !G.on; car.glow.set(G); sfx.glow(G.on); commit(false); renderPanel(); requestRender(); } }, G.on ? 'Underglow on' : 'Underglow off')));
  P.append(h('div', { class: 'hscroll', 'data-key': 'zones' }, zone('front', 'Front'), zone('sides', 'Sides'), zone('rear', 'Rear')));
  P.append(swatchRow(GLOW_COLOURS, G.color, (c, live) => { G.color = c; if (!G.on) G.on = true; car.glow.set(G); requestRender(); if (!live) { sfx.glow(true); commit(false); renderPanel(); } }));
  P.append(slider('Intensity', 0.05, 1, 0.01, G.power, (v) => `${Math.round(v * 100)}%`, (v) => { G.power = v; if (!G.on) G.on = true; car.glow.set(G); requestRender(); commit(false); }));
}

let revBtn = null;
function panelSound(P) {
  const fx = build.fx;
  P.append(h('div', { class: 'row prime' },
    h('button', { id: 'btnEngine', class: 'btn' + (audio.running ? ' on' : ''), onclick: async () => { if (audio.running) audio.stop(); else { await audio.start(); } renderPanel(); requestRender(); } }, audio.running ? 'Engine off' : 'Start engine'),
    h('button', { class: 'btn', onclick: () => { if (!audio.running) toast('Start the engine first'); else audio.blip(); } }, 'Blip')));
  const tacho = h('div', { class: 'tacho' }, h('div', { class: 'bar' }, h('i', { id: 'tachoBar' })), h('output', { id: 'tachoOut' }, audio.running ? `${Math.round(audio.rpm)} rpm` : 'OFF'));
  P.append(tacho);
  revBtn = h('button', { class: 'hold-btn', 'aria-label': 'Hold to rev' }, 'HOLD TO REV');
  const press = async (e) => { e.preventDefault(); if (!audio.running) { await audio.start(); renderPanelSoundState(); } audio.throttle(true); revBtn.classList.add('held'); };
  const release = () => { audio.throttle(false); revBtn.classList.remove('held'); };
  revBtn.addEventListener('pointerdown', press);
  revBtn.addEventListener('pointerup', release); revBtn.addEventListener('pointercancel', release); revBtn.addEventListener('pointerleave', release);
  P.append(h('div', { class: 'row' }, revBtn));

  // the engine's character: presets to start from, then a deck of faders to dial it in
  const E = build.engine;
  const pre = ENGINE_PRESETS.find((p) => p.id === E.preset);
  const engLab = secLabel('ENGINE CHARACTER', pre ? pre.name.toUpperCase() : 'CUSTOM'); engLab.querySelector('b').id = 'engPreset';
  P.append(engLab);
  const row = h('div', { class: 'hscroll', 'data-key': 'engpresets', 'data-reveal': '' });
  for (const p of ENGINE_PRESETS) {
    row.append(h('button', { class: 'chip' + (p.id === E.preset ? ' on' : ''), onclick: () => {
      build.engine = enginePreset(p.id); audio.setEngine(build.engine); sfx.click(); commit(false);
      audio.onPreviewEnd = () => { if (tab === 'sound') renderPanelSoundState(); };
      audio.preview().then(() => { if (tab === 'sound') renderPanelSoundState(); });
      renderPanel();
    } }, p.name));
  }
  P.append(row);
  const deck = h('div', { class: 'deck' });
  for (const f of FADERS) {
    deck.append(fader(f, E[f.k], (v) => {
      build.engine[f.k] = v; build.engine.preset = 'custom';
      audio.setEngine(build.engine);
      if (f.steps) sfx.key();
    }, () => { commit(false); const l = document.getElementById('engPreset'); if (l) l.textContent = 'CUSTOM'; document.querySelectorAll('#panel [data-key="engpresets"] .chip.on').forEach((c) => c.classList.remove('on')); },
    () => { if (!audio.running) audio.start().then(renderPanelSoundState); }));
  }
  P.append(deck);

  P.append(secLabel('EXTRAS'));
  const tog = (k, on, off) => h('button', { class: 'btn small' + (fx[k] ? ' on' : ''), onclick: () => { fx[k] = !fx[k]; audio.turbo = !!fx.turbo; audio.pops = !!fx.pops; sfx.click(); commit(false); renderPanel(); } }, fx[k] ? on : off);
  P.append(h('div', { class: 'row', style: 'flex-wrap:wrap' }, tog('turbo', 'Turbo flutter on', 'Turbo flutter off'), tog('pops', 'Pops & bangs on', 'Pops & bangs off'), tog('flames', 'Flames on', 'Flames off')));
  P.append(h('div', { class: 'grid2' },
    h('button', { class: 'btn small', onclick: () => audio.flutterNow() }, 'Try a flutter'),
    h('button', { class: 'btn small', onclick: () => audio.popsNow() }, 'Try pops & bangs')));

  P.append(secLabel('MUSIC & AMBIENCE'));
  const mixRow = (label, on, setOn, k) => h('div', { class: 'row' },
    h('button', { class: 'btn small mix-tog' + (on ? ' on' : ''), onclick: () => { setOn(!on); renderPanel(); } }, on ? `${label} on` : `${label} off`),
    h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: audio.mix[k], 'aria-label': `${label} volume`, oninput: (e) => audio.setMix(k, +e.target.value) }));
  P.append(mixRow('Music', sfx.musicOn, (v) => sfx.setMusic(v), 'music'));
  P.append(mixRow('Ambience', sfx.ambOn, (v) => sfx.setAmbience(v), 'amb'));
  P.append(h('div', { class: 'row' }, h('label', { class: 'mix-tog' }, 'Effects'), h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: audio.mix.sfx, 'aria-label': 'Workshop effects volume', oninput: (e) => audio.setMix('sfx', +e.target.value) })));
}
// update the engine button in place (a full rebuild would drop the rev button mid-press)
// The Sound deck's faders. Readouts are kept to a few characters, like a mixer's LEDs.
const pct = (v) => String(Math.round(v * 100));
const FADERS = [
  { k: 'cyl', label: 'Cyl', steps: CYLS, fmt: (v) => String(v) },
  { k: 'redline', label: 'Redline', min: 3000, max: 19000, step: 100, fmt: (v) => `${(v / 1000).toFixed(1)}k` },
  { k: 'idle', label: 'Idle', min: 500, max: 4000, step: 50, fmt: (v) => String(v) },
  { k: 'response', label: 'Revs', min: 0, max: 1, step: 0.01, fmt: pct },
  { k: 'bass', label: 'Bass', min: 0, max: 1, step: 0.01, fmt: pct },
  { k: 'burble', label: 'Burble', min: 0, max: 1, step: 0.01, fmt: pct },
  { k: 'growl', label: 'Growl', min: 0, max: 1, step: 0.01, fmt: pct },
  { k: 'rasp', label: 'Rasp', min: 0, max: 1, step: 0.01, fmt: pct },
  { k: 'bright', label: 'Bright', min: 0, max: 1, step: 0.01, fmt: pct },
  { k: 'metal', label: 'Metal', min: 0, max: 1, step: 0.01, fmt: pct },
  { k: 'drive', label: 'Grit', min: 0, max: 1, step: 0.01, fmt: pct },
];
// A vertical mixer fader: drag (or tap) anywhere on it; arrow keys step it
function fader(f, value, onInput, onDone, onTouch) {
  const fill = h('b', { class: 'f-fill' }), cap = h('i', { class: 'f-cap' });
  const track = h('div', { class: 'f-track' }, h('span', { class: 'f-ticks' }), fill, cap);
  const out = h('output', { class: 'f-val' });
  const el = h('div', { class: 'fader', role: 'slider', tabindex: '0', 'aria-label': f.label, 'data-k': f.k }, out, track, h('span', { class: 'f-lab' }, f.label));
  const toK = (v) => (f.steps ? Math.max(0, f.steps.indexOf(v)) / (f.steps.length - 1) : (v - f.min) / (f.max - f.min));
  const fromK = (k) => {
    if (f.steps) return f.steps[Math.round(k * (f.steps.length - 1))];
    const v = f.min + k * (f.max - f.min); return Math.round(v / f.step) * f.step;
  };
  let cur = value;
  const show = (v) => {
    const k = Math.min(1, Math.max(0, toK(v)));
    cap.style.bottom = `${k * 100}%`; fill.style.height = `${k * 100}%`;
    out.textContent = f.fmt(v); el.setAttribute('aria-valuetext', f.fmt(v)); el.setAttribute('aria-valuenow', String(v));
  };
  const set = (v) => { if (v === cur) return; cur = v; show(v); onInput(v); };
  const kAt = (y) => { const r = track.getBoundingClientRect(); return Math.min(1, Math.max(0, (r.bottom - y) / r.height)); };
  let held = false;
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); held = true; el.setPointerCapture(e.pointerId); el.classList.add('held'); onTouch && onTouch(); set(fromK(kAt(e.clientY))); });
  el.addEventListener('pointermove', (e) => { if (held) set(fromK(kAt(e.clientY))); });
  const up = () => { if (!held) return; held = false; el.classList.remove('held'); onDone(cur); };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  el.addEventListener('keydown', (e) => {
    const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key]; if (!d) return;
    e.preventDefault();
    if (f.steps) set(f.steps[Math.min(f.steps.length - 1, Math.max(0, f.steps.indexOf(cur) + d))]);
    else set(Math.min(f.max, Math.max(f.min, Math.round((cur + d * f.step * (f.max > 10 ? 5 : 5)) / f.step) * f.step)));
    onDone(cur);
  });
  show(value);
  return el;
}
function renderPanelSoundState() {
  const b = document.getElementById('btnEngine');
  if (b) { b.classList.toggle('on', audio.running); b.textContent = audio.running ? 'Engine off' : 'Start engine'; }
}
audio.onRpm = (rpm) => {
  const bar = document.getElementById('tachoBar'), out = document.getElementById('tachoOut');
  if (bar) bar.style.width = `${Math.min(100, rpm / (audio.V.max * 1.06) * 100)}%`;
  if (out) out.textContent = rpm ? `${Math.round(rpm / 10) * 10} rpm` : 'OFF';
};

// scene changes cross-fade over the camera's move (photo mode fades a still of the old view)
const SCENE_FADE = 1.4;
function photoSceneFade() {
  const c = renderer.domElement;
  renderPhoto(clock.elapsedTime);
  const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; o.className = 'scene-fade';
  o.getContext('2d').drawImage(c, 0, 0);
  document.body.append(o);
  requestAnimationFrame(() => requestAnimationFrame(() => { o.style.transition = `opacity ${SCENE_FADE}s ease-in-out`; o.style.opacity = '0'; }));
  setTimeout(() => o.remove(), SCENE_FADE * 1000 + 100);
}
function panelScene(P) {
  P.append(secLabel('BACKDROP'));
  const g = h('div', { class: 'grid2 prime', 'data-key': 'scenes' });
  for (const s of SCENES.filter((x) => x.ready)) {
    g.append(h('button', { class: 'scene-card' + (build.scene === s.id ? ' on' : ''), style: `--pic:url(${new URL(`../assets/scenery/${s.id}.webp`, import.meta.url).href})`, onclick: () => { build.scene = s.id; backdrops.set(s.id, SCENE_FADE); sfx.setScene(s.id, SCENE_FADE); sfx.whoosh(); sceneMove(); commit(false); renderPanel(); requestRender(); } }, h('b', {}, s.name)));
  }
  P.append(g);
}

// ------------------------------------------------------------------ tabs and top bar
document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => {
  const want = b.dataset.tab === 'livery' ? livery : b.dataset.tab;
  if (tab === want) return;   // tapping the open tab does nothing: no camera move, no rebuild
  tab = want;
  sfx.click();
  if (tab !== 'decals') stickers.select(null);
  const view = { parts: activeSlot, stance: 'stance', paint: build.paint.mode === 'panels' ? PANEL_VIEW[paintPanel] : overviewKey(), decals: null, cabin: 'cabin', plates: 'plate_rear', lights: 'glow', sound: overviewKey(), scene: overviewKey() }[tab];
  if (view) frame(view, tab === 'cabin' || tab === 'plates' ? 1 : undefined);
  renderPanel();
}));

// convertible tops: tap the top to put it down or up
function toggleTop() {
  const down = car.tops.toggle();
  build.topDown = car.topDown = down;
  sfx.roofMotor(car.tops.duration);
  commit(false);
  requestRender();
}

function toggleHinge(k) {
  const open = car.toggleHinge(k);
  sfx.hinge(open, k === 'bonnet' || k === 'boot');
  requestRender();
}

// sound is always on: the phone's own silent switch and volume are the controls
// surfaces whose picture went missing from graphics memory are put right: after a change of scene or car, and
// when the app comes back (js/texcare.js). Two looks, in case memory was still short at the first.
let careT = 0;
function careSoon(ms = 900, again = true) {
  clearTimeout(careT);
  careT = setTimeout(async () => {
    if (coverScene || !car || !car.root || !backdrops.current) return;
    const n = await healPictures(renderer, [backdrops.current.group, car.root], () => !!backdrops.fade || switching || stickers.held);
    if (n) { console.warn(`${n} pictures sent again`); requestRender(); if (again) careSoon(2500, false); }
  }, ms);
}
backdrops.onSet = () => careSoon();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') careSoon(500); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (audio.running) { audio.stop(); if (tab === 'sound') renderPanel(); } sfx.suspend(); }
  else sfx.resume();
});

// ------------------------------------------------------------------ photo mode
// Tools: Lens (focal length, tilt), Focus (aperture, bokeh shape, tap to focus), Motion (a panning
// shot: background streaks, wheels spin), Filter (looks and grading), FX (particles, glow, film),
// Light (workshop colour and temperature, or Fuji's time of day). Settings are kept between visits.
const photoUI = $('#photoUI');
const photoFX = new PhotoFX(renderer);
const particles = new Particles();
const PH_KEY = 'charcars.photo';
const PH_DEFAULT = { lens: 40, fish: 0, roll: 0, dof: 0.35, bokeh: 0.5, shape: 0, focusMode: 'car', motion: 0, filter: 'natural', filterAmt: 1, warmth: 0, ev: 0,
  vignette: 0, grain: 0, glow: 0.25, particles: 'none', pAmount: 0.5, pSize: 1, grid: false };
const ph = { ...PH_DEFAULT, ...(() => { try { return JSON.parse(localStorage.getItem(PH_KEY)) || {}; } catch { return {}; } })(), tool: 'lens', focus: 5 };
const savePh = () => { const { tool, focus, ...keep } = ph; try { localStorage.setItem(PH_KEY, JSON.stringify(keep)); } catch { /* ignore */ } };
const LT_KEY = 'charcars.light';
const light = { ...LIGHT_DEFAULT, ...(() => { try { return JSON.parse(localStorage.getItem(LT_KEY)) || {}; } catch { return {}; } })() };
backdrops.light = light;
backdrops.onChange = requestRender;
const saveLight = () => { try { localStorage.setItem(LT_KEY, JSON.stringify(light)); } catch { /* ignore */ } };
const focusPoint = new THREE.Vector3();
const inPhoto = () => document.body.classList.contains('photo');
const fNumber = () => (ph.dof < 0.01 ? null : (16 / (1 + ph.dof * 12)));
const fmtF = () => { const f = fNumber(); return f ? `f/${f < 2 ? f.toFixed(1) : f < 10 ? f.toFixed(1).replace('.0', '') : Math.round(f)}` : 'Deep focus'; };
const lensFov = (mm) => THREE.MathUtils.radToDeg(2 * Math.atan(24 / (2 * mm)));

// Photo Mode opens on the very same picture: the camera stays put (stepping back could end in a tree) and the
// lens is the one that shows the car at the size it was. Leaving puts the camera back.
let photoLens = PH_DEFAULT.lens, photoFrom = null;
const zoomNow = () => fullH / Math.tan(camera.fov * Math.PI / 360);
function enterPhoto() {
  const was = zoomNow();
  document.body.classList.add('photo');
  photoUI.hidden = false; photoUI.classList.remove('min');
  ph.tool = null;
  controls.minDistance = 0.8; controls.maxPolarAngle = Math.PI * 0.66;
  renderer.setPixelRatio(Math.min(DPR, 1.5));   // effects are heavy: preview a little lighter
  resize();
  tween = null;
  photoFrom = { scene: backdrops.id, p: camera.position.clone(), t: controls.target.clone() };
  ph.lens = photoLens = Math.max(14, Math.min(135, Math.round(12 * was / fullH)));
  camera.fov = lensFov(ph.lens); camera.updateProjectionMatrix();
  particles.set(ph.particles, ph.pAmount, ph.pSize);
  renderPhotoPanel(); updatePhotoStatus();
  requestRender();
}
function exitPhoto() {
  car.setPop(null);
  document.body.classList.remove('photo');
  soloEnd(); photoUI.hidden = true;
  particles.group.visible = false;
  controls.minDistance = 1.2; controls.maxPolarAngle = Math.PI * 0.64;
  renderer.setPixelRatio(DPR);
  resize();
  if (photoFrom && photoFrom.scene === backdrops.id) { tween = null; camera.position.copy(photoFrom.p); controls.target.copy(photoFrom.t); controls.update(); }
  else frame(overviewKey(), undefined, true);
  photoFX.dispose(); backdrops.trim();     // its buffers are big: made again next time
}
$('#btnPhoto').addEventListener('click', () => { closeMenu(); if (!switching && !inShowroom()) enterPhoto(); });
$('#photoExit').addEventListener('click', exitPhoto);
$('#photoHide').addEventListener('click', () => { photoUI.classList.toggle('min'); sfx.click(); });
$('#photoGrid').addEventListener('click', () => { ph.grid = !ph.grid; savePh(); $('#phGrid').hidden = !ph.grid; $('#photoGrid').classList.toggle('on', ph.grid); sfx.click(); });
$('#photoReset').addEventListener('click', () => {
  Object.assign(ph, PH_DEFAULT, { tool: ph.tool, lens: photoLens }); savePh();
  camera.fov = lensFov(ph.lens); camera.updateProjectionMatrix();
  particles.set(ph.particles, ph.pAmount, ph.pSize);
  $('#phGrid').hidden = !ph.grid; $('#photoGrid').classList.remove('on');
  renderPhotoPanel(); updatePhotoStatus(); requestRender(); toast('Photo settings reset');
});
function updatePhotoStatus() {
  $('#phStatus').textContent = `${ph.lens}mm · ${fmtF()}${ph.motion > 0.01 ? ` · ${Math.round(ph.motion * 160)} km/h` : ''}`;
}

// a slider row whose track fills up to the value
function phSlider(label, min, max, step, value, fmt, onInput) {
  const out = h('output', {}, fmt(value));
  const fill = (v) => inp.style.setProperty('--p', `${((v - min) / (max - min)) * 100}%`);
  const inp = h('input', { type: 'range', min, max, step, value, 'aria-label': label, oninput: (e) => { const v = +e.target.value; out.textContent = fmt(v); fill(v); onInput(v); if (soloPress) soloStart(row); requestRender(); } });
  inp.addEventListener('pointerdown', () => { soloPress = true; });
  fill(value);
  const row = h('div', { class: 'ph-row' }, h('div', { class: 'ph-row-h' }, h('label', {}, label), out), inp);
  return row;
}
// while a slider is being dragged, everything else in Photo Mode fades away so the picture shows
let soloPress = false, soloRow = null;
function soloStart(row) {
  if (soloRow === row) return;
  soloEnd();
  soloRow = row; row.classList.add('solo');
  for (let e = row.parentElement; e && e !== photoUI; e = e.parentElement) e.classList.add('solo-path');
  photoUI.classList.add('solo');
}
function soloEnd() {
  soloPress = false;
  if (!soloRow) return;
  photoUI.classList.remove('solo');
  const r = soloRow; soloRow = null;
  r.classList.remove('solo');
  photoUI.querySelectorAll('.solo-path').forEach((e) => e.classList.remove('solo-path'));
}
for (const ev of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(ev, soloEnd);
const phChips = (items, cur, onPick, cls = '') => h('div', { class: 'ph-chips hscroll ' + cls },
  items.map((it) => h('button', { class: 'ph-chip' + (it.id === cur ? ' on' : ''), 'data-id': it.id, onclick: () => { onPick(it.id); sfx.click(); renderPhotoPanel(); requestRender(); } }, it.swatch || null, it.name)));

const TIMES = [['Dawn', 5.7], ['Morning', 9], ['Midday', 12.5], ['Golden', 17.3], ['Sunset', 17.95], ['Blue hour', 18.35], ['Night', 21.5]];
// The panel never moves what the player is touching: a tap that rebuilds it keeps its scroll and
// every chip row's scroll, and options that come and go (particle sliders, the light colour slider,
// the other scene's light controls) keep their room in an invisible layer, so the panel is always
// the size of its largest state and nothing above or below a tapped option shifts.
const phMem = { tool: null, top: 0, rows: [] };
function phLayer(ghost, fill) {
  const d = h('div', { class: 'ph-layer' + (ghost ? ' ghost' : '') });
  if (ghost) { d.setAttribute('aria-hidden', 'true'); d.inert = true; }
  fill(d);
  return d;
}
function renderPhotoPanel() {
  const P = $('#phPanel');
  const liveRows = () => [...P.querySelectorAll('.ph-chips')].filter((r) => !r.closest('.ghost'));
  if (phMem.tool && phMem.tool === ph.tool) { phMem.top = P.scrollTop; phMem.rows = liveRows().map((r) => r.scrollLeft); }
  else { phMem.top = 0; phMem.rows = []; }
  phMem.tool = ph.tool;
  P.textContent = '';
  for (const b of document.querySelectorAll('#phTools button')) b.classList.toggle('on', b.dataset.tool === ph.tool);
  P.hidden = !ph.tool;
  const t = ph.tool;
  const stack = (cur, alts) => { const st = h('div', { class: 'ph-stack' }); st.append(phLayer(false, cur), ...alts.map((a) => phLayer(true, a))); P.append(st); };
  if (t === 'lens') {
    P.append(phChips([18, 24, 35, 50, 85, 135].map((mm) => ({ id: mm, name: `${mm}` })), ph.lens, (mm) => { ph.lens = mm; camera.fov = lensFov(mm); camera.updateProjectionMatrix(); savePh(); updatePhotoStatus(); }, 'lens-chips'));
    P.append(phSlider('Focal length', 14, 135, 1, ph.lens, (v) => `${v}mm`, (v) => { ph.lens = v; camera.fov = lensFov(v); camera.updateProjectionMatrix(); savePh(); updatePhotoStatus(); }));
    P.append(phSlider('Fisheye', 0, 1, 0.01, ph.fish, (v) => (v < 0.005 ? 'Off' : `${Math.round(v * 100)}%`), (v) => { ph.fish = v; savePh(); }));
    P.append(phSlider('Tilt', -30, 30, 0.5, ph.roll, (v) => (Math.abs(v) < 0.25 ? 'Level' : `${v > 0 ? '' : '−'}${Math.abs(v).toFixed(v % 1 ? 1 : 0)}°`), (v) => { ph.roll = v; savePh(); }));
  } else if (t === 'focus') {
    P.append(phSlider('Aperture', 0, 1, 0.01, ph.dof, () => fmtF(), (v) => { ph.dof = v; savePh(); updatePhotoStatus(); }));
    P.append(phSlider('Bokeh glow', 0, 1, 0.01, ph.bokeh, (v) => `${Math.round(v * 100)}%`, (v) => { ph.bokeh = v; savePh(); }));
    P.append(phChips([{ id: 0, name: 'Circle' }, { id: 1, name: 'Hexagon' }, { id: 2, name: 'Heart' }, { id: 3, name: 'Star' }], ph.shape, (v) => { ph.shape = v; savePh(); }));
    P.append(phChips([{ id: 'car', name: 'Focus on car' }, { id: 'tap', name: ph.focusMode === 'tap' ? 'Focus point set' : 'Tap scene to focus' }], ph.focusMode, (v) => { ph.focusMode = v; }));
  } else if (t === 'motion') {
    P.append(phSlider('Speed', 0, 1, 0.01, ph.motion, (v) => (v < 0.01 ? 'Parked' : `${Math.round(v * 160)} km/h`), (v) => { ph.motion = v; savePh(); updatePhotoStatus(); }));
  } else if (t === 'filter') {
    P.append(phChips(FILTERS.map((f) => ({ id: f.id, name: f.name, swatch: h('i', { class: 'sw-' + f.id }) })), ph.filter, (v) => { ph.filter = v; savePh(); }));
    P.append(phSlider('Strength', 0, 1, 0.01, ph.filterAmt, (v) => `${Math.round(v * 100)}%`, (v) => { ph.filterAmt = v; savePh(); }));
    P.append(phSlider('Exposure', -1.5, 1.5, 0.05, ph.ev, (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)} EV`, (v) => { ph.ev = v; savePh(); }));
    P.append(phSlider('Warmth', -1, 1, 0.02, ph.warmth, (v) => (Math.abs(v) < 0.02 ? 'Neutral' : `${v > 0 ? 'Warm' : 'Cool'} ${Math.round(Math.abs(v) * 100)}`), (v) => { ph.warmth = v; savePh(); }));
  } else if (t === 'fx') {
    const fx = (pid) => (L) => {
      L.append(phChips(PARTICLES.map((p2) => ({ id: p2.id, name: p2.name })), pid, (v) => { ph.particles = v; particles.set(v, ph.pAmount, ph.pSize); savePh(); }));
      if (pid !== 'none') {
        L.append(phSlider('Amount', 0, 1, 0.01, ph.pAmount, (v) => `${Math.round(v * 100)}%`, (v) => { ph.pAmount = v; savePh(); clearTimeout(renderPhotoPanel.t); renderPhotoPanel.t = setTimeout(() => particles.set(ph.particles, ph.pAmount, ph.pSize), 120); }));
        L.append(phSlider('Size', 0.4, 2.5, 0.01, ph.pSize, (v) => `${Math.round(v * 100)}%`, (v) => { ph.pSize = v; savePh(); particles.uni.uSize.value = (PARTICLES.find((x) => x.id === ph.particles).size) * v; }));
      }
      L.append(phSlider('Glow', 0, 1, 0.01, ph.glow, (v) => `${Math.round(v * 100)}%`, (v) => { ph.glow = v; savePh(); }));
      L.append(phSlider('Vignette', 0, 1, 0.01, ph.vignette, (v) => `${Math.round(v * 100)}%`, (v) => { ph.vignette = v; savePh(); }));
      L.append(phSlider('Film grain', 0, 1, 0.01, ph.grain, (v) => `${Math.round(v * 100)}%`, (v) => { ph.grain = v; savePh(); }));
    };
    stack(fx(ph.particles), ph.particles === 'none' ? [fx(PARTICLES.find((x) => x.id !== 'none').id)] : []);
  } else if (t === 'light') {
    const lightUI = (sceneId, colour) => (L) => {
      L.append(phChips(SCENES.filter((x) => x.ready).map((x) => ({ id: x.id, name: x.name })), sceneId, (v) => {
        build.scene = v; photoSceneFade(); backdrops.set(v); sfx.setScene(v, SCENE_FADE); sfx.whoosh(); sceneMove(); commit(false);
      }));
      const isOn = (key) => key === 'tail' ? (build.fx.tail ?? build.fx.lights) : key === 'sig' ? build.fx.sig !== false : key === 'glow' ? build.glow.on : build.fx.lights;
      const lamp = (key, label) => h('button', { class: 'ph-toggle' + (isOn(key) ? ' on' : ''), 'data-lamp': key, onclick: () => {
        if (key === 'glow') { build.glow.on = !build.glow.on; car.glow.set(build.glow); sfx.glow(build.glow.on); commit(false); renderPhotoPanel(); requestRender(); return; }
        if (key === 'tail') build.fx.tail = !(build.fx.tail ?? build.fx.lights);
        else if (key === 'sig') { build.fx.sig = !(build.fx.sig !== false); car.setSignature(build.fx.sig); }
        else { build.fx.lights = !build.fx.lights; car.setPop(null); }      // moving lamps go with the switch again
        car.setLights(!!build.fx.lights, build.fx.tail ?? !!build.fx.lights); sfx.lights(); commit(false); renderPhotoPanel(); requestRender();
      } }, h('i'), label);
      L.append(h('div', { class: 'ph-toggles' }, lamp('head', 'Headlights'), lamp('tail', 'Taillights'), lamp('sig', 'Signature'), lamp('glow', 'Underglow')));
      // pop-ups, shutters and folding doors move on their own here: up with the lamps off, or half asleep
      const moving = car.movingLamps;
      if (moving) {
        const row = phSlider({ 'Pop-Up': 'Pop-ups', Hideaway: 'Lamp doors' }[moving] || moving, 0, 1, 0.01, car.pop.target, (v) => (v < 0.005 ? 'Shut' : v > 0.995 ? 'Open' : `${Math.round(v * 100)}%`), (v) => { car.setPop(v); requestRender(); });
        row.dataset.row = 'pop'; L.append(row);
      }
      if (OUTDOOR.has(sceneId)) {
        const lab = timeLabel(light.time);
        const clock = h('div', { class: 'ph-clock' }, h('b', {}, lab.clock), h('span', {}, lab.name));
        L.append(clock);
        const row = phSlider('Time of day', 0, 24, 0.05, light.time, (v) => timeLabel(v).clock, (v) => {
          light.time = v; const l = timeLabel(v); clock.firstChild.textContent = l.clock; clock.lastChild.textContent = l.name;
          backdrops.applyLight(light); saveLight();
          // the preset chips follow the slider in place, without a rebuild
          for (const c of L.querySelectorAll('.ph-times .ph-chip')) c.classList.toggle('on', Math.abs(+c.dataset.id - v) < 0.03);
        });
        row.classList.add('ph-time');
        L.append(row);
        const times = phChips(TIMES.map(([n, v]) => ({ id: v, name: n })), TIMES.find(([, v]) => Math.abs(v - light.time) < 0.03)?.[1], (v) => { light.time = v; backdrops.applyLight(light, true); saveLight(); });
        times.classList.add('ph-times');
        L.append(times);
      } else {
        L.append(phSlider('Temperature', 2000, 10000, 50, light.temp, (v) => `${Math.round(v / 50) * 50} K`, (v) => { light.temp = v; backdrops.applyLight(light); saveLight(); }));
        L.append(h('div', { class: 'ph-swatches' }, LIGHT_COLOURS.map((c) => h('button', {
          class: 'ph-sw' + (colour === c.id ? ' on' : ''), 'aria-label': `${c.name} light`, style: c.hex == null ? '' : `--c:#${c.hex.toString(16).padStart(6, '0')}`,
          onclick: () => { light.colour = c.id; backdrops.applyLight(light, true); saveLight(); sfx.click(); renderPhotoPanel(); },
        }))));
        if (colour !== 'none') L.append(phSlider('Colour', 0, 1, 0.01, light.amount, (v) => `${Math.round(v * 100)}%`, (v) => { light.amount = v; backdrops.applyLight(light); saveLight(); }));
        L.append(phSlider('Brightness', 0.15, 1.6, 0.01, light.bright, (v) => `${Math.round(v * 100)}%`, (v) => { light.bright = v; backdrops.applyLight(light); saveLight(); }));
      }
    };
    const on = LIGHT_COLOURS.find((c) => c.id !== 'none').id;
    const alts = [];
    if (!OUTDOOR.has(build.scene)) alts.push(lightUI('fuji', light.colour));
    if (OUTDOOR.has(build.scene) || light.colour === 'none') alts.push(lightUI('workshop', on));
    stack(lightUI(build.scene, light.colour), alts);
  }
  // put the scroll positions back (rows are matched in order; ghosts don't count)
  liveRows().forEach((r, i) => { if (i in phMem.rows) r.scrollLeft = phMem.rows[i]; });
  P.scrollTop = phMem.top;
  phMore();
}
// a soft fade at the panel's foot while there is more below
function phMore() { const P = $('#phPanel'); P.classList.toggle('more', P.scrollHeight - P.scrollTop - P.clientHeight > 4); }
$('#phPanel').addEventListener('scroll', phMore, { passive: true });
for (const b of document.querySelectorAll('#phTools button')) b.addEventListener('click', () => { ph.tool = ph.tool === b.dataset.tool ? null : b.dataset.tool; sfx.click(); renderPhotoPanel(); });

// tap to focus: a quick tap (not a drag) on the scene focuses there
{
  let down = null;
  canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  canvas.addEventListener('pointerup', (e) => {
    if (!down || !inPhoto()) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), dt = performance.now() - down.t; down = null;
    if (moved > 8 || dt > 400) return;
    const r = canvas.getBoundingClientRect();
    fishEye(() => ray.setFromCamera(unfish(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)), camera));
    // only what the picture shows as solid: not the other designs hanging hidden under the car, nor beams of light
    const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
    const hits = ray.intersectObjects(scene.children, true).filter((x) => x.object.isMesh && x.object.name !== 'Sky' && x.object.material.depthWrite !== false && x.distance > camera.near && shown(x.object));
    if (!hits.length) return;
    focusPoint.copy(hits[0].point); ph.focusMode = 'tap';
    if (ph.dof < 0.05) { ph.dof = 0.45; savePh(); updatePhotoStatus(); }
    const f = $('#phFocus'); f.style.left = `${e.clientX}px`; f.style.top = `${e.clientY}px`;
    f.classList.remove('show'); void f.offsetWidth; f.classList.add('show');
    sfx.click();
    if (ph.tool === 'focus') renderPhotoPanel();
    requestRender();
  });
}
// a tapped point as the plain lens sees it (the fisheye bends the picture)
function unfish(v) { return inPhoto() && ph.fish ? v.multiplyScalar(fishScale(v.x, v.y, camera.aspect, ph.fish)) : v; }
// Fisheye: the lens goes in close and wide at once, so the middle of the car stays its size while its near end
// swells. Only for as long as fn runs: the camera the player turns stays where it is.
const widen = (fov, k) => THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov / 2)) * k));
const _fishBox = new THREE.Box3(), _fishPos = new THREE.Vector3(), _fishDir = new THREE.Vector3();
function fishEye(fn) {
  if (!inPhoto() || !(ph.fish > 0.004)) return fn();
  const fov = camera.fov, D = camera.position.distanceTo(controls.target), T = Math.tan(THREE.MathUtils.degToRad(fov / 2));
  const c = car.root ? car.root.position : controls.target;
  _fishBox.min.set(c.x - 1, c.y, c.z - 2.3); _fishBox.max.set(c.x + 1, c.y + 1.6, c.z + 2.3);
  const gap = _fishBox.distanceToPoint(camera.position), room = Math.max(0, Math.min(gap * 0.85, gap - 0.45));      // never into the bodywork
  const k = Math.min(1 + 2 * ph.fish, Math.max(1, 1.1 / T));            // (a lens that is wide already needs less)
  const step = Math.min(D * (1 - 1 / k), room);
  _fishPos.copy(camera.position);
  camera.position.addScaledVector(camera.getWorldDirection(_fishDir), step);
  camera.fov = widen(fov, D / (D - step)); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  try { return fn(); } finally { camera.position.copy(_fishPos); camera.fov = fov; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); }
}
// where the lens is focused, in metres from the camera
function photoFocus() {
  if (ph.focusMode === 'tap') return camera.position.distanceTo(focusPoint);
  const c = new THREE.Vector3(); if (car.root) { car.root.getWorldPosition(c); c.y += 0.6; }
  return camera.position.distanceTo(c);
}
// what the effects need, for this frame
// (a lens this wide keeps nearly everything sharp, so the fisheye eases the blur)
function photoSettings() { return { ...ph, focus: photoFocus(), dof: ph.dof * (1 - 0.75 * ph.fish) }; }
function renderPhoto(t) {
  const db = renderer.getDrawingBufferSize(new THREE.Vector2());
  fishEye(() => {
    // drawn through a still wider lens, which the last pass bends back (photofx.js)
    const fov = camera.fov, M = fishM(ph.fish);
    if (M > 1) { camera.fov = widen(fov, M); camera.updateProjectionMatrix(); }
    if (particles.active) particles.update(0, db.y * fishSS(ph.fish), camera, car.root ? car.root.position : null);
    photoFX.render(scene, camera, photoSettings(), car, t, particles);
    camera.fov = fov;
  });
}

let lastPhoto = null, lastCard = null, cardJob = null, prView = 'card';
const SHARE_TEXT = 'Check out my latest CharCars creation!';
function capture(longEdge = 2400) {
  const w = window.innerWidth, hgt = window.innerHeight;
  const scale = Math.min(longEdge / Math.max(w, hgt), 3);
  const prev = renderer.getPixelRatio();
  renderer.setPixelRatio(scale);
  renderer.setSize(w, hgt, false);
  if (inPhoto()) renderPhoto(performance.now() / 1000); else renderer.render(scene, camera);
  return new Promise((res) => renderer.domElement.toBlob((b) => {
    renderer.setPixelRatio(prev); renderer.setSize(w, hgt, false); requestRender();
    res(b);
  }, 'image/png'));
}
// where the car sits in the picture (0..1 across and down), so the card frames it
function carFocus() {
  if (!car || !car.root) return null;
  // only what is on show: every slot's other designs and the body kits hang under the car too
  const box = new THREE.Box3(), b = new THREE.Box3();
  car.root.updateMatrixWorld(true);
  car.root.traverseVisible((o) => {
    if (!o.isMesh || !o.geometry) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    box.union(b.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld));
  });
  if (box.isEmpty()) return null;
  let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
  const v = new THREE.Vector3();
  fishEye(() => { for (let i = 0; i < 8; i++) {
    v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(camera);
    if (inPhoto() && ph.fish) { const k = fishScale(v.x, v.y, camera.aspect, ph.fish, true); v.x *= k; v.y *= k; }
    const sx = (v.x + 1) / 2, sy = (1 - v.y) / 2;
    x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
  } });
  const c = (a) => Math.max(0, Math.min(1, a));
  return { x0: c(x0), x1: c(x1), y0: c(y0), y1: c(y1) };
}
function cardInfo(img, focus) {
  const P = build.paint, body = P.mode === 'panels' ? (P.panels.body || P.all) : P.all;
  const fin = FINISHES.find((f) => f[0] === body.finish);
  const chips = [(fin ? fin[1] : 'Gloss').toUpperCase(), `${(build.stance && build.stance.size) || 18}" ALLOYS`];
  const kit = car.kits.find((k) => k.code === car.kit);
  if (kit) chips.push(kit.label.toUpperCase());
  else if (build.stance && build.stance.height >= 0.6) chips.push(car.spec.lift ? 'LIFTED' : 'SLAMMED');
  return { photo: img, focus, model: car.spec.name, name: build.name || car.spec.name, paint: body.color, chips, date: new Date() };
}
const fileName = (ext, tag = '') => `charcars-${(build.name || 'build').toLowerCase().replace(/[^a-z0-9]+/g, '-')}${tag}-${Date.now().toString(36)}.${ext}`;
const photoURL = { photo: null, card: null };
// the viewer shows the card or the plain photo; Share and Save use the one on show
function showResult(view) {
  prView = view;
  const useCard = prView === 'card' && !!lastCard;
  for (const b of document.querySelectorAll('#photoSeg button')) b.classList.toggle('on', b.dataset.v === prView);
  const url = useCard ? photoURL.card : photoURL.photo;
  $('#photoImg').src = url;
  $('#photoImg').classList.toggle('is-card', !!useCard);
  const dl = $('#photoDownload'); dl.href = url; dl.download = (useCard ? lastCard : lastPhoto).name;
  const f = useCard ? lastCard : lastPhoto;
  const canShare = !!(navigator.canShare && navigator.canShare({ files: [f] }));
  $('#photoShare').hidden = !canShare;
  $('#photoHint').textContent = canShare ? 'Share sends it to Photos, Messages and more. You can also press and hold the picture.' : 'Use Save image, or press and hold the picture to save it.';
}
$('#photoShutter').addEventListener('click', async () => {
  sfx.shutter();
  const fl = $('#phFlash'); fl.classList.remove('go'); void fl.offsetWidth; fl.classList.add('go');
  const focus = carFocus();
  const blob = await capture();
  if (!blob) { toast('Could not capture the image'); return; }
  lastPhoto = new File([blob], fileName('png'), { type: 'image/png' });
  lastCard = null;
  for (const k of ['photo', 'card']) if (photoURL[k]) URL.revokeObjectURL(photoURL[k]);
  photoURL.card = null;
  const url = photoURL.photo = URL.createObjectURL(blob);
  const th = $('#photoLast'); th.querySelector('img').src = url; th.classList.add('has');
  th.classList.remove('pop'); void th.offsetWidth; th.classList.add('pop');
  showResult(prView);
  // the share card is made straight away, so Share can open the sheet in the same tap
  const info = cardInfo(null, focus);
  const job = cardJob = (async () => {
    const img = new Image(); img.src = url; await img.decode();
    const cb = await makeCard({ ...info, photo: img });
    if (!cb || cardJob !== job) return;
    lastCard = new File([cb], fileName('jpg', '-card'), { type: 'image/jpeg' });
    photoURL.card = URL.createObjectURL(cb);
    showResult(prView);
  })().catch((e) => { console.warn('share card', e); });
});
$('#photoLast').addEventListener('click', () => { if (lastPhoto) { showResult(prView); $('#photoResult').hidden = false; } });
$('#photoLast').hidden = false;
for (const b of document.querySelectorAll('#photoSeg button')) b.addEventListener('click', () => { if (b.dataset.v !== prView) { sfx.click(); showResult(b.dataset.v); } });
$('#photoShare').addEventListener('click', async () => {
  if (prView === 'card' && !lastCard && cardJob) await cardJob;   // only if tapped before the card is ready
  const f = prView === 'card' && lastCard ? lastCard : lastPhoto;
  try { await navigator.share({ files: [f], text: SHARE_TEXT }); }
  catch (e) { if (e.name !== 'AbortError') toast('Sharing is not available here: use Save image'); }
});
const closeResult = () => { $('#photoResult').hidden = true; };
$('#photoClose').addEventListener('click', closeResult);
$('#photoResultX').addEventListener('click', closeResult);
// a tap on the dark backdrop (anywhere outside the card) also closes it
$('#photoResult').addEventListener('click', (e) => { if (e.target.id === 'photoResult') closeResult(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#photoResult').hidden) closeResult(); });

// ------------------------------------------------------------------ garage library
// ------------------------------------------------------------------ garage portraits
// Each build's card shows a studio shot: the car as built, always in the workshop, from the same
// three-quarter front angle, framed to the car. The workshop is swapped in behind the car for one
// draw into the canvas, copied off, and the view drawn again, all before the screen shows a frame.
const THUMB_V = 9, TW = 640, TH = 320;
const thumbCam = new THREE.PerspectiveCamera(28, 2, 0.1, 200);
const _tb = new THREE.Box3(), _tbo = new THREE.Box3(), _tv = new THREE.Vector3(), _tdir = new THREE.Vector3(0.95, 0.24, -1.12).normalize();
let thumbDirty = true;
function visibleBox(root) {
  _tb.makeEmpty(); root.updateMatrixWorld(true);
  root.traverseVisible((o) => {
    if (!o.isMesh || !o.geometry) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    _tbo.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld); _tb.union(_tbo);
  });
  return _tb;
}
function studioShot(root = car.root) {
  if (!inPhoto() && renderer.getPixelRatio() !== DPR) renderer.setPixelRatio(DPR);   // always a sharp portrait
  const W = backdrops.cache.workshop, cur = backdrops.current, r = renderer, S = scene;
  const box = visibleBox(root), ctr = box.getCenter(new THREE.Vector3());
  const size = r.getSize(new THREE.Vector2()), vw = size.x, vh = Math.min(size.y, Math.round(vw / 2));
  thumbCam.aspect = vw / vh; thumbCam.updateProjectionMatrix();
  // frame it: move in or out until the car's corners fill the frame with a little air round them
  let dist = 7;
  for (let it = 0; it < 5; it++) {
    thumbCam.position.copy(ctr).addScaledVector(_tdir, dist); thumbCam.lookAt(ctr.x, ctr.y - 0.1, ctr.z); thumbCam.updateMatrixWorld();
    let m = 0;
    for (let k = 0; k < 8; k++) {
      _tv.set(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z).project(thumbCam);
      m = Math.max(m, Math.abs(_tv.x) / 1.02, Math.abs(_tv.y) / 0.86);   // the box's corners stand outside the car
    }
    dist *= 0.35 + 0.65 * m;
  }
  const keep = { env: S.environment, bg: S.background, fog: S.fog, exp: r.toneMappingExposure };
  const swap = W && cur && W !== cur;
  if (swap) { S.remove(cur.group); S.add(W.group); S.environment = W.env; S.background = W.background; S.fog = W.fog; backdrops._useAtmo(W); r.toneMappingExposure = W.exposure; }
  r.shadowMap.needsUpdate = true;
  r.setScissorTest(true); r.setViewport(0, 0, vw, vh); r.setScissor(0, 0, vw, vh);
  r.render(S, thumbCam);
  const src = r.domElement, pr = src.width / vw;
  const c = document.createElement('canvas'); c.width = TW; c.height = TH;
  c.getContext('2d').drawImage(src, 0, src.height - vh * pr, vw * pr, vh * pr, 0, 0, TW, TH);
  r.setScissorTest(false); r.setViewport(0, 0, vw, size.y);
  if (swap) { S.remove(W.group); S.add(cur.group); S.environment = keep.env; S.background = keep.bg; S.fog = keep.fog; backdrops._useAtmo(cur); r.toneMappingExposure = keep.exp; }
  r.shadowMap.needsUpdate = true;
  if (inPhoto()) renderPhoto(clock.elapsedTime); else r.render(S, camera);
  requestRender();
  return c.toDataURL('image/jpeg', 0.84);
}
function thumb() {
  if (!thumbDirty && build.thumbV === THUMB_V && build.thumb) return build.thumb;
  try { const t = studioShot(); build.thumbV = THUMB_V; thumbDirty = false; return t; } catch (e) { console.error(e); return build.thumb; }
}
// the car-only half of applyBuild: dress a car as a build (used to photograph builds not on show)
function dress(c, b) {
  c.topDown = !!b.topDown;
  for (const [slot, code] of Object.entries(b.parts)) c.select(slot, code);
  c.setKit(b.kit || null); c.setStance(b.stance); c.applyPaint(b.paint); c.applyWheels(b.wheels); c.applyCabin(b.cabin);
  c.setPlate('front', b.plates.front); c.setPlate('rear', b.plates.rear);
  c.setLights(!!b.fx.lights, b.fx.tail ?? !!b.fx.lights); c.setSignature(b.fx.sig !== false); c.glow.set(b.glow);
  c.decals.clear(); for (const d of b.decals) c.decals.set(d);
}
// builds saved with an old picture are photographed again, one at a time, while the garage is open
let reshooting = false;
async function reshootOld() {
  if (reshooting) return; reshooting = true;
  try {
    for (;;) {
      const m = $('#library'); if (m.hidden || switching || inShowroom()) break;
      const b = garage.builds.find((x) => !x.preview && x.id !== build.id && x.thumbV !== THUMB_V && carCache[x.car]);
      if (!b) break;
      await Promise.all([loadPics(b), new Promise((res) => setTimeout(res, 120))]);
      if ($('#library').hidden || switching) break;
      const c = carCache[b.car];
      try {
        if (c === car) { dress(car, b); b.thumb = studioShot(); applyBuild(true); }
        else {
          scene.remove(car.root); c.root.position.set(0, 0, 0); scene.add(c.root);
          try { dress(c, b); b.thumb = studioShot(c.root); } finally { scene.remove(c.root); scene.add(car.root); requestRender(); }
        }
      } catch (e) { console.error(e); }
      b.thumbV = THUMB_V;
      const u = b.updated; garage.save(b); b.updated = u; garage.persist(); garage.open(build.id);
      const img = document.querySelector(`#libList img[data-bid="${b.id}"]`);
      if (img) { img.style.opacity = '0'; setTimeout(() => { img.src = b.thumb; img.style.opacity = ''; }, 180); }
    }
  } finally { reshooting = false; }
}

// (a showroom car isn't saved, so it needs no portrait)
function saveNow() { clearTimeout(saveTimer); if (build.preview) return; build.thumb = thumb(); garage.save(build); }

function openBuild(id) {
  saveNow();
  build = garage.open(id);
  stickers.select(null);
  applyBuild(true);
  renderPanel();
}

// The garage: a button that starts a new build in the showroom, always in view above the list, then every
// build as a card, newest first, with filters by car once there is more than one
$('#garNew').onclick = () => { sfx.click(); enterShowroom(); };
const garView = { car: 'all', sort: 'recent' };
function renderLibrary() {
  const all = garage.builds.filter((b) => !b.preview);
  $('#garCount').textContent = `${all.length} BUILD${all.length === 1 ? '' : 'S'}`;
  // filters: only once there is something to sort
  const F = $('#garFilters'); F.replaceChildren(); F.hidden = all.length < 2;
  const present = CARS.filter((c) => all.some((b) => b.car === c.id));
  if (garView.car !== 'all' && !present.some((c) => c.id === garView.car)) garView.car = 'all';
  const chip = (id, label, n) => h('button', { class: 'gar-f' + (garView.car === id ? ' on' : ''), onclick: () => { garView.car = id; sfx.click(); renderLibrary(); } }, label, h('small', {}, String(n)));
  F.append(chip('all', 'All', all.length), ...present.map((c) => chip(c.id, c.name, all.filter((b) => b.car === c.id).length)));
  const S = $('#garSort'); S.hidden = F.hidden; S.textContent = garView.sort === 'recent' ? 'Newest' : 'A–Z';
  S.onclick = () => { garView.sort = garView.sort === 'recent' ? 'name' : 'recent'; sfx.click(); renderLibrary(); };
  const list = all.filter((b) => garView.car === 'all' || b.car === garView.car)
    .sort((a, b) => garView.sort === 'name' ? a.name.localeCompare(b.name) : (b.updated || 0) - (a.updated || 0));
  const L = $('#libList'); L.replaceChildren();
  list.forEach((b, n) => {
    const spec = carSpec(b.car), cur = b.id === build.id;
    const nameEl = h('div', { class: 'gc-name' }, b.name);
    const li = h('li', { class: 'gc' + (cur ? ' cur' : ''), style: `animation-delay:${Math.min(n, 6) * 0.05}s` });
    const more = h('button', { class: 'gc-more', 'aria-label': `More for ${b.name}`, onclick: (e) => { e.stopPropagation(); li.classList.toggle('open'); sfx.click(); } },
      (() => { const g = svgEl('svg', { viewBox: '0 0 24 24' }); for (const x of [6, 12, 18]) g.append(svgEl('circle', { cx: x, cy: 12, r: 1.8 })); return g; })());
    li.append(
      h('button', { class: 'gc-main', onclick: () => openSaved(b) },
        h('div', { class: 'gc-pic' }, h('img', { src: b.thumb || spec.thumb, alt: '', 'data-bid': b.id }), cur ? h('span', { class: 'gc-badge' }, 'DRIVING') : null, carMark(b.car)),
        h('div', { class: 'gc-body' }, nameEl,
          h('div', { class: 'gc-model' }, h('b', {}, spec.name.toUpperCase()), spec.kind),
          h('div', { class: 'gc-desc' }, spec.blurb))),
      more,
      h('div', { class: 'gc-acts' }, h('div', {},
        h('button', { class: 'btn small', onclick: () => renameInline(b, nameEl) }, 'Rename'),
        h('button', { class: 'btn small', onclick: () => { if (cur) saveNow(); garage.duplicate(b.id); garage.open(build.id); sfx.click(); renderLibrary(); toast('Duplicated'); } }, 'Duplicate'),
        all.length > 1 ? h('button', { class: 'btn small danger', onclick: () => deleteBuild(b) }, 'Delete') : null)));
    L.append(li);
  });
}
function svgEl(tag, attrs) { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; }
// the car's name in its own lettering, small, on its cards
function carMark(id) {
  const t = { hatch: 'ROCKET', saloon: '浪人', coupe: 'キツネ', muscle: 'Outlaw', razor: 'RAZOR', badger: 'BADGER' }[id];
  return h('span', { class: `gc-mark m-${id}`, 'aria-hidden': 'true' }, t || '');
}
// open a saved build: it drives into the bay (the one on show drives out)
function openSaved(b) {
  if (switching) return;
  closeLibrary();
  if (b.id === build.id) return;
  setTimeout(() => switchCar(b.car, { build: garage.open(b.id) }), 260);
}
function deleteBuild(b) {
  if (!confirm(`Delete “${b.name}”?`)) return;
  const wasCur = b.id === build.id;
  garage.remove(b.id);
  if (wasCur) {
    // the next build drives in to replace it
    const nb = garage.current; closeLibrary();
    setTimeout(() => switchCar(nb.car, { build: nb }), 260);
    return;
  }
  renderLibrary();
}
function renameInline(b, el) {
  const inp = h('input', { class: 'text-in', value: b.name, maxlength: 32, 'aria-label': 'Build name' });
  const done = () => {
    const v = inp.value.trim() || b.name;
    b.name = v; if (b.id === build.id) build.name = v;
    garage.save(b); garage.open(build.id); renderLibrary();
  };
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur(); });
  inp.addEventListener('blur', done);
  inp.addEventListener('click', (e) => e.stopPropagation());
  el.replaceWith(inp); inp.focus(); inp.select();
}
// the garage slides up over a fading backdrop, and back down again
let libTimer = 0;
function openLibrary() {
  saveNow(); renderLibrary();
  const m = $('#library'); clearTimeout(libTimer);
  m.classList.add('closed'); m.hidden = false; $('#libList').scrollTop = 0;
  // let the cards lay out and paint below the screen first, then slide: a slide started in the
  // same frame that builds the list can finish before its first frame shows
  requestAnimationFrame(() => requestAnimationFrame(() => { if (!m.hidden) m.classList.remove('closed'); }));
  setTimeout(reshootOld, 1100);   // after the slide, so a re-shoot never stalls it
}
function closeLibrary() {
  const m = $('#library'); if (m.hidden) return;
  m.classList.add('closed'); clearTimeout(libTimer);
  libTimer = setTimeout(() => { m.hidden = true; }, 460);
}
$('#btnGarage').addEventListener('click', () => { closeMenu(); if (!switching && !inShowroom() && !inPhoto()) { sfx.click(); openLibrary(); } });

// ------------------------------------------------------------------ the menu and the Playground
function closeMenu() { const m = $('#menu'); if (m.hidden) return; m.classList.add('closed'); $('#btnMenu').setAttribute('aria-expanded', 'false'); setTimeout(() => { if (m.classList.contains('closed')) m.hidden = true; }, 280); }
$('#btnMenu').addEventListener('click', () => {
  const m = $('#menu'); if (!m.hidden && !m.classList.contains('closed')) { sfx.click(); closeMenu(); return; }
  if (switching || inShowroom() || inPhoto()) return;
  sfx.click(); m.hidden = false; void m.offsetWidth; m.classList.remove('closed'); $('#btnMenu').setAttribute('aria-expanded', 'true');
});
$('#menu').addEventListener('click', (e) => { if (e.target.id === 'menu') closeMenu(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });
// the Rocket every garage starts with isn't one of Charlie's own until it has been changed
const STOCK_KEYS = ['parts', 'paint', 'wheels', 'cabin', 'decals', 'kit', 'stance', 'glow', 'plates', 'engine'];
const untouched = (b) => { const s = stockBuild(b.name, b.car); return b.car === 'hatch' && b.name === s.name && b.name === "Charlie's Rocket" && STOCK_KEYS.every((k) => JSON.stringify(b[k] ?? null) === JSON.stringify(s[k] ?? null)); };
let play = null;
const playHooks = {
  renderer, audio, sfx, spec: carSpec, flames: () => flameObjs, build: () => build, current: () => build.id,
  builds() { const l = garage.builds.filter((b) => !b.preview).sort((a, b) => (b.updated || 0) - (a.updated || 0)); return l.every(untouched) ? [] : l; },
  level: (b, slot) => ((carSpec(b.car).intensity || {})[slot] || INTENSITY[slot] || [])[+String(b.parts[slot] || '').slice(2)] || 1,
  // the chosen build becomes the one in the garage; its car, shut up and at rest, goes out to play
  async take(id) {
    if (id !== build.id) {
      const nb = garage.get(id), c = await loadCar(nb.car); if (!c) throw new Error('car');
      if (c !== car) { scene.remove(car.root); car = c; decals = car.decals; if (!panelsFor(car).some((p) => p[0] === paintPanel)) paintPanel = 'body'; }
      build = garage.open(id); build.scene = backdrops.id; await Promise.race([loadPics(build), sleep(1500)]); fitShadow(); applyBuild(true);
    }
    for (const g of Object.values(car.hinge)) { g.t = g.target = 0; g.obj.rotation[g.axis] = g.base; }
    bodyRoll.a = bodyRoll.v = 0; car.setBodyAttitude(0, 0, 0); scene.remove(car.root); return car;
  },
  giveBack() { scene.add(car.root); applyBuild(true); car.setBodyAttitude(0, 0, 0); for (const k of Object.keys(scrollMem)) delete scrollMem[k]; delete $('#panel').dataset.tab; renderPanel(); },
  closed(make) {
    playing = null; document.body.classList.remove('playing'); controls.enabled = true; renderer.setPixelRatio(DPR); if (backdrops.current) renderer.toneMappingExposure = backdrops.current.exposure;
    if (!car.root.parent) scene.add(car.root); resize(); frame(overviewKey(), 1, true); updatePill(); sfx.releaseBg(); careSoon(); requestRender(); if (make) setTimeout(enterShowroom, 60);
  },
};
async function openPlay() {
  if (playing || switching || inPhoto() || inShowroom()) return;
  saveNow(); stickers.select(null); if (audio.running) { audio.stop(); renderPanelSoundState(); }
  sfx.holdBg = true; if (sfx.music) { sfx.music.stop(); sfx.amb.stop(0.6); }
  controls.enabled = false; tween = null;
  try { const { Play } = await import('./play.js'); play ||= new Play(playHooks); playing = play; document.body.classList.add('playing'); await play.open(); }
  catch (e) { console.error(e); if (play) { play.state = 'off'; play.ui.hideSplash(); play.ui.show(''); } playHooks.closed(); toast('The Playground could not load. Check your connection.'); }
}
$('#btnPlay').addEventListener('click', () => { closeMenu(); openPlay(); });
// its physics engine is fetched quietly after launch, so the Playground works offline too (sw.js keeps it)
appReady.then(() => setTimeout(() => { if (navigator.serviceWorker && navigator.serviceWorker.controller) fetch('vendor/rapier/rapier-0.14.0.js').catch(() => {}); }, 9000));

// ------------------------------------------------------------------ showroom
// A new build starts here: the UI slides away, a stock car (gloss white) rolls in, and the arrows
// cycle through the models, each name arriving in its own style. "Start this build" keeps the car on
// show as a new saved build; "Back" brings the last build back.
const SR_TITLES = {
  hatch: () => h('div', { class: 't-rocket' }, h('span', { class: 'streaks' }, h('i'), h('i'), h('i')), h('b', {}, 'ROCKET')),
  saloon: () => h('div', { class: 't-ronin' }, h('i', { class: 'hanko' }), h('b', { class: 'kanji', lang: 'ja' }, h('span', {}, '浪'), h('span', {}, '人')), h('i', { class: 'slash' }), h('em', {}, 'RONIN')),
  coupe: () => h('div', { class: 't-kitsune' }, h('b', { class: 'kana', lang: 'ja' }, ...[...'キツネ'].map((c, i) => h('span', { style: `--i:${i}` }, c))), h('em', {}, ...[...'KITSUNE'].map((c, i) => h('span', { style: `--i:${i}` }, c)))),
  muscle: () => h('div', { class: 't-outlaw' }, h('i', { class: 'smoke' }), h('b', {}, 'Outlaw'), h('i', { class: 'tail' }), h('em', {}, 'V8')),
  razor: () => h('div', { class: 't-razor' }, h('i', { class: 'grid' }), h('span', { class: 'cut a' }, h('b', {}, 'RAZOR')), h('span', { class: 'cut b', 'aria-hidden': 'true' }, h('b', {}, 'RAZOR')), h('i', { class: 'blade' })),
  badger: () => h('div', { class: 't-badger' }, h('i', { class: 'track' }), h('b', {}, ...[...'BADGER'].map((c, i) => h('span', { style: `--i:${i}` }, c))), h('span', { class: 'mud', 'aria-hidden': 'true' }, ...[...Array(12)].map((_, i) => h('i', { style: `--i:${i};--x:${Math.round(Math.cos(i * 2.4) * (60 + i * 9))}px;--y:${-40 - (i * 37) % 70}px;--s:${5 + (i * 5) % 9}px` })))),
};
// the names' lettering is tiny and loaded up front, so a name never arrives in a stand-in font
if (document.fonts) for (const [f, t] of [['70px "Yuji Boku"', '浪人'], ['60px "Mochiy Pop One"', 'キツネKITSUNE'], ['74px "Racing Sans One"', 'ROCKET'], ['80px "Yellowtail"', 'Outlaw'], ['64px "Monoton"', 'RAZOR'], ['62px "Black Ops One"', 'BADGER']]) document.fonts.load(f, t).catch(() => {});
let sr = null, srBusy = false;
const inShowroom = () => !!sr;
function srTitle(i, dir) {
  const T = $('#srTitle'), c = CARS[i];
  for (const old of [...T.children]) {
    if (old.classList.contains('leaving')) continue;
    old.classList.remove('in'); old.classList.add('leaving', dir < 0 ? 'out-r' : 'out-l');
    setTimeout(() => old.remove(), 420);
  }
  const t = (SR_TITLES[c.id] || (() => h('div', {}, h('b', {}, c.name.toUpperCase()))))();
  t.classList.add('in'); T.append(t);
  T.setAttribute('aria-label', c.name);
  const K = $('#srKind'); K.replaceChildren(h('b', {}, c.kind), c.blurb);
  K.classList.remove('swap'); void K.offsetWidth; K.classList.add('swap');
  $('#srDots').replaceChildren(...CARS.map((_, k) => h('i', { class: k === i ? 'on' : '' })));
}
function enterShowroom() {
  if (switching || inPhoto() || sr) return;
  closeLibrary(); saveNow();
  sr = { prevId: build.id, want: 0, shown: -1, action: null };
  document.body.classList.remove('sr-leave'); document.body.classList.add('showroom');
  const S = $('#showroom'); S.classList.remove('on', 'busy'); S.hidden = false;
  $('#srTitle').replaceChildren();
  setTimeout(() => { if (!sr) return; S.classList.add('on'); srTitle(0, 1); }, 120);
  sfx.whoosh();
  srPump();
}
function srStep(d) {
  if (!sr || sr.action) return;
  sr.want = (sr.want + d + CARS.length) % CARS.length;
  sfx.click(); srTitle(sr.want, d); srPump();
}
// one thing at a time: drive in the car the arrows want, then act on Start or Back
async function srPump() {
  if (srBusy) return; srBusy = true;
  try {
    while (sr) {
      if (sr.action === 'go' && sr.shown === sr.want) { srFinishGo(); break; }
      if (sr.action === 'back') { await srFinishBack(); break; }
      if (sr.want !== sr.shown) {
        const i = sr.want, c = CARS[i];
        $('#showroom').classList.add('busy');
        const b = stockBuild(garage.freshName(c.id), c.id); b.preview = true;
        await switchCar(c.id, { build: b, fast: true, quiet: true, view: 'showroom' });
        if (sr) { sr.shown = i; $('#showroom').classList.remove('busy'); }
        continue;
      }
      break;
    }
  } finally { srBusy = false; }
}
function srExitUI(then) {
  const S = $('#showroom'); S.classList.remove('on');
  setTimeout(() => { S.hidden = true; $('#srTitle').replaceChildren(); }, 600);
  document.body.classList.add('sr-leave'); document.body.classList.remove('showroom');
  setTimeout(() => document.body.classList.remove('sr-leave'), 900);
  sr = null;
  if (then) then();
}
function srFinishGo() {
  const b = build; delete b.preview;
  b.name = garage.freshName(b.car); b.created = Date.now();
  thumbDirty = true; b.thumb = thumb();
  garage.save(b); garage.open(b.id);
  srExitUI(() => { updatePill(); renderPanel(); frame(overviewKey(), 1, false, 1.1); toast(`${b.name} · new build`); sfx.whoosh(); });
}
async function srFinishBack() {
  const prev = garage.get(sr.prevId) || garage.current;
  const S = $('#showroom'); S.classList.remove('on');
  await switchCar(prev.car, { build: garage.open(prev.id), quiet: true });
  srExitUI(() => { updatePill(); requestRender(); });
}
$('#srPrev').addEventListener('click', () => srStep(-1));
$('#srNext').addEventListener('click', () => srStep(1));
$('#srGo').addEventListener('click', () => { if (!sr || sr.action) return; sr.action = 'go'; sfx.click(); srPump(); });
$('#srBack').addEventListener('click', () => { if (!sr || sr.action) return; sr.action = 'back'; sfx.click(); srPump(); });
addEventListener('keydown', (e) => { if (!sr) return; if (e.key === 'ArrowLeft') srStep(-1); else if (e.key === 'ArrowRight') srStep(1); else if (e.key === 'Escape') $('#srBack').click(); });

// profile picture: tap it and it grows from the top bar to fill the screen; tap outside the circle
// and it shrinks back into place
{
  const btn = $('#profileBtn'), zoom = $('#profileZoom'), img = zoom.querySelector('img');
  let open = false, busy = false;
  // the transform that puts the big picture exactly over the small one
  const toSmall = () => {
    const a = btn.getBoundingClientRect(), b = img.getBoundingClientRect();
    const k = a.width / b.width;
    return `translate(${a.left + a.width / 2 - (b.left + b.width / 2)}px, ${a.top + a.height / 2 - (b.top + b.height / 2)}px) scale(${k})`;
  };
  const show = () => {
    if (open || busy) return;
    open = true; busy = true;
    zoom.hidden = false;
    img.classList.remove('anim'); img.style.transform = toSmall();
    btn.classList.add('away');
    void img.offsetWidth;            // start from the small picture
    img.classList.add('anim'); img.style.transform = 'none';
    zoom.classList.add('open');
    sfx.whoosh();
    setTimeout(() => { busy = false; }, 520);
  };
  const hide = () => {
    if (!open || busy) return;
    busy = true;
    img.classList.add('anim'); img.style.transform = toSmall();
    zoom.classList.remove('open');
    setTimeout(() => { zoom.hidden = true; btn.classList.remove('away'); img.classList.remove('anim'); open = false; busy = false; }, 520);
  };
  btn.addEventListener('click', show);
  zoom.addEventListener('click', (e) => {
    const r = img.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    if (Math.hypot(dx, dy) > r.width / 2) hide();   // taps on the picture itself do nothing
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
}
$('#libClose').addEventListener('click', closeLibrary);
$('#libTour').addEventListener('click', () => { closeLibrary(); resetTour(); setTimeout(startTour, 250); });
$('#library').addEventListener('click', (e) => { if (e.target.id === 'library') closeLibrary(); });
window.addEventListener('pagehide', () => { try { garage.save(build); } catch (e) { /* ignore */ } });

// ------------------------------------------------------------------ loop
const clock = new THREE.Clock();
const bodyRoll = { a: 0, v: 0 };
const pace = new Pace();
let streak = 0, still = 0, lastDraw = 0, lastLife = 0, restUntil = 0, crawl = 0, lastTouch = performance.now();
for (const ev of ['pointerdown', 'pointermove', 'keydown', 'wheel']) addEventListener(ev, () => { lastTouch = performance.now(); }, { capture: true, passive: true });
document.addEventListener('visibilitychange', () => { if (!document.hidden) lastTouch = performance.now(); });
// Resolution for this frame (js/pace.js): lowered only during sustained movement on a phone that isn't
// keeping up, and full again as soon as it stops. Returns true if a sharp frame is due.
function paceView(moving, ms) {
  if (inPhoto() || backdrops.fade || coverScene) { streak = 0; pace.reset(); return false; }
  const now = renderer.getPixelRatio();
  if (moving) {
    still = 0;
    if (++streak > 2 && ms) pace.frame(ms); else pace.reset();   // (ms 0: drawn slowly on purpose)
    const want = DPR * pace.scale;
    if (streak > 8 && Math.abs(now - want) > 1e-3) renderer.setPixelRatio(want);
    return false;
  }
  streak = 0; still += ms;
  if (still < 160 || Math.abs(now - DPR) < 1e-3) return false;
  renderer.setPixelRatio(DPR);
  return true;
}
function loop() {
  requestAnimationFrame(loop);
  if (playing) { playing.frame(clock.getDelta()); return; }      // the Playground has the screen
  const raw = clock.getDelta(), dt = Math.min(raw, 0.05);
  let anim = false, rock = false;
  const camTween = stepTween(dt);
  if (car.root) {
    if (car.update(dt)) anim = true;
    // engine torque twists the body on its springs as the revs climb (a damped spring, so it
    // rocks back when the throttle closes), with a fine shake from the firing; the wheels stay put
    const V = audio.V, load = audio.running ? Math.min(1, Math.max(0, (audio.rpm - V.idle) / (V.max - V.idle))) : 0;
    const R = bodyRoll;
    R.v += ((-0.016 * load ** 0.8 - R.a) * 70 - R.v * 8.5) * dt; R.a += R.v * dt;
    if (audio.running || Math.abs(R.a) > 1e-4 || Math.abs(R.v) > 1e-3) {
      if (!switching) {
        const t = performance.now() / 1000, fire = audio.rpm / 60 * V.cyl / 2;
        const shake = audio.running ? (audio.cranking ? 0.0014 : 0.0005 + 0.0007 * load) * (V.cyl <= 2 ? 2.2 : V.cyl >= 8 ? 0.7 : 1) : 0;
        const lope = audio.running && !audio.cranking ? Math.sin(t * Math.PI * (0.9 + V.lump * 1.4)) * 0.0012 * V.lump * (1 - load) : 0;
        const rk = car.rock;   // a slammed car has less travel left to rock in
        car.setBodyAttitude(0, (R.a + Math.sin(t * 9.1) * shake + lope) * rk, Math.sin(t * Math.min(fire, 60) * 2.1) * shake * 0.4 * rk);
      }
      rock = true;
    } else if (!switching && car.moving) { car.setBodyAttitude(0, 0, 0); anim = true; }
    if (flameUntil) {
      if (performance.now() > flameUntil) { flameUntil = 0; flameObjs.forEach((m) => { m.visible = false; }); popLight.intensity = 0; }
      else flameObjs.forEach((m) => { m.scale.z *= 0.96 + Math.random() * 0.1; });
      anim = true;
    }
  }
  // the car moved or opened: redraw the shadows. Engine rock and shake move the body by millimetres,
  // so while that is all that's happening the shadows follow at a lower rate
  if (anim || (rock && (loop.n = (loop.n || 0) + 1) % 8 === 0)) renderer.shadowMap.needsUpdate = true;
  if (camTween) anim = true;
  if (stickers.tick(dt)) anim = true;
  controls.maxDistance = tween && tween.path ? Infinity : zoomMax;
  if (controls.update()) anim = true;
  if (!tween && landKeepOut(dt)) anim = true;
  if (backdrops.fade) anim = true;
  const photo = document.body.classList.contains('photo');
  if (photo) {
    // tilt: roll the camera about its view axis (OrbitControls re-levels it every update)
    if (ph.roll) camera.rotateZ(THREE.MathUtils.degToRad(-ph.roll));
    if (particles.active) { particles.uni.uTime.value += dt; anim = true; }
  }
  // an engine ticking over with nothing else going on: 30 frames a second is plenty for its shiver, and
  // half the heat
  const now = performance.now();
  const ticking = rock && !anim && !dirty && !(audio.running && audio.target > audio.V.idle * 1.2);
  if (rock && !(ticking && now - lastDraw < 30)) anim = true;
  // a scene with a life of its own (Fuji) keeps moving gently at the same easy rate; left untouched for a while
  // it settles (once any car on the road has gone by) and wakes at the next touch
  const life = backdrops.current && backdrops.current.life;
  if (life && !life.onReady) { life.onReady = requestRender; life.onShadow = () => { renderer.shadowMap.needsUpdate = true; }; life.onPass = (s, n, v) => sfx.carPass(s, n, v); }
  const awake = !!life && !life.hold && isReady && now > restUntil && $('#library').hidden && (now - lastTouch < 75000 || life.busy());
  const alive = awake && !anim && !dirty;
  // a phone that can't even keep that up (hot, or very old) gets a still picture for a while instead
  if (!alive) crawl = 0; else if ((crawl = crawl * 0.98 + Math.min(raw * 1000, 200) * 0.02) > 48) { restUntil = now + 45000; crawl = 0; }
  if (alive && now - lastDraw >= 30) anim = true;
  if (paceView(anim || dirty || ticking || alive, ticking || alive ? 0 : raw * 1000)) anim = true;
  if ((anim || dirty) && !coverScene) {
    lastDraw = now;
    // keep the near plane as far out as the view allows: much finer depth precision on phone GPUs
    const far = camera.position.distanceTo(controls.target);
    let nn = THREE.MathUtils.clamp(far * 0.04, 0.03, 0.3);
    // looking down from above: cut away the lights and beams between the camera and the car
    if (!photo) nn = THREE.MathUtils.lerp(nn, Math.max(nn, far - 2.7), THREE.MathUtils.smoothstep(-controls.getPolarAngle(), -0.6, -0.4));
    if (Math.abs(nn - camera.near) > 0.004) { camera.near = nn; camera.updateProjectionMatrix(); }
    if (life && isReady) life.update(awake ? Math.min(0.1, (now - lastLife) / 1000) : 0, camera.position, car.id, now - lastTouch > 65000);
    lastLife = now;
    if (photo) renderPhoto(clock.elapsedTime); else if (!backdrops.renderFade(camera)) renderer.render(scene, camera);
    dirty = false;
    if (tab === 'decals') stickers.draw();
  }
}

// ------------------------------------------------------------------ cars
// one-off set-up once a car's GLB is in: Photo Mode's travel axis and wheel radius, lamp lights, decals
function prepareCar(c) {
  carCache[c.id] = c;
  const b = new THREE.Box3().setFromObject(c.root), sz = b.getSize(new THREE.Vector3());
  c.forward = sz.x > sz.z ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
  c.length = Math.max(sz.x, sz.z); c.width = Math.min(sz.x, sz.z);
  const wb = new THREE.Box3().setFromObject(c.wheelMounts.FL.mount); c.wheelRadius = Math.max(0.2, wb.getSize(new THREE.Vector3()).y / 2);
  // everything solid casts a shadow; glass, lamp glows and effects don't
  c.root.traverse((o) => {
    if (!o.isMesh) return;
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    o.castShadow = ms.every((m) => !m.transparent && m.blending === THREE.NormalBlending && m.visible !== false);
    o.receiveShadow = true;
  });
  c.setupLampLights();
  c.glow = new Underglow(); c.glow.attach(c);
  c.decals = new DecalManager(c, () => { dirty = true; });     // (stickers cast no shadow, so the shadows needn't be drawn again)
}
async function loadCar(id) {
  if (carCache[id]) return carCache[id];
  if (carLoading[id]) return carLoading[id];
  return (carLoading[id] = (async () => {
    const c = new Car(carSpec(id));
    await c.load(carBytes[id] ? await carBytes[id] : c.spec.url);
    delete carBytes[id];
    prepareCar(c);
    return c;
  })());
}
const carLoading = {}, carBytes = {}, carGot = {}, warmKeep = [];
// download a car's GLB, reporting progress (the launch fetches every car while the logo plays)
async function fetchCar(id, onProgress) {
  const url = carSpec(id).url;
  try {
    const r = await fetch(url), n = +r.headers.get('content-length') || 0;
    if (!r.ok) throw new Error(r.status);
    if (!r.body || !n) { const b = await r.arrayBuffer(); carGot[id] = 1; keepCar(url, b); return b; }
    const rd = r.body.getReader(), parts = []; let got = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; carGot[id] = Math.min(1, got / n); onProgress?.(carGot[id]); }
    const out = new Uint8Array(got); let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    carGot[id] = 1; keepCar(url, out.buffer); return out.buffer;
  } catch (e) { carGot[id] = 1; return null; }   // loadCar then fetches it the usual way
}
// keep a downloaded car for next time and offline, one at a time, dropping its older versions (sw.js
// serves them from this cache; app updates leave it alone)
let keeping = Promise.resolve();
function keepCar(url, buf) {
  if (!('caches' in window) || !('serviceWorker' in navigator)) return;
  keeping = keeping.then(async () => {
    const c = await caches.open('charcars-cars');
    if (await c.match(url)) return;
    await c.put(url, new Response(buf, { headers: { 'content-type': 'model/gltf-binary', 'content-length': String(buf.byteLength) } }));
    for (const old of await c.keys(url, { ignoreSearch: true })) if (!old.url.endsWith(url)) await c.delete(old);
  }).catch((e) => console.warn('car cache', e));
}

// ------------------------------------------------------------------ launch preload
// Behind the launch screen, everything is made ready so nothing loads or stutters later: every car
// is downloaded and set up, both scenes are built, and every shader the app can use is compiled
// (each car in each scene with all its parts, kits, tops and lamps shown, every paint finish, decals,
// and Photo Mode's effects and particles), drawn once to the screen and once through Photo Mode.
// It starts as soon as the app opens and runs in small steps (gate), which pause while the launch's
// logo plays so it stays smooth. loadPct drives the loading page's progress.
let loadStage = 'cars', loadPark = null;     // what the loading page's messages talk about
async function preloadAll(gate) {
  const others = CARS.map((c) => c.id).filter((id) => id !== car.id);
  const prog = (a, b, k) => { loadPct = Math.max(loadPct, a + (b - a) * Math.min(1, k)); };
  // 1. download (0–40%): started at boot; the car on show is already in
  await new Promise((res) => {
    const tick = () => {
      const k = CARS.reduce((t, c) => t + (carGot[c.id] || 0), 0) / CARS.length;
      prog(0, 0.4, k);
      if (k >= 1) res(); else setTimeout(tick, 100);
    };
    tick();
  });
  // 2. set up the other cars (40–55%)
  loadStage = 'prep';
  for (let i = 0; i < others.length; i++) {
    await gate();
    try { await loadCar(others[i]); } catch (e) { console.error(e); }
    prog(0.4, 0.55, (i + 1) / others.length);
  }
  // (test browsers can open the app without the warm-up: ?quick)
  if (navigator.webdriver && new URLSearchParams(location.search).has('quick')) { loadPct = 1; return; }
  // 3. build the scenes (55–70%), with the light cars that park up on the pass
  await Promise.race([loadMeet(), new Promise((r) => setTimeout(r, 8000))]);
  let steps = 0;
  loadStage = 'places';
  await gate();
  await backdrops.buildAll(() => { steps++; prog(0.55, 0.7, 1 - Math.exp(-steps / 20)); }, gate);
  prog(0.55, 0.7, 1);
  // 4. compile and draw everything (70–100%)
  loadStage = 'park';
  await warmAll(gate, (k) => prog(0.7, 1, k));
}

async function warmAll(gate, onP) {
  const cars = CARS.map((c) => carCache[c.id]).filter(Boolean);
  const scenes = Object.keys(backdrops.cache);
  const shown = car, sceneId = backdrops.id, popParent = popLight.parent;
  const all = { ...ph, motion: 1, dof: 0.6, glow: 0.6, bokeh: 0.5 };
  const WHEEL_FINISHES = ['metallic', 'painted', 'satin', 'matte', 'polished'];
  let n = 0; const total = scenes.length * cars.length + 1;
  // compile for the screen and for a render target (Photo Mode and the scene cross-fade draw into one)
  // (compileAsync lets the GPU link the shaders in the background where the browser can, so a tap on
  // Start is not held up waiting for them)
  const compileBoth = async () => {
    const go = (rt) => { renderer.setRenderTarget(rt); return renderer.compileAsync ? renderer.compileAsync(scene, camera) : renderer.compile(scene, camera); };
    const a = go(null), b = go(photoFX.rtScene);
    renderer.setRenderTarget(null);
    await Promise.all([a, b]);
  };
  photoFX.render(scene, camera, all, car, 0, null);   // makes Photo Mode's targets
  for (const sid of scenes) {
    await sendPictures(renderer, [backdrops.cache[sid].group], gate);
    backdrops.set(sid);
    for (const c of cars) {
      loadPark = [c.spec.name, sid];
      await gate();
      if (car.root.parent) scene.remove(car.root);
      scene.add(c.root);
      if (c.body) c.body.add(popLight);
      // show everything the car or the scene can ever show, wherever the camera is
      const hidden = [], culled = [];
      scene.traverse((o) => {
        if (!o.visible) { hidden.push(o); o.visible = true; }
        if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; }
      });
      particles.group.visible = false;
      try {
        // The cars share their shaders. The first car goes through everything in every scene; each of
        // the others is drawn in full once, in the first scene (which also hands its geometry to the
        // GPU), and elsewhere only has its own materials matched to shaders that are ready by then.
        if (sid !== scenes[0] && c !== cars[0]) { await compileBoth(); continue; }
        // every paint and wheel finish on the real materials
        const paint = JSON.parse(JSON.stringify(build.paint)); paint.mode = 'all';
        for (let k = 0; k < Math.max(FINISHES.length, WHEEL_FINISHES.length); k++) {
          paint.all.finish = FINISHES[Math.min(k, FINISHES.length - 1)][0];
          c.applyPaint(paint);
          c.applyWheels({ ...build.wheels, finish: WHEEL_FINISHES[Math.min(k, WHEEL_FINISHES.length - 1)] });
          await compileBoth();
          await gate();
        }
        // a decal
        c.decals.set({ id: '__warm', kind: 'roundel', text: '7', font: 'Unbounded', color: '#111214', outline: null, panel: 'door_r', p: [0.05, -0.12, 0.7], n: [1, 0, 0], size: 0.3, rot: 0 });
        await compileBoth();
        await gate();
        // drawn once to the screen (with its shadows) and once through Photo Mode with every pass on,
        // and the first time, with every kind of particle
        renderer.shadowMap.needsUpdate = true;
        renderer.render(scene, camera);
        await gate();
        // three.js draws a frame's shadows before it updates the light list, so the first frame after
        // a scene change (or during a cross-fade) draws them with the other scene's lights: those are
        // separate shaders. Draw that change both ways too.
        for (const other of scenes) {
          if (other === sid) continue;
          backdrops.set(other); renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera);
          await gate();
          backdrops.set(sid); renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera);
          await gate();
        }
        if (n === 0) for (const pt of PARTICLES) if (pt.id !== 'none') { particles.set(pt.id, 0.2, 1); photoFX.render(scene, camera, all, c, 0, particles); await gate(); }
        particles.group.visible = false;
        photoFX.render(scene, camera, all, c, 0, null);
        // take the stand-in decal off but keep its material: disposing it would let its compiled
        // shader go, and the first real decal would compile it again
        const wd = c.decals.items.get('__warm');
        if (wd) { c.decals._strip(wd); warmKeep.push(wd.mat); c.decals.items.delete('__warm'); }
      } catch (e) { console.error(e); }
      finally {
        for (const o of hidden) o.visible = false;
        for (const o of culled) o.frustumCulled = true;
        scene.remove(c.root);
        onP(++n / total);
      }
    }
  }
  // back to how it was, then one cross-fade each way (its blend pass has its own shader)
  scene.add(shown.root);
  if (popParent) popParent.add(popLight); else if (shown.body) shown.body.add(popLight);
  particles.group.visible = false;
  for (const sid of [...scenes.filter((x) => x !== sceneId), sceneId]) {
    await gate();
    backdrops.set(sid, 1);
    try { backdrops.renderFade(camera); } catch (e) { console.error(e); }
    backdrops.fade = null;
  }
  applyBuild(true);
  renderer.setRenderTarget(null);
  photoFX.dispose(); backdrops.trim();     // hand back the big buffers (their shaders stay ready)
  for (const sid of scenes) await healPictures(renderer, [backdrops.cache[sid].group]);     // and with that room free, make sure every picture arrived
  onP(1);
  requestRender();
}
// the soft shadow under the car is sized to it
function fitShadow(c = car) { shadow.scale.set((c.width || 1.8) / 1.8 * 1.04, (c.length || 4) / 4, 1); }

// Swap cars: the one on show pulls away out of the bay, the next rolls in from behind and settles on
// its springs. Each car opens on the build last used on it (a stock build the first time).
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function animate(dur, fn) {
  return new Promise((res) => {
    const t0 = performance.now();
    const step = () => { const k = Math.min(1, (performance.now() - t0) / (dur * 1000)); fn(k); requestRender(); if (k < 1) requestAnimationFrame(step); else res(); };
    requestAnimationFrame(step);
  });
}
// opts.build: the build to bring in (default: the one last open on that car; it may be the same car,
// which then drives out and back in); fast: quicker, without the starter (the showroom); quiet: no
// toast; view: where the camera settles
async function switchCar(id, opts = {}) {
  if (switching || inPhoto() || (id === car.id && !opts.build)) return;
  const fast = !!opts.fast;
  switching = true;
  document.body.classList.add('swapping');
  saveNow();
  const wasRunning = audio.running && !audio.borrowed;   // (not one still ticking over from the last swap)
  for (const k of Object.keys(car.hinge)) car.setHinge(k, false);
  const old = car;
  const next = loadCar(id).catch((e) => { console.error(e); return null; });
  frame('swap', 1, false, fast ? 0.55 : 0.7);
  if (!fast) await sleep(300);
  // fire it up (the starter turns it over first if it was off), then pull away, the sound panning
  // off with it
  await audio.start({ crank: !fast, borrow: !wasRunning });
  audio.hold(0.6); audio.sweep(0.85, 0.05, 1.05);
  sfx.driveOff();
  // pull away: accelerate forwards (-Z) with the nose lifting, wheels rolling
  const D = 14;
  await animate(fast ? 0.75 : 1.0, (k) => {
    const z = -D * k * k;
    old.root.position.z = z; old.roll(-z);
    old.setBodyAttitude(0.02 * old.rock * Math.sin(Math.min(1, k * 2.2) * Math.PI), 0, 0);   // squats as it pulls away
    shadow.position.z = z;
  });
  audio.stop();
  bodyRoll.a = bodyRoll.v = 0; old.setBodyAttitude(0, 0, 0);
  // (it stays in the scene, out of shot, until the next car is in: the light count never changes,
  // so no shader is rebuilt mid-drive)
  const nc = await next;
  if (!nc) { old.root.position.z = 0; old.setBodyAttitude(0, 0, 0); shadow.position.z = 0; toast('That car could not load. Check your connection.'); return endSwitch(); }
  scene.remove(old.root);
  old.root.position.z = 0; old.setBodyAttitude(0, 0, 0); old.roll(0);
  // the next car, on its own build
  car = nc; decals = car.decals;
  if (!panelsFor(car).some((p) => p[0] === paintPanel)) paintPanel = 'body';
  build = opts.build || garage.openCar(id);
  build.scene = backdrops.id;   // the next car arrives where we are
  zoomLimit();
  stickers.select(null);
  const DI = 12;   // (clear of the workshop's tool chests)
  car.root.position.z = DI; car.setBodyAttitude(0, 0, 0);
  scene.add(car.root);
  fitShadow();
  applyBuild(true);
  // a different car: its lists start from the top and at its selected parts
  for (const k of Object.keys(scrollMem)) delete scrollMem[k];
  delete $('#panel').dataset.tab;
  renderPanel();
  try { if (renderer.compileAsync) await renderer.compileAsync(scene, camera); } catch (e) { /* draw compiles */ }
  frame(opts.view === 'showroom' ? 'showroom' : 'swap', 1, false, 0.5);
  // the next car arrives already running, its engine coming in from the left
  await audio.start({ crank: false, borrow: !wasRunning });
  audio.place(-0.85, 0.05); audio.hold(0.4); audio.sweep(0, 1, 1.1);
  setTimeout(() => audio.hold(0), 650);
  sfx.driveIn();
  // roll in from behind, braking to a stop
  await animate(fast ? 1.0 : 1.25, (k) => {
    const e = 1 - (1 - k) ** 3, z = DI * (1 - e);
    car.root.position.z = z; car.roll(-z);
    car.setBodyAttitude(-0.016 * car.rock * Math.sin(Math.max(0, (k - 0.55) / 0.45) * Math.PI), 0, 0);   // nose dips under braking
    shadow.position.z = z;
  });
  // settle: a couple of small, damped bobs on the springs
  sfx.settle();
  await animate(fast ? 0.5 : 0.7, (k) => car.setBodyAttitude(0.007 * car.rock * Math.sin(k * Math.PI * 2.5) * (1 - k), 0, -0.007 * car.rock * Math.sin(k * Math.PI * 2.5) * (1 - k)));
  car.setBodyAttitude(0, 0, 0); car.root.position.set(0, 0, 0); shadow.position.z = 0;
  // it keeps running if it was running before; otherwise it ticks over a moment, then switches off
  if (!wasRunning) setTimeout(() => { if (!switching && audio.running && audio.borrowed) { audio.stop(); renderPanelSoundState(); } }, 1400);
  frame(opts.view === 'showroom' ? 'showroom' : overviewKey(), 1, false, 1.1);
  if (!opts.quiet) toast(`${build.name} · ${car.spec.name}`);
  endSwitch();
}
function endSwitch() {
  switching = false; careSoon();
  if (tab === 'sound') renderPanel();
  document.body.classList.remove('swapping');
  updatePill();
  requestRender();
}
function updatePill() {
  $('#btnGarage').setAttribute('aria-label', `Garage (${build.name}, ${car.spec.name})`);
}

// ------------------------------------------------------------------ boot
async function boot() {
  backdrops.set(build.scene || 'workshop');
  resize();
  loop();
  // the other cars download while the logo plays
  for (const c of CARS) if (c.id !== car.id) carBytes[c.id] = fetchCar(c.id);
  try {
    const pct = (p) => { carGot[car.id] = p; $('#ldPct').textContent = `${Math.round(p * 100)}%`; };
    await car.load(await fetchCar(car.id, pct) || car.spec.url, pct);
    carGot[car.id] = 1;
    loadMeet();
  } catch (e) {
    console.error(e);
    $('.ld-text').textContent = 'The car could not load. Check your connection and reopen the app.';
    $('#splash').classList.add('gone'); $('#loader').hidden = false; coverScene = false;
    return;
  }
  // heavy set-up (materials, shaders) would stutter the launch: once Start is tapped it waits for the
  // logo to finish, otherwise it goes straight on (usually while the Start button is showing)
  if (seqRunning) await launchOverP;
  // (pictures on the car; never hold the launch up for them, they appear when they're ready)
  await Promise.race([tidyPics(garage.builds).then(() => loadPics(build)), new Promise((r) => setTimeout(r, 1500))]);
  prepareCar(car);
  scene.add(car.root);
  decals = car.decals;
  fitShadow();
  applyBuild(true);
  renderPanel();
  resize();
  // frame the overview, then hold the camera pulled back so the reveal can glide in to it
  frame(overviewKey(), 1, true); stepTween(1);
  camera.position.sub(controls.target).multiplyScalar(1.32).add(controls.target);
  camera.position.y += 0.35; camera.lookAt(controls.target); controls.update();
  // everything else, in small steps: from the moment the app opens (so a launch that is still waiting
  // for its tap gets a head start), pausing while the logo plays, then on the loading page if need be
  const gate = async () => { if (seqRunning) await launchOverP; await new Promise((r) => setTimeout(r, 0)); };
  try { await preloadAll(gate); } catch (e) { console.error(e); }
  try { if (renderer.compileAsync) await renderer.compileAsync(scene, camera); else renderer.compile(scene, camera); } catch (e) { /* draw compiles */ }
  renderer.render(scene, camera);
  loadPct = 1; isReady = true;
  document.documentElement.dataset.preloaded = '1';
  readyResolve();
  if (!splash.shown) revealApp();
}
// The loading page's messages: each is about what is really being made ready at the time.
const LOAD_MSGS = {
  cars: ['The cars are on their way', 'Unloading the transporter', 'Checking the tyre pressures', 'Topping up the fuel'],
  prep: ['Bolting on the wheels', 'Polishing the paint', 'Filling the parts shelves'],
  places: ['Building the locations', 'Sweeping the workshop', 'Planting trees up the mountain', 'Drying the track at Whilton Mill', 'Raking the gravel at home'],
  park: ['Warming up the engines', 'Testing the headlights', 'Hiding the best parts for you to find', 'Choosing the music', 'Giving everything one last wipe'],
};
const LOAD_PLACES = { workshop: 'into the workshop', fuji: 'up the mountain pass', whilton: 'to Whilton Mill', home: 'home' };
function loadMessages(box) {
  const used = {}; let timer = 0, last = '', turn = 0, near = false;
  const show = (text, cls) => {
    const old = box.querySelector('.lp-line:not(.off)');
    if (old) { old.classList.add('off'); setTimeout(() => old.remove(), 520); }
    const l = h('div', { class: 'lp-line' + (cls ? ' ' + cls : '') }, ...text.split(' ').map((w, i) => { const s = h('span', {}, h('i', {}, w)); s.style.setProperty('--i', i); return s; }));
    box.append(l);
  };
  const next = () => {
    const pool = LOAD_MSGS[loadStage]; let t;
    if (!last) t = 'One sec, Charlie';
    else if (!near && loadPct > 0.9) { near = true; t = 'Nearly there, Charlie'; }
    else
    // while the cars are driven through every place, every other message says which one is where
    if (loadStage === 'park' && turn++ % 2 && loadPark) t = `Taking the ${loadPark[0]} ${LOAD_PLACES[loadPark[1]] || 'for a spin'}`;
    else { const k = used[loadStage] = (used[loadStage] ?? -1) + 1; t = pool[k % pool.length]; }
    if (t !== last) show(last = t);
    timer = setTimeout(next, 2300);
  };
  next();
  return () => { clearTimeout(timer); show("Let's go, Charlie!", 'go'); };
}
// The logo zoomed away before everything was ready: a loading page holds until it is (its ring spins
// on the compositor; the number moves between the app's steps), then fades into the garage.
function showLoadPage() {
  const lp = $('#loadPage'), pct = lp.querySelector('.lp-pct');
  lp.hidden = false; requestAnimationFrame(() => requestAnimationFrame(() => lp.classList.add('on')));
  const t0 = performance.now(); let shown = 0;
  const finish = loadMessages(lp.querySelector('.lp-msg'));
  const tick = () => {
    const p = isReady ? 1 : Math.min(0.99, loadPct);
    shown += (p - shown) * 0.3; if (isReady && shown > 0.995) shown = 1;
    lp.style.setProperty('--p', shown.toFixed(4));
    pct.textContent = String(Math.round(shown * 100)); lp.setAttribute('aria-valuenow', pct.textContent);
    if (!isReady || shown < 1) { requestAnimationFrame(tick); return; }
    // a moment at 100%, then into the garage
    finish(); lp.classList.add('done');
    setTimeout(() => {
      lp.classList.add('out');
      revealApp(); sfx.releaseBg();
      setTimeout(() => { lp.hidden = true; lp.classList.remove('on', 'out'); }, 600);
    }, Math.max(950, 900 - (performance.now() - t0)));
  };
  tick();
}
// the logo is flying in (or the loading page fading): draw the scene, glide the camera to the
// overview, slide the UI in
function revealApp() {
  if (!coverScene) return;
  coverScene = false; dirty = true;
  $('#loader').hidden = true;
  frame(overviewKey(), 1, false, 1.5);
  document.body.classList.add('arrive');
  document.body.classList.remove('booting');
  splashDone.then(() => {
    window.__charcars = { get play() { return play; }, get car() { return car; }, garage, get build() { return build; }, frame, get decals() { return decals; }, switchCar, get switching() { return switching; }, CARS, audio, sfx, sheet: sheetCtl, renderer, scene, camera, controls, backdrops, capture, openBuild, applyBuild, PRESETS, THREE, requestRender, tour: startTour, photo: { ph, light, fishEye, focusPoint, renderPhotoPanel, particles, photoFX, enterPhoto, exitPhoto, requestRender } };
    setTimeout(() => { document.body.classList.remove('arrive'); document.documentElement.dataset.ready = '1'; prepareCard(); }, 900);
    if (tourDue()) setTimeout(startTour, 1300);
  });
}
// first-run welcome and tour (js/tour.js)
function startTour() {
  if (switching || document.body.classList.contains('photo') || !car.root) return;
  const box = new THREE.Box3(), v = new THREE.Vector3();
  runTour({
    profileSrc: 'assets/profile-sm.webp',
    sfx,
    // the car's outline on screen, kept between the top bar and the sheet
    carRect() {
      box.setFromObject(car.root);
      let l = 1e9, t = 1e9, r = -1e9, b = -1e9;
      for (let k = 0; k < 8; k++) {
        v.set(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z).project(camera);
        const x = (v.x + 1) / 2 * innerWidth, y = (1 - v.y) / 2 * innerHeight;
        l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y);
      }
      const top = $('#topbar').getBoundingClientRect().bottom + 16, bot = $('#sheet').getBoundingClientRect().top - 16;
      return { left: Math.max(12, l), right: Math.min(innerWidth - 12, r), top: Math.max(top, t), bottom: Math.min(bot, b) };
    },
    // fires once the player has turned the car by about 20 degrees, or zoomed
    onDrag(fn) {
      let a0 = null, r0 = 1;
      const start = () => { a0 = controls.getAzimuthalAngle(); r0 = camera.position.distanceTo(controls.target); };
      const change = () => {
        if (a0 === null) return;
        let d = Math.abs(controls.getAzimuthalAngle() - a0); if (d > Math.PI) d = 2 * Math.PI - d;
        if (d > 0.35 || Math.abs(camera.position.distanceTo(controls.target) / r0 - 1) > 0.15) fn();
      };
      controls.addEventListener('start', start); controls.addEventListener('change', change);
      return () => { controls.removeEventListener('start', start); controls.removeEventListener('change', change); };
    },
    // a slow turn behind the welcome card; when it stops the camera glides back to the usual view
    spin(on) { controls.autoRotate = on; controls.autoRotateSpeed = 0.9; dirty = true; if (!on) frame(overviewKey(), undefined, false, 1.1); },
  });
}

// the version, small in the bottom left corner of the Start screen, gone as soon as it's tapped
$('#ver').textContent = `v${VERSION}`;
if (!splash.shown || seqRunning) $('#ver').hidden = true;

boot();

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  // A new release installs in the background. If it takes over while the launch splash is still
  // waiting for its tap, reload straight into the new version; otherwise it shows next launch.
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    const sp = document.getElementById('splash');
    if (hadController && sp && !sp.matches('.intro, .gone')) location.reload();
  });
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
    // a Home Screen app is often resumed rather than relaunched: look for updates when it comes back
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {}));
}
