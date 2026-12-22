// Launch sequence checks (run via apptest.mjs, which has already tapped the splash)
export default async function (p, out) {
  const r = await p.evaluate(() => {
    const c = window.__charcars; const sp = document.getElementById('splash');
    return { splashGone: getComputedStyle(sp).display === 'none', ctx: c.audio.ctx && c.audio.ctx.state,
      fxOut: !!c.sfx.fxOut, bgReleased: !c.sfx.holdBg };
  });
  console.log('launch', JSON.stringify(r));
  const sp = await p.evaluate(() => ({ tagline: !!document.querySelector('#splash .tagline'), buttons: document.querySelectorAll('#splash button').length }));
  console.log('splash has no tagline and one button:', !sp.tagline && sp.buttons === 1);
  // a reload is a fresh launch: the splash shows again and waits for its tap
  await p.reload();
  await p.waitForSelector('.splash-start', { state: 'visible', timeout: 15000 });
  const waiting = await p.evaluate(() => document.documentElement.dataset.ready !== '1');
  await p.tap('.splash-start');
  await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 300000 });
  console.log('reload shows splash again, app waits for tap:', waiting);
  const ok = (c, m, d) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (d !== undefined ? ' ' + JSON.stringify(d) : '')); if (!c) process.exitCode = 1; };
  ok(!(await p.evaluate(() => document.querySelector('#splash .splash-load, #splash [role=progressbar]'))), 'the logo sequence carries no loading indicator');
  // watch what shows after the tap: the loading page (if it does), and the frames while the logo plays
  const watch = () => p.evaluate(() => {
    const w = window.__lw = { lp: false, lpOn: 0, gaps: [], t0: 0 }; let last = 0;
    document.querySelector('.splash-start').addEventListener('click', () => { w.t0 = performance.now(); last = w.t0; });
    const f = (t) => {
      if (w.t0 && t - w.t0 < 3300) w.gaps.push(Math.round(t - last));
      last = t;
      const lp = document.getElementById('loadPage');
      if (!lp.hidden && !w.lp) { w.lp = true; w.lpOn = Math.round(t - w.t0); }
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  // a quick tap: the logo plays, zooms onto the loading page, which then fades into the garage
  await p.reload();
  await p.waitForSelector('.splash-start', { state: 'visible', timeout: 15000 });
  await watch(); await p.tap('.splash-start');
  await p.waitForFunction(() => window.__lw.lp, null, { timeout: 20000 }).catch(() => {});
  const q = await p.evaluate(() => ({ ...window.__lw, splashGone: getComputedStyle(document.getElementById('splash')).display === 'none', ready: document.documentElement.dataset.ready === '1' }));
  ok(q.lp && q.lpOn > 2800 && !q.ready, 'a quick tap: the logo zooms onto the loading page', { at: q.lpOn });
  await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 300000 });
  await p.waitForTimeout(800);
  ok(await p.evaluate(() => document.getElementById('loadPage').hidden && !document.body.classList.contains('booting')), 'then fades into the garage');
  // a late tap (everything already loaded): no loading page, straight into the garage
  await p.reload();
  await p.waitForSelector('.splash-start', { state: 'visible', timeout: 15000 });
  await p.waitForFunction(() => document.documentElement.dataset.preloaded === '1', null, { timeout: 300000 });
  await watch(); await p.tap('.splash-start');
  const t0 = Date.now();
  await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 30000 });
  const l = await p.evaluate(() => window.__lw);
  ok(!l.lp, 'a late tap: no loading page, the logo zooms straight into the garage', { readyMs: Date.now() - t0 });
  ok(Math.max(...l.gaps) < 120, 'nothing loads while the logo plays (no long frames)', { worst: Math.max(...l.gaps) });
}
