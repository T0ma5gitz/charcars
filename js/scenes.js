// Backdrops. Each builder returns { group, envScene, background, fog, exposure }.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export const SCENES = [
  { id: 'workshop', name: 'Workshop', note: 'Studio bay, LED ceiling', ready: true },
  { id: 'fuji', name: 'Mount Fuji pass', note: 'Mountain road at golden hour', ready: true },
  { id: 'silverstone', name: 'Silverstone', note: 'Planned for a later version', ready: false },
  { id: 'whilton', name: 'Whilton Mill', note: 'Planned for a later version', ready: false },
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

// ------------------------------------------------------------------ workshop
function workshop() {
  const g = new THREE.Group();
  // polished concrete floor with bay markings
  const floorTex = tex(1024, 1024, (c, w, h) => {
    c.fillStyle = '#34363b'; c.fillRect(0, 0, w, h);
    const r = rng(3);
    for (let i = 0; i < 2600; i++) { const v = 44 + r() * 18; c.fillStyle = `rgba(${v},${v},${v + 3},.35)`; c.fillRect(r() * w, r() * h, 2 + r() * 5, 2 + r() * 5); }
    c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 3;
    for (let i = 0; i <= 4; i++) { c.beginPath(); c.moveTo(i * w / 4, 0); c.lineTo(i * w / 4, h); c.moveTo(0, i * h / 4); c.lineTo(w, i * h / 4); c.stroke(); }
  }, 10);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(64, 64), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.55, metalness: 0.0, envMapIntensity: 0.6 }));
  floor.rotation.x = -Math.PI / 2; floor.name = 'Ground';
  g.add(floor);
  // orange bay outline
  // floor layers sit a few mm apart AND use polygon offsets, so they never fight for the same depth
  // (that showed as flicker on phone GPUs when the camera moved)
  const layer = (m, k) => { m.polygonOffset = true; m.polygonOffsetFactor = -k; m.polygonOffsetUnits = -2 * k; return m; };
  const lineM = layer(new THREE.MeshBasicMaterial({ color: 0xff842b }), 2);
  const addLine = (x, z, w, d) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), lineM); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.006, z); g.add(m); };
  addLine(-1.75, 0, 0.07, 5.6); addLine(1.75, 0, 0.07, 5.6); addLine(0, 2.8, 3.57, 0.07);
  // turntable disc under the car
  const disc = new THREE.Mesh(new THREE.CircleGeometry(2.9, 72), layer(new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.25, metalness: 0.4 }), 1));
  disc.rotation.x = -Math.PI / 2; disc.position.y = 0.003; g.add(disc);
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.88, 2.95, 96), lineM);
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.006; g.add(ring);

  // walls: back wall slats + side walls
  const wallM = new THREE.MeshStandardMaterial({ color: 0x1b1c20, roughness: 0.85 });
  // the room's own bottom face would lie exactly on the floor and fight it: leave it out
  const room = new THREE.Mesh(new THREE.BoxGeometry(32, 9, 32), [wallM, wallM, new THREE.MeshStandardMaterial({ color: 0x111215, roughness: 1 }), new THREE.MeshBasicMaterial({ visible: false }), wallM, wallM]);
  room.geometry.scale(-1, 1, 1); room.position.y = 4.5; g.add(room);
  // wall panel stripes (instrument-style)
  const stripeM = new THREE.MeshStandardMaterial({ color: 0x26282d, roughness: 0.6 });
  for (let i = -7; i <= 7; i++) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(1.7, 4.2, 0.06), stripeM); s.position.set(i * 1.95, 2.6, 15.95); g.add(s);
    const s2 = s.clone(); s2.position.z = -15.95; g.add(s2);
  }
  // neon sign
  const sign = tex(1024, 256, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.font = '800 150px Unbounded, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.shadowColor = '#FF842B'; c.shadowBlur = 30;
    c.fillStyle = '#F4F1EC'; const tw = c.measureText('CharCars').width;
    c.fillText('Char', w / 2 - tw / 2 + c.measureText('Char').width / 2, h / 2);
    c.fillStyle = '#FF842B'; c.fillText('Cars', w / 2 + tw / 2 - c.measureText('Cars').width / 2, h / 2);
  });
  const signM = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.8), new THREE.MeshBasicMaterial({ map: sign, transparent: true, toneMapped: false }));
  signM.position.set(0, 5.6, 15.9); signM.rotation.y = Math.PI; g.add(signM);
  const signB = signM.clone(); signB.position.z = -15.9; signB.rotation.y = 0; g.add(signB);

  // LED ceiling: hexagon grid of light tubes
  const tubeM = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const tubes = new THREE.Group();
  const R = 1.1;
  const tubeGeo = new THREE.BoxGeometry(R, 0.04, 0.06);
  const placed = new Set();
  for (let q = -2; q <= 2; q++) for (let r = -2; r <= 2; r++) {
    const cx = R * Math.sqrt(3) * (q + r / 2), cz = R * 1.5 * r;
    if (Math.hypot(cx, cz) > 4.2) continue;
    for (let i = 0; i < 6; i++) {
      const a0 = Math.PI / 6 + i * Math.PI / 3, a1 = a0 + Math.PI / 3;
      const x0 = cx + R * Math.cos(a0), z0 = cz + R * Math.sin(a0), x1 = cx + R * Math.cos(a1), z1 = cz + R * Math.sin(a1);
      const key = [Math.round((x0 + x1) * 50), Math.round((z0 + z1) * 50)].join(',');
      if (placed.has(key)) continue; placed.add(key);
      const t = new THREE.Mesh(tubeGeo, tubeM);
      t.position.set((x0 + x1) / 2, 5.4, (z0 + z1) / 2); t.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
      tubes.add(t);
    }
  }
  g.add(tubes);

  // props: tool chests, tyre stack, lift posts
  const chestM = new THREE.MeshPhysicalMaterial({ color: 0xff842b, roughness: 0.3, clearcoat: 1 });
  const darkM = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.5, metalness: 0.4 });
  for (let i = 0; i < 3; i++) {
    const ch = new THREE.Group();
    const b = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.0, 0.55), chestM); b.position.y = 0.55; ch.add(b);
    for (let d = 0; d < 5; d++) { const dr = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.012, 0.01), darkM); dr.position.set(0, 0.2 + d * 0.18, 0.28); ch.add(dr); }
    ch.position.set(-6.6 + i * 1.4, 0, 15.3); ch.rotation.y = Math.PI; g.add(ch);
  }
  const tyreM = new THREE.MeshStandardMaterial({ color: 0x141415, roughness: 0.9 });
  const tyreGeo = new THREE.TorusGeometry(0.3, 0.11, 10, 28);
  for (let s = 0; s < 2; s++) for (let i = 0; i < 4 - s; i++) {
    const t = new THREE.Mesh(tyreGeo, tyreM); t.rotation.x = Math.PI / 2; t.position.set(9.2 + s * 0.85, 0.11 + i * 0.22, 13.6 - s * 0.4); g.add(t);
  }
  const postM = new THREE.MeshStandardMaterial({ color: 0x2b2d33, roughness: 0.4, metalness: 0.6 });
  for (const [x, z] of [[-9, -8], [9, -8], [-9, 8], [9, 8]]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.4, 7, 0.4), postM); p.position.set(x, 3.5, z); g.add(p);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.41, 0.12, 0.41), lineM); stripe.position.set(x, 3.2, z); g.add(stripe);
  }
  // A roller door with light spilling under
  const door = new THREE.Mesh(new THREE.PlaneGeometry(6, 4.2), new THREE.MeshStandardMaterial({ color: 0x2a2c31, roughness: 0.7, metalness: 0.3 }));
  door.position.set(-15.95, 2.1, 0); door.rotation.y = Math.PI / 2; g.add(door);

  const hemi = new THREE.HemisphereLight(0xdfe6ff, 0x2a2622, 0.6); g.add(hemi);
  const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(3, 7, -4); g.add(key);
  const rim = new THREE.DirectionalLight(0xffb070, 0.8); rim.position.set(-5, 3, 6); g.add(rim);

  return { group: g, envScene: 'room', background: new THREE.Color(0x111215), fog: null, exposure: 1.0, rig: { tubeM, hemi, key, rim } };
}

