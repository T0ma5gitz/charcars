// Local garage library (localStorage only: no account, no server). Every build belongs to one car;
// each car remembers the build that was last open on it.
import { carSpec, CAR_IDS } from './cars.js';
import { enginePreset } from './audio.js';

const KEY = 'charcars.v1.builds';
const CUR = 'charcars.v1.current';
const CUR_BY_CAR = 'charcars.v1.currentByCar';

export const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

// every car leaves the factory in gloss white
export const STOCK_PAINT = { color: '#F2F2EE', finish: 'gloss' };
export function stockBuild(name = "Charlie's Rocket", carId = 'hatch') {
  const s = carSpec(carId).stock;
  return {
    v: 4, car: carId, id: uid(), name, created: Date.now(), updated: Date.now(),
    engine: enginePreset(s.engine),
    parts: { fbumper: 'fb00', splitter: 'fs00', grille: 'gr00', headlight: 'hl00', bonnet: 'bn00', arches: 'ar00', skirts: 'sk00', rbumper: 'rb00', diffuser: 'df00', taillight: 'tl00', exhaust: 'ex00', spoiler: 'sp00', roof: 'rf00', alloy: 'al00' },
    paint: {
      mode: 'all',
      all: { ...STOCK_PAINT },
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
      // v4.20: the diffuser is its own part
      if (!b.parts.diffuser) { b.parts.diffuser = 'df00'; migrated = true; }
      if (!b.paint.hardtop) { b.paint.softtop = '#1b1b1d'; b.paint.hardtop = { match: true, color: '#111214', finish: 'gloss' }; b.topDown = false; migrated = true; }
    }
    try { this.curByCar = JSON.parse(localStorage.getItem(CUR_BY_CAR) || '{}') || {}; } catch (e) { this.curByCar = {}; }
    if (!this.builds.length) {
      // the game starts with one car: a stock Rocket
      const a = stockBuild();
      this.builds = [a];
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
    if (build.preview) return true;   // a showroom car is never saved until a build is started on it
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

  // a name not yet taken: "Charlie's Ronin", then "Charlie's Ronin 2", ...
  freshName(carId) {
    const base = `Charlie's ${carSpec(carId).name}`, taken = new Set(this.builds.map((b) => b.name));
    if (!taken.has(base)) return base;
    for (let n = 2; ; n++) if (!taken.has(`${base} ${n}`)) return `${base} ${n}`;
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
