// How the cars drive in the Playground: a rigid body on four sprung rays, with arcade tyres, a drift that
// holds itself, a boost and control in the air. No DOM or drawing in here, so tools/play-physics.mjs can drive
// every car in node. Car space as in the garage: -Z is the nose, +Y up, the root on the ground between the axles.
import * as THREE from 'three';

export const GRAVITY = 13;      // a little heavier than life: jumps stay snappy
const V3 = () => new THREE.Vector3();
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;

// Each car's character.
//  mass kg · acc m/s² from rest · top m/s · grip (tyres, in g-ish) · drive f/r/a · freq/damp/travel springs ·
//  lean how much cornering tips the body · steer lock (rad) · quick steering speed · slide how freely it drifts ·
//  air how fast it turns in the air · rough how well it copes off the tarmac · down downforce · tough takes knocks
export const TUNES = {
  hatch:  { mass: 1080, acc: 9.4,  top: 58, grip: 1.20, drive: 'f', freq: 2.0,  damp: 0.42, travel: 0.13, lean: 0.95, steer: 0.62, quick: 8.5, slide: 0.95, air: 5.6, rough: 0.55, down: 0.25, tough: 0.55, gears: 5 },
  saloon: { mass: 1420, acc: 10.2, top: 66, grip: 1.22, drive: 'a', freq: 1.9,  damp: 0.50, travel: 0.12, lean: 0.85, steer: 0.56, quick: 7.0, slide: 1.05, air: 4.6, rough: 0.60, down: 0.35, tough: 0.65, gears: 6 },
  coupe:  { mass: 960,  acc: 9.0,  top: 56, grip: 1.27, drive: 'r', freq: 2.1,  damp: 0.46, travel: 0.11, lean: 0.80, steer: 0.66, quick: 10,  slide: 1.20, air: 6.4, rough: 0.45, down: 0.25, tough: 0.40, gears: 5 },
  muscle: { mass: 1680, acc: 11.4, top: 70, grip: 1.05, drive: 'r', freq: 1.45, damp: 0.34, travel: 0.16, lean: 1.10, steer: 0.54, quick: 5.2, slide: 1.35, air: 4.0, rough: 0.50, down: 0.15, tough: 0.80, gears: 4 },
  razor:  { mass: 1230, acc: 13.0, top: 80, grip: 1.40, drive: 'r', freq: 2.7,  damp: 0.62, travel: 0.08, lean: 0.42, steer: 0.52, quick: 9.0, slide: 0.90, air: 5.0, rough: 0.30, down: 0.60, tough: 0.35, gears: 6 },
  badger: { mass: 2050, acc: 8.2,  top: 47, grip: 1.10, drive: 'a', freq: 1.35, damp: 0.38, travel: 0.26, lean: 0.90, steer: 0.60, quick: 5.5, slide: 0.90, air: 4.4, rough: 1.00, down: 0.10, tough: 1.00, gears: 5 },
};

/** The tune of a build: its car's character, nudged by what's bolted on. level(slot) is the part's 1..10 meter. */
export function tuneFor(build, level = () => 1) {
  const T = { ...TUNES[build.car] || TUNES.hatch }, kit = build.kit ? 8 : 0, L = (s) => clamp((kit && s !== 'exhaust' && s !== 'alloy' ? Math.max(kit, level(s) || 1) : level(s) || 1) / 10, 0, 1) - 0.1;
  const aero = (L('spoiler') * 0.6 + L('splitter') * 0.25 + L('diffuser') * 0.15) / 0.9;
  const go = (L('exhaust') * 0.45 + L('bonnet') * 0.35 + (build.fx && build.fx.turbo ? 0.9 : 0) * 0.2) / 0.9;
  const low = build.car === 'badger' ? 0 : clamp(build.stance?.height || 0, 0, 1), high = build.car === 'badger' ? clamp(build.stance?.height || 0, 0, 1) : 0;
  T.grip *= 1 + 0.08 * aero + 0.03 * low; T.down += 0.45 * aero;
  T.acc *= 1 + 0.12 * go; T.top *= 1 + 0.07 * go - 0.02 * aero;
  T.freq *= 1 + 0.18 * low; T.lean *= 1 - 0.3 * low + 0.25 * high; T.travel *= 1 - 0.25 * low + 0.35 * high; T.rough = clamp(T.rough - 0.25 * low + 0.1 * high, 0, 1.1);
  return T;
}
/** What the picker shows, 0..1 each. */
export function statsOf(T) {
  return [['Speed', (T.top - 38) / 54], ['Launch', (T.acc - 6.5) / 8.6], ['Grip', (T.grip - 0.85) / 0.7], ['Drift', (T.slide - 0.6) / 0.85], ['Tough', T.tough * 0.6 + T.rough * 0.4]].map(([n, v]) => [n, clamp(v, 0.08, 1)]);
}

