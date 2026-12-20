// Fixed bottom sheet: always the lower third of the screen in portrait, docked on the right in
// landscape (CSS). The height only changes when the screen itself changes (rotation, split view),
// never when Safari's toolbars slide in and out or the keyboard opens, so nothing jumps.

const MIN_PANEL = 176;   // px: always room for the part chips plus one full row of option cards

export function initSheet({ onLayout }) {
  const sheet = document.getElementById('sheet');
  const panel = document.getElementById('panel');
  const docked = () => window.matchMedia('(orientation:landscape) and (max-height:520px)').matches;
  let basis = null;   // { w, h } the current height was worked out for

  function apply(force) {
    if (docked()) {
      basis = null;
      panel.style.height = '';
      onLayout();
      return;
    }
    const w = window.innerWidth, h = window.innerHeight;
    // small height changes at the same width are toolbars or the keyboard: keep the sheet still
    if (!force && basis && basis.w === w && Math.abs(basis.h - h) < 160) { onLayout(); return; }
    basis = { w, h };
    panel.style.height = '';
    const chrome = sheet.offsetHeight - panel.offsetHeight;   // tabs + bottom safe area
    panel.style.height = Math.max(MIN_PANEL, Math.round(h / 3) - chrome) + 'px';
    onLayout();
  }

  window.addEventListener('resize', () => apply(false));
  window.addEventListener('orientationchange', () => setTimeout(() => apply(true), 250));
  apply(true);

  return {
    get size() { return docked() ? 'docked' : 'fixed'; },
    relayout: () => apply(true),
    // portrait height the camera frames the car above
    cameraHeight() { return sheet.offsetHeight; },
  };
}
