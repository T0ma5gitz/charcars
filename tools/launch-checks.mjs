// Launch sequence checks (run via apptest.mjs, which has already tapped the splash)
export default async function (p, out) {
  const r = await p.evaluate(() => {
    const c = window.__charcars; const sp = document.getElementById('splash');
    return { splashGone: getComputedStyle(sp).display === 'none', ctx: c.audio.ctx && c.audio.ctx.state,
      fxOut: !!c.sfx.fxOut, musicDelayCleared: !c.sfx.musicDelay };
  });
  console.log('launch', JSON.stringify(r));
  const sp = await p.evaluate(() => ({ tagline: !!document.querySelector('#splash .tagline'), buttons: document.querySelectorAll('#splash button').length }));
  console.log('splash has no tagline and one button:', !sp.tagline && sp.buttons === 1);
  // a reload is a fresh launch: the splash shows again and waits for its tap
  await p.reload();
  await p.waitForSelector('.splash-start', { state: 'visible', timeout: 15000 });
  const waiting = await p.evaluate(() => document.documentElement.dataset.ready !== '1');
  await p.tap('.splash-start');
  await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 60000 });
  console.log('reload shows splash again, app waits for tap:', waiting);
}
