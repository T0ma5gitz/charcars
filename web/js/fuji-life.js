// What moves on the pass: friends' cars running the bends (sideways, if they can), petals, birds, drifting mist,
// flags and streamers, and after dark the town below, lamp glow and fireworks over the valley. Nearly all of it is
// worked out in the shaders from one clock (X.time), so a frame costs a few uniforms and no new shadows.
import * as THREE from 'three';
import { ATMO, rng, clamp, sstep, mix } from './scenekit.js';
import { carMaterial, loadMeet } from './fuji-meet.js';

const NO_RAY = () => {};
const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
const quad = (n) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = n; return g; };
const inst = (g, k, a, n) => g.setAttribute(k, new THREE.InstancedBufferAttribute(a instanceof Float32Array ? a : new Float32Array(a), n));

// halos round lamps: x, y, z, size, r, g, b each
function halos(list, X) {
  const g = quad(list.length), P = [], C = [];
  for (const [x, y, z, s, r, gg, b] of list) { P.push(x, y, z, s); C.push(r, gg, b); }
  inst(g, 'at', P, 4); inst(g, 'col', C, 3);
  const m = new THREE.ShaderMaterial({
    uniforms: { uNight: X.night }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec4 at; attribute vec3 col; varying vec2 vU; varying vec3 vC;
      void main() { vU = position.xy; vC = col; vec4 c = modelViewMatrix * vec4(at.xyz, 1.); float d = -c.z; c.xyz *= 1. - min(.35, at.w * .25) / max(d, 1.); c.xy += position.xy * at.w * .5; gl_Position = projectionMatrix * c; }`,
    fragmentShader: `uniform float uNight; varying vec2 vU; varying vec3 vC; void main() { float r = length(vU); float a = pow(max(0., 1. - r), 2.6) * .55 + pow(max(0., 1. - r * 3.), 2.) * .35; gl_FragColor = vec4(vC * a * uNight, 1.); ${OUT} }`,
  });
  const me = new THREE.Mesh(g, m); me.frustumCulled = false; me.renderOrder = 6; me.raycast = NO_RAY; me.name = 'Halos';
  return me;
}

function petals(X, L) {
  const n = 260, g = quad(n), r = rng(4242), A = [], B = [];
  for (let i = 0; i < n; i++) { A.push(r(), r(), r(), r()); B.push(r()); }
  inst(g, 'rnd', A, 4); inst(g, 'tone', B, 1);
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: X.time, uLit: L }, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 rnd; attribute float tone; uniform float uTime; varying vec2 vU; varying float vT, vS;
      void main() {
        const vec3 S = vec3(36., 7.5, 36.);
        float g = .8 + .4 * sin(uTime * .31), t = uTime;
        vec3 p = mod(rnd.xyz * S + vec3(.95, -.42 - rnd.w * .25, -.55) * t, S);
        p.xz += vec2(sin(t * (1.1 + rnd.w) + rnd.x * 40.), cos(t * (1.3 + rnd.y) + rnd.z * 40.)) * (.25 + .3 * rnd.w) * g;
        p += vec3(-13., .03, -14.);
        float a = t * (1.6 + rnd.w * 2.6) + rnd.y * 6.28, b = t * (1.1 + rnd.x * 2.) + rnd.z * 6.28;
        vec3 u = vec3(cos(a), sin(a) * sin(b), sin(a) * cos(b)), v = vec3(-sin(a) * .4, cos(b), sin(b)); v = normalize(v - u * dot(u, v));
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        float s = (.017 + .012 * rnd.w) * smoothstep(.5, 1.6, -mv.z) * (1. + smoothstep(8., 24., -mv.z) * .7);
        mv.xyz += (viewMatrix * vec4((u * position.x * .8 + v * position.y) * s, 0.)).xyz;
        vU = position.xy; vT = tone; vS = .72 + .28 * abs(cos(b));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform vec3 uLit; varying vec2 vU; varying float vT, vS;
      void main() { vec2 p = vU; float w = .62 * sqrt(max(0., 1. - p.y * p.y)) * (1.05 - .25 * p.y); if (abs(p.x) > w || (p.y > .72 && abs(p.x) < (p.y - .72) * .7)) discard;
        gl_FragColor = vec4(mix(vec3(.95, .52, .64), vec3(1., .82, .87), vT) * vS * uLit, 1.); ${OUT} }`,
  });
  const me = new THREE.Mesh(g, m); me.frustumCulled = false; me.raycast = NO_RAY; me.name = 'Petals';
  return me;
}

