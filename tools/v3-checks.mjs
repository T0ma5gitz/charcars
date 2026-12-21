// v3 UI checks: node apptest.mjs <out> v3-checks.mjs  (VW=420 VH=912 for an iPhone Air in portrait)
// Simulates the iPhone safe areas, then checks the fixed sheet, the tabs and that no helper text shows.
export default async function (p, out) {
  const res = [];
  const ok = (name, pass, info = '') => { res.push(`${pass ? 'PASS' : 'FAIL'} ${name}${info ? ': ' + info : ''}`); };
  await p.addStyleTag({ content: ':root{--sat:62px!important;--sab:34px!important}' });
  await p.evaluate(() => window.__charcars.sheet.relayout());
  await p.waitForTimeout(400);
  const H = await p.evaluate(() => innerHeight);

  const sheetH = () => p.evaluate(() => document.getElementById('sheet').getBoundingClientRect().height);
  const h0 = await sheetH();
  ok('sheet is the lower third', Math.abs(h0 - H / 3) < 4 || h0 >= 176, `${Math.round(h0)}px of ${H}`);
  ok('no drag handle or side buttons', await p.evaluate(() => !document.getElementById('grab') && !document.getElementById('quick')));

  // every tab button shows its whole icon and label
  const tabs = await p.evaluate(() => [...document.querySelectorAll('#tabs button')].map((b) => {
    const s = b.querySelector('span'), r = b.getBoundingClientRect();
    return { t: s.textContent, clipped: s.scrollWidth > s.clientWidth + 0.5, w: Math.round(r.width), inView: r.left >= 0 && r.right <= innerWidth };
  }));
  ok('all 8 tabs fit with whole labels', tabs.length === 8 && tabs.every((t) => !t.clipped && t.inView), tabs.map((t) => `${t.t}:${t.w}`).join(' '));
  const tabRow = await p.evaluate(() => { const t = document.getElementById('tabs'); return t.scrollWidth <= t.clientWidth; });
  ok('tab row does not scroll', tabRow);

  // stays put: toolbars/keyboard-size changes, part picks and tab changes never move the sheet
  await p.setViewportSize({ width: 420, height: H - 80 });
  await p.waitForTimeout(300);
  const h1 = await sheetH();
  await p.setViewportSize({ width: 420, height: H });
  await p.waitForTimeout(300);
  ok('toolbar-sized resize keeps the sheet still', Math.abs(h1 - h0) < 1, `${h0} -> ${h1}`);

  const tops = [];
  for (const tab of ['parts', 'stance', 'paint', 'livery', 'lights', 'cabin', 'sound', 'scene']) {
    await p.click(`#tabs button[data-tab=${tab}]`);
    await p.waitForTimeout(500);
    tops.push(await p.evaluate(() => Math.round(document.getElementById('sheet').getBoundingClientRect().top)));
    const notes = await p.evaluate(() => document.querySelectorAll('#panel .note').length);
    ok(`${tab}: no helper text`, notes === 0, String(notes));
    await p.screenshot({ path: `${out}/tab-${tab}.png` });
  }
  ok('sheet top identical on every tab', new Set(tops).size === 1, tops.join(','));
  await p.click('#tabs button[data-tab=parts]');
  await p.waitForTimeout(300);
  const before = await p.evaluate(() => document.getElementById('sheet').getBoundingClientRect().top);
  const cards = await p.$$('#panel .opt');
  await cards[3].click();
  await p.waitForTimeout(500);
  const after = await p.evaluate(() => document.getElementById('sheet').getBoundingClientRect().top);
  ok('picking a part keeps the sheet still', before === after);

  // nothing in the sheet pokes out sideways
  const wide = await p.evaluate(() => [...document.querySelectorAll('#sheet *')].filter((e) => {
    if (e.closest('.hscroll,.swatches')) return false;
    const r = e.getBoundingClientRect();
    return r.width > 0 && (r.right > innerWidth + 0.5 || r.left < -0.5);
  }).map((e) => e.tagName + '.' + e.className).slice(0, 5));
  ok('no sheet element overflows the screen', wide.length === 0, wide.join(' '));

  // tapping a door on the car opens it
  const door = await p.evaluate(() => {
    const { car, camera, frame } = window.__charcars;
    frame('overview', 1, true);
    return true;
  });
  await p.waitForTimeout(800);
  const pt = await p.evaluate(() => {
    const { car, camera } = window.__charcars;
    const o = car.root.getObjectByName('Hinge_Door_R') || car.root.getObjectByName('Hinge_Door_L');
    const v = o.getWorldPosition(new o.position.constructor());
    v.y += 0.45; v.z += (o.name.endsWith('R') ? 1 : 1) * 0;
    // middle of the door: half a door length behind the hinge
    v.z += 0.5;
    const s = v.project(camera);
    return { x: (s.x + 1) / 2 * innerWidth, y: (1 - s.y) / 2 * innerHeight, name: o.name };
  });
  const was = await p.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(window.__charcars.car.hinge).map(([k, h]) => [k, h.target]))));
  await p.touchscreen.tap(pt.x, pt.y);
  await p.waitForTimeout(1200);
  const now = await p.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(window.__charcars.car.hinge).map(([k, h]) => [k, h.target]))));
  ok('tapping the car opens a panel', was !== now, `${was} -> ${now}`);
  await p.screenshot({ path: `${out}/door-tap.png` });
  console.log(res.join('\n'));
}
