// Photo result viewer: the picture fits the screen, Done and the close button are on screen, and
// each way out (Done, ×, backdrop tap) closes it. Run via apptest.mjs at several viewport sizes.
export default async function (p, out) {
  const ok = (c, m) => console.log(`${c ? 'PASS' : 'FAIL'} ${m}`);
  const vw = p.viewportSize();
  await p.evaluate(() => document.querySelector('#btnPhoto').click()); await p.waitForTimeout(900);
  await p.tap('#photoShutter'); await p.waitForTimeout(2500);
  const open = async () => { await p.tap('#photoLast'); await p.waitForTimeout(400); };
  const fits = () => p.evaluate(() => {
    const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { t: b.top, b: b.bottom, l: b.left, r: b.right }; };
    const H = innerHeight, W = innerWidth, inside = (q) => q.t >= 0 && q.b <= H + 0.5 && q.l >= 0 && q.r <= W + 0.5;
    const img = document.getElementById('photoImg');
    return { W, H, img: r('#photoImg'), done: inside(r('#photoClose')), x: inside(r('#photoResultX')), imgIn: inside(r('#photoImg')),
      ratio: +(img.naturalWidth / img.naturalHeight).toFixed(3), shown: +(img.clientWidth / img.clientHeight).toFixed(3) };
  });
  await open();
  const f = await fits();
  console.log(JSON.stringify(f));
  ok(f.done && f.x && f.imgIn, `${vw.width}×${vw.height}: picture, Done and × all on screen`);
  ok(Math.abs(f.ratio - f.shown) < 0.02, `${vw.width}×${vw.height}: picture keeps its proportions (${f.ratio} vs ${f.shown})`);
  await p.screenshot({ path: `${out}/result-${vw.width}x${vw.height}.png` });
  const closed = () => p.evaluate(() => document.getElementById('photoResult').hidden);
  await p.tap('#photoClose'); await p.waitForTimeout(200); ok(await closed(), 'Done closes it');
  await open(); await p.tap('#photoResultX'); await p.waitForTimeout(200); ok(await closed(), '× closes it');
  await open(); await p.mouse.click(5, f.H - 5); await p.touchscreen.tap(5, f.H - 5); await p.waitForTimeout(200); ok(await closed(), 'backdrop tap closes it');
  ok(await p.evaluate(() => document.body.classList.contains('photo') && !document.getElementById('photoUI').hidden), 'back in photo mode');
  await p.evaluate(() => localStorage.clear());
}
