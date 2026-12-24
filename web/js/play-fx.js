// The Playground's sky, sea, smoke, sparks, flames, confetti and tyre marks.
import * as THREE from 'three';
import { SEA } from './play-world.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = (a, b) => a + Math.random() * (b - a);
export const HORIZON = 0xbfe3f5;

export function makeSky() {
  const g = new THREE.Group(), U = { t: { value: 0 } };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1800, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: U,
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 d; uniform float t;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main(){ vec3 q = normalize(d); float y = max(q.y, 0.0);
        vec3 c = mix(vec3(0.52, 0.77, 0.91), vec3(0.09, 0.33, 0.74), pow(y, 0.6));
        vec2 u = q.xz / (y + 0.12) * 1.3 + t * 0.006; float k = n(u) * 0.5 + n(u * 2.1) * 0.3 + n(u * 4.3) * 0.2;
        c = mix(c, vec3(1.0), smoothstep(0.5, 0.66, k) * smoothstep(0.02, 0.22, y) * 0.9);
        float s = dot(q, normalize(vec3(0.45, 0.62, 0.35))); c += vec3(1.0, 0.85, 0.6) * (smoothstep(0.9992, 0.9996, s) * 3.0 + pow(max(s, 0.0), 60.0) * 0.35);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }` }));
  dome.renderOrder = -20; dome.frustumCulled = false; g.add(dome);
  const sea = new THREE.Mesh(new THREE.CircleGeometry(1700, 48).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: U, fog: false,
    vertexShader: 'varying vec3 w; void main(){ w = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }',
    fragmentShader: `varying vec3 w; uniform float t;
      void main(){ float d = length(w.xz - cameraPosition.xz), r = max(max(abs(w.x), abs(w.z)) - 300.0, 0.0);
        float a = sin(w.x * 0.21 + t * 1.1) + sin(w.z * 0.27 - t * 0.9 + sin(w.x * 0.05) * 2.0) + sin((w.x + w.z) * 0.13 + t * 0.7);
        vec3 c = mix(vec3(0.12, 0.62, 0.66), vec3(0.03, 0.30, 0.52), smoothstep(0.0, 90.0, r)); c += smoothstep(1.7, 2.6, a) * 0.16 * (1.0 - smoothstep(60.0, 400.0, d));
        c = mix(c, vec3(1.0), smoothstep(7.0, 3.0, r + a * 0.9) * 0.55); c = mix(c, vec3(0.52, 0.77, 0.91), smoothstep(250.0, 1500.0, d)); gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }` }));
  sea.position.y = SEA; sea.renderOrder = -19; sea.frustumCulled = false; g.add(sea);
  return { group: g, tick: (dt) => { U.t.value += dt; } };
}
// what the paint reflects: a bright sky, a green ground and a warm sun
export function makeEnv(renderer) {
  const s = new THREE.Scene(), geo = new THREE.SphereGeometry(10, 32, 16);
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec3 d; void main(){ vec3 q = normalize(d); vec3 c = q.y > 0.0 ? mix(vec3(1.0, 1.05, 1.1), vec3(0.16, 0.4, 0.85), pow(q.y, 0.55)) : mix(vec3(0.5, 0.6, 0.42), vec3(0.13, 0.2, 0.09), pow(-q.y, 0.4)); float b = sin(q.x * 9.0 + q.z * 5.0) * sin(q.z * 8.0 - q.x * 3.0); c += smoothstep(0.2, 0.8, b) * smoothstep(0.15, 0.5, q.y) * 0.8; c += vec3(1.0, 0.85, 0.6) * smoothstep(0.985, 0.995, dot(q, normalize(vec3(0.45, 0.62, 0.35)))) * 14.0; gl_FragColor = vec4(c, 1.0); }' });
  s.add(new THREE.Mesh(geo, m)); const p = new THREE.PMREMGenerator(renderer), rt = p.fromScene(s, 0.01); p.dispose(); geo.dispose(); m.dispose(); return rt;
}

const MAX = 420, KIND = { puff: 0, glow: 1, chip: 2 };
export class FX {
  constructor() {
    this.group = new THREE.Group(); this.list = []; this.n = 0;
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const at = (k, n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * n), n); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; };
    this.A = at('aP', 4); this.B = at('aC', 4); this.C = at('aK', 2); g.instanceCount = 0; this.geo = g;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'attribute vec4 aP, aC; attribute vec2 aK; varying vec2 u; varying vec4 c; varying float k; void main(){ u = position.xy; c = aC; k = aK.x; float s = sin(aK.y), o = cos(aK.y); vec4 m = viewMatrix * vec4(aP.xyz, 1.0); vec2 q = position.xy; float d = -m.z; c.a *= k > 1.5 ? 1.0 : smoothstep(0.8, 4.5, d); q *= k > 1.5 ? min(1.0, d / 9.0) : 1.0; if (k > 1.5) q.y *= 0.35 + 0.65 * abs(sin(aK.y * 1.7)); m.xy += mat2(o, s, -s, o) * q * aP.w; gl_Position = projectionMatrix * m; if (k < 1.5) { vec4 n = projectionMatrix * vec4(m.xy, min(m.z + aP.w * 1.1, -0.3), 1.0); gl_Position.z = n.z / n.w * gl_Position.w; } }',
      fragmentShader: 'varying vec2 u; varying vec4 c; varying float k; void main(){ float r = length(u), a; if (k > 1.5) a = 1.0; else a = smoothstep(1.0, k > 0.5 ? 0.0 : 0.25, r); a *= c.a; if (a < 0.004) discard; gl_FragColor = vec4(sRGBTransferOETF(vec4(c.rgb, 1.0)).rgb * a, k > 0.5 && k < 1.5 ? 0.0 : a); }' }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 8; this.group.add(this.mesh);
    // tyre marks: a ring of quads
    this.M = 900; this.mi = 0; const mg = new THREE.BufferGeometry(), ix = []; for (let i = 0; i < this.M; i++) ix.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
    this.mp = new THREE.BufferAttribute(new Float32Array(this.M * 12), 3).setUsage(THREE.DynamicDrawUsage); this.mc = new THREE.BufferAttribute(new Float32Array(this.M * 16), 4).setUsage(THREE.DynamicDrawUsage); mg.setAttribute('position', this.mp); mg.setAttribute('color', this.mc); mg.setIndex(ix);
    this.marks = new THREE.Mesh(mg, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, side: THREE.DoubleSide })); this.marks.frustumCulled = false; this.marks.renderOrder = 2; this.group.add(this.marks); this.last = [];
    this.c = new THREE.Color();
  }
  add(kind, p, v, o) { if (this.list.length >= MAX) this.list.shift(); this.c.set(o.color ?? 0xffffff); this.list.push({ k: KIND[kind], x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, r: this.c.r, g: this.c.g, b: this.c.b, a: o.a ?? 0.5, s: o.size ?? 0.4, gs: o.grow ?? 0, life: o.life ?? 1, t: 0, gr: o.g ?? 0, dr: o.drag ?? 1, rot: rnd(0, 6), w: o.spin ?? rnd(-1, 1) }); }
  smoke(p, v, k = 1, color = 0xf2f2f2) { this.add('puff', p, V(v.x * 0.25 + rnd(-0.6, 0.6), rnd(0.4, 1.3), v.z * 0.25 + rnd(-0.6, 0.6)), { color, a: 0.17 * k, size: rnd(0.3, 0.55), grow: 1.7, life: rnd(0.5, 1.05), drag: 1.5 }); }
  sparks(p, n, v) { for (let i = 0; i < n; i++) this.add('glow', p, V(v.x * 0.4 + rnd(-6, 6), rnd(1, 7), v.z * 0.4 + rnd(-6, 6)), { color: Math.random() < 0.5 ? 0xffd27a : 0xff9a3a, a: 1, size: rnd(0.05, 0.13), life: rnd(0.25, 0.7), g: -13, drag: 0.4 }); }
  chips(p, n, v, colors, size = 0.16, up = 6) { for (let i = 0; i < n; i++) this.add('chip', V(p.x + rnd(-0.6, 0.6), p.y + rnd(-0.5, 0.8), p.z + rnd(-0.6, 0.6)), V(v.x * 0.5 + rnd(-4, 4), rnd(0, up), v.z * 0.5 + rnd(-4, 4)), { color: colors[i % colors.length], a: 0.95, size: size * rnd(0.6, 1.3), life: rnd(0.8, 1.7), g: -12, drag: 0.6, spin: rnd(-14, 14) }); }
  confetti(p, n = 60, r = 4) { const C = [0xff842b, 0x3585e0, 0xffc928, 0x23b5a5, 0xff6fa8, 0xe04434]; for (let i = 0; i < n; i++) this.add('chip', V(p.x + rnd(-r, r), p.y + rnd(0, 3), p.z + rnd(-r, r)), V(rnd(-7, 7), rnd(5, 15), rnd(-7, 7)), { color: C[i % 6], a: 1, size: rnd(0.12, 0.24), life: rnd(1.8, 3.4), g: -6.5, drag: 1.3, spin: rnd(-12, 12) }); }
  boom(p) { this.add('glow', p, V(), { color: 0xfff0c0, a: 1, size: 2, grow: 26, life: 0.22 }); for (let i = 0; i < 22; i++) this.add('glow', p, V(rnd(-9, 9), rnd(1, 11), rnd(-9, 9)), { color: [0xff7a1e, 0xffc04a, 0xff4a12][i % 3], a: 0.95, size: rnd(0.8, 1.9), grow: 2.4, life: rnd(0.3, 0.75), drag: 2.4 }); for (let i = 0; i < 14; i++) this.add('puff', p, V(rnd(-4, 4), rnd(2, 6), rnd(-4, 4)), { color: 0x3a3632, a: 0.55, size: rnd(1, 1.8), grow: 2.2, life: rnd(1.2, 2.2), drag: 1.2 }); this.sparks(p, 24, V()); }
  splash(p) { for (let i = 0; i < 46; i++) this.add('puff', V(p.x + rnd(-1.5, 1.5), SEA + 0.2, p.z + rnd(-1.5, 1.5)), V(rnd(-4, 4), rnd(5, 15), rnd(-4, 4)), { color: 0xe9f8ff, a: 0.75, size: rnd(0.25, 0.7), grow: 0.6, life: rnd(0.7, 1.4), g: -14, drag: 0.3 }); }
  /** A wheel's mark from where it last was: k 0..1 how dark */
  mark(i, w, right, k, color) {
    const L = this.last[i]; if (!w.hit || k < 0.12) { this.last[i] = null; return; }
    const p = w.p, W = 0.11, a = [p.x - right.x * W + w.n.x * 0.025, p.y - right.y * W + w.n.y * 0.025, p.z - right.z * W + w.n.z * 0.025, p.x + right.x * W + w.n.x * 0.025, p.y + right.y * W + w.n.y * 0.025, p.z + right.z * W + w.n.z * 0.025];
    if (L) { const d = Math.hypot(p.x - L.x, p.z - L.z); if (d < 0.3) return; if (d < 3) { const o = this.mi * 12, c = this.mi * 16; this.mp.array.set([...L.a, ...a], o); this.c.set(color); for (let q = 0; q < 4; q++) this.mc.array.set([this.c.r, this.c.g, this.c.b, (q < 2 ? L.k : k) * 0.55], c + q * 4); this.mp.addUpdateRange(o, 12); this.mc.addUpdateRange(c, 16); this.mp.needsUpdate = this.mc.needsUpdate = true; this.mi = (this.mi + 1) % this.M; } }
    this.last[i] = { x: p.x, z: p.z, a, k };
  }
  clear() { this.list.length = 0; this.last = []; this.mc.array.fill(0); this.mc.clearUpdateRanges(); this.mc.needsUpdate = true; }
  tick(dt) {
    const { A, B, C } = this; let n = 0; const L = this.list;
    for (let i = L.length - 1; i >= 0; i--) { const p = L[i]; p.t += dt; if (p.t >= p.life) { L.splice(i, 1); continue; } const d = Math.exp(-p.dr * dt); p.vx *= d; p.vz *= d; p.vy = p.vy * d + p.gr * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < 0.04 && p.gr && p.y > SEA) { p.y = 0.04; p.vy *= -0.35; p.vx *= 0.6; p.vz *= 0.6; } p.s += p.gs * dt; p.rot += p.w * dt; }
    for (const p of L) { const u = p.t / p.life, f = p.k === 2 ? Math.min(1, (1 - u) * 4) : (1 - u) * Math.min(1, u * 12 + 0.3); A.array.set([p.x, p.y, p.z, p.s], n * 4); B.array.set([p.r, p.g, p.b, p.a * f], n * 4); C.array.set([p.k, p.rot], n * 2); n++; }
    this.geo.instanceCount = n; A.needsUpdate = B.needsUpdate = C.needsUpdate = true;
  }
  free() { this.geo.dispose(); this.mesh.material.dispose(); this.marks.geometry.dispose(); this.marks.material.dispose(); }
}