// tyre smoke: a ring of puffs, each with its place and the moment it was made
const PUFFS = 56;
function smoke(X) {
  const g = quad(PUFFS), at = new Float32Array(PUFFS * 4).fill(-1e3), v = new Float32Array(PUFFS * 2);
  inst(g, 'at', at, 4); inst(g, 'vel', v, 2);
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: X.time, aFogCol: ATMO.aFogCol, uNight: X.night }, transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 at; attribute vec2 vel; uniform float uTime; varying vec2 vU; varying float vA;
      void main() { float a = (uTime - at.w) / 2.6; vU = position.xy; vA = a < 0. || a > 1. ? 0. : smoothstep(0., .06, a) * pow(1. - a, 1.6);
        vec3 p = at.xyz + vec3(vel.x, .55, vel.y) * a * 1.6; vec4 c = modelViewMatrix * vec4(p, 1.); float r = .35 + 1.9 * sqrt(max(a, 0.)), q = at.x * 9. + a * .6;
        c.xy += mat2(cos(q), sin(q), -sin(q), cos(q)) * position.xy * r; vA *= smoothstep(1., 4., -c.z); gl_Position = vA > 0. ? projectionMatrix * c : vec4(2., 2., 2., 1.); }`,
    fragmentShader: `uniform vec3 aFogCol; uniform float uNight; varying vec2 vU; varying float vA;
      void main() { vec2 q = vU + .13 * sin(vU.yx * 5. + vA * 3.); float d = max(0., 1. - length(q)); gl_FragColor = vec4(mix(vec3(.93), aFogCol, .4) * mix(1., .16, uNight), vA * .42 * smoothstep(0., .75, d)); ${OUT} }`,
  });
  const me = new THREE.Mesh(g, m); me.frustumCulled = false; me.renderOrder = 5; me.raycast = NO_RAY; me.name = 'Smoke';
  return me;
}

function birds(X, L) {
  const P = [], B = [], r = rng(77);
  for (let i = 0; i < 9; i++) {
    const o = [(r() - 0.5) * 26, (r() - 0.5) * 7, (r() - 0.5) * 26, r() * 6.28];
    for (const s of [-1, 1]) for (const q of [[0, 0, 0.36], [0, 0, -0.3], [s, 0, -0.16]]) { P.push(...q); B.push(...o); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('o', new THREE.Float32BufferAttribute(B, 4));
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: X.time, uLit: L }, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 o; uniform float uTime;
      void main() { float a = uTime * .085 + o.w * .035; float R = 62. + 14. * sin(uTime * .05); vec3 c = vec3(-82., 21. + 6. * sin(uTime * .11), 92.) + vec3(cos(a) * R, 0., sin(a) * R) + o.xyz;
        vec3 f = vec3(-sin(a), 0., cos(a)), s = vec3(cos(a), .25, sin(a)); float fl = sin(uTime * 7.5 + o.w * 5.) * smoothstep(-.2, .5, sin(uTime * .6 + o.w));
        gl_Position = projectionMatrix * viewMatrix * vec4(c + (s * position.x + f * position.z) * 1.15 + vec3(0., abs(position.x) * (.18 + .55 * fl), 0.), 1.); }`,
    fragmentShader: `uniform vec3 uLit; void main() { gl_FragColor = vec4(vec3(.06, .065, .08) + uLit * .05, 1.); ${OUT} }`,
  });
  const me = new THREE.Mesh(g, m); me.frustumCulled = false; me.raycast = NO_RAY; me.name = 'Birds';
  return me;
}

