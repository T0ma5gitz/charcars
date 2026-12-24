// Photo Mode effects, rendered only while Photo Mode is open:
//   scene (HDR, MSAA, with depth) -> car mask -> motion blur (background streaks along the car's
//   travel, wheels spun with a rotational blur) -> depth of field (single-pass gather with bokeh
//   shapes and highlight boost) -> glow -> filters, vignette, grain, tone mapping -> screen.
// Particles live in the 3D scene, so depth of field turns them into bokeh like any other light.
import * as THREE from 'three';

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

const MOTION = `
precision highp float;
varying vec2 vUv;
uniform sampler2D tColor, tMask;
uniform vec2 uDir;           // full blur length and direction, in uv
uniform float uSpin;         // wheel arc, radians
uniform vec2 wC[4], wA[4], wB[4];
float car(vec2 uv){ return texture2D(tMask, uv).r; }
float whl(vec2 uv){ return texture2D(tMask, uv).g; }
void main(){
  vec4 c0 = texture2D(tColor, vUv);
  vec4 mk = texture2D(tMask, vUv);
  // background: streak along the direction of travel, leaving the car out of the average
  vec3 bg = vec3(0.); float bw = 0.;
  for (int i = 0; i < 28; i++) {
    vec2 uv = vUv + uDir * (float(i) / 27. - .5);
    float w = 1. - smoothstep(.15, .6, car(uv));
    bg += texture2D(tColor, uv).rgb * w; bw += w;
  }
  vec3 bgc = bw > .05 ? bg / bw : c0.rgb;
  // wheels: blur around the axle, in the wheel's own (projected) plane
  vec3 wc = c0.rgb;
  if (mk.g > .02 && uSpin > 0.) {
    float best = 9.; vec2 cc = vec2(0.), aa = vec2(0.), bb = vec2(0.), uvw = vec2(0.);
    for (int k = 0; k < 4; k++) {
      vec2 d = vUv - wC[k]; float det = wA[k].x * wB[k].y - wA[k].y * wB[k].x;
      if (abs(det) < 1e-7) continue;
      vec2 q = vec2(d.x * wB[k].y - d.y * wB[k].x, wA[k].x * d.y - wA[k].y * d.x) / det;
      float l = length(q);
      if (l < best) { best = l; cc = wC[k]; aa = wA[k]; bb = wB[k]; uvw = q; }
    }
    if (best < 1.25) {
      vec3 acc = vec3(0.); float ws = 0.;
      for (int i = 0; i < 24; i++) {
        float th = uSpin * (float(i) / 23. - .5); float cs = cos(th), sn = sin(th);
        vec2 r = vec2(uvw.x * cs - uvw.y * sn, uvw.x * sn + uvw.y * cs);
        vec2 uv = cc + r.x * aa + r.y * bb;
        float w = smoothstep(.3, .8, whl(uv));
        acc += texture2D(tColor, uv).rgb * w; ws += w;
      }
      if (ws > .05) wc = mix(c0.rgb, acc / ws, smoothstep(.3, .8, mk.g));
    }
  }
  vec3 carc = mk.g > .02 ? wc : c0.rgb;
  gl_FragColor = vec4(mix(bgc, carc, smoothstep(.15, .6, mk.r)), 1.);
}`;

