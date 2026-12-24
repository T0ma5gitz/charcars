// Robot drivers for the Playground, in node: every attraction, in every car.
//   node --import ./tools/three-node.mjs tools/play-world-checks.mjs [car ...]
import RAPIER from '../web/vendor/rapier/rapier-0.14.0.js';
import { Ride, TUNES } from '../web/js/play-ride.js';
import { PlayWorld, DRAG, LIFT, CANNON } from '../web/js/play-world.js';
import { testShape } from './play-physics.mjs';
await RAPIER.init(); const dt = 1 / 60, W = new PlayWorld(RAPIER, { draw: false }), ids = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(TUNES), NO = { steer: 0, go: false, brake: false, drift: false, boost: false, sx: 0, sy: 0 };
let bad = 0;
for (const id of ids) {
  const R = new Ride(RAPIER, W.w, { ...TUNES[id] }, testShape(id)); R.rough = (x, z, c) => W.surface(x, z, c); W.rideBody = R.body; const out = [];
  const run = (name, x, z, yaw, sec, drive, judge, y = 0.1) => {
    W.tidy(); W.goalsDone = 0; R.place(x, y, z, yaw); R.boost = 1; const ev = [], S = { max: 0, air: 0, minUp: 1, flips: 0, vmax: 0, t: 0, ymin: 9 }; W.on = (n, d) => ev.push(n + (n === 'target' ? Math.round(d) : n === 'pins' ? d : ''));
    for (let i = 0; i < sec * 60; i++) { const inp = { ...NO, ...drive(R, i * dt, S) }; if (!R.held) R.step(inp, dt); else { R.prevPos.copy(R.pos); R.prevQuat.copy(R.quat); R.read(); } W.step(dt, R); if (R.recovered) { S.flips++; R.recovered = false; } S.max = Math.max(S.max, R.pos.y); S.ymin = Math.min(S.ymin, R.pos.y); S.vmax = Math.max(S.vmax, R.speed); S.air = Math.max(S.air, R.air); S.minUp = Math.min(S.minUp, R.Y.y); S.t = i * dt; if (S.done || Number.isNaN(R.pos.x)) break; }
    const ok = !Number.isNaN(R.pos.x) && judge(ev, S); if (!ok) bad++; out.push(`${ok ? 'ok  ' : 'FAIL'} ${name}: h ${S.max.toFixed(1)} air ${S.air.toFixed(1)}s v ${S.vmax.toFixed(0)} up ${S.minUp.toFixed(2)} flips ${S.flips} at ${R.pos.toArray().map((v) => v.toFixed(0))} [${[...new Set(ev.filter((e) => e !== 'knock'))]}]`);
  };
  const aim = (x, z) => { const a = Math.atan2(-(x - R.pos.x), -(z - R.pos.z)), h = Math.atan2(R.Z.x, R.Z.z); let d = a - h; d = Math.atan2(Math.sin(d), Math.cos(d)); return Math.max(-1, Math.min(1, -d * 2.5)); };
  const line = (x, dir = -1) => ({ steer: aim(x, R.pos.z + dir * 25), go: true });
  run('bus jump', -20, -46, 0, 8, () => line(-20), (e, S) => S.air > 0.7 && S.flips === 0 && R.pos.z < -190);
  run('bus jump boosted', -20, -46, 0, 8, () => ({ ...line(-20), boost: true }), (e, S) => S.flips === 0 && R.pos.z < -190);
  run('loop', -62, -46, 0, 8, () => line(-66.5), (e, S) => e.includes('loop') && S.max > 16);
  run('sky ramp', 45, -33, 0, 18, () => (W.lift.state === 'down' && R.pos.z > LIFT.z + 0.5 ? { go: R.speed < 6, steer: aim(45, -60) } : W.lift.state === 'top' || R.pos.z < -52 ? line(45) : { brake: R.fwd > 0.3 }), (e, S) => S.max > 22 && S.air > 1 && S.flips === 0);
  run('cannon', 78, -268, Math.PI / 2, 12, () => ({ steer: aim(R.pos.x - 20, CANNON.z), go: R.speed < 12 && R.air < 0.3 }), (e) => e.some((q) => /^target/.test(q) && +q.slice(6) < 45));
  run('trampoline', 15, -58, 0, 7, () => ({ ...line(15), go: R.speed < 11 }), (e, S) => e.includes('bounce') && S.max > 4);
  run('half-pipe', -120, -100, 0, 9, (r, t) => ({ steer: t < 1.5 ? 0 : Math.sin(t * 1.6) * 0.8, go: true }), (e, S) => S.max > 2 && S.flips < 2);
  run('dirt hills', -80, 160, Math.PI / 2, 13, () => ({ steer: aim(-225, 162), go: true }), (e, S) => S.max > 6 && S.flips < 2 && R.pos.x < -170);
  run('smash', -88, 14, Math.PI / 2, 6, () => ({ steer: aim(-230, 14), go: true }), (e) => R.pos.x < -135);
  run('barrels', -190, 0, 0, 5, () => ({ steer: aim(-190, -60), go: true }), (e) => e.includes('boom'));
  run('glass', -138, -14, Math.PI / 2, 4, () => ({ steer: aim(-230, -14), go: true }), (e) => e.filter((q) => q === 'glass').length >= 4);
  run('bowling', -45, 150, Math.PI, 15, () => ({ steer: aim(-45, 300), go: R.pos.z < 200 }), (e) => e.some((q) => /^pins/.test(q)));
  run('football', 34, 92, Math.PI / 2, 9, () => ({ steer: aim(-80, 92), go: true }), (e) => e.includes('goal'));
  run('roundabout', 52, 42, 0, 4, () => ({ steer: 0, go: R.speed < 9 }), (e, S) => S.flips < 2);
  run('repair', 34, 14, 0, 4, () => ({ go: R.speed < 14 }), (e) => e.includes('repair'));
  run('drag', DRAG.x, DRAG.z0 + 3, 0, 17, (r, t, S) => { if (!S.et && R.pos.z < DRAG.z1) { S.et = t; S.done = true; } return line(DRAG.x); }, (e, S) => S.et && !out.push(`     ET ${S.et.toFixed(2)}`) || S.et);
  { const T = W.track, n = T.length; let i = W.startIdx, prog = 0; run('lap', T[i].p.x, T[i].p.z + 8, 0, 95, (r, t, S) => { let b = i, bd = 1e9; for (let k = -3; k < 14; k++) { const j = (i + k + n) % n, d = Math.hypot(T[j].p.x - R.pos.x, T[j].p.z - R.pos.z); if (d < bd) { bd = d; b = j; } } prog += (b - i + n + n / 2) % n - n / 2; i = b; const la = Math.round(3 + R.speed * 0.13), q = T[(i + la) % n]; let bend = 0; for (let k = 1; k < 3 + R.speed * 0.42; k++) bend = Math.max(bend, Math.abs(T[(i + k) % n].turn)); const vmax = bend > 0.02 ? Math.sqrt(R.T.grip * 13 * 0.8 * 24 / bend) : 99; S.off = Math.max(S.off || 0, bd); if (prog >= n) S.done = true; return { steer: aim(q.p.x, q.p.z), go: R.speed < vmax, brake: R.speed > vmax * 1.12 }; }, (e, S) => { out.push(`     lap ${S.t.toFixed(1)}s, furthest from the line ${S.off.toFixed(1)} m`); return prog >= n && S.flips === 0; }); }
  // random mashing: nothing may break, however daft
  let k = 1; const rnd = () => ((k = (k * 16807) % 2147483647) / 2147483647); let I = {}; run('mashing', 0, 30, 0, 60, (r, t) => { if (Math.random() < 0.03 || !I.x) I = { x: 1, steer: rnd() * 2 - 1, go: rnd() < 0.8, brake: rnd() < 0.15, drift: rnd() < 0.25, boost: rnd() < 0.3, sx: rnd() * 2 - 1, sy: rnd() * 2 - 1 }; if (R.pos.y < -4) R.place(0, 1, 30); return I; }, (e, S) => S.max < 90 && S.vmax < 130);
  console.log(id + '\n  ' + out.join('\n  ')); R.free();
}
console.log(bad ? `${bad} FAILED` : 'all fine'); process.exit(bad ? 1 : 0);
