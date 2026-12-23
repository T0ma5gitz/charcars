// First-run welcome and a short tour. A welcome card greets Charlie over the live garage (the car
// turns slowly behind it), then four quick spotlights on the real controls: spin the car, the
// tabs, Photo Mode and the garage (top right). It plays once (localStorage), can be skipped at any point,
// and can be replayed from the Garage. Automated test browsers skip it unless the URL has ?tour.
const KEY = 'charcars.toured';

const STEPS = [
  { id: 'car', title: 'Spin it', text: 'Drag to spin the car and pinch to zoom. Tap a door, the bonnet or the boot to open it.', live: true },
  { id: 'tabs', sel: '#tabs', title: 'Mod it', text: 'Parts, stance, paint, livery, lights, cabin, sound and scene. Pick a tab, then pick a part.' },
  { id: 'photo', sel: '#btnPhoto', title: 'Show it off', text: 'Photo Mode: pick a lens, add effects, then share a card with your mates.' },
  { id: 'garage', sel: '#btnGarage', title: 'Your garage', text: 'Every build you make gets a card in here. Tap + at the end to start a new one on any of the three cars.' },
];

export function tourDue() {
  const q = new URLSearchParams(location.search);
  if (q.has('tour')) return true;
  if (navigator.webdriver) return false;
  try { return !localStorage.getItem(KEY); } catch { return false; }
}

/**
 * hooks: carRect() → {left, top, right, bottom} of the car on screen; onDrag(fn) → calls fn when the
 * player turns the camera, returns an unsubscribe; spin(on) turns a slow auto-orbit on or off;
 * sfx (click, whoosh); profileSrc.
 */
