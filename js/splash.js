// Cold-launch splash: one Start button. Its tap unlocks sound (iOS needs a gesture), then the gauge
// logo builds itself (arc draws, ticks pop, needle sweeps, name rises), lands a bass hit with a
// punch as it is revealed, and zooms into the app with a whoosh.
// Plays on every launch or reload; reduced motion gets the same steps with simple fades.
// hooks (from main.js): onTap() unlocks audio, onReveal() the bass hit, onZoom() the whoosh.
export function runSplash(hooks = {}) {
  let done; const finished = new Promise((r) => { done = r; });
  const el = document.getElementById('splash');
  const btn = el && el.querySelector('.splash-start');
  if (!el || !btn) { if (el) el.classList.add('gone'); done(); return { finished, shown: false }; }
  const reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) el.classList.add('still');
  const call = (k) => { try { if (hooks[k]) hooks[k](); } catch (err) { /* sound is optional */ } };

  let started = false;
  const start = (e) => {
    if (started) return;
    started = true;
    if (e) e.preventDefault();
    call('onTap');
    el.classList.add('intro');
    btn.blur();
    if (reduced) {
      setTimeout(() => { el.classList.add('shown'); call('onReveal'); }, 200);
      setTimeout(() => { call('onZoom'); el.classList.add('fade'); setTimeout(finish, 380); }, 1300);
      return;
    }
    setTimeout(() => { el.classList.add('punch'); call('onReveal'); }, 1000);
    setTimeout(() => { call('onZoom'); el.classList.add('go'); setTimeout(finish, 700); }, 1750);
  };
  const finish = () => { el.classList.add('gone'); btn.removeEventListener('click', start); done(); };
  // click covers touch, mouse and keyboard (Enter/Space on the focused button)
  btn.addEventListener('click', start);
  return { finished, shown: true };
}