const UP = 0.32;                // the rays start this far above the hubs
const WHEELS = ['FL', 'FR', 'RL', 'RR'];

export class Ride {
  // shape: { wheels: { FL: [x, y, z], ... }, r (tyre radius), geo: { nose, tail, roof }, lift (body raised by stance) }
  constructor(R, world, T, shape) {
    this.R = R; this.world = world; this.T = T; this.shape = shape; this.g = GRAVITY;
    const { wheels, r, geo } = shape, zf = wheels.FL[2], zr = wheels.RL[2];
    this.zf = zf; this.zr = zr; this.base = zr - zf; this.r = r;
    this.com = V3().set(0, r + 0.10 + (T.rough > 0.9 ? 0.06 : 0), (zf + zr) / 2 + (T.drive === 'f' ? -0.12 : shape.mid ? 0.14 : 0));
    const W = Math.abs(wheels.FR[0]) * 2 + 0.2, L = geo.tail - geo.nose, H = geo.roof, m = T.mass;
    // inertia of a box, a bit more in yaw and pitch than life so it never feels twitchy
    const I = { x: m / 12 * (L * L + H * H) * 0.95, y: m / 12 * (L * L + W * W) * 1.0, z: m / 12 * (W * W + H * H) * 1.25 };
    this.I = I;
    const rb = this.body = world.createRigidBody(R.RigidBodyDesc.dynamic().setCanSleep(false).setCcdEnabled(true).setAdditionalMassProperties(m, this.com, I, { x: 0, y: 0, z: 0, w: 1 }).setLinearDamping(0.02).setAngularDamping(0.25));
    // the body: a hull tucked up at both ends (so it doesn't catch on ramps), and the cabin on top
    const hw = W / 2, yb = r * 0.72, sill = r * 0.8, belt = Math.min(H * 0.62, r + 0.52), n = geo.nose + 0.03, t = geo.tail - 0.03;
    const P = []; for (const s of [-1, 1]) P.push(s * hw, yb, zf + 0.2, s * hw, yb, zr - 0.2, s * hw * 0.9, r + 0.12, n, s * hw * 0.9, r + 0.12, t, s * hw * 0.9, belt - 0.12, n + 0.05, s * hw * 0.95, belt - 0.02, t, s * hw, belt, zf, s * hw, belt, zr);
    const mk = (d, f = 0.32) => { d.setDensity(0).setFriction(f).setRestitution(0.12).setCollisionGroups(0x0002ffff); return world.createCollider(d, rb); };
    const c0 = (zf + zr) / 2 + (shape.mid ? -0.15 : 0.25);
    this.cols = [mk(R.ColliderDesc.convexHull(new Float32Array(P))), mk(R.ColliderDesc.roundCuboid(hw * 0.68 - 0.1, Math.max(0.05, (H - belt) / 2 - 0.02), L * 0.17, 0.1).setTranslation(0, (H + belt) / 2 - 0.08, c0))];
    this.sill = sill;
    this.w = WHEELS.map((k, i) => {
      const [x, y, z] = wheels[k], front = i < 2, share = front ? (zr - this.com.z) / this.base : (this.com.z - zf) / this.base;
      return { k, x, y, z, front, share: share / 2, comp: 0, hit: false, n: V3(), p: V3(), load: 0, slip: 0, spin: 0, vel: 0, drop: 0, col: null, tag: null };
    });
    this.ray = new R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    this.steer = 0; this.boost = 1; this.boosting = false; this.air = 0; this.ground = 4; this.flipT = 0; this.drifting = false; this.driftT = 0; this.beta = 0; this.speed = 0; this.fwd = 0; this.gear = 1; this.rpm = 0; this.surface = 1;
    // pose, for drawing (blended between steps) and for everyone who asks where the car is
    this.pos = V3(); this.quat = new THREE.Quaternion(); this.prevPos = V3(); this.prevQuat = new THREE.Quaternion(); this.vel = V3(); this.ang = V3(); this.dv = V3();
    this.X = V3(); this.Y = V3(); this.Z = V3(); this.F = V3();
    this._ = Array.from({ length: 10 }, V3);
    this.rough = () => 0;       // (x, z, collider) -> 0 tarmac .. 1 loose ground, 2 ice; set by the world
    this.endless = false;
    this.read();
  }
  place(x, y, z, yaw = 0) {
    const b = this.body, q = new THREE.Quaternion().setFromAxisAngle({ x: 0, y: 1, z: 0 }, yaw);
    b.setTranslation({ x, y, z }, true); b.setRotation(q, true); b.setLinvel({ x: 0, y: 0, z: 0 }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.steer = 0; this.air = 0; this.flipT = 0; this.drifting = false; this.read(); this.prevPos.copy(this.pos); this.prevQuat.copy(this.quat); this.lastV = null;
  }
  read() {
    const b = this.body; this.pos.copy(b.translation()); this.quat.copy(b.rotation()); this.vel.copy(b.linvel()); this.ang.copy(b.angvel());
    this.X.set(1, 0, 0).applyQuaternion(this.quat); this.Y.set(0, 1, 0).applyQuaternion(this.quat); this.Z.set(0, 0, 1).applyQuaternion(this.quat); this.F.copy(this.Z).negate();
    this.speed = this.vel.length(); this.fwd = this.vel.dot(this.F);
  }
  push(f, p, dt) { const j = { x: f.x * dt, y: f.y * dt, z: f.z * dt }; if (p) this.body.applyImpulseAtPoint(j, p, true); else this.body.applyImpulse(j, true); }
  twist(v, dt) { this.body.applyTorqueImpulse({ x: v.x * dt, y: v.y * dt, z: v.z * dt }, true); }

  /** One physics step. in: { steer -1..1 (right +), go, brake, drift, boost (booleans), sx, sy (stick, for the air; up +) } */
  step(I, dt) {
    this.prevPos.copy(this.pos); this.prevQuat.copy(this.quat); this.read();
    const { T, body, X, Y, Z, F, g } = this, m = T.mass, [a, b, c, d, e, f, com, h] = this._, w0 = 2 * Math.PI * T.freq, stat = GRAVITY / (w0 * w0);
    com.copy(body.worldCom());
    const v = this.speed, go = I.go || I.drift || I.boost ? 1 : 0, rev = I.brake && this.fwd < 1.5 && !go;
    // ---- steering: never more lock than the tyres can use at this speed, so it can't just plough on
    const lim = Math.min(T.steer, Math.atan(this.base * T.grip * GRAVITY * 1.35 / Math.max(9, v * v)) + 0.035);
    const want = clamp(I.steer, -1, 1) * lim, rate = T.quick * lim * dt * (Math.abs(want) < Math.abs(this.steer) ? 1.5 : 1);
    this.steer += clamp(want - this.steer, -rate, rate); this.steer = clamp(this.steer, -lim * 1.02, lim * 1.02);

    // ---- where the wheels touch
    let ground = 0, rough = 0, ice = 0;
    for (const w of this.w) {
      a.set(w.x, w.y + UP, w.z).applyQuaternion(this.quat).add(this.pos);
      const ray = this.ray; ray.origin.x = a.x; ray.origin.y = a.y; ray.origin.z = a.z; ray.dir.x = -Y.x; ray.dir.y = -Y.y; ray.dir.z = -Y.z;
      const len = UP + this.r, hit = this.world.castRayAndGetNormal(ray, len + stat, true, this.R.QueryFilterFlags.EXCLUDE_SENSORS, 0x0004ffff, undefined, body);
      w.was = w.hit; w.hit = !!hit && (hit.normal.x * Y.x + hit.normal.y * Y.y + hit.normal.z * Y.z) > 0.35;
      if (!w.hit) { w.comp = 0; w.load = 0; w.drop = Math.min(stat, w.drop + dt * 1.2); w.slip *= 0.9; w.col = null; continue; }
      const toi = hit.timeOfImpact ?? hit.toi; w.col = hit.collider;
      w.n.copy(hit.normal); w.p.copy(a).addScaledVector(Y, -toi); w.comp = stat + len - toi; w.drop = toi - len; ground++;
      const s = this.rough(w.p.x, w.p.z, hit.collider); if (s > 1) ice++; else rough += s;
    }
    this.surface = ground ? 1 - rough / ground : this.surface;     // 1 tarmac .. 0 loose
    const loose = ground ? rough / ground : 0; this.ice = ground ? ice / ground : 0;
    if (ground) { this.landed = this.air > 0.35 ? this.air : 0; this.air = 0; } else { this.air += dt; this.landed = 0; }
    this.ground = ground;

    // ---- the drift: hold the button and the car swings out and stays there, steered by the stick
    c.copy(this.vel).addScaledVector(Y, -this.vel.dot(Y)); const vg = c.length();
    this.beta = vg > 2 ? Math.atan2(c.dot(X), c.dot(F)) : 0;          // + : sliding to its right (nose left of travel)
    const yaw = this.ang.dot(Y), drift = I.drift && ground >= 2 && this.fwd > -1;
    this.drifting = drift && vg > 7 && Math.abs(this.beta) > 0.13; this.driftT = this.drifting ? this.driftT + dt : 0;

    // ---- boost: a push along the nose, on the ground or off it
    this.boosting = !!I.boost && (this.boost > 0.02 || this.endless);
    if (this.boosting) this.boost = Math.max(0, this.boost - dt / 3.2); else this.boost = Math.min(1, this.boost + dt * (0.075 + (this.drifting ? 0.22 * Math.min(1, Math.abs(this.beta) * 1.6) : 0) + (this.air > 0.5 ? 0.2 : 0)));
    const top = T.top * (this.boosting ? 1.22 : 1) * lerp(1, 0.55 + 0.45 * T.rough, loose);

    // ---- springs and tyres
    const drv = T.drive === 'a' ? 4 : 2, sp = clamp(this.fwd / top, 0, 1.4), pull = go ? T.acc * Math.max(0, 1 - Math.pow(sp, 2.6)) : 0;
    let slipMax = 0;
    const mu0 = T.grip * lerp(1, 0.55 + 0.4 * T.rough, loose) * (1 - 0.8 * this.ice);
    for (const w of this.w) {
      if (!w.hit) { w.vel += ((go && (T.drive === 'a' || (T.drive === 'f') === w.front) ? top * 0.7 : this.fwd) - w.vel) * Math.min(1, dt * 3); w.spin += w.vel / this.r * dt; continue; }
      const mw = m * w.share, k = mw * w0 * w0, cr = 2 * T.damp * mw * w0;
      // speed of the contact over whatever it's standing on
      d.copy(w.p).sub(com); a.copy(this.ang).cross(d).add(this.vel);
      const ob = w.col.parent(), dyn = ob && ob.isDynamic(), mov = ob && !ob.isFixed();
      if (mov) { const lv = ob.linvel(), av = ob.angvel(), oc = ob.worldCom(); e.set(w.p.x - oc.x, w.p.y - oc.y, w.p.z - oc.z); f.copy(av).cross(e); a.x -= lv.x + f.x; a.y -= lv.y + f.y; a.z -= lv.z + f.z; }
      const vn = a.dot(w.n); let N = k * w.comp - cr * vn * (vn > 0 ? 1.25 : 1);
      const over = w.comp - stat - T.travel; if (over > 0) N += k * 5 * over - cr * 1.5 * Math.min(0, vn);
      N = clamp(N, 0, mw * GRAVITY * 9); w.load = N;
      // which way it rolls and which way it grips
      const st = w.front ? this.steer : 0; b.copy(F).multiplyScalar(Math.cos(st)).addScaledVector(X, Math.sin(st)); b.addScaledVector(w.n, -b.dot(w.n)).normalize(); e.copy(b).cross(w.n);
      const vl = a.dot(b), vs = a.dot(e), Nf = Math.min(N, mw * GRAVITY * 2.4);
      let mu = mu0; if (drift) mu *= w.front ? 0.8 : 0.52; else if (Math.abs(this.beta) > 0.3 && vg > 6) mu *= 0.86;
      const powered = T.drive === 'a' || (T.drive === 'f') === w.front;
      let fl = powered ? m * pull / drv : 0;
      if (I.brake && !go) fl += rev ? -m * T.acc * 0.55 * Math.max(0, 1 + this.fwd / 13) / 4 : -Math.sign(vl) * Math.min(Math.abs(vl) * mw / dt * 0.5, mw * GRAVITY * 1.25);
      else if (!go) fl += -Math.sign(vl) * Math.min(Math.abs(vl) * mw / dt * 0.3, mw * (0.7 + 0.035 * Math.abs(vl)));
      let fs = -vs * mw / dt * 0.42; const cap = Math.max(1, mu * Nf), capL = cap * 1.25;
      const spinning = powered && go && Math.abs(fl) > capL; fl = clamp(fl, -capL, capL);
      const q = Math.hypot(fl / 1.25, fs); let slide = 0;
      if (q > cap && q > 0) { slide = clamp(q / cap - 1, 0, 1); const side = Math.sqrt(Math.max(0.16, 1 - (fl / capL) ** 2)) * cap; fs = clamp(fs, -side, side); }
      w.slip = clamp(Math.max(Math.abs(vs) > 1.6 ? slide * Math.min(1, Math.abs(vs) / 5) : 0, spinning ? 0.9 : 0, drift && !w.front && vg > 4 ? 0.55 + Math.abs(vs) * 0.08 : 0), 0, 1);
      if (I.brake && !go && Math.abs(vl) > 9) w.slip = Math.max(w.slip, 0.45);
      slipMax = Math.max(slipMax, w.slip);
      w.vel += ((spinning || (drift && !w.front) ? Math.max(vl, top * 0.45) : vl) - w.vel) * Math.min(1, dt * 14); w.spin += w.vel / this.r * dt;
      // the spring pushes at the wheel; the tyre pushes nearer the car's middle height, less for a car that leans
      h.copy(w.n).multiplyScalar(N); this.push(h, w.p, dt);
      f.copy(b).multiplyScalar(fl).addScaledVector(e, fs); d.copy(w.p).addScaledVector(Y, (1 - T.lean) * (this.com.y - 0.02)); this.push(f, d, dt);
      if (dyn) { h.add(f).multiplyScalar(-dt); const lim2 = ob.mass() * 7; if (h.length() > lim2) h.setLength(lim2); ob.applyImpulseAtPoint(h, w.p, true); }
      w.vs = vs;
    }
    this.slip = slipMax;

    if (ground) {
      this._ground(I, dt, { ground, drift, vg, yaw, m, go, top, loose });
    } else if (this.air > 0.1) this._air(I, dt);
    if (this.boosting) { const k = Math.max(0, 1 - Math.max(0, this.fwd / (T.top * 1.22)) ** 3); a.copy(F).multiplyScalar(m * 11 * k); if (!ground) a.y += m * 2.5; this.push(a, null, dt); }

    // ---- on its lid and going nowhere: hop back onto its wheels
    const stuck = Y.y < 0.35 && v < 4 && ground < 3;
    this.flipT = stuck ? this.flipT + dt : 0;
    if (this.flipT > 1.3) this.recover();
    // sound: a gearbox over the road speed
    this._box(go, dt, I);
  }
  /** Carried along by something else (the loop): the wheels keep turning. */
  roll(v, dt) { for (const w of this.w) { w.vel = v; w.spin += v / this.r * dt; w.slip = 0; w.drop = 0; w.hit = true; } this.steer *= 0.8; this.air = 0; this.ground = 4; this.slip = 0; this.drifting = false; this.boosting = false; this._box(1, dt, {}); }
  _ground(I, dt, { ground, drift, vg, yaw, m, go, top, loose }) {
    const { T, Y } = this, [a, , , , , , , , k1, k2] = this._, k = ground / 4;
    // downforce, and a helping hand to stay on loops and banks
    const df = T.down * Math.min(1.4, (this.speed / 45) ** 2), wall = Y.y < 0.72 && this.speed > 9 ? clamp((0.72 - Y.y) * 1.6, 0, 1) * 1.25 : 0;
    a.copy(Y).multiplyScalar(-m * GRAVITY * (df + wall) * k); this.push(a, null, dt);
    const Iy = this.I.y;
    if (drift && vg > 3) {
      const s = clamp(I.steer, -1, 1);
      k1.copy(this.vel).addScaledVector(Y, -this.vel.dot(Y)).normalize(); k2.copy(k1).cross(Y);      // along the travel, and to its right
      if (vg > 7) {
        // aim the nose into the corner by an angle the stick chooses, and bend the path the same way
        const aim = -s * lerp(0.42, 0.78, Math.min(1, T.slide - 0.5)), path = -s * 9.5 * T.slide / Math.max(9, vg);
        const err = aim - this.beta; a.copy(Y).multiplyScalar(Iy * (clamp(err, -1, 1) * 16 - (yaw - path) * 6.5) * k); this.twist(a, dt);
        const lean = clamp(Math.abs(this.beta) / 0.5, 0, 1); a.copy(k2).multiplyScalar(m * s * 13 * T.slide * lean * k * (1 - 0.25 * loose));
        // (it settles at a speed where the slide stays on the road, so Drift slows a fast car and carries a slow one)
        const hold = top * 0.42; a.addScaledVector(k1, m * clamp((hold - vg) * 1.5, -7, 6.5) * lean * k); this.push(a, null, dt);
      } else this._spin(s, yaw, Iy, k, dt);
    } else if (drift && go) this._spin(clamp(I.steer, -1, 1), yaw, Iy, k, dt);
    else {
      // hands-off stability: catch a slide, settle the yaw
      const catchIt = vg > 6 && Math.abs(this.beta) > 0.12 ? clamp(-this.beta, -0.9, 0.9) * 5 : 0;
      a.copy(Y).multiplyScalar(Iy * (catchIt * 0.8 - yaw * 0.55 - (vg > 6 && Math.abs(this.beta) > 0.25 ? yaw * 1.6 : 0)) * k); this.twist(a, dt);
    }
  }
  // a doughnut on the spot
  _spin(s, yaw, Iy, k, dt) { const a = this._[0].copy(this.Y).multiplyScalar(Iy * (-s * 3.6 - yaw) * 5 * k); this.twist(a, dt); }
  _air(I, dt) {
    const { T, X, Y, Z } = this, [a, b] = this._, In = this.I;
    const sx = clamp(I.sx ?? I.steer, -1, 1), sy = clamp(I.sy || 0, -1, 1), rx = this.ang.dot(X), ry = this.ang.dot(Y), rz = this.ang.dot(Z);
    const dead = (q) => Math.abs(q) < 0.25 ? 0 : (Math.abs(q) - 0.25) / 0.75 * Math.sign(q);
    const px = dead(sy), pz = dead(sx);
    if (px || pz) {
      // stick up: front flip; down: back flip; sideways: barrel roll (or a flat spin while Drift is held)
      const flat = I.drift; a.copy(X).multiplyScalar(In.x * (-px * T.air - rx) * 6);
      a.addScaledVector(Z, In.z * ((flat ? 0 : -pz * T.air * 1.15) - rz) * 6).addScaledVector(Y, In.y * ((flat ? -pz * T.air : 0) - ry) * 5);
      this.twist(a, dt); this.stunting = true;
    } else {
      // hands off: it levels itself out for the landing, unless it's upside down
      const k = Y.y > -0.2 ? 1 : 0.25; b.copy(Y).cross(a.set(0, 1, 0)); const tx = b.dot(X), tz = b.dot(Z);
      a.copy(X).multiplyScalar(In.x * (tx * 9 * k - rx * 2.6)).addScaledVector(Z, In.z * (tz * 9 * k - rz * 2.6)).addScaledVector(Y, -In.y * ry * 0.8); this.twist(a, dt);
    }
  }
  _box(go, dt, I) {
    const T = this.T, n = T.gears, s = Math.max(0, Math.abs(this.fwd)) / T.top;
    if (this.fwd < -0.5) this.gear = 1;
    const lo = (g) => g <= 1 ? 0 : Math.pow((g - 1) / n, 1.15) * 0.86, hi = (g) => Math.pow(g / n, 1.15) * (g === n ? 1.05 : 1);
    this.shift = Math.max(0, (this.shift || 0) - dt);
    if (s > hi(this.gear) && this.gear < n) { this.gear++; this.shift = 0.16; this.shifted = 1; } else if (this.gear > 1 && s < lo(this.gear) * 0.88) { this.gear--; this.shifted = -1; }
    let r = clamp((s - lo(this.gear) * 0.55) / (hi(this.gear) - lo(this.gear) * 0.55), 0, 1.06);
    if (this.ground === 0 && go) r = Math.max(r, 0.92); else if (go && (this.slip > 0.6 || this.speed < 5)) r = Math.max(r, I.drift ? 0.8 : 0.55);
    this.rpm = this.shift > 0 ? r * 0.72 : go ? Math.max(0.24, r) : r * 0.85;     // 0 idle .. 1 redline
  }
  /** Put it back on its wheels where it stands. */
  recover(up = 0.6) {
    const yaw = Math.atan2(this.Z.x, this.Z.z), p = this.pos, v = this.vel; this.flipT = 0;
    const q = new THREE.Quaternion().setFromAxisAngle({ x: 0, y: 1, z: 0 }, yaw);
    this.body.setTranslation({ x: p.x, y: p.y + up + (this.Y.y < 0 ? this.shape.geo.roof * 0.6 : 0.2), z: p.z }, true); this.body.setRotation(q, true); this.body.setAngvel({ x: 0, y: 0, z: 0 }, true); this.body.setLinvel({ x: v.x * 0.3, y: 1.5, z: v.z * 0.3 }, true);
    this.read(); this.recovered = true;
  }
  free() { this.world.removeRigidBody(this.body); }
}

/** The shape a Ride needs, from a car in the garage. */
export const shapeOf = (car) => ({ wheels: Object.fromEntries(WHEELS.map((k) => { const p = car.wheelMounts[k].mount.position; return [k, [p.x, p.y, p.z]]; })), r: car.wheelRadius, geo: car.spec.geo, mid: car.id === 'razor' });
