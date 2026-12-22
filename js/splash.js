// Cold-launch splash: one Start button. Its tap unlocks sound (iOS needs a gesture), then:
//   1. draw:  the dial's arc, ticks and hub, and each letter of the name traced then filled
//   2. rev:   the needle appears at idle, blips, falls back, then revs to the limiter, in sync
//             with a synthesised engine (the needle is drawn from the same rpm curve)
//   3. thud:  a bass hit with a ripple off the dial
//   4. swoosh: the logo zooms into the app
// Music and ambience wait until it is over. Plays on every launch or reload; reduced motion
// gets the same steps with fades. hooks (from main.js): onStart, onTap, onDraw, onRev, onThud,
// beforeZoom (a promise: the app is ready to be seen), progress, onZoom, onDone.

// timeline, in seconds from the tap (matches the CSS delays in #splash.intro)
export const LAUNCH = {
  draw: { arc: [0.12, 0.7], trace: [0.2, 1.3], letters: [...Array(8)].map((_, i) => 0.58 + i * 0.075), ticks: [0, 1, 2, 3].map((i) => 0.5 + i * 0.07 + 0.1), hub: 0.84 },
  needle: 1.42,       // the needle appears at idle
  rev: 1.55,          // the rev starts
  loadAfterThud: 0.45,   // the loading ring comes in after the ripple
};
// rpm against time into the rev: idle, a quick blip, fall back, then up to the limiter
const KEYS = [[0, 900], [0.1, 950], [0.24, 4300], [0.42, 2700], [0.7, 7700], [0.76, 7300], [0.8, 7700], [0.85, 7300], [0.9, 7700], [1.05, 6400], [1.6, 3000]];
export const REV = { dur: 1.6, thud: 0.9, cuts: [0.76, 0.85], max: 8000 };
export function rpmAt(t) {
  if (t <= 0) return KEYS[0][1];
  for (let i = 1; i < KEYS.length; i++) {
    const [t1, r1] = KEYS[i], [t0, r0] = KEYS[i - 1];
    if (t <= t1) {
      const x = (t - t0) / (t1 - t0);
      // throttle snaps up (fast ease-out); revs fall away more softly
      const e = r1 > r0 ? 1 - (1 - x) * (1 - x) * (1 - x) : x * x * (3 - 2 * x);
      return r0 + (r1 - r0) * e;
    }
  }
  return KEYS[KEYS.length - 1][1];
}
// the needle's rest angle in the artwork points up-right; the dial runs from 135° (bottom-left)
// clockwise round to 45° (bottom-right), so 0 rpm is -189.5° from rest and the top is +80.5°
const needleDeg = (rpm) => -189.5 + 270 * Math.min(1, rpm / REV.max);

export function runSplash(hooks = {}) {
  let done; const finished = new Promise((r) => { done = r; });
  const el = document.getElementById('splash');
  const btn = el && el.querySelector('.splash-start');
  const needle = el && el.querySelector('.em-needle');
  if (!el || !btn || !needle) { if (el) el.classList.add('gone'); done(); return { finished, shown: false }; }
  const reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) el.classList.add('still');
  const call = (k, ...a) => { try { return hooks[k] ? hooks[k](...a) : undefined; } catch (err) { return undefined; } };
  const setNeedle = (rpm) => needle.setAttribute('transform', `rotate(${needleDeg(rpm).toFixed(2)} 60 60)`);
  setNeedle(900);

  let started = false, thudded = false, tap0 = 0;
  const after = (s, fn) => setTimeout(fn, Math.max(0, s * 1000 - (performance.now() - tap0)));

  // centre the ripple on the dial (measured, so it is right on every screen size)
  const placeFx = () => {
    const sr = el.getBoundingClientRect(), er = el.querySelector('.emblem').getBoundingClientRect();
    el.style.setProperty('--fx-x', `${er.left + er.width / 2 - sr.left}px`);
    el.style.setProperty('--fx-y', `${er.top + er.height / 2 - sr.top}px`);
    el.style.setProperty('--fx-d', `${Math.round(er.width * 0.84)}px`);
  };
  // After the thud the logo eases up and a loading ring appears: a spinning arc (CSS, so it keeps
  // turning while the app works flat out) around the percentage, with the progress filling the ring.
  // The app preloads everything meanwhile; the zoom waits for it, and the ring shows for a moment
  // at least so it never just flickers.
  const LOAD_MIN = 900;
  const whenAppReady = () => {
    const ready = Promise.resolve(call('beforeZoom'));
    let waiting = true; ready.then(() => { waiting = false; });
    const box = el.querySelector('.splash-load'), pct = el.querySelector('.sl-pct');
    const t0 = performance.now();
    el.classList.add('loading');
    // tell the app once the ring is on screen (two frames), so its heavy work starts after that
    requestAnimationFrame(() => requestAnimationFrame(() => call('onLoading')));
    let shown = 0;
    const tick = () => {
      const p = waiting ? Math.min(0.99, call('progress') || 0) : 1;
      shown += (p - shown) * 0.35; if (!waiting && shown > 0.995) shown = 1;
      el.style.setProperty('--p', shown.toFixed(4));
      // the needle climbs with it, from where the rev left it up to the redline
      setNeedle(3000 + shown * 4700);
      pct.textContent = String(Math.round(shown * 100));
      box.setAttribute('aria-valuenow', pct.textContent);
      if (waiting || shown < 1) requestAnimationFrame(tick);
    };
    tick();
    return ready
      .then(() => new Promise((r) => setTimeout(r, Math.max(0, LOAD_MIN - (performance.now() - t0)))))
      .then(() => new Promise((r) => { const w = () => (shown >= 1 ? r() : requestAnimationFrame(w)); w(); }))
      .then(() => { el.classList.add('loaded'); return new Promise((r) => setTimeout(r, reduced ? 120 : 380)); });
  };
  const thud = () => {
    if (thudded) return; thudded = true;
    placeFx();
    call('onThud');
    if (!reduced) el.classList.add('thud');
    after(LAUNCH.rev + REV.thud + LAUNCH.loadAfterThud, () => whenAppReady().then(() => {
      call('onZoom');
      el.classList.add(reduced ? 'fade' : 'go');
      setTimeout(finish, reduced ? 420 : 700);
    }));
  };

  const rev = () => {
    // the engine sound gives the clock when it is playing, so the needle matches what is heard
    const clock = call('onRev', rpmAt, REV) || null;
    const s0 = performance.now();
    const now = () => (clock ? clock() : (performance.now() - s0) / 1000);
    const step = () => {
      const t = now();
      setNeedle(rpmAt(t));
      if (t >= REV.thud) thud();
      if (t < REV.dur && !el.classList.contains('gone')) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    // if frames stall (tab hidden), keep the sequence moving
    setTimeout(thud, (REV.thud + 0.4) * 1000);
  };

  const start = (e) => {
    if (started) return;
    started = true; tap0 = performance.now();
    call('onStart');
    if (e) e.preventDefault();
    // audio unlocks inside the tap; the draw sound is timed from the tap so it lines up
    Promise.resolve(call('onTap')).then(() => call('onDraw', LAUNCH.draw, (performance.now() - tap0) / 1000));
    el.classList.add('intro');
    btn.blur();
    after(LAUNCH.needle, () => el.classList.add('needle'));
    after(LAUNCH.rev, rev);
  };
  const finish = () => { el.classList.add('gone'); btn.removeEventListener('click', start); call('onDone'); done(); };
  // click covers touch, mouse and keyboard (Enter/Space on the focused button)
  btn.addEventListener('click', start);
  return { finished, shown: true };
}
