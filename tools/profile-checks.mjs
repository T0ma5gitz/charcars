// Top bar layout and the profile picture zoom (run via apptest.mjs)
export default async function (p, out) {
  const ok = (c, m) => console.log(`${c ? 'PASS' : 'FAIL'} ${m}`);
  const m = await p.evaluate(() => {
    const R = (s) => document.querySelector(s).getBoundingClientRect();
    const wm = R('#topbar .wordmark'), bn = R('#topbar .wordmark'), pf = R('#profileBtn'), mu = R('#btnMenu'), ph = R('#btnMenu');
    return { stackTop: wm.top, stackBot: bn.bottom, iconTop: mu.top, iconBot: mu.bottom, iconW: mu.width, pfCx: pf.left + pf.width / 2, vw: innerWidth,
      leftRight: Math.max(wm.right, bn.right), pfL: pf.left, pfR: pf.right, muL: mu.left, phR: ph.right,
      pfCy: pf.top + pf.height / 2, iconCy: (mu.top + mu.bottom) / 2, stackCy: (wm.top + bn.bottom) / 2 };
  });
  ok(Math.abs(m.pfCx - m.vw / 2) < 1.5, `profile picture centred: ${m.pfCx.toFixed(1)} of ${m.vw}`);
  ok(Math.abs((m.stackBot - m.stackTop) - (m.iconBot - m.iconTop)) <= 4, `icons match the stacked name: stack ${Math.round(m.stackBot - m.stackTop)}px, icons ${Math.round(m.iconBot - m.iconTop)}px`);
  ok(Math.abs(m.iconCy - m.stackCy) < 2 && Math.abs(m.pfCy - m.stackCy) < 2, 'stack, picture and icons share one centre line');
  ok(m.leftRight < m.pfL - 6 && m.pfR < m.muL - 6, 'nothing overlaps the picture');
  await p.screenshot({ path: `${out}/10-topbar.png`, clip: { x: 0, y: 0, width: m.vw, height: 90 } });
  await p.tap('#profileBtn'); await p.waitForTimeout(220);
  await p.screenshot({ path: `${out}/11-zooming.png` });
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${out}/12-zoomed.png` });
  const big = await p.evaluate(() => { const r = document.querySelector('#profileZoom img').getBoundingClientRect(); return { w: r.width, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; });
  ok(big.w > m.vw * 0.85, `opens full size: ${Math.round(big.w)}px wide`);
  await p.touchscreen.tap(big.cx + big.w * 0.2, big.cy + big.w * 0.2); await p.waitForTimeout(650);
  ok(await p.evaluate(() => !document.getElementById('profileZoom').hidden), 'a tap on the picture keeps it open');
  await p.touchscreen.tap(20, big.cy + big.w / 2 + 40); await p.waitForTimeout(250);
  await p.screenshot({ path: `${out}/13-closing.png` });
  await p.waitForTimeout(450);
  ok(await p.evaluate(() => document.getElementById('profileZoom').hidden && !document.getElementById('profileBtn').classList.contains('away')), 'a tap outside the circle shrinks it back');
}