const DOF = `
precision highp float;
varying vec2 vUv;
uniform sampler2D tColor, tDepth;
uniform float cNear, cFar, uFocus, uScale, uMaxR, uBoost, uShape;
uniform vec2 uPx;            // one reference unit, in uv (the screen is 900 units tall)
const float GOLDEN = 2.39996323;
const float RAD = 0.9;
float lin(vec2 uv){ float z = texture2D(tDepth, uv).x * 2. - 1.; return 2. * cNear * cFar / (cFar + cNear - z * (cFar - cNear)); }
float coc(float d){ return clamp(abs(1. / uFocus - 1. / d) * uScale, 0., uMaxR); }
float lum(vec3 c){ return dot(c, vec3(.2126, .7152, .0722)); }
float dot2(vec2 v){ return dot(v, v); }
// bokeh shapes, as signed distances on a unit-sized shape
float sdShape(vec2 p){
  if (uShape < .5) return length(p) - 1.;
  if (uShape < 1.5) { // hexagon
    const vec3 k = vec3(-.866025404, .5, .577350269); p = abs(p); p -= 2. * min(dot(k.xy, p), 0.) * k.xy;
    p -= vec2(clamp(p.x, -k.z * .92, k.z * .92), .92); return length(p) * sign(p.y);
  }
  if (uShape < 2.5) { // heart
    p = p * .62 + vec2(0., .5); p.x = abs(p.x);
    if (p.y + p.x > 1.) return (sqrt(dot2(p - vec2(.25, .75))) - .35355339) / .62;
    return sqrt(min(dot2(p - vec2(0., 1.)), dot2(p - .5 * max(p.x + p.y, 0.)))) * sign(p.x - p.y) / .62;
  }
  // star
  float a = atan(p.y, p.x) + 1.5707963, r = length(p);
  float m = .55 + .45 * pow(abs(cos(2.5 * a)), 1.6);
  return r - m;
}
void main(){
  vec3 c0 = texture2D(tColor, vUv).rgb;
  float cd = lin(vUv), cs = coc(cd);
  vec3 acc = c0; float ws = 1.;
  float radius = RAD, ang = 0.;
  for (int i = 0; i < 100; i++) {
    if (radius >= uMaxR) break;
    vec2 dv = vec2(cos(ang), sin(ang));
    vec2 tc = vUv + dv * radius * uPx;
    vec3 s = texture2D(tColor, tc).rgb;
    float sd = lin(tc), ss = coc(sd);
    if (sd > cd) ss = min(ss, cs * 2.);          // the background never bleeds over a sharp subject
    float d = sdShape(-dv * radius / max(ss, .001));
    float m = 1. - smoothstep(-.06, .06, d);
    m *= smoothstep(.5, 1.5, ss);                // only blurred samples spread
    float w = m * (1. + uBoost * max(lum(s) - .9, 0.));
    acc += s * w; ws += w;
    ang += GOLDEN; radius += RAD / radius * 3.4;
  }
  gl_FragColor = vec4(acc / ws, 1.);
}`;

const BRIGHT = `
precision highp float; varying vec2 vUv; uniform sampler2D tColor; uniform float uExp;
void main(){ vec3 c = texture2D(tColor, vUv).rgb * uExp; float l = max(max(c.r, c.g), c.b);
  gl_FragColor = vec4(c * smoothstep(.85, 2.2, l), 1.); }`;
const BLUR = `
precision highp float; varying vec2 vUv; uniform sampler2D tColor; uniform vec2 uStep;
void main(){ vec3 c = texture2D(tColor, vUv).rgb * .227027;
  c += (texture2D(tColor, vUv + uStep * 1.384615).rgb + texture2D(tColor, vUv - uStep * 1.384615).rgb) * .316216;
  c += (texture2D(tColor, vUv + uStep * 3.230769).rgb + texture2D(tColor, vUv - uStep * 3.230769).rgb) * .070270;
  gl_FragColor = vec4(c, 1.); }`;

const FINAL = `
precision highp float;
varying vec2 vUv;
uniform sampler2D tColor, tBloom;
uniform float uEV, uBloom, uSat, uCon, uFade, uSplit, uMono, uTemp, uTintG, uVig, uGrain, uCA, uTime, uSepia;
uniform vec3 uShadow, uHigh;
uniform vec2 uRes;
uniform float uFish;         // 0 = a plain lens
uniform vec2 uSrc;
// a crisp enlargement (Catmull-Rom in five taps): the middle of a fisheye picture is blown up
// (weighed with the highlights held down, or a lamp's glare would ring)
vec3 soft(vec2 uv){ vec3 c = max(texture2D(tColor, uv).rgb, 0.); return c / (1. + c); }
vec3 crisp(vec2 uv){
  vec2 p = uv * uSrc, c = floor(p - .5) + .5, f = p - c;
  vec2 w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f);
  vec2 w12 = w1 + w2, t0 = (c - 1.) / uSrc, t3 = (c + 2.) / uSrc, t12 = (c + w2 / w12) / uSrc;
  float a = w12.x * w0.y, b = w0.x * w12.y, m = w12.x * w12.y, d = w3.x * w12.y, e = w12.x * w3.y;
  vec3 k = soft(vec2(t12.x, t0.y)) * a + soft(vec2(t0.x, t12.y)) * b + soft(t12) * m + soft(vec2(t3.x, t12.y)) * d + soft(vec2(t12.x, t3.y)) * e;
  k = clamp(k / (a + b + m + d + e), 0., .985);
  return k / (1. - k);
}
float hash(vec2 p){ p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
void main(){
  vec2 d = vUv - .5;
  vec2 uv = vUv;
  if (uFish > 0.) {            // fisheye: see fishScale() below
    vec2 as = vec2(uRes.x / uRes.y, 1.);
    float q = length(d * as) / (.5 * length(as));
    uv = .5 + d * (1. + uFish * q * q) / (1. + uFish);
  }
  vec3 c;
  if (uCA > 0.) {
    vec2 o = d * uCA * .012;
    c = vec3(texture2D(tColor, uv + o).r, texture2D(tColor, uv).g, texture2D(tColor, uv - o).b);
  } else c = uFish > 0. ? crisp(uv) : texture2D(tColor, uv).rgb;
  c += texture2D(tBloom, uv).rgb * uBloom;
  c *= exp2(uEV);
  gl_FragColor = vec4(c, 1.);
  #include <tonemapping_fragment>
  vec3 s = clamp(sRGBTransferOETF(gl_FragColor).rgb, 0., 1.);
  // white balance
  s *= vec3(1. + uTemp * .12, 1. + uTintG * .06, 1. - uTemp * .12);
  float l = dot(s, vec3(.2126, .7152, .0722));
  // split toning: tint shadows and highlights
  s = mix(s, s * mix(uShadow, uHigh, smoothstep(.15, .85, l)) * 1.0, uSplit);
  // saturation, contrast, faded blacks
  l = dot(s, vec3(.2126, .7152, .0722));
  s = mix(vec3(l), s, uSat);
  s = (s - .5) * uCon + .5;
  s = mix(s, vec3(dot(s, vec3(.2126, .7152, .0722))), uMono);
  s = mix(s, vec3(dot(s, vec3(.393, .769, .189)), dot(s, vec3(.349, .686, .168)), dot(s, vec3(.272, .534, .131))), uSepia);
  s = s * (1. - uFade) + uFade * .5 * (1. - s) * .6 + uFade * .12;
  // vignette and film grain
  float v = smoothstep(.95, .25, length(d * vec2(uRes.x / uRes.y, 1.) * 1.25));
  s *= mix(1., v, uVig);
  s += (hash(vUv * uRes + uTime) - .5) * uGrain * .22;
  gl_FragColor = vec4(clamp(s, 0., 1.), 1.);
}`;

