// Bakes light copies of the game's own cars for the Fuji scene: the meet in the lay-by and the cars that run
// the pass. Each is dressed here (kit, paint, wheels, stance) in the real app, read back, simplified and packed
// into web/assets/scenery/meet.bin. Needs the dev server (tools/serve.mjs, port 8099), Playwright, and
// meshoptimizer (not a dependency of the app: MESHOPT=<folder that has node_modules/meshoptimizer>).
//   node tools/bake-meet.mjs
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
const req = createRequire(import.meta.url), { chromium } = req('playwright');
const { MeshoptSimplifier } = createRequire(path.resolve(process.env.MESHOPT || '.', 'x.js'))('meshoptimizer');
await MeshoptSimplifier.ready; MeshoptSimplifier.useExperimentalFeatures = true;
const OUT = new URL('../web/assets/scenery/meet.bin', import.meta.url).pathname;
const paint = (c, panels = {}) => ({ mode: Object.keys(panels).length ? 'panels' : 'all', all: { color: c, finish: 'gloss' }, panels });
const blk = { color: '#101114', finish: 'gloss' };
const CARS = [
  { id: 'saloon', kit: 'k1', paint: paint('#3b1f63'), wheels: { color: '#b98a4a', caliper: '#d11f1f' }, drop: 0.7, lights: false },
  { id: 'coupe', kit: null, parts: { fbumper: 'fb04', splitter: 'fs04', skirts: 'sk06', spoiler: 'sp01', alloy: 'al03', headlight: 'hl00', roof: 'rf00' }, paint: paint('#c01722'), wheels: { color: '#f1f1ee', caliper: '#111111' }, drop: 0.7, lights: true },
  { id: 'hatch', kit: null, parts: { fbumper: 'fb03', splitter: 'fs04', arches: 'ar03', skirts: 'sk06', spoiler: 'sp01', alloy: 'al04' }, paint: paint('#efefe9', { fbumper: blk, rbumper: blk, skirts: blk, bonnet: blk, spoiler: blk, arches: blk, mirrors: blk }), wheels: { color: '#17181b', caliper: '#ff842b' }, drop: 0.7, lights: true },
  { id: 'badger', kit: null, parts: {}, paint: paint('#8a9a86', { roof: { color: '#f0efe8', finish: 'gloss' } }), wheels: { color: '#e9e6da', caliper: '#222222' }, drop: 0, lights: false },
];
// what a surface is made of here: 0 satin, 1 gloss paint, 2 glass, 3 bright metal, 4 white lamp, 5 red lamp, 6 rubber
const KIND = (n) => /^paint_/.test(n) ? 1 : /^glass|lens_smoke/.test(n) ? 2 : /^rim|chrome|^badge|^metal$|satin|lens_clear/.test(n) ? 3 : /lamp_(sig|led)$|bulb/.test(n) ? 4 : /red/.test(n) ? 5 : /tyre|rubber|arch_liner|^under|mesh_dark/.test(n) ? 6 : 0;
const ERR = (n) => /^paint_|^glass/.test(n) ? 0.012 : /rim|tyre/.test(n) ? 0.02 : 0.04;
const SKIP = /^metal_dark|^metal$|caliper|brake_disc|engine_cover|hose|battery|coolant|interior|carpet|exhaust_inner|plate_|softtop_in|seat/;
const KEEP = (n) => /^rim/.test(n) ? 0.1 : /^tyre/.test(n) ? 0.045 : /^paint_/.test(n) ? 0.085 : /under|arch_liner|mesh_dark/.test(n) ? 0.05 : /lamp|lens/.test(n) ? 0.12 : /trim|rubber/.test(n) ? 0.065 : 0.13;

