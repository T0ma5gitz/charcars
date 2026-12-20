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

  return { group: g, envScene: 'room', background: new THREE.Color(0x111215), fog: null, exposure: 1.0 };
}

// ------------------------------------------------------------------ Fuji pass
function skyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sunDir: { value: new THREE.Vector3(-0.5, 0.35, 0.7).normalize() } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize((modelMatrix*vec4(position,1.)).xyz - cameraPosition); gl_Position = projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); gl_Position.z = gl_Position.w; }',
    fragmentShader: `varying vec3 vD; uniform vec3 sunDir;
      void main(){ float y = vD.y;
        vec3 top = vec3(0.28,0.47,0.80), mid = vec3(0.66,0.76,0.92), hor = vec3(1.0,0.80,0.62), low = vec3(0.55,0.55,0.58);
        vec3 c = y > 0. ? mix(hor, mix(mid, top, smoothstep(0.15,0.65,y)), smoothstep(0.0,0.18,y)) : mix(hor, low, smoothstep(0.0,-0.2,y));
        float s = max(dot(normalize(vD), sunDir), 0.);
        c += vec3(1.0,0.66,0.38) * (pow(s, 28.) * 0.3 + pow(s, 900.) * 1.6);
        gl_FragColor = vec4(c, 1.); }`,
  });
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

  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMaterial()));
  const eg = new THREE.Mesh(new THREE.CircleGeometry(48, 32), new THREE.MeshBasicMaterial({ color: 0x3a4030 }));
  eg.rotation.x = -Math.PI / 2; eg.position.y = -1; envScene.add(eg);

  return { group: g, envScene, background: null, fog: new THREE.Fog(0xd9dbe2, 160, 1500), exposure: 1.1 };
}

const BUILDERS = { workshop, fuji };

export class Backdrops {
  constructor(renderer, scene) {
    this.renderer = renderer; this.scene = scene;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.cache = {};
    this.current = null;
  }

  set(id) {
    if (!BUILDERS[id]) id = 'workshop';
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
    this.renderer.toneMappingExposure = s.exposure;
    this.current = s; this.id = id;
    return s;
  }
}
