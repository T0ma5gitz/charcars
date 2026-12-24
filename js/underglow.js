// Underglow: neon strips under the front, sides and rear of the car, the pool of light they throw on
// the floor, and two real lights that wash the tyres and the underside in the same colour.
// Everything is created once and stays in the scene (switched to zero when off) so changing the
// glow never recompiles a shader.
import * as THREE from 'three';

const FLOOR_VS = `
varying vec2 vP;
void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
// distance to each strip (a segment along the car's edge), a soft pool of light around it
const FLOOR_FS = `
uniform vec3 uColor; uniform float uPower; uniform vec3 uZones; uniform vec2 uHalf;
varying vec2 vP;
float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
float pool(float d) { return 1.0 / (1.0 + d * d * 26.0) * (1.0 - smoothstep(0.35, 1.25, d)); }
void main() {
  vec2 p = vec2(vP.x, -vP.y);          // plane rotated flat: y is along the car (+ = rear)
  float hw = uHalf.x, hl = uHalf.y;
  float g = 0.0;
  g += uZones.x * pool(seg(p, vec2(-hw + 0.15, -hl), vec2(hw - 0.15, -hl)));                         // front
  g += uZones.y * (pool(seg(p, vec2(-hw, -hl + 0.45), vec2(-hw, hl - 0.4))) + pool(seg(p, vec2(hw, -hl + 0.45), vec2(hw, hl - 0.4))));   // sides
  g += uZones.z * pool(seg(p, vec2(-hw + 0.15, hl), vec2(hw - 0.15, hl)));                           // rear
  // under the car the floor sees the strips directly: a gentle fill inside the footprint
  vec2 q = abs(p) - vec2(hw, hl);
  float inside = 1.0 - smoothstep(-0.25, 0.05, max(q.x, q.y));
  g += inside * 0.35 * max(uZones.x, max(uZones.y, uZones.z));
  gl_FragColor = vec4(uColor * g * uPower, 1.0);
}`;

export class Underglow {
  constructor() {
    this.group = null;
    this.state = { on: false, front: true, sides: true, rear: true, color: '#FF842B', power: 0.7 };
  }

  // car: a loaded Car (its body group carries the strips, its root the floor pool)
  attach(car) {
    this.car = car;
    const b = new THREE.Box3();
    // footprint of the body alone (wheels excluded), at the stock stance
    car.body.updateWorldMatrix(true, true);
    car.body.traverse((o) => { if (o.isMesh && o.visible && !/Interior|Glass|Mirror/.test(o.name)) b.expandByObject(o); });
    const sz = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
    const hw = sz.x / 2 - 0.2, hl = sz.z / 2 - 0.32, zc = c.z;
    this.dims = { hw, hl, zc };
    // strips: thin glowing bars tucked under the sills and bumpers
    this.stripMat = new THREE.MeshBasicMaterial({ color: 0xff842b, toneMapped: false });
    this.strips = {};
    const bar = (len, along) => {
      const g = new THREE.CylinderGeometry(0.009, 0.009, len, 8);
      if (along === 'x') g.rotateZ(Math.PI / 2); else g.rotateX(Math.PI / 2);
      return new THREE.Mesh(g, this.stripMat);
    };
    const y = 0.15;
    const f = bar(hw * 2 - 0.3, 'x'); f.position.set(0, y, zc - hl);
    const r = bar(hw * 2 - 0.3, 'x'); r.position.set(0, y, zc + hl);
    const sl = bar(hl * 2 - 0.85, 'z'); sl.position.set(-hw, y, zc + 0.025);
    const sr = bar(hl * 2 - 0.85, 'z'); sr.position.set(hw, y, zc + 0.025);
    this.strips = { front: [f], sides: [sl, sr], rear: [r] };
    this.group = new THREE.Group(); this.group.name = 'UnderglowStrips';
    this.group.add(f, r, sl, sr);
    car.body.add(this.group);
    // the pool of light on the floor
    this.floorMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0xff842b) }, uPower: { value: 0 }, uZones: { value: new THREE.Vector3(1, 1, 1) }, uHalf: { value: new THREE.Vector2(hw, hl) } },
      vertexShader: FLOOR_VS, fragmentShader: FLOOR_FS,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    });
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2 + 2.8, hl * 2 + 2.8), this.floorMat);
    this.floor.rotation.x = -Math.PI / 2; this.floor.position.set(0, 0.012, zc); this.floor.renderOrder = 2;
    this.floor.name = 'UnderglowFloor';
    car.root.add(this.floor);
    // real light: one under each sill, slid towards the zones that are lit
    this.lights = [-1, 1].map((sx) => {
      const l = new THREE.PointLight(0xff842b, 0, 2.6, 1.6);
      l.position.set(sx * (hw - 0.1), 0.12, zc);
      car.body.add(l);
      return l;
    });
    this.set(this.state);
  }

  set(s) {
    Object.assign(this.state, s);
    if (!this.group) return;
    const S = this.state, on = S.on && S.power > 0.001;
    const col = new THREE.Color(S.color);
    const zones = new THREE.Vector3(S.front ? 1 : 0, S.sides ? 1 : 0, S.rear ? 1 : 0);
    const any = zones.x + zones.y + zones.z > 0;
    for (const [k, list] of Object.entries(this.strips)) for (const m of list) m.visible = on && !!S[k];
    this.stripMat.color.copy(col).multiplyScalar(0.6 + 2.4 * S.power);
    this.floorMat.uniforms.uColor.value.copy(col);
    this.floorMat.uniforms.uZones.value.copy(zones);
    this.floorMat.uniforms.uPower.value = on && any ? 0.25 + 1.35 * S.power : 0;
    this.floor.visible = on && any;
    // lights sit nearer whichever end is lit
    const { hl, zc } = this.dims;
    const w = zones.x + zones.y * 0.8 + zones.z;
    const z = w ? zc + (zones.z - zones.x) * hl * 0.55 / w : zc;
    for (const l of this.lights) {
      l.color.copy(col);
      l.position.z = z;
      l.intensity = on && any ? (0.8 + 4.2 * S.power) * (0.55 + 0.15 * (zones.x + zones.y + zones.z)) : 0;
    }
  }
}
