// Local garage library (localStorage only: no account, no server).
const KEY = 'charcars.v1.builds';
const CUR = 'charcars.v1.current';

export const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

export function stockBuild(name = "Charlie's build") {
  return {
    v: 2, id: uid(), name, created: Date.now(), updated: Date.now(),
    parts: { fbumper: 'fb00', splitter: 'fs00', grille: 'gr00', bonnet: 'bn00', arches: 'ar00', skirts: 'sk00', rbumper: 'rb00', exhaust: 'ex00', spoiler: 'sp00', alloy: 'al00' },
    paint: {
      mode: 'all',
      all: { color: '#FF842B', finish: 'metallic' },
      roof: null,
      panels: {},
    },
    wheels: { color: '#B9BCC1', finish: 'metallic', lip: 'polished', caliper: '#FF842B' },
    cabin: { tint: 0.35, main: '#232427', trim: '#18191b', accent: '#FF842B' },
    plates: { front: 'CH4 RLY', rear: 'CH4 RLY' },
    decals: [],
    // turbo flutter, pops and flames are extras: off until the player turns them on
    fx: { flames: false, turbo: false, pops: false, lights: false },
    scene: 'workshop',
  };
}

export function dadsBuild() {
  const b = stockBuild("Dad's terrible spec");
  b.parts = { fbumper: 'fb04', splitter: 'fs08', grille: 'gr05', bonnet: 'bn05', arches: 'ar06', skirts: 'sk07', rbumper: 'rb05', exhaust: 'ex07', spoiler: 'sp04', alloy: 'al06' };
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
    }
    if (!this.builds.length) {
      const a = stockBuild(), d = dadsBuild();
      this.builds = [a, d];
      this.currentId = a.id;
      this.persist();
    } else {
      this.currentId = localStorage.getItem(CUR) || this.builds[0].id;
      if (!this.get(this.currentId)) this.currentId = this.builds[0].id;
      if (migrated) this.persist();
    }
  }

  get(id) { return this.builds.find((b) => b.id === id); }
  get current() { return this.get(this.currentId); }

  persist() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.builds));
      localStorage.setItem(CUR, this.currentId);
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

  create(name) {
    const b = stockBuild(name);
    this.builds.unshift(b); this.currentId = b.id; this.persist();
    return b;
  }

  remove(id) {
    this.builds = this.builds.filter((b) => b.id !== id);
    if (!this.builds.length) this.builds.push(stockBuild());
    if (this.currentId === id) this.currentId = this.builds[0].id;
    this.persist();
  }
}