export function runTour(hooks) {
  if (document.getElementById('tour')) return;
  const reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el = document.createElement('div');
  el.id = 'tour'; if (reduced) el.classList.add('still');
  el.innerHTML = `
    <div class="tw" role="dialog" aria-modal="true" aria-labelledby="twTitle">
      <div class="tw-card">
        <div class="tw-ring"><img src="${hooks.profileSrc}" alt="" width="112" height="112"></div>
        <div class="tw-kick">WELCOME TO</div>
        <h1 id="twTitle" class="tw-mark"><span>Char</span><span class="acc">Cars</span></h1>
        <p class="tw-sub">Your garage, Charlie. Three cars, hundreds of parts, all yours.</p>
        <button class="tw-go" type="button">Show me around</button>
        <button class="tw-skip" type="button">Skip</button>
      </div>
    </div>
    <div class="tc" hidden>
      <div class="tc-hole"></div>
      <div class="tc-hand" aria-hidden="true"><i></i></div>
      <div class="tc-tip" role="dialog" aria-live="polite">
        <div class="tc-head"><b></b><span class="tc-dots"></span></div>
        <p></p>
        <div class="tc-row"><button class="tc-skip" type="button">Skip</button><button class="tc-next" type="button">Next</button></div>
      </div>
    </div>`;
  document.body.appendChild(el);
  document.body.classList.add('touring');

  const $ = (s) => el.querySelector(s);
  const tw = $('.tw'), tc = $('.tc'), hole = $('.tc-hole'), tip = $('.tc-tip'), hand = $('.tc-hand');
  let i = -1, unDrag = null, ro = null, closed = false;

  const finish = (how) => {
    if (closed) return; closed = true;
    try { localStorage.setItem(KEY, how || 'done'); } catch { /* private mode */ }
    hooks.spin(false);
    if (unDrag) unDrag();
    window.removeEventListener('resize', place); clearInterval(ro);
    el.classList.add('out');
    hooks.sfx.whoosh();
    setTimeout(() => { el.remove(); document.body.classList.remove('touring'); }, reduced ? 200 : 450);
  };

  // where a step's spotlight goes
  function rectFor(s) {
    if (s.id === 'car') {
      const r = hooks.carRect(); const p = 14;
      return { left: r.left - p, top: r.top - p, width: r.right - r.left + 2 * p, height: r.bottom - r.top + 2 * p };
    }
    const b = document.querySelector(s.sel).getBoundingClientRect(), p = s.id === 'tabs' ? 6 : 8;
    return { left: b.left - p, top: b.top - p, width: b.width + 2 * p, height: b.height + 2 * p };
  }
  function place() {
    if (i < 0 || closed) return;
    const s = STEPS[i], r = rectFor(s), W = innerWidth, H = innerHeight;
    const round = s.id === 'photo' ? Math.max(r.width, r.height) / 2 : s.id === 'garage' ? r.height / 2 : 22;
    Object.assign(hole.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, borderRadius: `${round}px` });
    // on the live step the blocker gets a hole, so drags over the car reach it
    if (s.live) {
      const l = r.left, t = r.top, R = r.left + r.width, B = r.top + r.height;
      tc.style.setProperty('--cut', `polygon(evenodd, 0 0, ${W}px 0, ${W}px ${H}px, 0 ${H}px, 0 0, ${l}px ${t}px, ${l}px ${B}px, ${R}px ${B}px, ${R}px ${t}px, ${l}px ${t}px)`);
    } else tc.style.removeProperty('--cut');
    // the caption goes on whichever side of the spotlight has room
    const tw2 = Math.min(340, W - 28); tip.style.width = `${tw2}px`;
    const th = tip.offsetHeight, cx = r.left + r.width / 2;
    let x = Math.min(Math.max(14, cx - tw2 / 2), W - tw2 - 14), y;
    if (s.id === 'car') y = 0;
    else if (r.top + r.height / 2 > H / 2) y = r.top - th - 14;
    else y = r.top + r.height + 14;
    y = Math.min(Math.max(y, 14), H - th - 14);
    if (s.id === 'car') {   // below the car if it fits, otherwise over its lower edge
      y = Math.min(r.top + r.height + 12, H - th - 14);
    }
    tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    // the hand demonstrates a drag across the car
    hand.hidden = s.id !== 'car';
    if (s.id === 'car') Object.assign(hand.style, { left: `${cx}px`, top: `${r.top + r.height * 0.55}px` });
  }

  function show(n) {
    i = n;
    const s = STEPS[i];
    if (unDrag) { unDrag(); unDrag = null; }
    tc.dataset.step = s.id;
    tc.classList.toggle('live', !!s.live);
    $('.tc-head b').textContent = s.title;
    tip.querySelector('p').textContent = s.text;
    $('.tc-dots').replaceChildren(...STEPS.map((_, k) => { const d = document.createElement('i'); if (k === i) d.className = 'on'; else if (k < i) d.className = 'done'; return d; }));
    $('.tc-next').textContent = i === STEPS.length - 1 ? "Let's build" : 'Next';
    tip.classList.remove('pop'); void tip.offsetWidth; tip.classList.add('pop');
    place();
    // on the first step, turning the car is the answer: it moves on by itself
    if (s.live) {
      let moved = false;
      unDrag = hooks.onDrag(() => {
        if (moved) return; moved = true;
        tc.classList.add('got');
        setTimeout(() => { tc.classList.remove('got'); if (!closed && i === n) show(n + 1); }, 900);
      });
    }
  }

  $('.tw-go').addEventListener('click', () => {
    hooks.sfx.click(); hooks.spin(false);
    tw.classList.add('gone');
    setTimeout(() => { tw.hidden = true; tc.hidden = false; show(0); }, reduced ? 0 : 320);
  });
  $('.tw-skip').addEventListener('click', () => finish('skipped'));
  $('.tc-skip').addEventListener('click', () => finish('skipped'));
  $('.tc-next').addEventListener('click', () => { hooks.sfx.click(); if (i >= STEPS.length - 1) finish('done'); else show(i + 1); });
  // the spotlight follows the layout (rotation, the browser bar, the camera settling)
  window.addEventListener('resize', place);
  ro = setInterval(place, 250);

  hooks.spin(true);
  hooks.sfx.whoosh();
  requestAnimationFrame(() => el.classList.add('in'));
}

export function resetTour() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }
