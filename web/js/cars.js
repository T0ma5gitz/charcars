// The garage's cars. Each is its own GLB built by blender/build_car.py (CC_CAR=<id>).
// Numbers here are a contract with the car's spec in blender/car_<id>.py (three.js axes: -Z is the
// front, +Y up): hinge opening angles match the angles the fitment checks were run at.
export const CARS = [
  {
    id: 'hatch', name: 'Rocket', kind: 'Hot hatch', blurb: 'Three-door pocket rocket',
    url: 'assets/cars/hatch.glb?v=0c342274b6',
    open: { door_l: -62, door_r: 62, bonnet: 52, boot: -75 },
    // landmarks for camera framing: nose, front axle, rear axle, tail (z) and roof height
    geo: { nose: -2.045, fAxle: -1.29, rAxle: 1.26, tail: 1.935, roof: 1.434 },
    stock: { color: '#FF842B', finish: 'metallic', plate: 'CH4 RLY', engine: 'hatch' },
    intensity: { rbumper: [1, 3, 2, 6, 7, 5, 4, 5, 9, 10] },
  },
  {
    id: 'saloon', name: 'Ronin', kind: 'Sports saloon', blurb: 'Nineties four-door street samurai',
    url: 'assets/cars/saloon.glb?v=45a5faf47d',
    open: { door_l: -62, door_r: 62, rdoor_l: -64, rdoor_r: 64, bonnet: 50, boot: -58 },
    geo: { nose: -2.43, fAxle: -1.42, rAxle: 1.30, tail: 2.345, roof: 1.402 },
    stock: { color: '#ECEAE4', finish: 'gloss', plate: 'R0 NIN', engine: 'i6' },
    intensity: {
      fbumper: [1, 3, 4, 5, 8, 7, 7, 9, 9, 10], rbumper: [1, 4, 3, 5, 5, 6, 9, 8, 8, 10],
      grille: [1, 2, 3, 4, 2, 4, 3, 5, 6, 6], bonnet: [1, 4, 5, 5, 6, 6, 5, 6, 8, 9],
      spoiler: [1, 3, 4, 3, 7, 8, 10, 8, 10, 7],
    },
  },
  {
    id: 'coupe', name: 'Kitsune', kind: 'Roadster coupe', blurb: 'Two-seat hardtop, all smiles',
    url: 'assets/cars/coupe.glb?v=0a215b9cb1',
    open: { door_l: -60, door_r: 60, bonnet: 52, boot: -62 },
    geo: { nose: -2.02, fAxle: -1.20, rAxle: 1.10, tail: 1.98, roof: 1.236 },
    stock: { color: '#C8102E', finish: 'gloss', plate: 'K1T 5UN', engine: 'roadster' },
    intensity: {
      fbumper: [1, 3, 4, 2, 6, 5, 6, 7, 9, 10], rbumper: [1, 3, 4, 5, 2, 4, 6, 5, 7, 10],
      grille: [1, 3, 2, 4, 4, 3, 6, 5, 6, 7], bonnet: [1, 4, 5, 6, 5, 6, 5, 6, 7, 8],
      spoiler: [1, 3, 2, 5, 7, 8, 8, 5, 10, 6],
    },
  },
  {
    id: 'muscle', name: 'Outlaw', kind: 'Muscle fastback', blurb: 'Big V8, bigger attitude',
    url: 'assets/cars/muscle.glb?v=05ae851691',
    open: { door_l: -60, door_r: 60, bonnet: 50, boot: -56 },
    geo: { nose: -2.40, fAxle: -1.44, rAxle: 1.34, tail: 2.44, roof: 1.30 },
    stock: { color: '#1E4D2B', finish: 'metallic', plate: '0UT L4W', engine: 'v8' },
    intensity: {
      rbumper: [1, 2, 3, 5, 4, 5, 7, 7, 9, 10], bonnet: [1, 3, 5, 4, 10, 5, 6, 4, 6, 9],
      alloy: [1, 3, 3, 5, 6, 2, 6, 6, 4, 10],
    },
  },
  {
    id: 'razor', name: 'Razor', kind: 'Mid-engined wedge', blurb: 'Eighties poster car, V12 out back',
    url: 'assets/cars/razor.glb?v=3d06decdca',
    doorAxis: 'x',              // scissor doors: they turn up about their front corners
    open: { door_l: -62, door_r: -62, bonnet: 48, boot: -46 },
    geo: { nose: -2.20, fAxle: -1.32, rAxle: 1.20, tail: 2.06, roof: 1.08 },
    stock: { color: '#F2C200', finish: 'gloss', plate: 'R4Z 0R', engine: 'v12' },
    intensity: {
      fbumper: [1, 3, 4, 6, 7, 4, 7, 2, 6, 8], rbumper: [1, 4, 5, 3, 2, 7, 6, 7, 8, 10],
      grille: [1, 1, 5, 6, 2, 2, 3, 4, 3, 4], bonnet: [1, 3, 3, 6, 4, 5, 5, 3, 5, 8],
      spoiler: [1, 6, 5, 6, 7, 10, 4, 5, 4, 9], alloy: [1, 3, 3, 5, 6, 4, 6, 6, 4, 6],
    },
  },
  {
    id: 'badger', name: 'Badger', kind: 'Off-roader', blurb: 'Boxy two-door that goes up, not down',
    url: 'assets/cars/badger.glb?v=fde9939e2a',
    bootAxis: 'y',              // the tailgate swings sideways, spare wheel and all
    lift: 0.16,                 // Stance raises the body by up to this (metres) instead of dropping it
    open: { door_l: -62, door_r: 62, bonnet: 52, boot: -84 },
    geo: { nose: -1.98, fAxle: -1.22, rAxle: 1.16, tail: 1.90, roof: 1.846, fit: 1.17 },
    stock: { color: '#6E8FA3', finish: 'gloss', plate: 'B4D G3R', engine: 'diesel' },
    // what its slots and panels are called: it wears hardware where the road cars wear aero
    names: { splitter: 'Bash plate', arches: 'Snorkel & arches', skirts: 'Side steps', diffuser: 'Rear guard', spoiler: 'Tailgate gear', roof: 'Roof rack' },
    panels: { boot: 'Tailgate', splitter: 'Bash plate', skirts: 'Side steps', spoiler: 'Tailgate gear' },
    intensity: {
      fbumper: [1, 6, 5, 5, 2, 7, 3, 8, 6, 10], rbumper: [1, 3, 2, 4, 5, 6, 3, 6, 7, 10], grille: [1, 3, 2, 5, 6, 6, 8, 3, 7, 4],
      bonnet: [1, 6, 3, 4, 5, 4, 7, 7, 6, 9], spoiler: [2, 3, 5, 4, 6, 3, 6, 1, 8, 10], splitter: [1, 4, 5, 5, 6, 5, 3, 7, 4, 10],
      skirts: [1, 6, 3, 4, 5, 9, 4, 5, 7, 8], arches: [1, 3, 8, 7, 7, 9, 4, 9, 5, 10], roof: [1, 7, 5, 2, 8, 7, 5, 6, 10, 4],
      diffuser: [1, 3, 4, 5, 5, 6, 8, 4, 7, 10], alloy: [1, 2, 3, 4, 6, 8, 8, 6, 7, 3],
    },
  },
];
export const CAR_IDS = CARS.map((c) => c.id);
export const carSpec = (id) => CARS.find((c) => c.id === id) || CARS[0];