const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const bake = async (cfg) => {
  const p = await (await b.newContext({ viewport: { width: 200, height: 300 } })).newPage();
  await p.goto('http://localhost:8099/web/?quick'); await p.waitForSelector('.splash-start', { state: 'visible' }); await p.waitForTimeout(400); await p.click('.splash-start');
  await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 60000 });
  if (cfg.id !== 'hatch') { await p.evaluate((c) => window.__charcars.switchCar(c), cfg.id); await p.waitForFunction(() => !window.__charcars.switching, null, { timeout: 60000 }); }
  await p.evaluate((c) => { const C = window.__charcars, B = C.build; Object.assign(B.parts, c.parts || {}); B.kit = c.kit; B.paint = { ...B.paint, ...c.paint }; Object.assign(B.wheels, c.wheels); B.stance.height = c.drop; B.fx.lights = c.lights; B.scene = 'workshop'; B.fx.sig = true; C.applyBuild(true); }, cfg);
  await p.waitForTimeout(4000);
  const raw = await p.evaluate(([skip]) => {
    const C = window.__charcars, out = [], T = C.THREE, inv = new T.Matrix4(), sk = new RegExp(skip); C.car.root.updateMatrixWorld(true); inv.copy(C.car.root.matrixWorld).invert();
    const b64 = (a) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };
    C.car.root.traverseVisible((o) => {
      if (!o.isMesh || Array.isArray(o.material)) return; const m = o.material; if (m.visible === false || (m.blending !== T.NormalBlending) || sk.test(m.name) || !m.name) return;
      let wheel = -1; for (let q = o; q; q = q.parent) { const i = ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR'].findIndex((k) => q.name && q.name.startsWith(k)); if (i >= 0) wheel = i; }
      const g = o.geometry, M = new T.Matrix4().multiplyMatrices(inv, o.matrixWorld), NM = new T.Matrix3().getNormalMatrix(M), v = new T.Vector3(), n = g.attributes.position.count, P = new Float32Array(n * 3), N = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(M).toArray(P, i * 3); v.fromBufferAttribute(g.attributes.normal, i).applyMatrix3(NM).normalize().toArray(N, i * 3); }
      const idx = g.index ? new Uint32Array(g.index.array) : Uint32Array.from({ length: n }, (_, i) => i);
      if (M.determinant() < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = t; }
      out.push({ name: m.name, wheel, col: m.color.getHex(), P: b64(P), N: b64(N), I: b64(idx) });
    });
    const W = Object.fromEntries(Object.entries(C.car.wheelMounts).map(([k, w]) => [k, w.mount.getWorldPosition(new T.Vector3()).applyMatrix4(inv).toArray()]));
    return { out, W, r: C.car.wheelRadius };
  }, [SKIP.source]);
  await p.close();
  const f32 = (s) => { const u = Buffer.from(s, 'base64'); return new Float32Array(u.buffer.slice(u.byteOffset, u.byteOffset + u.length)); }, u32 = (s) => { const u = Buffer.from(s, 'base64'); return new Uint32Array(u.buffer.slice(u.byteOffset, u.byteOffset + u.length)); };
  // join what shares a surface, a colour and a wheel, then simplify each group
  const groups = {};
  for (const m of raw.out) { const k = [m.name, m.col, m.wheel].join('|'); (groups[k] || (groups[k] = [])).push(m); }
  const V = [], I = [], big = []; let before = 0;
  for (const [k, list] of Object.entries(groups)) {
    const [name, col, wheel] = k.split('|'), map = new Map(), pos = [], nor = [], idx = [];
    // welded by place alone; every shading normal met at a place is kept for afterwards
    for (const m of list) { const P = f32(m.P), N = f32(m.N), ix = u32(m.I); const re = new Uint32Array(P.length / 3);
      for (let i = 0; i < re.length; i++) { const q = [0, 1, 2].map((a) => Math.round(P[i * 3 + a] * 2500)).join(); let j = map.get(q); if (j === undefined) { j = nor.length; map.set(q, j); pos.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); nor.push([]); } nor[j].push([N[i * 3], N[i * 3 + 1], N[i * 3 + 2]]); re[i] = j; }
      for (let i = 0; i < ix.length; i += 3) { const a = re[ix[i]], c = re[ix[i + 1]], d = re[ix[i + 2]]; if (a !== c && c !== d && a !== d) idx.push(a, c, d); } }
    before += idx.length / 3; if (!idx.length) continue;
    const P = new Float32Array(pos), target = Math.min(idx.length, Math.max(4, Math.floor(idx.length / 3 * KEEP(name))) * 3);
    const [res] = MeshoptSimplifier.simplify(new Uint32Array(idx), P, 3, target, ERR(name));
    big.push([name, res.length / 3]);
    // each corner takes the original normal nearest its new face's, so curves stay smooth and edges crisp
    const used = new Map(); for (let f = 0; f < res.length; f += 3) {
      const [a, c, d] = [res[f], res[f + 1], res[f + 2]].map((q) => [P[q * 3], P[q * 3 + 1], P[q * 3 + 2]]), e1 = c.map((q, x) => q - a[x]), e2 = d.map((q, x) => q - a[x]);
      const fn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      for (let x = 0; x < 3; x++) { const q = res[f + x]; let n = null, bd = -1e9; for (const o of nor[q]) { const dt = o[0] * fn[0] + o[1] * fn[1] + o[2] * fn[2]; if (dt > bd + 1e-12) { bd = dt; n = o; } }
        const key = q + '|' + n.map((t) => Math.round(t * 10)).join(); let j = used.get(key); if (j === undefined) { j = V.length; used.set(key, j); V.push([P[q * 3], P[q * 3 + 1], P[q * 3 + 2], ...n, +col, KIND(name), +wheel < 0 ? 0 : +wheel < 2 ? 1 : 2]); } I.push(j); } } }
  if (process.env.VERBOSE) console.log(big.sort((x, y) => y[1] - x[1]).slice(0, 14).join(' ; '));
  console.log(cfg.id, 'triangles', Math.round(before), '->', I.length / 3, 'vertices', V.length);
  return { id: cfg.id, V, I, wheels: [raw.W.FL, raw.W.RL], r: raw.r };
};
const cars = []; for (let i = 0; i < CARS.length; i += 2) cars.push(...await Promise.all(CARS.slice(i, i + 2).map(bake)));
await b.close();
// pack: header (JSON), then per car: positions int16 x4 (0.1 mm), normals int8 x4, colour + kind u8 x4; the
// normals' 4th byte says which axle turns it: 0 none, 1 front, 2 rear
const chunks = []; let off = 0; const put = (a) => { const u = Buffer.from(a.buffer, a.byteOffset, a.byteLength); const pad = (4 - u.length % 4) % 4, o = off; chunks.push(u, Buffer.alloc(pad)); off += u.length + pad; return o; };
const head = cars.map((c) => { const n = c.V.length, P = new Int16Array(n * 4), N = new Int8Array(n * 4), C = new Uint8Array(n * 4); if (n > 65535) throw Error('too many vertices');
  c.V.forEach((v, i) => { for (let a = 0; a < 3; a++) { P[i * 4 + a] = Math.round(v[a] * 10000); N[i * 4 + a] = Math.round(v[3 + a] * 127); } N[i * 4 + 3] = v[8]; C.set([(v[6] >> 16) & 255, (v[6] >> 8) & 255, v[6] & 255, v[7]], i * 4); });
  return { id: c.id, n, ni: c.I.length, r: +c.r.toFixed(4), wheels: c.wheels.map((w) => w.map((q) => +q.toFixed(4))), P: put(P), N: put(N), C: put(C), I: put(new Uint16Array(c.I)) }; });
let h = Buffer.from(JSON.stringify(head)); h = Buffer.concat([h, Buffer.alloc((4 - h.length % 4) % 4, 32)]);
const len = Buffer.alloc(4); len.writeUInt32LE(h.length);
fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, Buffer.concat([len, h, ...chunks])); console.log(OUT, Math.round(fs.statSync(OUT).size / 1024) + ' KB');
