// Drives every car round a bare test pad in node and prints how it feels in numbers.
//   node --import ./tools/three-node.mjs tools/play-physics.mjs [car ...]
import RAPIER from '../web/vendor/rapier/rapier-0.14.0.js';
import { Ride, TUNES, GRAVITY } from '../web/js/play-ride.js';
import { CARS } from '../web/js/cars.js';
await RAPIER.init();
export const HUBS = { hatch: [0.77, 0.315], saloon: [0.76, 0.315], coupe: [0.74, 0.315], muscle: [0.80, 0.338], razor: [0.805, 0.322], badger: [0.742, 0.402] };
export const testShape = (id) => { const s = CARS.find((c) => c.id === id), [x, r] = HUBS[id], g = s.geo; return { wheels: { FL: [-x, r, g.fAxle], FR: [x, r, g.fAxle], RL: [-x, r, g.rAxle], RR: [x, r, g.rAxle] }, r, geo: g, mid: id === 'razor' }; };
const dt = 1 / 60, IN = { steer: 0, go: false, brake: false, drift: false, boost: false, sx: 0, sy: 0 };
const pad = (id, extra) => { const w = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 }); w.timestep = dt; w.createCollider(RAPIER.ColliderDesc.cuboid(3000, 1, 3000).setTranslation(0, -1, 0).setFriction(0.6)); extra && extra(w); const r = new Ride(RAPIER, w, { ...TUNES[id] }, testShape(id)); r.place(0, 0.1, 0); return { w, r, run: (sec, inp, each) => { for (let i = 0; i < sec * 60; i++) { r.step({ ...IN, ...(typeof inp === 'function' ? inp(i * dt) : inp) }, dt); w.step(); if (each && each(i * dt, r) === false) break; } r.read(); } }; };
const deg = (a) => +(a * 57.3).toFixed(1), f1 = (v) => +v.toFixed(2);
const roll = (r) => Math.asin(Math.max(-1, Math.min(1, r.X.y)));
if (process.argv[1].endsWith('play-physics.mjs')) for (const id of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(TUNES)) {
  const o = {}; let P = pad(id); P.run(2, {}); o.rest = [f1(P.r.pos.y), deg(roll(P.r)), f1(P.r.speed)];
  let t100 = 0, et = 0, trap = 0, z0 = P.r.pos.z, pitch = 0; P.run(16, { go: true }, (t, r) => { if (!t100 && r.speed > 27.8) t100 = t; pitch = Math.max(pitch, r.F.y); if (!et && z0 - r.pos.z > 402) { et = t; trap = r.speed; } }); o.go = `0-100 ${f1(t100)}s ET ${f1(et)} trap ${f1(trap)} top ${f1(P.r.speed)} squat ${deg(pitch)}`;
  { let s = P.r.pos.clone(), n = 0; P.run(8, { brake: true }, (t, r) => { n = t; return r.fwd > 0.5; }); o.stop = `${f1(P.r.pos.distanceTo(s))}m in ${f1(n)}s`; }
  P = pad(id); P.run(1, {}); P.run(12, { go: true, boost: true }, (t, r) => { r.boost = 1; if (-r.pos.z > 402 && !o.boostET) o.boostET = f1(t); }); o.boostTop = f1(P.r.speed);
  for (const v of [15, 28]) { P = pad(id); P.run(0.5, {}); P.r.body.setLinvel({ x: 0, y: 0, z: -v }, true); let mr = 0, w = 0, n = 0, sp = 0, be = 0, mny = 1; P.run(4, (t) => ({ go: P.r.speed < v, steer: 1 }), (t, r) => { mr = Math.max(mr, Math.abs(roll(r))); mny = Math.min(mny, r.Y.y); if (t > 2) { w += -r.ang.y; sp += r.speed; be += r.beta; n++; } }); o['turn' + v] = `R ${f1(sp / Math.max(1e-3, Math.abs(w)))} v ${f1(sp / n)} beta ${deg(be / n)} roll ${deg(mr)}${mny < 0.5 ? ' ROLLED' : ''}`; }
  P = pad(id); P.run(0.5, {}); P.r.body.setLinvel({ x: 0, y: 0, z: -20 }, true); { let be = 0, sp = 0, w = 0, n = 0, bmax = 0, mny = 1; P.run(4, { drift: true, steer: 1 }, (t, r) => { mny = Math.min(mny, r.Y.y); bmax = Math.max(bmax, Math.abs(r.beta)); if (t > 1.5) { be += r.beta; sp += r.speed; w -= r.ang.y; n++; } }); o.drift = `beta ${deg(be / n)} (max ${deg(bmax)}) v ${f1(sp / n)} R ${f1(sp / w)} drifting ${P.r.drifting}${mny < 0.5 ? ' ROLLED' : ''}`; let t0 = 0; P.run(2, { go: true }, (t, r) => { if (!t0 && Math.abs(r.beta) < 0.07) t0 = t; }); o.exit = `straight after ${f1(t0)}s beta ${deg(P.r.beta)} yaw ${f1(P.r.ang.y)}`; }
  P = pad(id); P.run(0.5, {}); P.run(3, { drift: true, steer: 1 }); o.donut = `yaw ${f1(P.r.ang.y)} v ${f1(P.r.speed)}`;
  P = pad(id); P.run(0.5, {}); P.run(3, { brake: true }); o.rev = f1(P.r.fwd);
  // a jump, a front flip in the air, a landing
  P = pad(id); P.run(0.5, {}); P.r.place(0, 8, 0); P.r.body.setLinvel({ x: 0, y: 12, z: -25 }, true); { let turn = 0, t = 0; P.run(4, (tt) => ({ sy: tt < 1.2 ? 1 : 0 }), (tt, r) => { if (r.air) { turn += r.ang.dot(r.X) * dt; t = r.air; } }); o.flip = `air ${f1(t)}s turned ${deg(turn)} up ${f1(P.r.Y.y)}`; }
  P = pad(id); P.r.place(0, 2, 0); P.r.body.setRotation({ x: 0, y: 0, z: 1, w: 0 }, true); P.run(4, {}); o.lid = `up ${f1(P.r.Y.y)}`;
  console.log(id, JSON.stringify(o, null, 1).replace(/"/g, ''));
}
