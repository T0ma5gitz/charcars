// node tools/apptest.mjs <outdir> tools/busy-checks.mjs [engine] [url]
// The loading wheel (busy() in main.js): it is up, painted and turning while heavy work runs
// (switching scene, swapping car, Photo Mode, a body kit), gone afterwards, and never shown for
// light taps. It must be a CSS animation (so it turns on the compositor while scripts block).
const ok = (c, m, d) => console.log(`${c ? 'PASS' : 'FAIL'} ${m}${d !== undefined ? ' ' + JSON.stringify(d) : ''}`);

export default async function (p, out) {
  // record every time the wheel goes on, and whether it was on screen and animating at that moment
  await p.evaluate(() => {
    window.__busy = [];
    const el = document.getElementById('busy');
    new MutationObserver(() => {
      if (el.classList.contains('on')) {
        const i = el.querySelector('i'), a = i.getAnimations();
        const r = el.getBoundingClientRect();
        window.__busy.push({ t: performance.now(), shown: !el.hidden, spin: a.length > 0 && a[0].playState === 'running', w: Math.round(r.width), cx: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2) });
      }
    }).observe(el, { attributes: true, attributeFilter: ['class'] });
  });
  const off = () => p.waitForFunction(() => !document.getElementById('busy').classList.contains('on'), null, { timeout: 120000 });
  const count = () => p.evaluate(() => window.__busy.length);
  const last = () => p.evaluate(() => window.__busy[window.__busy.length - 1]);

  // light taps: no wheel
  let n0 = await count();
  await p.click('#tabs [data-tab="paint"]'); await p.waitForTimeout(400);
  await p.click('#tabs [data-tab="parts"]'); await p.waitForTimeout(400);
  await p.click('#panel .opt:nth-child(3)'); await p.waitForTimeout(800);
  ok(await count() === n0, 'tabs and a part swap do not bring the wheel up');

  // scene switch
  await p.click('#tabs [data-tab="scene"]'); await p.waitForTimeout(500);
  n0 = await count();
  await p.click('.scene-card:nth-child(2)');
  await p.waitForTimeout(250); await p.screenshot({ path: `${out}/busy-scene.png` });
  await off();
  let b = await last(), sc = await p.evaluate(() => window.__charcars.backdrops.id);
  const vp = p.viewportSize();
  ok(await count() === n0 + 1 && b.shown && b.spin && b.w > 40, 'scene switch: the wheel is up and turning', b);
  ok(sc === 'fuji', 'scene switch still lands on the new scene', sc);
  ok(Math.abs(b.cx - vp.width / 2) < 4 && b.cy > 80 && b.cy < vp.height * 0.6, 'the wheel sits in the middle of the view, above the sheet', b);
  await p.waitForTimeout(600);
  ok(await p.evaluate(() => document.getElementById('busy').hidden), 'the wheel is taken away afterwards');
  n0 = await count(); await p.click('.scene-card:nth-child(2)'); await p.waitForTimeout(500);
  ok(await count() === n0, 'tapping the scene already showing does nothing');
  await p.click('.scene-card:nth-child(1)'); await off();

  // Photo Mode, and a scene change inside it
  n0 = await count();
  await p.click('#btnPhoto'); await off(); await p.waitForTimeout(500);
  ok(await count() === n0 + 1 && await p.evaluate(() => document.body.classList.contains('photo')), 'Photo Mode: the wheel covers its first frames, then it opens');
  b = await last();
  ok(Math.abs(b.cy - vp.height / 2) < 4, 'in Photo Mode the wheel is centred on the screen', b);
  await p.click('#phTools [data-tool="light"]'); await p.waitForTimeout(500);
  n0 = await count();
  await p.click('#phPanel .ph-layer:not(.ghost) .ph-chips button[data-id="fuji"]'); await off();
  ok(await count() === n0 + 1 && await p.evaluate(() => window.__charcars.backdrops.id) === 'fuji', 'Photo Mode scene change brings the wheel up');
  await p.click('#phPanel .ph-layer:not(.ghost) .ph-chips button[data-id="workshop"]'); await off();
  await p.click('#photoExit'); await p.waitForTimeout(600);

  // body kit
  await p.click('#tabs [data-tab="parts"]'); await p.waitForTimeout(400);
  await p.evaluate(() => [...document.querySelectorAll('#panel .chip')].pop().click()); await p.waitForTimeout(500);
  n0 = await count();
  await p.click('#panel .kitopt'); await off();
  const kit = await p.evaluate(() => window.__charcars.build.kit);
  ok(await count() === n0 + 1 && !!kit, 'body kit: wheel, and the kit is fitted', kit);
  await p.evaluate(() => [...document.querySelectorAll('#panel .btn.small')].find((x) => /Remove/.test(x.textContent)).click()); await off();
  ok(!(await p.evaluate(() => window.__charcars.build.kit)), 'removing the kit works through the wheel too');

  // car swap: on once the old car has gone, off before the new one rolls in
  n0 = await count();
  await p.evaluate(() => window.__charcars.switchCar('saloon'));
  await p.waitForFunction(() => !window.__charcars.switching, null, { timeout: 120000 });
  ok(await count() === n0 + 1 && await p.evaluate(() => window.__charcars.car.id) === 'saloon', 'car swap: the wheel shows while the next car loads');
  ok(await p.evaluate(() => document.getElementById('busy').hidden), 'and it is gone once the car is in');
  await p.evaluate(() => window.__charcars.switchCar('hatch'));
  await p.waitForFunction(() => !window.__charcars.switching, null, { timeout: 120000 });
}
