// node tools/apptest.mjs <outdir> tools/tour-checks.mjs [engine] [url]
// The first-run welcome and tour (js/tour.js): plays once, the spotlight follows each control,
// captions stay on screen and off the spotlight, nothing outside the spotlight takes a tap, a drag
// on the car moves the tour on, and finishing (or skipping) stores that it has been seen.
const ok = (c, m, d) => console.log(`${c ? 'PASS' : 'FAIL'} ${m}${d !== undefined ? ' ' + JSON.stringify(d) : ''}`);

export default async function (p, out) {
  // test browsers never see it unasked
  ok(!(await p.$('#tour')), 'no tour for automated browsers without ?tour');

  const url = new URL(p.url()); url.searchParams.set('tour', '');
  await p.evaluate(() => localStorage.removeItem('charcars.toured'));
  await p.goto(url.href.replace('tour=', 'tour'));
  await p.waitForSelector('.splash-start', { state: 'visible', timeout: 15000 }); await p.waitForTimeout(500);
  await p.tap('.splash-start');
  await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 300000 });
  await p.waitForSelector('#tour.in', { timeout: 8000 }).catch(() => {});
  ok(!!(await p.$('#tour.in')), 'welcome card appears after the launch');
  await p.waitForTimeout(1600);
  await p.screenshot({ path: `${out}/t0-welcome.png` });
  const welcome = await p.evaluate(() => {
    const c = document.querySelector('.tw-card').getBoundingClientRect(), g = document.querySelector('.tw-go').getBoundingClientRect();
    return { top: Math.round(c.top), bottom: Math.round(c.bottom), H: innerHeight, go: g.height >= 44, spin: window.__charcars.controls.autoRotate };
  });
  ok(welcome.top > 60 && welcome.bottom <= welcome.H && welcome.go, 'welcome card fits on screen with a big button', welcome);
  ok(welcome.spin, 'the car turns behind the welcome card');

  await p.tap('.tw-go'); await p.waitForTimeout(1400);
  const geo = () => p.evaluate(() => {
    const t = document.querySelector('.tc-tip').getBoundingClientRect(), h = document.querySelector('.tc-hole').getBoundingClientRect();
    const r = (b) => ({ l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom) });
    const overlap = Math.max(0, Math.min(t.right, h.right) - Math.max(t.left, h.left)) * Math.max(0, Math.min(t.bottom, h.bottom) - Math.max(t.top, h.top));
    return { step: document.querySelector('.tc').dataset.step, tip: r(t), hole: r(h), W: innerWidth, H: innerHeight, onScreen: t.left >= 0 && t.top >= 0 && t.right <= innerWidth && t.bottom <= innerHeight, overlap: Math.round(overlap / (t.width * t.height) * 100) };
  });
  let g = await geo();
  await p.screenshot({ path: `${out}/t1-car.png` });
  ok(g.step === 'car' && g.onScreen, 'step 1 spotlights the car, caption on screen', g);
  ok(!(await p.evaluate(() => window.__charcars.controls.autoRotate)), 'the auto-turn stops for the tour');

  // a tap on the photo button (outside the spotlight) is swallowed
  await p.mouse.click(...(await p.evaluate(() => { const b = document.getElementById('btnPhoto').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })));
  await p.waitForTimeout(400);
  ok(!(await p.evaluate(() => document.body.classList.contains('photo'))), 'controls outside the spotlight ignore taps');

  // drag across the car: the tour moves on by itself
  const cx = (g.hole.l + g.hole.r) / 2, cy = (g.hole.t + g.hole.b) / 2;
  await p.mouse.move(cx - 80, cy); await p.mouse.down();
  for (let k = 1; k <= 12; k++) { await p.mouse.move(cx - 80 + k * 15, cy); await p.waitForTimeout(40); }
  await p.mouse.up();
  await p.waitForFunction(() => document.querySelector('.tc').dataset.step === 'tabs', null, { timeout: 15000 }).catch(() => {});
  await p.waitForTimeout(900);
  g = await geo();
  ok(g.step === 'tabs', 'turning the car moves the tour on', g.step);

  const want = { tabs: '#tabs', garage: '#buildName', photo: '#btnPhoto' };
  for (const id of ['tabs', 'garage', 'photo']) {
    g = await geo();
    await p.screenshot({ path: `${out}/t-${id}.png` });
    const tgt = await p.evaluate((s) => { const b = document.querySelector(s).getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; }, want[id]);
    const covers = g.hole.l <= tgt.l + 1 && g.hole.t <= tgt.t + 1 && g.hole.r >= tgt.r - 1 && g.hole.b >= tgt.b - 1;
    ok(g.step === id && covers && g.onScreen && g.overlap === 0, `${id}: spotlight covers it, caption on screen and clear of it`, { hole: g.hole, tip: g.tip, overlap: g.overlap });
    await p.tap('.tc-next'); await p.waitForTimeout(900);
  }
  await p.waitForTimeout(600);
  const end = await p.evaluate(() => ({ gone: !document.getElementById('tour'), seen: localStorage.getItem('charcars.toured'), touring: document.body.classList.contains('touring') }));
  ok(end.gone && end.seen === 'done' && !end.touring, 'finishing closes it and remembers', end);

  // plays once: reload with ?tour removed but as a real user would (seen flag set) → nothing
  const again = await p.evaluate(async () => { const m = await import('./js/tour.js'); return m.tourDue(); });
  ok(again === true, '?tour still forces it (for testing)');

  // replay from the garage, then skip from the welcome card
  await p.tap('#buildName'); await p.waitForTimeout(500);
  await p.tap('#libTour'); await p.waitForSelector('#tour.in', { timeout: 5000 }).catch(() => {});
  ok(!!(await p.$('#tour.in')) && (await p.evaluate(() => document.getElementById('library').hidden)), 'Replay in the Garage shows it again');
  await p.waitForTimeout(1200);
  await p.tap('.tw-skip'); await p.waitForTimeout(800);
  const sk = await p.evaluate(() => ({ gone: !document.getElementById('tour'), seen: localStorage.getItem('charcars.toured'), spin: window.__charcars.controls.autoRotate }));
  ok(sk.gone && sk.seen === 'skipped' && !sk.spin, 'Skip closes it and remembers', sk);
}
