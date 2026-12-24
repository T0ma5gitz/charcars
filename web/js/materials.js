// Material factory. Material names in the GLB are a contract with blender/cc_lib.py.
import * as THREE from 'three';

// Box UVs from Blender are normalised: 1 UV unit = 5 m (centred on 0.5).
export const UV_PER_M = 0.2;
const repeatFor = (tilesPerMetre) => tilesPerMetre / UV_PER_M;

export const PANELS = [
  ['body', 'Body sides'], ['roof', 'Roof'], ['bonnet', 'Bonnet'], ['door_l', 'Left door'], ['door_r', 'Right door'],
  ['rdoor_l', 'Rear left door'], ['rdoor_r', 'Rear right door'],
  ['boot', 'Boot'], ['fbumper', 'Front bumper'], ['rbumper', 'Rear bumper'], ['mirrors', 'Mirrors'], ['skirts', 'Side skirts'],
  ['arches', 'Arches'], ['spoiler', 'Spoiler'], ['splitter', 'Splitter'],
];
export const PANEL_KEYS = PANELS.map((p) => p[0]);
// the panels a car actually has (rear doors only on four-door cars)
export const panelsFor = (car) => PANELS.filter(([k]) => !k.startsWith('rdoor') || (car && car.hasRearDoors));

export const FINISHES = [
  ['gloss', 'Gloss'], ['metallic', 'Metallic'], ['pearl', 'Pearl'], ['candy', 'Candy'], ['satin', 'Satin'],
  ['matte', 'Matte'], ['chrome', 'Chrome'], ['carbon', 'Carbon'], ['forged', 'Forged carbon'],
];

const BEHIND = { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 };

export const PAINT_SWATCHES = [
  '#FF842B', '#F2F2EE', '#111214', '#8C9096', '#C8102E', '#0E3A8A', '#2F7DE1', '#1F6B3A', '#9ACD32',
  '#FFD400', '#6A2C91', '#FF5FA2', '#3A2A1E', '#00A3A3', '#B5A27A', '#5B6E7A',
];

function canvasTex(w, h, draw, { repeat = 1, srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// 2x2 twill weave, light grey so it can be tinted by the paint colour
function carbonTex() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#0c0c0d'; g.fillRect(0, 0, w, h);
    const n = 8, s = w / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const horiz = ((x + y) >> 1) % 2 === 0;
      const gr = horiz ? g.createLinearGradient(x * s, y * s, x * s, (y + 1) * s) : g.createLinearGradient(x * s, y * s, (x + 1) * s, y * s);
      gr.addColorStop(0, '#2a2b2e'); gr.addColorStop(0.5, horiz ? '#5d5f64' : '#45474b'); gr.addColorStop(1, '#1d1e20');
      g.fillStyle = gr; g.fillRect(x * s + 0.6, y * s + 0.6, s - 1.2, s - 1.2);
    }
  }, { repeat: repeatFor(10) });
}

function forgedTex() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#141416'; g.fillRect(0, 0, w, h);
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 260; i++) {
      const x = rnd() * w, y = rnd() * h, r = 6 + rnd() * 22, a = rnd() * Math.PI;
      const l = 30 + rnd() * 60;
      g.fillStyle = `rgb(${l},${l},${l + 3})`;
      g.save(); g.translate(x, y); g.rotate(a); g.beginPath();
      g.moveTo(-r, 0); g.lineTo(-r * 0.2, -r * 0.35); g.lineTo(r, -r * 0.1); g.lineTo(r * 0.3, r * 0.4); g.closePath(); g.fill();
      g.restore();
    }
  }, { repeat: repeatFor(3) });
}

function honeycombTex() {
  return canvasTex(128, 148, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = '#ffffff'; g.lineWidth = 9;
    const r = 37, dx = 64, dy = 74;
    const hex = (cx, cy) => { g.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; g.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a)); } g.closePath(); g.stroke(); };
    for (let y = -1; y < 3; y++) for (let x = -1; x < 3; x++) hex(x * dx + (y & 1 ? dx / 2 : 0), y * dy);
  }, { repeat: repeatFor(45), srgb: false });
}

function wireTex() {
  return canvasTex(64, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = '#fff'; g.lineWidth = 7;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(w, h); g.moveTo(w, 0); g.lineTo(0, h);
    g.moveTo(-w / 2, h / 2); g.lineTo(w / 2, -h / 2); g.moveTo(w / 2, h * 1.5); g.lineTo(w * 1.5, h / 2);
    g.moveTo(-w / 2, h / 2); g.lineTo(w / 2, h * 1.5); g.moveTo(w / 2, -h / 2); g.lineTo(w * 1.5, h / 2); g.stroke();
  }, { repeat: repeatFor(60), srgb: false });
}

let TEX = null;
function tex() {
  if (!TEX) TEX = { carbon: carbonTex(), forged: forgedTex(), honey: honeycombTex(), wire: wireTex() };
  return TEX;
}