// Fisheye. The scene is drawn through a wider lens (fishM times the tangent) and bent back in the last pass:
// the middle of the picture keeps its size, and further out more and more of the scene is squeezed in.
// fishBend (`b`) sets how much: a point q of the way to the corner shows what a plain lens has at q (1 + b q²).
export const fishBend = (fish) => (fish > 0.004 ? Math.pow(fish, 0.8) * 1.35 : 0);
export const fishM = (fish) => 1 + fishBend(fish);
// The enlarged middle needs finer source pixels: drawn this much bigger, with half the antialiasing samples,
// so it takes no more memory than a plain photo.
export const fishSS = (fish) => (fishBend(fish) ? 1.25 : 1);
// a point of the picture (-1..1 each way) to where the plain lens would have it, and back
export function fishScale(x, y, aspect, fish, back = false) {
  const b = fishBend(fish), q = Math.hypot(x * aspect, y) / Math.hypot(aspect, 1);
  if (!b || q < 1e-5) return 1;
  if (!back) return 1 + b * q * q;
  let u = Math.min(q, 1);
  for (let i = 0; i < 12; i++) u -= (u * (1 + b * u * u) - q) / (1 + 3 * b * u * u);
  return u / q;
}

// ------------------------------------------------------------------ particles
const P_VERT = `
attribute float aSeed;
uniform float uTime, uSize, uScale, uKind;
uniform vec3 uBox, uCenter;
uniform float uFocus, uCocK, uMaxR, uPxRef;
varying float vSeed, vA, vRot, vBokeh, vZ;
float h1(float n){ return fract(sin(n * 12.9898) * 43758.5453); }
void main(){
  vec3 p = position;
  float t = uTime;
  float s = aSeed;
  vRot = 0.;
  if (uKind < .5) {          // dust: slow drift
    p += vec3(sin(t * .13 + s * 40.) * .6, sin(t * .09 + s * 17.) * .3 + t * .02, cos(t * .11 + s * 23.) * .6);
  } else if (uKind < 1.5) {  // embers: rise and flicker
    p.y += t * (.35 + h1(s) * .5); p.x += sin(t * 1.3 + s * 30.) * .25; p.z += cos(t * 1.1 + s * 19.) * .25;
  } else if (uKind < 2.5) {  // petals: fall and sway
    p.y -= t * (.25 + h1(s) * .2); p.x += sin(t * .8 + s * 20.) * .6 + t * .15; p.z += cos(t * .6 + s * 13.) * .4;
    vRot = t * (1. + h1(s + 3.)) + s * 6.28;
  } else if (uKind < 3.5) {  // snow
    p.y -= t * (.35 + h1(s) * .25); p.x += sin(t * .5 + s * 20.) * .35; p.z += cos(t * .4 + s * 9.) * .35;
  } else if (uKind < 4.5) {  // fireflies: wander
    p += vec3(sin(t * .7 + s * 40.) * .7, sin(t * .5 + s * 11.) * .35, cos(t * .6 + s * 29.) * .7);
  } else {                   // confetti: tumbling fall
    p.y -= t * (.45 + h1(s) * .35); p.x += sin(t * 1.4 + s * 20.) * .3; p.z += cos(t * 1.2 + s * 9.) * .3;
    vRot = t * (2. + h1(s + 5.) * 3.) + s * 6.28;
  }
  // wrap into a box around the car
  p = uCenter + mod(p - uCenter + uBox * .5, uBox) - uBox * .5;
  vSeed = s;
  vA = 1.;
  if (uKind > 3.5 && uKind < 4.5) vA = .35 + .65 * pow(.5 + .5 * sin(t * (1.5 + h1(s) * 2.) + s * 50.), 3.);
  vec4 mv = modelViewMatrix * vec4(p, 1.);
  float d = max(-mv.z, .1);
  float base = uSize * (.55 + h1(s + 1.) * .9) * uScale / d;
  // depth of field, done per particle: an out-of-focus particle becomes a bokeh disc the size of
  // its circle of confusion, with its light spread over that area
  float coc = clamp(abs(1. / uFocus - 1. / d) * uCocK, 0., uMaxR) * 2. * uPxRef;
  float sz = max(base, coc);
  vBokeh = smoothstep(base * 1.2, base * 2.5, coc);
  vA *= clamp(pow(base / sz, 2.) * (1. + vBokeh * 3.), .04, 1.);
  vZ = d;
  gl_PointSize = min(sz, 256.);
  gl_Position = projectionMatrix * mv;
}`;
const P_FRAG = `
uniform float uKind, uGlow, uShape, cNear, cFar;
uniform vec3 uColor;
uniform sampler2D tDepth;
uniform vec2 uRes;
varying float vSeed, vA, vRot, vBokeh, vZ;
float h1(float n){ return fract(sin(n * 12.9898) * 43758.5453); }
float dot2(vec2 v){ return dot(v, v); }
float sdShape(vec2 p){
  if (uShape < .5) return length(p) - 1.;
  if (uShape < 1.5) { const vec3 k = vec3(-.866025404, .5, .577350269); p = abs(p); p -= 2. * min(dot(k.xy, p), 0.) * k.xy;
    p -= vec2(clamp(p.x, -k.z * .92, k.z * .92), .92); return length(p) * sign(p.y); }
  if (uShape < 2.5) { p.y = -p.y; p = p * .62 + vec2(0., .5); p.x = abs(p.x);
    if (p.y + p.x > 1.) return (sqrt(dot2(p - vec2(.25, .75))) - .35355339) / .62;
    return sqrt(min(dot2(p - vec2(0., 1.)), dot2(p - .5 * max(p.x + p.y, 0.)))) * sign(p.x - p.y) / .62; }
  float a = atan(p.y, p.x) - 1.5707963, r = length(p);
  return r - (.55 + .45 * pow(abs(cos(2.5 * a)), 1.6));
}
void main(){
  // hidden behind the scene? (the scene's own depth, so the car and walls cover particles)
  float z = texture2D(tDepth, gl_FragCoord.xy / uRes).x * 2. - 1.;
  float sceneD = 2. * cNear * cFar / (cFar + cNear - z * (cFar - cNear));
  if (vZ > sceneD + .02) discard;
  vec2 p = gl_PointCoord * 2. - 1.;
  vec3 col = uColor; float a;
  if (uKind > 1.5 && uKind < 2.5) {           // petal: a rounded teardrop with a notch, tumbling
    float cs = cos(vRot), sn = sin(vRot); p = vec2(p.x * cs - p.y * sn, p.x * sn + p.y * cs);
    p.y *= 1.25; float r = length(p) - (.62 - .2 * p.y);
    float notch = smoothstep(.12, .0, length(p - vec2(0., .62)));
    a = (1. - smoothstep(-.08, .04, r)) * (1. - notch);
    col = mix(vec3(1., .78, .86), vec3(.98, .6, .74), h1(vSeed) * .7) * (.8 + .4 * (1. - abs(p.x)));
  } else if (uKind > 4.5) {                   // confetti: little turning rectangles
    float cs = cos(vRot), sn = sin(vRot); p = vec2(p.x * cs - p.y * sn, p.x * sn + p.y * cs);
    a = step(abs(p.x), .75) * step(abs(p.y), .35 * (.4 + .6 * abs(cos(vRot * 1.7))));
    float k = floor(h1(vSeed) * 5.);
    col = k < 1. ? vec3(1., .52, .17) : k < 2. ? vec3(.96, .95, .92) : k < 3. ? vec3(.2, .7, 1.) : k < 4. ? vec3(1., .3, .5) : vec3(1., .85, .2);
  } else {                                    // soft round lights
    float r = length(p);
    a = uKind > 2.5 && uKind < 3.5 ? 1. - smoothstep(.55, 1., r) : pow(max(1. - r, 0.), 1.6);
  }
  // out of focus: the bokeh shape, brighter at the rim like real lens bokeh
  if (vBokeh > .01) {
    float d = sdShape(p * 1.08);
    float b = (1. - smoothstep(-.05, .03, d)) * (.75 + .35 * smoothstep(-.35, -.02, d));
    if (uKind > 1.5 && uKind < 2.5 || uKind > 4.5) col = mix(col, uColor, .3);
    a = mix(a, b, vBokeh);
  }
  if (a < .01) discard;
  gl_FragColor = vec4(col * uGlow * vA, a * vA);
}`;
export const PARTICLES = [
  { id: 'none', name: 'None' },
  { id: 'dust', name: 'Dust', kind: 0, n: 900, size: 0.045, color: [1, 0.88, 0.7], glow: 2.2, add: true },
  { id: 'embers', name: 'Embers', kind: 1, n: 500, size: 0.07, color: [1, 0.45, 0.12], glow: 5, add: true },
  { id: 'petals', name: 'Petals', kind: 2, n: 420, size: 0.16, color: [1, 0.8, 0.88], glow: 1, add: false },
  { id: 'snow', name: 'Snow', kind: 3, n: 1400, size: 0.06, color: [1, 1, 1], glow: 1.4, add: false },
  { id: 'fireflies', name: 'Fireflies', kind: 4, n: 160, size: 0.09, color: [0.85, 1, 0.45], glow: 7, add: true },
  { id: 'confetti', name: 'Confetti', kind: 5, n: 600, size: 0.12, color: [1, 1, 1], glow: 1, add: false },
];

