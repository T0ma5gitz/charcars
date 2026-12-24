// Keeps the picture smooth when the phone is struggling (usually because it's hot and has slowed
// itself down): while things move, the 3D view is drawn at a lower resolution, one step at a time;
// the moment they stop, one sharp frame is drawn. No DOM or three.js in here, so node can test it.
export const STEPS = [1, 0.82, 0.68];
const WIN = 40;                 // frames judged at a time
const SLOW = 21.5, FAST = 18;   // ms a frame: under ~46 fps is slow; at about 60 there may be room to go back up

export class Pace {
  constructor() { this.level = 0; this.reset(); this.good = 0; this.wait = 12; this.trial = null; this.off = 0; }
  reset() { this.n = 0; this.sum = 0; }
  get scale() { return STEPS[this.level]; }
  // one more frame of continuous movement took `ms`. Returns true when the level has changed.
  frame(ms) {
    if (this.off > 0) { this.off -= ms / 1000; return false; }
    if (ms > 120) return false;                 // a hitch (loading, a tap's work), not the going rate
    this.n++; this.sum += ms;
    if (this.n < WIN) return false;
    const avg = this.sum / this.n; this.reset();
    const was = this.level;
    if (this.trial !== null) {
      // did the last step down help? If not, pixels aren't the limit (Low Power Mode holds every page
      // to 30 fps, say): go back to full sharpness and leave it a minute
      const helped = avg < this.trial * 0.92; this.trial = null;
      if (!helped) { this.level = 0; this.off = 60; this.good = 0; return was !== 0; }
    }
    if (avg > SLOW) {
      if (this.good < 0) this.wait = Math.min(120, this.wait * 2);   // it had only just gone back up: wait longer next time
      this.good = 0;
      if (this.level < STEPS.length - 1) { this.level++; this.trial = avg; }
    } else if (avg < FAST && this.level > 0) {
      this.good = Math.max(0, this.good) + avg * WIN / 1000;
      if (this.good >= this.wait) { this.level--; this.good = -1; }
    } else if (this.level === 0) this.good = 0;
    return this.level !== was;
  }
}