export function applyFinish(m, color, finish) {
  const T = tex();
  const c = new THREE.Color(color);
  const props = {
    map: null, metalness: 0, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.04,
    iridescence: 0, sheen: 0, specularIntensity: 1,
  };
  switch (finish) {
    case 'metallic': Object.assign(props, { metalness: 0.72, roughness: 0.34 }); break;
    case 'pearl': Object.assign(props, { metalness: 0.3, roughness: 0.32, iridescence: 0.75, iridescenceIOR: 1.45, iridescenceThicknessRange: [180, 520] }); break;
    case 'candy': Object.assign(props, { metalness: 0.85, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.0 }); c.multiplyScalar(0.8); break;
    case 'satin': Object.assign(props, { metalness: 0.35, roughness: 0.52, clearcoat: 0.35, clearcoatRoughness: 0.45 }); break;
    case 'matte': Object.assign(props, { metalness: 0.05, roughness: 0.85, clearcoat: 0, specularIntensity: 0.5 }); break;
    case 'chrome': Object.assign(props, { metalness: 1, roughness: 0.06, clearcoat: 0.6 }); c.lerp(new THREE.Color('#ffffff'), 0.25); break;
    case 'carbon': Object.assign(props, { map: T.carbon, metalness: 0.25, roughness: 0.38 }); break;
    case 'forged': Object.assign(props, { map: T.forged, metalness: 0.25, roughness: 0.42 }); break;
    default: break; // gloss
  }
  const hadMap = !!m.map, hadIri = m.iridescence > 0;
  if (finish === 'carbon' || finish === 'forged') c.lerp(new THREE.Color('#ffffff'), 0.55); // tinted weave
  m.color.copy(c);
  for (const k in props) if (k in m) m[k] = props[k];
  if (hadMap !== !!m.map || hadIri !== m.iridescence > 0) m.needsUpdate = true;
  m.userData.finish = finish;
}

export function paintMaterial(name) {
  const m = new THREE.MeshPhysicalMaterial({ name, color: 0xff842b, side: THREE.DoubleSide });
  applyFinish(m, '#FF842B', 'gloss');
  return m;
}

const std = (o) => new THREE.MeshStandardMaterial(o);
const phys = (o) => new THREE.MeshPhysicalMaterial(o);