export class Particles {
  constructor() {
    this.group = new THREE.Group(); this.group.visible = false; this.group.renderOrder = 5;
    this.scene = new THREE.Scene(); this.scene.add(this.group);
    this.uni = { uFocus: { value: 5 }, uCocK: { value: 0 }, uMaxR: { value: 20 }, uPxRef: { value: 1 }, uShape: { value: 0 }, cNear: { value: 0.1 }, cFar: { value: 100 },
      tDepth: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 }, uSize: { value: 0.05 }, uScale: { value: 800 }, uKind: { value: 0 }, uBox: { value: new THREE.Vector3(16, 5, 16) },
      uCenter: { value: new THREE.Vector3(0, 2.2, 0) }, uColor: { value: new THREE.Color(1, 1, 1) }, uGlow: { value: 1 } };
    this.mat = new THREE.ShaderMaterial({ uniforms: this.uni, vertexShader: P_VERT, fragmentShader: P_FRAG, transparent: true, depthWrite: false, fog: false });
    this.points = null; this.id = 'none'; this.amount = 1; this.sizeK = 1;
  }
  set(id, amount = this.amount, sizeK = this.sizeK) {
    const def = PARTICLES.find((p) => p.id === id) || PARTICLES[0];
    this.id = def.id; this.amount = amount; this.sizeK = sizeK;
    if (this.points) { this.group.remove(this.points); this.points.geometry.dispose(); this.points = null; }
    if (def.id === 'none') { this.group.visible = false; return; }
    const n = Math.round(def.n * (0.25 + amount * 1.5));
    const pos = new Float32Array(n * 3), seed = new Float32Array(n);
    const b = this.uni.uBox.value;
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * b.x; pos[i * 3 + 1] = Math.random() * b.y; pos[i * 3 + 2] = (Math.random() - 0.5) * b.z;
      seed[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false;
    this.group.add(this.points);
    this.uni.uKind.value = def.kind; this.uni.uSize.value = def.size * sizeK;
    this.uni.uColor.value.setRGB(...def.color); this.uni.uGlow.value = def.glow;
    this.mat.blending = def.add ? THREE.AdditiveBlending : THREE.NormalBlending;
    this.mat.needsUpdate = true;
    this.group.visible = true;
  }
  get active() { return this.group.visible; }
  update(dt, viewH, camera, center) {
    this.uni.uTime.value += dt;
    // point size in pixels for a 1 m sprite at 1 m: the projection's focal length in pixels
    this.uni.uScale.value = viewH / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    if (center) this.uni.uCenter.value.set(center.x, 2.2, center.z);
  }
}