const PTS = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
const px = (me, u) => { me.onBeforeRender = (r) => { u.value = r.getPixelRatio(); }; me.frustumCulled = false; me.raycast = NO_RAY; return me; };
// the town in the valley: clusters of windows and street lamps along its roads
function town(H, X) {
  const r = rng(515), P = [], C = [];
  const hubs = []; for (let i = 0; i < 14; i++) hubs.push([-420 - r() * 1000, 80 + r() * 1150, 60 + r() * 150]);
  for (let t = 0; t < 5000 && P.length < 720 * 3; t++) {
    const h = hubs[Math.floor(r() * hubs.length)], a = r() * 6.283, d = h[2] * Math.pow(r(), 0.8), g = r() < 0.55;
    let x = h[0] + Math.cos(a) * d, z = h[1] + Math.sin(a) * d; if (g) { if (r() < 0.5) x = h[0] + Math.round((x - h[0]) / 42) * 42; else z = h[1] + Math.round((z - h[1]) / 42) * 42; }
    const y = H(x, z); if (y > -140) continue;
    P.push(x, y + 5, z); const q = r(), k = 0.5 + r() * 0.7; C.push(...(q < 0.62 ? [1, 0.62, 0.28] : q < 0.92 ? [1, 0.9, 0.75] : q < 0.96 ? [1, 0.15, 0.1] : [0.35, 0.7, 1]).map((v) => v * k));
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('col', new THREE.Float32BufferAttribute(C, 3));
  const u = { value: 1 };
  return px(new THREE.Points(g, new THREE.ShaderMaterial({ ...PTS, uniforms: { uPx: u, uTime: X.time, uNight: X.night },
    vertexShader: `attribute vec3 col; uniform float uPx, uTime; varying vec3 vC; void main() { vC = col * (.8 + .2 * sin(uTime * 2. + position.x * 3.)); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_PointSize = uPx * (2.1 + 1.5 * fract(position.x * 7.3)); }`,
    fragmentShader: `uniform float uNight; varying vec3 vC; void main() { float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * uNight * uNight * .95 * max(0., 1. - d * d), 1.); ${OUT} }` })), u);
}
// fireworks over the valley: three shells every so often, worked out from the clock alone
function fireworks(X) {
  const r = rng(909), N = 130, S = 4, P = [], I = [];
  for (let s = 0; s < S; s++) for (let i = 0; i < N; i++) { const y = 1 - 2 * (i + 0.5) / N, a = i * 2.39996, q = Math.sqrt(1 - y * y); P.push(Math.cos(a) * q, y, Math.sin(a) * q); I.push(s, r()); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('id', new THREE.Float32BufferAttribute(I, 2));
  const u = { value: 1 };
  return px(new THREE.Points(g, new THREE.ShaderMaterial({ ...PTS, uniforms: { uPx: u, uTime: X.time, uNight: X.night },
    vertexShader: `attribute vec2 id; uniform float uPx, uTime; varying vec3 vC;
      float h(float n) { return fract(sin(n * 127.1) * 43758.5453); }
      void main() {
        float T = 19., cyc = floor(uTime / T), t = uTime - cyc * T - 2.5 - id.x * 1.25 - h(cyc + id.x) * .6, k = cyc * 7. + id.x * 13.;
        vec3 base = vec3(-640. + (h(k) - .5) * 330., 8. + h(k + 1.) * 75., 760. + (h(k + 2.) - .5) * 300.); float R = 52. + 34. * h(k + 3.);
        float rise = t + 1.1, a = max(t, 0.), v = 0.; vec3 p;
        if (t < 0.) { p = base - vec3(0., 150. * (1. - rise / 1.1) , 0.); v = rise > 0. && id.y < .02 ? .7 : 0.; }
        else { p = base + position * (.93 + .1 * id.y) * R * (1. - exp(-a * 2.3)) - vec3(0., 9. * a * a, 0.); v = pow(max(0., 1. - a / 2.6), 1.4) * (a > 1.1 ? .55 + .45 * sin(uTime * 34. + id.y * 60.) : 1.); }
        float c = h(k + 4.); vec3 c1 = c < .25 ? vec3(1., .42, .12) : c < .5 ? vec3(1., .22, .4) : c < .75 ? vec3(.35, .7, 1.) : vec3(1., .8, .35);
        vC = mix(vec3(1., .95, .85), c1, smoothstep(0., .35, a)) * v * 1.7; if (h(k + 5.) > .5) vC = mix(vC, vC.brg, step(.62, id.y));
        gl_Position = v > .001 ? projectionMatrix * modelViewMatrix * vec4(p, 1.) : vec4(2., 2., 2., 1.); gl_PointSize = uPx * (2.2 + 1.6 * v); }`,
    fragmentShader: `uniform float uNight; varying vec3 vC; void main() { float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * smoothstep(.55, 1., uNight) * max(0., 1. - d), 1.); ${OUT} }` })), u);
}

// under each car: a soft shadow, and at night its headlamps' light on the road ahead (premultiplied, so one draw does both)
function underCar(u) {
  const g = new THREE.BufferGeometry(), P = [], U = [], I = [];
  const q = (x, z0, z1, y, k) => { const b = P.length / 3; P.push(-x, y, z0, x, y, z0, x, y, z1, -x, y, z1); U.push(-1, 0, k, 1, 0, k, 1, 1, k, -1, 1, k); I.push(b, b + 2, b + 1, b, b + 3, b + 2); };
  q(1.25, -2.6, 2.6, 0.02, 0); q(3.4, -17, -2.0, 0.03, 1);
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('k', new THREE.Float32BufferAttribute(U, 3)); g.setIndex(I);
  const m = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
    vertexShader: 'attribute vec3 k; varying vec3 vK; void main() { vK = k; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float uLamps, uNight; varying vec3 vK;
      void main() { if (vK.z < .5) { vec2 p = vec2(vK.x, vK.y * 2. - 1.); float d = (1. - smoothstep(.45, 1., abs(p.x))) * (1. - smoothstep(.72, 1., abs(p.y))); gl_FragColor = vec4(0., 0., 0., d * mix(.72, .35, uNight)); }
        else { float v = vK.y, w = mix(1., .22, v), a = max(0., 1. - pow(abs(vK.x) / w, 2.)) * smoothstep(0., .45, v) * smoothstep(1.02, .8, v); gl_FragColor = vec4(vec3(1., .86, .62) * a * a * .3 * uLamps * uNight, 0.); } ${OUT} }` });
  const me = new THREE.Mesh(g, m); me.renderOrder = 3; me.raycast = NO_RAY; me.frustumCulled = false; me.name = 'UnderCar';
  return me;
}

const PAINTS = [null, null, 0x3a1d6e, 0xf2b705, 0xe9ebee, 0x0f6f8c, 0xc6231f, 0xf07f22, 0x15171b, 0x3f9c57];
const stubGeo = () => { const g = new THREE.BufferGeometry(), z = (n) => new THREE.BufferAttribute(new Float32Array(3 * n), n); g.setAttribute('position', z(3)); g.setAttribute('normal', z(3)); g.setAttribute('tint', z(4)); g.setAttribute('axle', z(4)); return g; };
class MeetCar {
  constructor(X, moving) {
    this.root = new THREE.Group(); const { m, u } = carMaterial(X); this.u = u;
    this.body = new THREE.Mesh(stubGeo(), m); this.body.raycast = NO_RAY; this.body.name = 'MeetCar'; this.root.add(this.body);
    this.under = underCar({ uLamps: u.lamps, uNight: X.night }); this.root.add(this.under);
    if (moving) { this.lamps = halos([[-0.6, 0.62, -2.05, 1.9, 1, 0.9, 0.7], [0.6, 0.62, -2.05, 1.9, 1, 0.9, 0.7], [-0.6, 0.72, 2.1, 1.0, 1, 0.06, 0.03], [0.6, 0.72, 2.1, 1.0, 1, 0.06, 0.03]], X); this.root.add(this.lamps); }
    this.root.rotation.order = 'YXZ'; this.id = null;
  }
  wear(id, D, paint) {
    this.id = id; const c = D[id]; this.r = c.r; this.body.geometry = c.geo;
    this.u.axF.value.set(c.wheels[0][1], c.wheels[0][2]); this.u.axR.value.set(c.wheels[1][1], c.wheels[1][2]);
    if (paint == null) this.u.paint.value.set(-1, 0, 0); else this.u.paint.value.set(paint);
  }
}

/** Everything that moves on the pass. frame(s) gives the road there; `halo` the lamps' places; H the ground. */
export function buildLife({ X, H, frame, halo, mist, solids }) {
  const g = new THREE.Group(); g.name = 'Life';
  const lit = { value: new THREE.Color(1, 1, 1) };
  const glow = halos(halo, X), pet = petals(X, lit), puff = smoke(X), flock = birds(X, lit), lights = town(H, X), fire = fireworks(X);
  const parked = [new MeetCar(X), new MeetCar(X)], runners = [new MeetCar(X, true), new MeetCar(X, true)];
  for (const c of parked) { c.body.castShadow = true; c.body.receiveShadow = true; }
  for (const c of runners) c.body.receiveShadow = true;
  g.add(glow, pet, puff, flock, lights, fire, ...[...parked, ...runners].map((c) => c.root));
  // backed into the bays, noses to the road
  const spots = [[14.0, 4.8, 0.03], [14.05, 8.0, -0.04]];
  parked.forEach((c, i) => { const [x, z, a] = spots[i]; c.root.position.set(x, H(x, z) + 0.005, z); c.root.rotation.y = Math.PI / 2 + a; solids.push([x - 2.2, x + 2.2, 1.7, z - 0.9, z + 0.9]); });

  let D = null, owner = null, night = 0, wait = 4, run = null, puffAt = 0, puffT = 0, lit0 = false;
  const at = puff.geometry.attributes.at, vel = puff.geometry.attributes.vel, r = Math.random;
  const life = { group: g, onPass: null, onReady: null, onShadow: null, hold: false };   // hold: stand still (the checks)
  // (everyone is dressed as soon as the cars are here, so the launch hands them to the GPU with the rest)
  const got = (d) => { if (!d) return false; D = d; casting(null); runners.forEach((c, i) => c.wear(life.who[i], D, null)); owner = null; if (life.onReady) life.onReady(); return true; };
  loadMeet().then((d) => { if (!got(d)) setTimeout(() => loadMeet().then(got), 20000); });

  // who is here: never the car the player has brought
  function casting(id) {
    owner = id;
    const all = ['coupe', 'saloon', 'hatch', 'badger'].filter((k) => k !== id), who = all.slice(0, 2), rest = all.slice(2);
    life.who = who;
    const p = [rest[rest.length - 1], rest.length > 1 ? rest[0] : who[1]];
    parked[0].wear(p[1], D, rest.length > 1 ? null : 0xf2b705); parked[1].wear(p[0], D, null);
    if (life.onShadow) life.onShadow();
  }
  function start() {
    const two = r() < 0.55, dir = 1, first = r() < 0.5 ? 0 : 1; run = { s: -165, n: two ? 2 : 1, dir, v: 18 + r() * 4, gap: 7.5 + r() * 2.5, told: false };
    runners[0].wear(life.who[first], D, PAINTS[Math.floor(r() * PAINTS.length)]); if (two) runners[1].wear(life.who[1 - first], D, null);
    runners.forEach((c) => { c.drift = 0; c.u0 = 1.85; });
  }
  function place(c, s, cam, dt) {
    const F = frame(s), A = frame(s + 7), G = frame(s + 1), k = A.k;
    // give the camera room: if it is standing in this lane, run behind it instead
    let want = 1.75 - Math.sign(k) * Math.min(1, Math.abs(k) * 40) * 0.35;
    const cu = cam.x - 2.1, ahead = s - cam.z, near = ahead > 0 ? 1 - sstep(5, 15, ahead) : 1 - sstep(14, 30, -ahead);
    if (near > 0 && cam.y < 4 && cu > -0.6 && cu < 4.2) want = mix(want, Math.min(cu + 2.5, 6.4), near);
    c.u0 = s < cam.z - 34 ? want : mix(c.u0, want, 1 - Math.exp(-dt * 5));
    const target = clamp(k * 27, -0.62, 0.62); c.drift += (target - c.drift) * (1 - Math.exp(-dt * 2.6));
    const x = F.x + F.mx * c.u0, z = F.z + F.mz * c.u0;
    c.root.position.set(x, F.y + (c.u0 > 3.6 ? (c.u0 - 3.6) * 0.012 : 0) + 0.004, z);
    c.root.rotation.set(Math.atan(G.y - F.y), Math.atan2(F.dx, F.dz) + Math.PI + c.drift, 0);
    c.body.rotation.z = -c.drift * 0.06;
    c.root.visible = Math.hypot(x - cam.x, z - cam.z, F.y + 0.6 - cam.y) > 2.0;
    c.u.spin.value = (c.u.spin.value - run.v * dt / c.r) % (Math.PI * 2);
    if (Math.abs(c.drift) > 0.16 && puffT <= 0) {
      const h = Math.atan2(F.dx, F.dz) + c.drift, side = r() < 0.5 ? -1 : 1, i = puffAt++ % PUFFS;
      at.setXYZW(i, x - Math.sin(h) * 1.35 + Math.cos(h) * 0.7 * side, F.y + 0.25, z - Math.cos(h) * 1.35 - Math.sin(h) * 0.7 * side, X.time.value); vel.setXY(i, F.dx * 1.5 - F.mx * c.drift * 3, F.dz * 1.5 - F.mz * c.drift * 3); at.needsUpdate = vel.needsUpdate = true;
    }
  }
  /** Move everything on by dt. `calm` holds back the next car, so the pass can come to rest. */
  life.update = (dt, cam, player, calm) => {
    X.time.value += dt; lit0 = true;
    const n = night > 0.01; glow.visible = lights.visible = n; fire.visible = night > 0.55; flock.visible = night < 0.5;
    for (const m of mist) m.map.offset.set(X.time.value * m.v, X.time.value * m.v * 0.4);
    if (!D) { for (const c of [...parked, ...runners]) c.root.visible = false; return; }
    if (owner !== player && !run) casting(player);
    parked.forEach((c) => { c.root.visible = true; });
    if (!run) { runners.forEach((c) => { c.root.visible = false; }); if (!calm && (wait -= dt) <= 0) start(); }
    if (run) {
      run.s += run.v * dt; puffT -= dt;
      const lamp = 0.35 + 0.65 * night; for (let i = 0; i < 2; i++) { const c = runners[i]; if (i < run.n) { c.u.lamps.value = lamp; place(c, run.s - i * run.gap, cam, dt); } else c.root.visible = false; }
      if (puffT <= 0) puffT = 0.055;
      if (!run.told && run.s > -110) { run.told = true; if (life.onPass) life.onPass((cam.z - run.s) / run.v, run.n, run.v); }
      if (run.s > 185) { run = null; wait = 16 + r() * 20; }
    }
  };
  life.busy = () => !!run;
  /** Bring the next car on now (used by the checks). */
  life.send = (s) => { if (!D) return false; if (!owner) casting('razor'); start(); if (s != null) run.s = s; return true; };
  life.setLight = (nt, day) => { night = nt; const k = 0.1 + 0.9 * day; lit.value.setRGB(k * 1.05, k * (0.93 + 0.05 * day), k); for (const c of parked) c.u.lamps.value = 0.25 * nt; };
  return life;
}
