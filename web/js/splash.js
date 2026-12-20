// Cold-launch splash. The gauge emblem builds itself (arc draws, ticks pop, needle sweeps,
// wordmark rises), then waits for a tap. The tap is what lets iOS play sound: it lands the
// bass hit with a punch of the logo, then the logo zooms into the app with a whoosh.
// Plays once per session (sessionStorage); reduced motion gets the same gate with simple fades.
// hooks: { onTap() -> Promise, onZoom() } supplied by main.js for the sounds.
export function runSplash(hooks = {}) {
  let done; const finished = new Promise((r) => { done = r; });
  const el = document.getElementById('splash');
  if (!el) { done(); return { finished, shown: false }; }
  let seen = false;
  try { seen = sessionStorage.getItem('charcars.splash') === '1'; sessionStorage.setItem('charcars.splash', '1'); } catch (e) { /* private mode */ }
  if (seen) { el.classList.add('gone'); done(); return { finished, shown: false }; }
  const reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fontsReady = document.fonts && document.fonts.load ? Promise.race([
    Promise.all([document.fonts.load('800 40px Unbounded'), document.fonts.load('800 11px Manrope')]),
    new Promise((r) => setTimeout(r, 600)),
  ]) : Promise.resolve();

  let started = false; let tapped = false;
  fontsReady.then(() => {
    started = true;
    if (reduced) { el.classList.add('still', 'ready'); return; }
    el.classList.add('intro');
    setTimeout(() => { if (!tapped) el.classList.add('ready'); }, 1750);
  });

  const go = (e) => {
    if (tapped) return;
    if (e && e.type === 'keydown' && !['Enter', ' ', 'Spacebar'].includes(e.key)) return;
    tapped = true;
    if (e) e.preventDefault();
    // a tap during the intro jumps straight to the finished logo
    if (!started || !el.classList.contains('ready')) el.classList.add('still');
    el.classList.remove('ready');
    try { hooks.onTap && hooks.onTap(); } catch (err) { /* sound is optional */ }
    if (reduced) {
      setTimeout(() => {
        try { hooks.onZoom && hooks.onZoom(); } catch (err) { /* optional */ }
        el.classList.add('fade');
        setTimeout(finish, 380);
      }, 380);
      return;
    }
    el.classList.add('punch');
    setTimeout(() => {
      try { hooks.onZoom && hooks.onZoom(); } catch (err) { /* optional */ }
      el.classList.add('go');
      setTimeout(finish, 700);
    }, 520);
  };
  const finish = () => {
    el.classList.add('gone');
    for (const ev of ['pointerup', 'keydown']) el.removeEventListener(ev, go);
    done();
  };
  el.addEventListener('pointerup', go);
  el.addEventListener('keydown', go);
  el.focus({ preventScroll: true });
  return { finished, shown: true };
}
