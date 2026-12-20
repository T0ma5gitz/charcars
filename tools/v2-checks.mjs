// v2 checks: sheet sizes, drag/flick, scroll stability, sound tab, sounds running
export default async function (p, out) {
  const H = await p.evaluate(() => innerHeight);
  const top = () => p.evaluate(() => Math.round(document.getElementById('sheet').getBoundingClientRect().top));
  const info = async (lbl) => {
    const r = await p.evaluate(() => ({ size: document.getElementById('sheet').dataset.size, top: Math.round(document.getElementById('sheet').getBoundingClientRect().top), panel: document.getElementById('panel').offsetHeight }));
    console.log(lbl, JSON.stringify(r), 'fraction of screen:', ((H - r.top) / H).toFixed(3));
    return r;
  };
  await info('initial');
  // quick buttons not covered
  const q = await p.evaluate(() => { const r = document.getElementById('quick').getBoundingClientRect(); return Math.round(r.bottom); });
  console.log('quick bottom', q, 'sheet top', await top(), q < await top() ? 'OK clear' : 'OVERLAP');
  await p.screenshot({ path: `${out}/01-mid.png` });

  // drag handle down (slow) -> peek
  const g = await p.evaluate(() => { const r = document.getElementById('grab').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  const drag = async (dy, steps, ms) => {
    const c = await p.context().newCDPSession(p);
    const pt = (y) => [{ x: g.x, y }];
    const y0 = await p.evaluate(() => { const r = document.getElementById('grab').getBoundingClientRect(); return r.y + r.height / 2; });
    await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: g.x, y: y0 }] });
    for (let i = 1; i <= steps; i++) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: g.x, y: y0 + dy * i / steps }] }); await p.waitForTimeout(ms); }
    await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await p.waitForTimeout(600);
  };
  await drag(160, 12, 40);
  await info('after slow drag down');
  await p.screenshot({ path: `${out}/02-peek.png` });
  await drag(-60, 4, 8); // flick up
  await info('after flick up from peek');
  await drag(-60, 4, 8); // flick up again
  await info('after flick up from mid');
  await p.screenshot({ path: `${out}/03-full.png` });
  await drag(500, 20, 30); // slow drag down to near mid?
  await info('after slow drag down 500 from full');
  // tap handle cycles
  await p.tap('#grab'); await p.waitForTimeout(500); await info('tap handle');
  await p.tap('#grab'); await p.waitForTimeout(500); await info('tap handle 2');
  // ensure mid
  await p.evaluate(() => window.__charcars.sheet?.setSize('mid', false));
  await p.waitForTimeout(300);
  await info('reset mid');

  // scroll stability: scroll the slot chips and options, tap an option, check scrollLeft unchanged
  const rows = () => p.evaluate(() => [...document.querySelectorAll('#panel .hscroll')].map((r) => Math.round(r.scrollLeft)));
  await p.evaluate(() => { const rs = document.querySelectorAll('#panel .hscroll'); rs[0].scrollLeft = 180; rs[1].scrollLeft = 300; document.getElementById('panel').scrollTop = 40; });
  await p.waitForTimeout(200);
  const before = await rows(); const st0 = await p.evaluate(() => document.getElementById('panel').scrollTop);
  // tap the visible option card that's in view
  const cardIdx = await p.evaluate(() => { const r = document.querySelectorAll('#panel .hscroll')[1]; const cs = [...r.children]; const rr = r.getBoundingClientRect(); return cs.findIndex((c) => { const b = c.getBoundingClientRect(); return b.left > rr.left + 10 && b.right < rr.right - 10; }); });
  const camBefore = await p.evaluate(() => window.__charcars.camera.position.toArray().map((v) => +v.toFixed(3)));
  await p.locator('#panel .hscroll').nth(1).locator('.opt').nth(cardIdx).tap();
  await p.waitForTimeout(1200);
  const after = await rows(); const st1 = await p.evaluate(() => document.getElementById('panel').scrollTop);
  const camAfter = await p.evaluate(() => window.__charcars.camera.position.toArray().map((v) => +v.toFixed(3)));
  console.log('rows before', before, 'after', after, 'scrollTop', st0, st1, 'camera moved on option tap:', JSON.stringify(camBefore) !== JSON.stringify(camAfter));
  // switch to paint and back: parts scroll restored
  await p.tap('#tabs [data-tab=paint]'); await p.waitForTimeout(300);
  await p.tap('#tabs [data-tab=parts]'); await p.waitForTimeout(300);
  console.log('after tab round-trip', await rows());
  // paint: tap swatch, scroll preserved
  await p.tap('#tabs [data-tab=paint]'); await p.waitForTimeout(300);
  await p.evaluate(() => { document.getElementById('panel').scrollTop = 60; });
  const s0 = await p.evaluate(() => document.getElementById('panel').scrollTop);
  await p.evaluate(() => document.querySelectorAll('#panel .swatches .sw')[3].click());
  await p.waitForTimeout(300);
  console.log('paint scrollTop', s0, '->', await p.evaluate(() => document.getElementById('panel').scrollTop));

  // audio
  const a = await p.evaluate(() => { const C = window.__charcars; return { ctx: C.audio.ctx && C.audio.ctx.state, music: !!C.sfx.music, timer: C.sfx.music && !!C.sfx.music.timer, amb: C.sfx.amb && C.sfx.amb.scene, fx: C.build.fx }; });
  console.log('audio', JSON.stringify(a));
  // peek screenshots for each tab
  await p.evaluate(() => window.__charcars.sheet.setSize('peek', false)); await p.waitForTimeout(300);
  for (const t of ['parts', 'paint', 'decals', 'cabin', 'plates', 'sound', 'scene']) {
    await p.tap(`#tabs [data-tab=${t}]`); await p.waitForTimeout(250);
    const ov = await p.evaluate(() => { const P = document.getElementById('panel'); return [P.scrollHeight, P.clientHeight]; });
    console.log('peek', t, 'content/visible', ov);
    await p.screenshot({ path: `${out}/peek-${t}.png`, clip: { x: 0, y: H - 200, width: 390, height: 200 } });
  }
  await p.evaluate(() => window.__charcars.sheet.setSize('mid', false)); await p.waitForTimeout(300);
  await p.tap('#tabs [data-tab=sound]'); await p.waitForTimeout(300);
  await p.screenshot({ path: `${out}/04-sound-mid.png` });
  await p.evaluate(() => window.__charcars.sheet.setSize('full', false)); await p.waitForTimeout(300);
  await p.screenshot({ path: `${out}/05-sound-full.png` });
  // exhaust preview: tap ex09
  await p.locator('#panel .opt').nth(9).tap();
  await p.waitForTimeout(1800);
  console.log('preview', JSON.stringify(await p.evaluate(() => ({ running: window.__charcars.audio.running, rpm: Math.round(window.__charcars.audio.rpm), code: window.__charcars.audio.code, part: window.__charcars.build.parts.exhaust }))));
  await p.waitForTimeout(2600);
  console.log('after preview', await p.evaluate(() => window.__charcars.audio.running));
}
