// A scene change must never make the camera jump, wherever it was standing: the scenes have limits of their own
// (the workshop's walls, the garage at Home, Fuji's hillside). Drawing is switched off, so every frame is seen.
export default async function (p) {
  const ok = (c, m) => console.log(`${c ? 'PASS' : 'FAIL'} ${m}`);
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.evaluate(() => { window.__charcars.renderer.render = () => {}; document.querySelector('[data-tab=scene]').click(); });
  await p.waitForTimeout(2500);
  const ids = ['workshop', 'fuji', 'whilton', 'home'];
  const go = (id) => p.evaluate(async (i) => {
    const C = window.__charcars, L = [], see = () => L.push([performance.now(), ...C.camera.position.toArray()]);
    see(); document.querySelectorAll('.scene-card')[i].click();
    const end = performance.now() + 2200;
    await new Promise((done) => { const s = () => { see(); performance.now() < end ? requestAnimationFrame(s) : done(); }; requestAnimationFrame(s); });
    let jerk = 0, last = 0;
    for (let k = 1; k < L.length; k++) {
      const m = Math.hypot(...[1, 2, 3].map((j) => L[k][j] - L[k - 1][j])) / (Math.max(16, L[k][0] - L[k - 1][0]) / 16.7);
      jerk = Math.max(jerk, m - last); last = m;
    }
    return { jerk, D: C.camera.position.distanceTo(C.controls.target), max: C.controls.maxDistance };
  }, ids.indexOf(id));
  // from, to, how far out, which way round the car (0 = in front, 3.1 = behind)
  for (const [a, b, d, th] of [['whilton', 'workshop', 48, 0.7], ['fuji', 'workshop', 40, 2.6], ['whilton', 'home', 30, 3.1], ['whilton', 'fuji', 48, 1.5]]) {
    await go(a);
    await p.evaluate(([d, th]) => { const C = window.__charcars; C.camera.position.set(Math.sin(th) * 0.96, 0.28, -Math.cos(th) * 0.96).multiplyScalar(d).add(C.controls.target); C.requestRender(); }, [d, th]);
    await p.waitForTimeout(600);
    const r = await go(b);
    ok(r.jerk < 2 && r.D <= r.max + 0.01, `${a} to ${b} from ${d} m: no jump (worst ${r.jerk.toFixed(2)} m in a frame)`);
  }
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
}
