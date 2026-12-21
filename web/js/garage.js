// Local garage library (localStorage only: no account, no server). Every build belongs to one car;
// each car remembers the build that was last open on it.
import { carSpec, CAR_IDS } from './cars.js';
import { enginePreset } from './audio.js';

const KEY = 'charcars.v1.builds';
const CUR = 'charcars.v1.current';
const CUR_BY_CAR = 'charcars.v1.currentByCar';

export const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

export function stockBuild(name = "Charlie's build", carId = 'hatch') {
  const s = carSpec(carId).stock;
  return {
    v: 4, car: carId, id: uid(), name, created: Date.now(), updated: Date.now(),
    engine: enginePreset(s.engine),
    parts: { fbumper: 'fb00', splitter: 'fs00', grille: 'gr00', headlight: 'hl00', bonnet: 'bn00', arches: 'ar00', skirts: 'sk00', rbumper: 'rb00', taillight: 'tl00', exhaust: 'ex00', spoiler: 'sp00', roof: 'rf00', alloy: 'al00' },
    paint: {
      mode: 'all',
      all: { color: s.color, finish: s.finish },
      roof: null,
      panels: {},
      softtop: '#1b1b1d',
      hardtop: { match: true, color: '#111214', finish: 'gloss' },
    },
    topDown: false,
    kit: null,   // a body kit replaces the body panels while fitted
    wheels: { color: '#B9BCC1', finish: 'metallic', lip: 'polished', caliper: '#FF842B' },
    cabin: { tint: 0.35, main: '#232427', trim: '#18191b', accent: '#FF842B' },
    plates: { front: s.plate, rear: s.plate },
    decals: [],
    // turbo flutter, pops and flames are extras: off until the player turns them on
    fx: { flames: false, turbo: false, pops: false, lights: false, sig: true },
    stance: stockStance(),
    glow: stockGlow(),
    scene: 'workshop',
  };
}
export const stockStance = () => ({ height: 0, rake: 0, camber: 0, size: 18 });
export const stockGlow = () => ({ on: false, front: true, sides: true, rear: true, color: '#FF842B', power: 0.7 });

export function dadsBuild() {
  const b = stockBuild("Dad's terrible spec");
  b.parts = { fbumper: 'fb04', splitter: 'fs08', grille: 'gr05', headlight: 'hl07', bonnet: 'bn05', arches: 'ar06', skirts: 'sk07', rbumper: 'rb05', taillight: 'tl08', exhaust: 'ex07', spoiler: 'sp04', roof: 'rf06', alloy: 'al06' };
  b.engine = enginePreset('v8');
  b.paint = {
    mode: 'panels',
    all: { color: '#9ACD32', finish: 'gloss' },
    roof: null,
    panels: {
      body: { color: '#9ACD32', finish: 'gloss' },
      roof: { color: '#E8E6E1', finish: 'matte' },
      bonnet: { color: '#B5A27A', finish: 'chrome' },
      door_l: { color: '#6A2C91', finish: 'pearl' },
      door_r: { color: '#C8102E', finish: 'satin' },
      boot: { color: '#2F7DE1', finish: 'metallic' },
      fbumper: { color: '#FFD400', finish: 'gloss' },
      rbumper: { color: '#FF5FA2', finish: 'candy' },
      mirrors: { color: '#FFFFFF', finish: 'carbon' },
      skirts: { color: '#3A2A1E', finish: 'matte' },
      arches: { color: '#00A3A3', finish: 'gloss' },
      spoiler: { color: '#FFD400', finish: 'forged' },
      splitter: { color: '#C8102E', finish: 'gloss' },
    },
  };
  b.wheels = { color: '#D4AF37', finish: 'polished', lip: 'match', caliper: '#2F7DE1' };
  b.cabin = { tint: 0.95, main: '#FF5FA2', trim: '#3A2A1E', accent: '#9ACD32' };
  b.plates = { front: 'D4D 5PEC', rear: 'N0 SH4ME' };
  b.decals = [
    { id: uid(), kind: 'text', text: 'DAD', font: 'Georgia', color: '#FFD400', outline: '#111111', panel: 'door_r', p: [0.05, -0.12, 0.70], n: [1, 0, 0], size: 0.62, rot: -6, seed: true },
    { id: uid(), kind: 'flames', color: '#FF842B', panel: 'bonnet', p: [0.0, 0.05, -0.5], n: [0, 1, 0], size: 0.8, rot: 90, seed: true },
    { id: uid(), kind: 'roundel', text: '0', color: '#111111', panel: 'door_l', p: [-0.05, -0.12, 0.72], n: [-1, 0, 0], size: 0.42, rot: 0, seed: true },
    { id: uid(), kind: 'text', text: 'TURBO?!', font: 'Snell Roundhand, Brush Script MT, cursive', color: '#FFFFFF', panel: 'boot', p: [0, -0.5, 0.5], n: [0, 0, 1], size: 0.5, rot: 0, seed: true },
  ];
  b.fx = { flames: false, turbo: false, pops: false, lights: true };
  b.stance = { height: 0.4, rake: -0.8, camber: 1, size: 22 };
  b.glow = { on: true, front: false, sides: true, rear: true, color: '#39FF14', power: 1 };
  b.scene = 'fuji';
  return b;
}

