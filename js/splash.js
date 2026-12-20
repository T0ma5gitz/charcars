// Cold-launch splash: hold the wordmark ~1 s, then zoom it towards the viewer and fade.
// Plays once per launch (sessionStorage), respects reduced motion.
export function runSplash() {
  let done; const finished = new Promise((r) => { done = r; });
  const el = document.getElementById('splash');
  if (!el) { done(); return finished; }
  let seen = false;
  try { seen = sessionStorage.getItem('charcars.splash') === '1'; sessionStorage.setItem('charcars.splash', '1'); } catch (e) { /* private mode */ }
  if (seen) { el.classList.add('gone'); done(); return finished; }
  const reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fontsReady = document.fonts && document.fonts.load ? Promise.race([
    Promise.all([document.fonts.load('800 40px Unbounded'), document.fonts.load('800 11px Manrope')]),
    new Promise((r) => setTimeout(r, 600)),
  ]) : Promise.resolve();
  const start = performance.now();
  fontsReady.then(() => {
    const wait = Math.max(0, 1000 - (performance.now() - start) * 0.25);
    setTimeout(() => {
      if (reduced) {
        el.classList.add('fade');
        setTimeout(() => { el.classList.add('gone'); done(); }, 380);
      } else {
        el.classList.add('go');
        setTimeout(() => { el.classList.add('gone'); done(); }, 700);
      }
    }, wait);
  });
  return finished;
}