export function makeMaterials() {
  const T = tex();
  const M = {};
  for (const k of PANEL_KEYS) M['paint_' + k] = paintMaterial('paint_' + k);
  M.paint_hardtop = paintMaterial('paint_hardtop');
  Object.assign(M, {
    trim_black: std({ color: 0x0e0f11, roughness: 0.62 }),
    trim_gloss: phys({ color: 0x050506, roughness: 0.12, clearcoat: 1 }),
    trim_chrome: std({ color: 0xe6e6e6, metalness: 1, roughness: 0.07 }),
    trim_satin: std({ color: 0x85888e, metalness: 0.7, roughness: 0.36 }),
    plastic_black: std({ color: 0x17181a, roughness: 0.78 }),
    // parts just behind the bodywork are set back a touch in depth: seen exactly edge-on they flickered
    // through the paint as single dark dots
    under: std({ color: 0x1d1e21, roughness: 0.9, side: THREE.DoubleSide, ...BEHIND }),
    arch_liner: std({ color: 0x0b0b0c, roughness: 0.95, side: THREE.DoubleSide, ...BEHIND }),
    mesh_dark: std({ color: 0x0f1012, roughness: 0.6, side: THREE.DoubleSide }),
    mesh_honeycomb: std({ color: 0x1a1b1d, roughness: 0.45, metalness: 0.3, alphaMap: T.honey, alphaTest: 0.5, side: THREE.DoubleSide }),
    mesh_wire: std({ color: 0x26272a, roughness: 0.4, metalness: 0.6, alphaMap: T.wire, alphaTest: 0.5, side: THREE.DoubleSide }),
    glass: phys({ color: 0x1a2328, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false, clearcoat: 1 }),
    lens_clear: phys({ color: 0xffffff, roughness: 0.02, transparent: true, opacity: 0.18, depthWrite: false, clearcoat: 1 }),
    lens_beam: phys({ color: 0xffffff, roughness: 0.02, transparent: true, opacity: 0.18, depthWrite: false, clearcoat: 1, emissive: 0xfff1da, emissiveIntensity: 0 }),   // setLights
    lens_red: phys({ color: 0x9a0d0d, roughness: 0.05, transparent: true, opacity: 0.78, clearcoat: 1, emissive: 0x400000 }),
    lamp_chrome: std({ color: 0xdddddd, metalness: 1, roughness: 0.15 }),
    lamp_led: std({ color: 0xffffff, emissive: 0xeaf3ff, emissiveIntensity: 0.6 }),
    lamp_red: std({ color: 0x550000, emissive: 0xff1a12, emissiveIntensity: 0.5 }),
    lamp_amber: std({ color: 0x553000, emissive: 0xff8a00, emissiveIntensity: 0.25 }),
    lamp_sig: std({ color: 0xe8eef6, emissive: 0xe6f0ff, emissiveIntensity: 2.6 }),
    lamp_sig_red: std({ color: 0x550000, emissive: 0xff1a12, emissiveIntensity: 1.9 }),
    lens_smoke: phys({ color: 0x16181b, roughness: 0.03, transparent: true, opacity: 0.5, depthWrite: false, clearcoat: 1 }),
    roof_glass: phys({ color: 0x07090b, metalness: 0.2, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.4 }),
    top_fabric: std({ color: 0x18181a, roughness: 0.95, metalness: 0, side: THREE.DoubleSide }),
    lens_yellow: phys({ color: 0xffc21a, roughness: 0.04, transparent: true, opacity: 0.5, depthWrite: false, clearcoat: 1, emissive: 0x2a1c00 }),
    interior_main: std({ color: 0x232427, roughness: 0.85, side: THREE.DoubleSide, ...BEHIND }),
    interior_trim: std({ color: 0x18191b, roughness: 0.6, side: THREE.DoubleSide }),
    stripe: phys({ color: 0xf4f2ec, roughness: 0.28, clearcoat: 1 }),
    tyre_line: std({ color: 0xc41a1c, roughness: 0.7, side: THREE.DoubleSide }),
    trim_red: phys({ color: 0xd3121a, roughness: 0.3, clearcoat: 1 }),
    interior_accent: std({ color: 0xff842b, roughness: 0.75 }),
    carpet: std({ color: 0x141416, roughness: 1, side: THREE.DoubleSide }),
    tyre: std({ color: 0x161617, roughness: 0.88 }),
    rubber: std({ color: 0x111112, roughness: 0.9 }),
    rim: phys({ color: 0xb9bcc1, metalness: 0.85, roughness: 0.28, clearcoat: 0.6 }),
    rim_lip: std({ color: 0xe0e0e0, metalness: 1, roughness: 0.12 }),
    brake_disc: std({ color: 0x7a7c80, metalness: 0.9, roughness: 0.42 }),
    caliper: phys({ color: 0xff842b, roughness: 0.3, clearcoat: 1 }),
    metal: std({ color: 0x9a9da2, metalness: 0.9, roughness: 0.35 }),
    metal_dark: std({ color: 0x3b3d41, metalness: 0.8, roughness: 0.45 }),
    engine_cover: phys({ color: 0x1b1c1f, roughness: 0.35, clearcoat: 0.8 }),
    battery: std({ color: 0x222326, roughness: 0.6 }),
    coolant: std({ color: 0x3a7be0, roughness: 0.3, emissive: 0x081830 }),
    hose: std({ color: 0x0f0f10, roughness: 0.7 }),
    canvas: std({ color: 0x8c7f5a, roughness: 0.95 }),
    wood: std({ color: 0x9a6a3c, roughness: 0.7 }),
    exhaust_tip: std({ color: 0xd8d8d8, metalness: 1, roughness: 0.16 }),
    exhaust_burnt: phys({ color: 0xb6a0d8, metalness: 1, roughness: 0.22, iridescence: 1, iridescenceIOR: 1.8, iridescenceThicknessRange: [250, 700] }),
    exhaust_inner: std({ color: 0x050505, roughness: 1, side: THREE.DoubleSide }),
    carbon: phys({ color: 0xffffff, map: T.carbon, metalness: 0.25, roughness: 0.36, clearcoat: 1 }),
    badge: std({ color: 0xeeeeee, metalness: 1, roughness: 0.1 }),
    plate: std({ color: 0xf2f2f2, roughness: 0.4 }),
  });
  for (const k in M) M[k].name = k;
  return M;
}

export function setRimFinish(M, color, finish) {
  const m = M.rim;
  const c = new THREE.Color(color);
  const f = {
    painted: [0.15, 0.35, 0.9], metallic: [0.85, 0.28, 0.6], polished: [1, 0.08, 0.2], satin: [0.6, 0.5, 0.2], matte: [0.1, 0.8, 0],
  }[finish] || [0.85, 0.28, 0.6];
  m.color.copy(c); m.metalness = f[0]; m.roughness = f[1]; m.clearcoat = f[2];
  m.userData.finish = finish;
}

// ------------------------------------------------------------ UK number plates
export function plateTexture(text, rear) {
  const W = 1024, H = 220;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = rear ? '#F7C600' : '#F4F4F0';
  g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 6; g.strokeRect(8, 8, W - 16, H - 16);
  const t = (text || '').toUpperCase().slice(0, 10);
  g.fillStyle = '#111';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  let size = 190;
  g.font = `800 ${size}px Manrope, Arial, sans-serif`;
  // Plate characters are tall and condensed: squash horizontally
  const sq = 0.72;
  const wMax = W - 90;
  const mw = g.measureText(t).width * sq;
  const k = mw > wMax ? wMax / mw : 1;
  g.save(); g.translate(W / 2, H / 2 + 8); g.scale(sq * k, 1);
  g.fillText(t, 0, 0); g.restore();
  const tx = new THREE.CanvasTexture(c);
  tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4;
  return tx;
}
