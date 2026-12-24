// Menus must not jump: tapping an option in any horizontal row (main sheet and every Photo Mode
// tool) must leave that option, and the panel around it, where it was. Run via apptest.mjs.
export default async function (p, out) {
  const ok = (c, m) => console.log(`${c ? 'PASS' : 'FAIL'} ${m}`);
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  // scroll a row so its option i sits near the right edge, tap it, and see where it ends up
  const probe = (panelSel, rowSel) => p.evaluate(async ({ panelSel, rowSel }) => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const P = document.querySelector(panelSel), bad = [];
    const rows = () => [...P.querySelectorAll(rowSel)].filter((r) => !r.closest('.ghost') && r.scrollWidth > r.clientWidth + 4);
    const n = rows().length;
    for (let ri = 0; ri < n; ri++) {
      let row = rows()[ri]; if (!row) break;
      const items = [...row.children];
      for (const k of [items.length - 1, Math.floor(items.length / 2)]) {
        row = rows()[ri]; if (!row) break;
        const el = row.children[k]; if (!el) continue;
        row.scrollLeft = Math.max(0, el.offsetLeft - row.clientWidth + el.offsetWidth + 10);
        await wait(80);
        const b0 = el.getBoundingClientRect(), pt0 = P.getBoundingClientRect().top, label = el.textContent.trim().slice(0, 24);
        el.click(); await wait(500);
        const row2 = rows()[ri], el2 = row2 && row2.children[k];
        if (!el2) { bad.push(`${label}: row gone`); continue; }
        const b1 = el2.getBoundingClientRect(), pt1 = P.getBoundingClientRect().top;
        if (Math.abs(b1.left - b0.left) > 3 || Math.abs(b1.top - b0.top) > 3) bad.push(`${label}: moved ${Math.round(b1.left - b0.left)},${Math.round(b1.top - b0.top)} (panel ${Math.round(pt1 - pt0)})`);
      }
    }
    return { rows: n, bad };
  }, { panelSel, rowSel });

  // main sheet: every tab
  const tabs = await p.evaluate(() => [...document.querySelectorAll('#tabs button')].map((b) => b.dataset.tab));
  for (const t of tabs) {
    if (t === 'scene') continue;   // scene cards fit without scrolling; tested below in Photo Mode
    await p.tap(`#tabs button[data-tab="${t}"]`); await p.waitForTimeout(600);
    const r = await probe('#panel', '.hscroll,.swatches,.grid2');
    if (t === 'livery') r.bad = r.bad.filter((x) => !/row gone/.test(x));      // a picked sticker opens its own panel on purpose
    ok(!r.bad.length, `sheet ${t}: ${r.rows} scrolling rows, nothing jumps ${r.bad.join('; ')}`);
  }
  await p.evaluate(() => window.__charcars.audio.stop && window.__charcars.audio.stop());

  // Photo Mode: every tool, both scenes for Light, with and without particles for FX
  await p.evaluate(() => document.querySelector('#btnPhoto').click()); await p.waitForTimeout(900);
  const tool = async (t) => { await p.tap(`#phTools button[data-tool="${t}"]`); await p.waitForTimeout(350); };
  const geom = () => p.evaluate(async () => { await Promise.all(document.getAnimations().filter((a) => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#photoUI')).map((a) => a.finished.catch(() => {}))); const r = (s) => document.querySelector(s).getBoundingClientRect(); let low = 0; for (const e of document.querySelectorAll('#phPanel .ph-layer:not(.ghost) *, #phPanel > :not(.ph-stack) *')) { const b = e.getBoundingClientRect(); if (b.height && e.closest('#phPanel').scrollHeight <= e.closest('#phPanel').clientHeight + 1) low = Math.max(low, b.bottom); } return { pTop: Math.round(r('#phPanel').top), pBot: Math.round(r('#phPanel').bottom), tabs: Math.round(r('#phTools').top), low: Math.round(low) }; });
  for (const t of ['lens', 'focus', 'motion', 'filter', 'fx', 'light']) {
    await tool(t);
    const g0 = await geom();
    ok(g0.pBot <= g0.tabs && g0.low <= g0.tabs, `${t}: the panel stays above the tool tabs ${JSON.stringify(g0)}`);
    const r = await probe('#phPanel', '.ph-chips');
    const g1 = await geom();
    ok(!r.bad.length, `photo ${t}: ${r.rows} scrolling rows, nothing jumps ${r.bad.join('; ')}`);
    ok(g1.pBot <= g1.tabs && g1.low <= g1.tabs, `${t}: still above the tabs after every option ${JSON.stringify(g1)}`);
    await p.screenshot({ path: `${out}/j-${t}.png` });
    await tool(t);
  }
  // the panel keeps its size when options come and go
  await tool('fx');
  const size = () => p.evaluate(() => Math.round(document.getElementById('phPanel').getBoundingClientRect().top));
  const chip = async (re) => p.evaluate((src) => { const c = [...document.querySelectorAll('#phPanel .ph-layer:not(.ghost) .ph-chip')].find((x) => new RegExp(src).test(x.textContent)); c && c.click(); return !!c; }, re);
  await chip('^None$'); await p.waitForTimeout(400); const a0 = await size();
  await chip('Dust'); await p.waitForTimeout(400); const a1 = await size();
  ok(a0 === a1, `FX panel keeps its size when particles come in: ${a0} -> ${a1}`);
  await p.screenshot({ path: `${out}/j-fx-dust.png` });
  await chip('^None$'); await tool('fx'); await tool('light');
  await chip('Workshop'); await p.waitForTimeout(2500); const b0 = await size();
  await chip('Fuji'); await p.waitForTimeout(3500); const b1 = await size();
  ok(b0 === b1, `Light panel keeps its size across scenes: ${b0} -> ${b1}`);
  await p.screenshot({ path: `${out}/j-light-fuji.png` });
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
}