// ------------------------------------------------------------------ Fuji pass
const SKY_UNIFORMS = {
  sunDir: { value: new THREE.Vector3(-0.5, 0.35, 0.7).normalize() }, moonDir: { value: new THREE.Vector3(0.5, 0.6, -0.6).normalize() },
  zen: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, gnd: { value: new THREE.Color() }, sunCol: { value: new THREE.Color() },
  sunVis: { value: 1 }, moonVis: { value: 0 }, night: { value: 0 },
};
let skyMat = null;
function skyMaterial() {
  if (skyMat) return skyMat;
  skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: SKY_UNIFORMS,
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize((modelMatrix*vec4(position,1.)).xyz - cameraPosition); gl_Position = projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); gl_Position.z = gl_Position.w; }',
    fragmentShader: `varying vec3 vD; uniform vec3 sunDir, moonDir, zen, hor, gnd, sunCol; uniform float sunVis, moonVis, night;
      float hash(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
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
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return skyMat;
}

function fuji() {
  const g = new THREE.Group();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), skyMaterial());
  sky.name = 'Sky'; g.add(sky);

  // Mount Fuji: concave lathe with vertex colours for the snow cap
  const prof = [];
  const H = 165, Rb = 440, Rtop = 26;
  for (let i = 0; i <= 28; i++) {
    const t = i / 28;
    prof.push(new THREE.Vector2(Rtop + (Rb - Rtop) * Math.pow(1 - t, 2.4), H * t));
  }
  prof.push(new THREE.Vector2(Rtop * 0.6, H * 0.985), new THREE.Vector2(0, H * 0.985));
  const fg = new THREE.LatheGeometry(prof, 72);
  const col = []; const p = fg.attributes.position; const r = rng(11);
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / H; const ang = Math.atan2(p.getZ(i), p.getX(i));
    const jag = 0.55 + 0.06 * Math.sin(ang * 9) + 0.05 * Math.sin(ang * 23) + r() * 0.03;
    const snow = y > jag;
    if (snow) col.push(1.0, 1.0, 1.0); else { const k = 0.22 + y * 0.22; col.push(k * 0.75, k * 0.82, k * 1.08); }
  }
  fg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const fm = new THREE.Mesh(fg, new THREE.MeshLambertMaterial({ vertexColors: true, fog: true }));
  fm.position.set(-400, -10, 455); g.add(fm);

  // Distant ridges: three silhouette rings
  const ridgeCols = [0x6d7288, 0x4f5a6e, 0x34473f];
  ridgeCols.forEach((cHex, li) => {
    const rad = 420 - li * 120, seg = 160, hBase = 34 - li * 6;
    const pos = [], idx = [];
    const rr = rng(20 + li);
    const phase = rr() * 10;
    for (let i = 0; i <= seg; i++) {
      const a = i / seg * Math.PI * 2;
      const h = hBase * (0.55 + 0.25 * Math.sin(a * 3 + phase) + 0.15 * Math.sin(a * 7.3 + phase * 2) + 0.08 * Math.sin(a * 17 + phase));
      const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      pos.push(x, -6, z, x, h, z);
      if (i < seg) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: cHex, side: THREE.DoubleSide, fog: true }));
    g.add(m);
  });

  // ground: grassy verge and the road
  const grassTex = tex(256, 256, (c, w, h) => {
    c.fillStyle = '#4a5a33'; c.fillRect(0, 0, w, h); const r2 = rng(5);
    for (let i = 0; i < 3000; i++) { const v = r2(); c.fillStyle = v > 0.5 ? 'rgba(90,110,60,.6)' : 'rgba(50,62,34,.6)'; c.fillRect(r2() * w, r2() * h, 1.5, 3); }
  }, 60);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), new THREE.MeshLambertMaterial({ map: grassTex }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; ground.name = 'Ground'; g.add(ground);

  const roadTex = tex(512, 1024, (c, w, h) => {
    c.fillStyle = '#3b3d40'; c.fillRect(0, 0, w, h); const r3 = rng(9);
    for (let i = 0; i < 9000; i++) { const v = 40 + r3() * 40; c.fillStyle = `rgba(${v},${v},${v},.5)`; c.fillRect(r3() * w, r3() * h, 2, 2); }
    c.fillStyle = '#e9e6dc'; c.fillRect(18, 0, 12, h); c.fillRect(w - 30, 0, 12, h);
    c.fillStyle = '#f2c230'; c.fillRect(w / 2 - 14, 0, 10, h); c.fillRect(w / 2 + 4, 0, 10, h);
  });
  roadTex.repeat.set(1, 30);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 300), new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.85 }));
  road.rotation.x = -Math.PI / 2; road.position.set(2.3, 0, 0); road.name = 'Ground'; g.add(road);

  // guard rail along the left edge
  const railM = new THREE.MeshStandardMaterial({ color: 0xc9ccd0, metalness: 0.8, roughness: 0.35 });
  // lay-by: the rail stops either side of the car so it never blocks the view
  for (const zc of [-82, 82]) { const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.32, 136), railM); rail.position.set(-2.25, 0.62, zc); g.add(rail); }
  const postG = new THREE.BoxGeometry(0.1, 0.75, 0.1);
  const posts = new THREE.InstancedMesh(postG, railM, 80);
  const mtx = new THREE.Matrix4();
  for (let i = 0; i < 80; i++) { const z = (i < 40 ? -150 : 14) + (i % 40) * 3.4; mtx.makeTranslation(-2.2, 0.37, z); posts.setMatrixAt(i, mtx); }
  g.add(posts);

  // cedar trees and cherry blossom
  const r4 = rng(42);
  const coneG = new THREE.ConeGeometry(1.4, 7, 7); coneG.translate(0, 4.2, 0);
  const trunkG = new THREE.CylinderGeometry(0.15, 0.2, 1.2, 5); trunkG.translate(0, 0.6, 0);
  const N = 220;
  const cedars = new THREE.InstancedMesh(coneG, new THREE.MeshLambertMaterial({ color: 0x22402c }), N);
  const trunks = new THREE.InstancedMesh(trunkG, new THREE.MeshLambertMaterial({ color: 0x3a2a1c }), N);
  let n = 0;
  while (n < N) {
    const x = (r4() - 0.5) * 260, z = (r4() - 0.5) * 300;
    if (x > -9 && x < 12) continue; // keep the road and verge clear
    if (Math.hypot(x, z) < 22) continue;
    if (x < 0 && z > 0 && Math.abs(Math.atan2(z, -x) - Math.atan2(455, 400)) < 0.42) continue; // keep the view of Fuji clear
    const s = 0.7 + r4() * 0.9;
    mtx.compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion(), new THREE.Vector3(s, s * (0.8 + r4() * 0.5), s));
    cedars.setMatrixAt(n, mtx); trunks.setMatrixAt(n, mtx); n++;
  }
  g.add(cedars, trunks);
  const blossomG = new THREE.IcosahedronGeometry(1.6, 1); blossomG.translate(0, 2.6, 0);
  const NB = 26;
  const blossoms = new THREE.InstancedMesh(blossomG, new THREE.MeshLambertMaterial({ color: 0xf7c9d6 }), NB);
  const btr = new THREE.InstancedMesh(trunkG, new THREE.MeshLambertMaterial({ color: 0x3a2a1c }), NB);
  for (let i = 0; i < NB; i++) {
    const side = i % 2 ? 1 : -1;
    const x = side > 0 ? 13 + r4() * 6 : -9 - r4() * 6, z = -70 + i * 5.6 + r4() * 2;
    const s = 0.55 + r4() * 0.35;
    mtx.compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion(), new THREE.Vector3(s, s * 1.6, s));
    btr.setMatrixAt(i, mtx);
    mtx.compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion(), new THREE.Vector3(s, s * 0.8, s));
    blossoms.setMatrixAt(i, mtx);
  }
  g.add(blossoms, btr);

  const hemi = new THREE.HemisphereLight(0xcfe0ff, 0x5b5a48, 1.3); g.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe0bb, 2.6); sun.position.set(-50, 45, 70); g.add(sun);
  const fill = new THREE.DirectionalLight(0x9fb4ff, 0.5); fill.position.set(30, 20, -40); g.add(fill);
  const moon = new THREE.DirectionalLight(0x9fb6ff, 0); g.add(moon);

  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMaterial()));
  const egM = new THREE.MeshBasicMaterial({ color: 0x3a4030 });
  const eg = new THREE.Mesh(new THREE.CircleGeometry(48, 32), egM);
  eg.rotation.x = -Math.PI / 2; eg.position.y = -1; envScene.add(eg);

  return { group: g, envScene, background: null, fog: new THREE.Fog(0xd9dbe2, 160, 1500), exposure: 1.1, rig: { hemi, sun, fill, moon, egM } };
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
const BUILDERS = { workshop, fuji };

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
      s = BUILDERS[id]();
      if (s.envScene === 'room') s.env = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      else s.env = this.pmrem.fromScene(s.envScene, 0.02).texture;
      this.cache[id] = s;
    }
    this.scene.add(s.group);
    this.scene.environment = s.env;
    this.scene.background = s.background;
    this.scene.fog = s.fog;
    this.current = s; this.id = id;
    if (this.light) this.applyLight(this.light, true);
    this.renderer.toneMappingExposure = s.exposure;
    this.fade = fade && prev && prev.s !== s ? { from: prev, k: 0, last: 0, dur: fade } : null;
    return s;
  }

  // Build every backdrop and compile the car's and the scenery's shaders under its lights, so the
  // first switch to it doesn't stall. Run once the app is idle.
  async prewarm(camera) {
    const S = this.scene, cur = this.current, r = this.renderer;
    for (const id of Object.keys(BUILDERS)) {
      if (id === this.id) continue;
      let s = this.cache[id];
      if (!s) {
        s = BUILDERS[id]();
        if (s.envScene === 'room') s.env = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        else s.env = this.pmrem.fromScene(s.envScene, 0.02).texture;
        this.cache[id] = s;
      }
      if (this.current !== cur || this.fade) return;   // a switch started meanwhile
      const env = S.environment, bg = S.background, fog = S.fog;
      S.remove(cur.group); S.add(s.group); S.environment = s.env; S.background = s.background; S.fog = s.fog;
      let p = null;
      try { p = r.compileAsync ? r.compileAsync(S, camera) : (r.compile(S, camera), null); } catch (e) { /* drawing compiles */ }
      S.remove(s.group); S.add(cur.group); S.environment = env; S.background = bg; S.fog = fog;
      if (p) await p.catch(() => {});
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
    if (k >= 1) { this.fade = null; return false; }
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
    const env = S.environment, bg = S.background, fog = S.fog;
    // the old scene, into the target
    S.remove(cur.group); S.add(A.group);
    S.environment = A.env; S.background = A.background; S.fog = A.fog;
    r.setRenderTarget(this._rt); r.render(S, camera);
    // the new scene, to the screen
    S.remove(A.group); S.add(cur.group);
    S.environment = env; S.background = bg; S.fog = fog;
    r.setRenderTarget(null); r.render(S, camera);
    // the old one over it, fading out (each at its own exposure)
    const u = this._fq.material.uniforms, e = k * k * (3 - 2 * k);
    u.tex.value = this._rt.texture; u.a.value = 1 - e; u.gain.value = f.from.exposure / (r.toneMappingExposure || 1);
    const ac = r.autoClear; r.autoClear = false; r.render(this._fs, this._fc); r.autoClear = ac;
    return true;
  }

  // light: { temp, colour, amount, bright } for the workshop, { time } (hours) for Fuji.
  // The environment map is rebuilt too (throttled), so reflections follow the light.
  applyLight(light, now = false) {
    this.light = { ...LIGHT_DEFAULT, ...light };
    const s = this.current; if (!s || !s.rig) return;
    if (this.id === 'workshop') this._workshopLight(s); else this._fujiLight(s);
    this.renderer.toneMappingExposure = s.exposure;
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
    s.exposure = 1.0;
  }
  _fujiLight(s) {
    const h = this.light.time, el = sunElevation(h), rad = THREE.MathUtils.degToRad;
    const az = rad(43 + (h - 12) * 15);
    const sd = new THREE.Vector3(Math.cos(rad(el)) * Math.cos(az), Math.sin(rad(el)), Math.cos(rad(el)) * Math.sin(az));
    const mel = THREE.MathUtils.clamp(-el * 0.85, -30, 58), maz = az + Math.PI;
    const md = new THREE.Vector3(Math.cos(rad(mel)) * Math.cos(maz), Math.sin(rad(mel)), Math.cos(rad(mel)) * Math.sin(maz));
    const k = skyAt(el), U = SKY_UNIFORMS, r = s.rig;
    U.sunDir.value.copy(sd); U.moonDir.value.copy(md);
    U.zen.value.copy(k.zen); U.hor.value.copy(k.hor); U.gnd.value.copy(k.gnd); U.sunCol.value.copy(k.sun);
    const day = THREE.MathUtils.smoothstep(el, -2, 10);
    U.sunVis.value = THREE.MathUtils.smoothstep(el, -1.5, 1.5);
    U.night.value = THREE.MathUtils.smoothstep(-el, 4, 14);
    U.moonVis.value = THREE.MathUtils.smoothstep(mel, -3, 6) * THREE.MathUtils.smoothstep(-el, 0, 8);
    r.sun.position.copy(sd).multiplyScalar(100); r.sun.color.copy(k.sun); r.sun.intensity = 3.0 * day;
    r.moon.position.copy(md).multiplyScalar(100); r.moon.intensity = 0.5 * U.moonVis.value;
    r.hemi.color.copy(k.hemi); r.hemi.groundColor.copy(k.gnd).multiplyScalar(0.8); r.hemi.intensity = k.hemiI;
    r.fill.intensity = 0.5 * day;
    r.egM.color.setHex(0x3a4030).multiplyScalar(0.15 + 0.85 * THREE.MathUtils.smoothstep(el, -8, 8));
    s.fog.color.copy(k.fog);
    s.exposure = k.exp;
  }
  _throttleEnv() {
    if (this._envT) return;
    this._envT = setTimeout(() => { this._envT = null; if (this._envDirty) this._rebuildEnv(); }, 140);
  }
  _rebuildEnv() {
    this._envDirty = false;
    const s = this.current; if (!s) return;
    let tex;
    if (this.id === 'workshop') {
      if (!this._room) {
        this._room = new RoomEnvironment();
        this._room.traverse((o) => { if (o.isMesh && o.material.isMeshBasicMaterial) o.userData.base = o.material.color.r; });
      }
      const c = this._wsColour || new THREE.Color(1, 1, 1), b = this._wsBright ?? 1;
      this._room.traverse((o) => {
        if (o.isMesh && o.userData.base != null) o.material.color.copy(c).multiplyScalar(o.userData.base * (0.3 + 0.7 * b));
        if (o.isPointLight) { o.color.copy(c); o.intensity = 900 * (0.3 + 0.7 * b); }
      });
      tex = this.pmrem.fromScene(this._room, 0.04).texture;
    } else tex = this.pmrem.fromScene(s.envScene, 0.02).texture;
    if (s.env && s.env !== tex) s.env.dispose();
    s.env = tex;
    if (this.current === s) this.scene.environment = tex;
    if (this.onChange) this.onChange();
  }

}