export class Garage {
  constructor() {
    this.builds = [];
    try { this.builds = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { this.builds = []; }
    if (!Array.isArray(this.builds)) this.builds = [];
    // v2: the extras used to default to on; switch them off once for builds saved by v1
    let migrated = false;
    for (const b of this.builds) {
      if ((b.v || 1) < 2) { b.fx = { ...b.fx, turbo: false, pops: false, flames: false }; delete b.fx.rasp; b.v = 2; migrated = true; }
      // v3: builds made before there was more than one car are all the hatch's
      if (b.v < 3) { b.car = 'hatch'; b.v = 3; migrated = true; }
      if (!CAR_IDS.includes(b.car)) { b.car = 'hatch'; migrated = true; }
      // v4: the engine's sound is its own settings, no longer the exhaust tip's
      if (b.v < 4 || !b.engine) { b.engine = enginePreset(carSpec(b.car).stock.engine); b.v = 4; migrated = true; }
      // v4.2: swappable lamps; every older build keeps its car's factory lamps
      if (!b.parts.headlight || !b.parts.taillight) { b.parts = { headlight: 'hl00', taillight: 'tl00', ...b.parts }; migrated = true; }
      // v4.3: stance and underglow (a stock car has neither)
      if (!b.stance) { b.stance = stockStance(); migrated = true; }
      if (!b.glow) { b.glow = stockGlow(); migrated = true; }
      // v4.3: roof parts and (Kitsune) convertible tops
      if (!b.parts.roof) { b.parts.roof = 'rf00'; migrated = true; }
      if (!b.paint.hardtop) { b.paint.softtop = '#1b1b1d'; b.paint.hardtop = { match: true, color: '#111214', finish: 'gloss' }; b.topDown = false; migrated = true; }
    }
    try { this.curByCar = JSON.parse(localStorage.getItem(CUR_BY_CAR) || '{}') || {}; } catch (e) { this.curByCar = {}; }
    if (!this.builds.length) {
      const a = stockBuild(), d = dadsBuild();
      this.builds = [a, d];
      this.currentId = a.id;
      this.curByCar = { hatch: a.id };
      this.persist();
    } else {
      this.currentId = localStorage.getItem(CUR) || this.builds[0].id;
      if (!this.get(this.currentId)) this.currentId = this.builds[0].id;
      if (migrated) this.persist();
    }
  }

  get(id) { return this.builds.find((b) => b.id === id); }
  forCar(carId) { return this.builds.filter((b) => b.car === carId); }

  // The build to show when switching to a car: the one last open on it, else its newest, else a new
  // stock build for it (first visit)
  openCar(carId) {
    let b = this.get(this.curByCar?.[carId]);
    if (!b || b.car !== carId) b = this.forCar(carId).sort((x, y) => y.updated - x.updated)[0];
    if (!b) { b = stockBuild(`Charlie's ${carSpec(carId).name}`, carId); this.builds.unshift(b); }
    this.currentId = b.id; this.persist();
    return b;
  }
  get current() { return this.get(this.currentId); }

  persist() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.builds));
      localStorage.setItem(CUR, this.currentId);
      const cur = this.current;
      if (cur) this.curByCar[cur.car] = cur.id;
      localStorage.setItem(CUR_BY_CAR, JSON.stringify(this.curByCar));
      return true;
    } catch (e) {
      // Storage full: drop thumbnails and try again
      for (const b of this.builds) delete b.thumb;
      try { localStorage.setItem(KEY, JSON.stringify(this.builds)); return true; } catch (e2) { return false; }
    }
  }

  save(build) {
    build.updated = Date.now();
    const i = this.builds.findIndex((b) => b.id === build.id);
    if (i >= 0) this.builds[i] = build; else this.builds.unshift(build);
    return this.persist();
  }

  open(id) { if (this.get(id)) { this.currentId = id; this.persist(); } return this.current; }

  duplicate(id, name) {
    const src = this.get(id);
    const b = JSON.parse(JSON.stringify(src));
    b.id = uid(); b.name = name || `${src.name} copy`; b.created = b.updated = Date.now();
    for (const d of b.decals) d.id = uid();
    this.builds.unshift(b); this.currentId = b.id; this.persist();
    return b;
  }

  create(name, carId = this.current?.car || 'hatch') {
    const b = stockBuild(name, carId);
    this.builds.unshift(b); this.currentId = b.id; this.persist();
    return b;
  }

  remove(id) {
    const gone = this.get(id);
    this.builds = this.builds.filter((b) => b.id !== id);
    // a car is never left without a build while it is the one being shown
    if (gone && this.currentId === id && !this.forCar(gone.car).length) this.builds.unshift(stockBuild(`Charlie's ${carSpec(gone.car).name}`, gone.car));
    if (!this.builds.length) this.builds.push(stockBuild());
    if (this.currentId === id) this.currentId = (gone && this.forCar(gone.car)[0] || this.builds[0]).id;
    this.persist();
  }
}