// ------------------------------------------------------------------ filters
const N = { sat: 1, con: 1, fade: 0, split: 0, mono: 0, sepia: 0, temp: 0, tint: 0, vig: 0.15, grain: 0, ca: 0, sh: [1, 1, 1], hi: [1, 1, 1] };
export const FILTERS = [
  { id: 'natural', name: 'Natural', p: {} },
  { id: 'vivid', name: 'Vivid', p: { sat: 1.32, con: 1.12, vig: 0.25 } },
  { id: 'film', name: 'Film', p: { sat: 0.9, con: 0.94, fade: 0.1, split: 0.55, sh: [0.86, 0.95, 1.08], hi: [1.08, 1.0, 0.86], grain: 0.35, vig: 0.3 } },
  { id: 'teal', name: 'Teal & Orange', p: { sat: 1.15, con: 1.08, split: 0.9, sh: [0.72, 1.0, 1.1], hi: [1.16, 0.98, 0.8], vig: 0.3 } },
  { id: 'noir', name: 'Noir', p: { mono: 1, con: 1.38, vig: 0.6, grain: 0.45 } },
  { id: 'retro', name: '70s', p: { sat: 0.78, con: 0.9, fade: 0.18, temp: 0.8, split: 0.5, sh: [1.02, 0.92, 0.8], hi: [1.1, 1.0, 0.8], grain: 0.5, vig: 0.45 } },
  { id: 'neon', name: 'Neon', p: { sat: 1.35, con: 1.16, split: 0.9, sh: [0.85, 0.7, 1.25], hi: [1.15, 0.85, 1.05], ca: 0.8, vig: 0.4 } },
  { id: 'chrome', name: 'Chrome', p: { sat: 0.82, con: 1.06, temp: -0.6, tint: 0.2, vig: 0.2 } },
  { id: 'sepia', name: 'Sepia', p: { sepia: 1, con: 1.05, fade: 0.08, vig: 0.5, grain: 0.3 } },
];

