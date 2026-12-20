// Draggable bottom sheet with three snap sizes: peek (one row), mid (lower third), full.
// Portrait only: in landscape the sheet is docked on the right and the handle is hidden.

const KEY = 'charcars.sheet';
const ORDER = ['peek', 'mid', 'full'];
const PEEK_PANEL = 62;   // px of panel shown in peek: one row of items

export function initSheet({ onLayout, onSnap }) {
  const sheet = document.getElementById('sheet');
  const panel = document.getElementById('panel');
  const grab = document.getElementById('grab');
  const tabs = document.getElementById('tabs');
  const probe = document.getElementById('satProbe');
  const docked = () => window.matchMedia('(orientation:landscape) and (max-height:520px)').matches;

  let size = ORDER.includes(localStorage.getItem(KEY)) ? localStorage.getItem(KEY) : 'mid';
  let drag = null;
  let anim = 0;

  // sheet height outside the panel (handle, tabs, bottom padding)
  const chrome = () => sheet.offsetHeight - panel.offsetHeight;
  function heightFor(s) {
    const H = window.innerHeight;
    const c = chrome() - (sheet.dataset.size === 'full' ? probe.offsetHeight : 0);
    if (s === 'peek') return PEEK_PANEL;
    if (s === 'full') return Math.max(PEEK_PANEL, H - c - probe.offsetHeight);
    // the whole sheet fills the lower third, but never so little that a row of option cards is cut off
    return Math.max(176, Math.round(H / 3) - c);
  }
  const midSheetHeight = () => heightFor('mid') + chrome() - (sheet.dataset.size === 'full' ? probe.offsetHeight : 0);

  function follow(ms) {
    // keep the camera offset in step with the panel while it animates
    cancelAnimationFrame(anim);
    const end = performance.now() + ms;
    const tick = () => { onLayout(); if (performance.now() < end) anim = requestAnimationFrame(tick); };
    tick();
  }

  function apply(s, animate) {
    if (docked()) {
      sheet.dataset.size = 'mid';
      panel.style.removeProperty('--panel-h');
      panel.style.height = '';
      onLayout();
      return;
    }
    const prev = sheet.dataset.size;
    sheet.dataset.size = s;
    // the full size adds the top safe area as padding, so measure after the size class is set
    const target = heightFor(s);
    if (animate) {
      sheet.classList.add('snapping');
      void panel.offsetHeight;
    }
    panel.style.height = target + 'px';
    if (animate) {
      follow(380);
      clearTimeout(apply.t);
      apply.t = setTimeout(() => sheet.classList.remove('snapping'), 360);
    } else onLayout();
    if (prev !== s) onSnap?.(s, prev);
    grab.setAttribute('aria-label', s === 'full' ? 'Shrink the controls panel' : 'Enlarge the controls panel');
  }

  function setSize(s, animate = true) {
    size = s;
    try { localStorage.setItem(KEY, s); } catch { /* private mode */ }
    apply(s, animate);
  }

  // ---- dragging (handle anywhere; tab bar once the gesture is clearly vertical)
  function start(e, fromTabs) {
    if (docked() || e.button > 0) return;
    drag = { id: e.pointerId, y0: e.clientY, x0: e.clientX, h0: panel.offsetHeight, live: !fromTabs, el: e.currentTarget, samples: [[e.timeStamp, e.clientY]], moved: false };
    if (!fromTabs) { e.currentTarget.setPointerCapture(e.pointerId); begin(); }
  }
  function begin() {
    drag.live = true;
    sheet.classList.remove('snapping');
    sheet.classList.add('dragging');
    if (sheet.dataset.size === 'peek') sheet.dataset.size = 'mid';   // show the full panel while it is being pulled up
  }
  function move(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const dy = e.clientY - drag.y0, dx = e.clientX - drag.x0;
    if (!drag.live) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx) * 1.3) { drag.el.setPointerCapture(e.pointerId); begin(); drag.y0 = e.clientY; drag.h0 = panel.offsetHeight; }
      else return;
    }
    if (Math.abs(dy) > 4) drag.moved = true;
    const max = heightFor('full');
    const hgt = Math.min(max, Math.max(PEEK_PANEL * 0.6, drag.h0 - (e.clientY - drag.y0)));
    panel.style.height = hgt + 'px';
    drag.samples.push([e.timeStamp, e.clientY]);
    if (drag.samples.length > 6) drag.samples.shift();
    onLayout();
    e.preventDefault();
  }
  function end(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    sheet.classList.remove('dragging');
    if (!d.live) return;
    if (!d.moved) { // a tap on the handle steps through the sizes
      if (d.el === grab) setSize(size === 'peek' ? 'mid' : size === 'mid' ? 'full' : 'mid');
      else apply(size, false);
      return;
    }
    // swallow the click that follows a drag on the tab bar
    if (d.el === tabs) tabs.addEventListener('click', (ev) => { ev.stopPropagation(); ev.preventDefault(); }, { capture: true, once: true });
    const [t0, y0] = d.samples[0], [t1, y1] = d.samples[d.samples.length - 1];
    let v = (y1 - y0) / Math.max(1, t1 - t0);   // px/ms, positive = downwards
    const hgt = panel.offsetHeight;
    const hs = { peek: heightFor('peek'), mid: heightFor('mid'), full: heightFor('full') };
    const pulled = panel.offsetHeight - d.h0;   // positive = pulled up
    let pick;
    if (Math.abs(v) > 0.45 || Math.abs(pulled) > 48) {
      // a flick or a clear pull: go to the next size in that direction from where the finger let go
      if (Math.abs(v) <= 0.45) v = -Math.sign(pulled);
      if (v > 0) pick = hgt > hs.mid + 8 ? 'mid' : 'peek';
      else pick = hgt < hs.mid - 8 ? 'mid' : 'full';
    } else {
      pick = ORDER.reduce((a, b) => (Math.abs(hs[b] - hgt) < Math.abs(hs[a] - hgt) ? b : a));
    }
    setSize(pick);
  }
  for (const [el, fromTabs] of [[grab, false], [tabs, true]]) {
    el.addEventListener('pointerdown', (e) => start(e, fromTabs));
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  window.addEventListener('resize', () => apply(size, false));
  apply(size, false);

  return {
    get size() { return docked() ? 'docked' : size; },
    setSize,
    // portrait height the camera should frame above: never more than the lower third,
    // so pulling the sheet to full screen leaves the car where it was underneath
    cameraHeight() { return Math.min(sheet.offsetHeight, midSheetHeight()); },
  };
}
