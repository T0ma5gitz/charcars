// Launch sequence checks (run via apptest.mjs, which has already tapped the splash)
export default async function (p, out) {
  const r = await p.evaluate(() => {
    const c = window.__charcars; const sp = document.getElementById('splash');
    return { splashGone: getComputedStyle(sp).display === 'none', ctx: c.audio.ctx && c.audio.ctx.state,
      fxOut: !!c.sfx.fxOut, musicDelayCleared: !c.sfx.musicDelay };
  });
  console.log('launch', JSON.stringify(r));
  // reload in the same session: splash is skipped
  await p.reload();
  await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 60000 });
  console.log('reload skips splash', await p.evaluate(() => getComputedStyle(document.getElementById('splash')).display === 'none'));
}
