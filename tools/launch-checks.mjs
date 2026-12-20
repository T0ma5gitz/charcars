// Launch sequence checks (run via apptest.mjs, which has already tapped the splash)
export default async function (p, out) {
  const r = await p.evaluate(() => {
    const c = window.__charcars; const sp = document.getElementById('splash');
    return { splashGone: getComputedStyle(sp).display === 'none', ctx: c.audio.ctx && c.audio.ctx.state,
      fxOut: !!c.sfx.fxOut, musicDelayCleared: !c.sfx.musicDelay };
  });
  console.log('launch', JSON.stringify(r));
  // a reload is a fresh launch: the splash shows again and waits for its tap
  await p.reload();
  await p.waitForSelector('#splash.ready', { timeout: 15000 });
  const waiting = await p.evaluate(() => document.documentElement.dataset.ready !== '1');
  await p.tap('#splash');
  await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 60000 });
  console.log('reload shows splash again, app waits for tap:', waiting);
}