// Camera presets are drawn around the hatch. For another car, a preset's target is moved along the
// car by matching landmarks (nose, axles, tail) and lifted by the roof ratio; the camera keeps its
// offset from the target, scaled by the length ratio for whole-car views.
export function mapPreset(spec, p, whole) {
  const H = CARS[0].geo, G = spec.geo;
  if (spec.id === 'hatch') return p;
  const kx = [H.nose, H.fAxle, 0, H.rAxle, H.tail], ky = [G.nose, G.fAxle, 0, G.rAxle, G.tail];
  const mz = (z) => {
    if (z <= kx[0]) return ky[0] + (z - kx[0]);
    if (z >= kx[4]) return ky[4] + (z - kx[4]);
    for (let i = 0; i < 4; i++) if (z <= kx[i + 1]) return ky[i] + (ky[i + 1] - ky[i]) * (z - kx[i]) / (kx[i + 1] - kx[i]);
    return z;
  };
  const roofK = G.roof / H.roof;
  const my = (y) => y * (1 + (roofK - 1) * Math.min(1, Math.max(0, (y - 0.3) / 0.8)));
  const [cam, tgt] = p;
  const t2 = [tgt[0], my(tgt[1]), mz(tgt[2])];
  const lenK = whole ? (G.tail - G.nose) / (H.tail - H.nose) * (G.fit || 1) : 1;
  const off = [cam[0] - tgt[0], cam[1] - tgt[1], cam[2] - tgt[2]].map((v) => v * lenK);
  return [[t2[0] + off[0], t2[1] + off[1], t2[2] + off[2]], t2];
}