// ------------------------------------------------------------------ the pipeline
export class PhotoFX {
  constructor(renderer) {
    this.r = renderer;
    const gl = renderer.getContext();
    const half = renderer.capabilities.isWebGL2 && (renderer.extensions.has('EXT_color_buffer_half_float') || renderer.extensions.has('EXT_color_buffer_float'));
    this.type = half ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this.samples = renderer.capabilities.isWebGL2 ? Math.min(4, gl.getParameter(gl.MAX_SAMPLES) || 0) : 0;
    const rt = (opts = {}) => new THREE.WebGLRenderTarget(1, 1, { type: this.type, depthBuffer: false, ...opts });
    this.depth = new THREE.DepthTexture(1, 1); this.depth.type = THREE.UnsignedIntType;
    this.rtScene = rt({ depthBuffer: true, depthTexture: this.depth, samples: this.samples });
    this.rtMask = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: true, samples: this.samples });
    this.rtA = rt(); this.rtB = rt();
    this.rtB1 = rt(); this.rtB2 = rt();
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.qScene = new THREE.Scene(); this.qScene.add(this.quad); this.quad.frustumCulled = false;
    this.qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const sm = (frag, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
    const v2 = () => Array.from({ length: 4 }, () => new THREE.Vector2());
    this.mMotion = sm(MOTION, { tColor: { value: null }, tMask: { value: null }, uDir: { value: new THREE.Vector2() }, uSpin: { value: 0 }, wC: { value: v2() }, wA: { value: v2() }, wB: { value: v2() } });
    this.mDof = sm(DOF, { tColor: { value: null }, tDepth: { value: null }, cNear: { value: 0.1 }, cFar: { value: 100 }, uFocus: { value: 5 }, uScale: { value: 0 }, uMaxR: { value: 20 }, uBoost: { value: 2 }, uShape: { value: 0 }, uPx: { value: new THREE.Vector2() } });
    this.mBright = sm(BRIGHT, { tColor: { value: null }, uExp: { value: 1 } });
    this.mBlur = sm(BLUR, { tColor: { value: null }, uStep: { value: new THREE.Vector2() } });
    const f = { tColor: { value: null }, tBloom: { value: null }, uBloom: { value: 0 }, uRes: { value: new THREE.Vector2() }, uTime: { value: 0 }, uFish: { value: 0 }, uSrc: { value: new THREE.Vector2(1, 1) } };
    for (const k of ['uEV', 'uSat', 'uCon', 'uFade', 'uSplit', 'uMono', 'uSepia', 'uTemp', 'uTintG', 'uVig', 'uGrain', 'uCA']) f[k] = { value: 0 };
    f.uShadow = { value: new THREE.Vector3(1, 1, 1) }; f.uHigh = { value: new THREE.Vector3(1, 1, 1) };
    this.mFinal = sm(FINAL, f, { toneMapped: true });
    this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true;
    this.maskBody = new THREE.MeshBasicMaterial({ color: 0xff0000 });
    this.maskWheel = new THREE.MeshBasicMaterial({ color: 0xffff00 });
    this.size = new THREE.Vector2();
    this.blackBg = new THREE.Color(0);
  }
  setSize(w, h, samples) {
    if (this.size.x === w && this.size.y === h) return;
    this.size.set(w, h);
    this.rtScene.samples = this.rtMask.samples = samples;
    this.rtScene.setSize(w, h); this.rtMask.setSize(w, h); this.rtA.setSize(w, h); this.rtB.setSize(w, h);
    const bw = Math.max(1, Math.round(w / 4)), bh = Math.max(1, Math.round(h / 4));
    this.rtB1.setSize(bw, bh); this.rtB2.setSize(bw, bh);
  }
  _pass(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.qScene, this.qCam); }

  // s: the settings (see main.js); car: the Car; t: seconds, for grain
  render(scene, camera, s, car, t, particles) {
    const r = this.r;
    const M = fishM(s.fish);          // the middle is enlarged this much at the end: blurs are drawn that much smaller
    const out = r.getDrawingBufferSize(new THREE.Vector2()), db = out.clone().multiplyScalar(fishSS(s.fish)).round();
    this.setSize(db.x, db.y, fishSS(s.fish) > 1 ? Math.min(2, this.samples) : this.samples);
    // 1. the scene, in HDR with depth
    r.setRenderTarget(this.rtScene); r.render(scene, camera);
    let src = this.rtScene.texture;
    // 2. motion: mask the car (red) and its wheels (yellow), then blur the rest along the travel
    if (s.motion > 0.001 && car && car.root) {
      this._mask(scene, camera, car);
      const m = this.mMotion.uniforms;
      const dir = this._travel(camera, car);
      m.uDir.value.copy(dir).multiplyScalar(s.motion * 0.16 / M);
      m.uSpin.value = s.motion * 2.4;
      this._wheels(camera, car, m);
      m.tColor.value = src; m.tMask.value = this.rtMask.texture;
      this._pass(this.mMotion, this.rtA); src = this.rtA.texture;
    }
    // 3. depth of field
    if (s.dof > 0.001) {
      const d = this.mDof.uniforms;
      d.tColor.value = src; d.tDepth.value = this.depth;
      d.cNear.value = camera.near; d.cFar.value = camera.far;
      d.uFocus.value = Math.max(0.3, s.focus);
      const lensK = THREE.MathUtils.clamp(s.lens / 50, 0.5, 2.2);
      d.uMaxR.value = 6 + 22 * Math.min(1, s.dof * lensK);
      d.uScale.value = s.dof * d.uMaxR.value * s.focus * lensK * 1.4;
      d.uBoost.value = s.bokeh * 6;
      d.uShape.value = s.shape;
      d.uPx.value.set(1 / 900 * db.y / db.x / M, 1 / 900 / M);
      this._pass(this.mDof, src === this.rtA.texture ? this.rtB : this.rtA); src = (src === this.rtA.texture ? this.rtB : this.rtA).texture;
    }
    // particles, with their own bokeh, on top of the (already blurred) scene
    if (particles && particles.active) {
      const target = src === this.rtA.texture ? this.rtA : src === this.rtB.texture ? this.rtB : null;
      let tgt = target;
      if (!tgt) { this.mCopy = this.mCopy || new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: 'varying vec2 vUv; uniform sampler2D t; void main(){ gl_FragColor = texture2D(t, vUv); }', uniforms: { t: { value: null } }, depthTest: false, depthWrite: false }); this.mCopy.uniforms.t.value = src; this._pass(this.mCopy, this.rtA); tgt = this.rtA; }
      const u = particles.uni, d = this.mDof.uniforms, on = s.dof > 0.001;
      u.tDepth.value = this.depth; u.uRes.value.set(db.x, db.y); u.cNear.value = camera.near; u.cFar.value = camera.far;
      u.uFocus.value = Math.max(0.3, s.focus); u.uCocK.value = on ? d.uScale.value * (0.6 + s.bokeh * 0.8) : 0; u.uMaxR.value = on ? d.uMaxR.value * 1.6 : 0;
      u.uPxRef.value = db.y / 900 / M; u.uShape.value = s.shape;
      const ac = r.autoClear; r.autoClear = false; r.setRenderTarget(tgt); r.render(particles.scene, camera); r.autoClear = ac;
      src = tgt.texture;
    }
    // 4. glow
    let bloom = this.black;
    if (s.glow > 0.001) {
      this.mBright.uniforms.tColor.value = src; this.mBright.uniforms.uExp.value = r.toneMappingExposure;
      this._pass(this.mBright, this.rtB1);
      const bw = this.rtB1.width, bh = this.rtB1.height;
      for (let i = 0; i < 2; i++) {
        this.mBlur.uniforms.tColor.value = this.rtB1.texture; this.mBlur.uniforms.uStep.value.set((1 + i) / bw / M, 0); this._pass(this.mBlur, this.rtB2);
        this.mBlur.uniforms.tColor.value = this.rtB2.texture; this.mBlur.uniforms.uStep.value.set(0, (1 + i) / bh / M); this._pass(this.mBlur, this.rtB1);
      }
      bloom = this.rtB1.texture;
    }
    // 5. filters and output
    const f = this.mFinal.uniforms, F = { ...N, ...(FILTERS.find((x) => x.id === s.filter) || FILTERS[0]).p };
    const k = s.filterAmt;
    const L = (a, b) => a + (b - a) * k;
    f.tColor.value = src; f.tBloom.value = bloom; f.uBloom.value = s.glow * 1.6;
    f.uSat.value = L(1, F.sat); f.uCon.value = L(1, F.con); f.uFade.value = L(0, F.fade); f.uSplit.value = L(0, F.split);
    f.uMono.value = L(0, F.mono); f.uSepia.value = L(0, F.sepia); f.uTemp.value = L(0, F.temp) + s.warmth; f.uTintG.value = L(0, F.tint);
    f.uShadow.value.set(...F.sh); f.uHigh.value.set(...F.hi);
    f.uVig.value = Math.min(1, L(N.vig, F.vig) + s.vignette); f.uGrain.value = Math.min(1, L(0, F.grain) + s.grain); f.uCA.value = L(0, F.ca);
    f.uFish.value = fishBend(s.fish); f.uSrc.value.copy(db); f.uEV.value = s.ev || 0; f.uRes.value.set(out.x, out.y); f.uTime.value = (t * 60) % 1000;
    this._pass(this.mFinal, null);
  }
  _mask(scene, camera, car) {
    const r = this.r;
    const bg = scene.background, fog = scene.fog, ov = scene.overrideMaterial, mask = camera.layers.mask, ac = r.autoClear;
    // wheels (tyre, disc, caliper, alloy) are marked so they get the spin blur
    if (car.wheelMounts) for (const w of Object.values(car.wheelMounts)) w.mount.traverse((o) => { o.userData.__wheel = true; });
    car.root.traverse((o) => { if (o.isMesh) { o.layers.enable(o.userData.__wheel ? 2 : 1); } });
    // no scene background here: a colour background forces a clear on every render, which would wipe
    // the body pass before the wheel pass. Clear once by hand instead.
    scene.background = null; scene.fog = null;
    const cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha();
    r.setRenderTarget(this.rtMask); r.setClearColor(0x000000, 1); r.clear(); r.setClearColor(cc, ca);
    r.autoClear = false;
    camera.layers.set(1); scene.overrideMaterial = this.maskBody; r.render(scene, camera);
    camera.layers.set(2); scene.overrideMaterial = this.maskWheel; r.render(scene, camera);
    r.autoClear = ac; camera.layers.mask = mask;
    scene.background = bg; scene.fog = fog; scene.overrideMaterial = ov;
  }
  // the car's long axis on screen
  _travel(camera, car) {
    const o = new THREE.Vector3(), f = new THREE.Vector3();
    car.root.getWorldPosition(o); o.y += 0.5;
    f.copy(car.forward || new THREE.Vector3(0, 0, 1)).transformDirection(car.root.matrixWorld).multiplyScalar(2).add(o);
    const a = o.clone().project(camera), b = f.clone().project(camera);
    const d = new THREE.Vector2((b.x - a.x) * 0.5, (b.y - a.y) * 0.5);
    if (d.lengthSq() < 1e-8) d.set(1, 0);
    return d.normalize();
  }
  _wheels(camera, car, m) {
    const fwd = (car.forward || new THREE.Vector3(0, 0, 1)).clone().transformDirection(car.root.matrixWorld);
    const up = new THREE.Vector3(0, 1, 0);
    const ndc = (v) => { const p = v.clone().project(camera); return new THREE.Vector2(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5); };
    const names = ['FL', 'FR', 'RL', 'RR'];
    names.forEach((n, i) => {
      const w = car.wheelMounts && car.wheelMounts[n];
      if (!w) { m.wA.value[i].set(0, 0); m.wB.value[i].set(0, 0); return; }
      const c = new THREE.Vector3(); w.mount.getWorldPosition(c);
      const R = car.wheelRadius || 0.33;
      const C = ndc(c), A = ndc(c.clone().addScaledVector(up, R)), B = ndc(c.clone().addScaledVector(fwd, R));
      m.wC.value[i].copy(C); m.wA.value[i].copy(A.sub(C)); m.wB.value[i].copy(B.sub(C));
    });
  }
  dispose() { for (const t of [this.rtScene, this.rtMask, this.rtA, this.rtB, this.rtB1, this.rtB2]) t.dispose(); }
}
