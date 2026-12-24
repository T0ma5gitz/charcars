// Share card: node tools/apptest.mjs <out> tools/share-checks.mjs
import fs from 'fs';
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
export default async function (p, out) {
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  // record what Share would hand to the share sheet
  await p.evaluate(() => {
    window.__shared = null;
    navigator.canShare = () => true;
    navigator.share = async (d) => { window.__shared = { text: d.text, title: d.title || null, files: d.files.map((f) => ({ name: f.name, type: f.type, size: f.size })) }; };
  });
  for (const id of (process.env.CARS || 'coupe saloon').split(' ')) {
    if (id !== (await p.evaluate(() => window.__charcars.car.id))) {
      await p.evaluate((i) => window.__charcars.switchCar(i), id);
      await p.waitForFunction(() => !window.__charcars.switching && document.documentElement.dataset.ready === '1', null, { timeout: 90000 });
    }
    await p.evaluate(() => document.querySelector('#btnPhoto').click()); await p.waitForTimeout(1200);
    await p.click('#photoShutter');
    await p.waitForFunction(() => document.querySelector('#photoImg').classList.contains('is-card'), null, { timeout: 30000 });
    await p.click('#photoLast'); await p.waitForTimeout(600);
    const card = await p.evaluate(async () => {
      const img = document.querySelector('#photoImg'); await img.decode();
      const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
      c.getContext('2d').drawImage(img, 0, 0);
      return { w: img.naturalWidth, h: img.naturalHeight, seg: document.querySelector('#photoSeg .on').dataset.v, url: c.toDataURL('image/jpeg', 0.9) };
    });
    fs.writeFileSync(`${out}/card-${id}.jpg`, Buffer.from(card.url.split(',')[1], 'base64'));
    ok(card.w === 1080 && card.h === 1440 && card.seg === 'card', `${id}: viewer shows the 1080x1440 card ${card.w}x${card.h} ${card.seg}`);
    await p.screenshot({ path: `${out}/viewer-${id}.png` });
    await p.click('#photoShare'); await p.waitForTimeout(300);
    let s = await p.evaluate(() => window.__shared);
    ok(s && s.text === 'Check out my latest CharCars creation!' && s.files.length === 1 && s.files[0].type === 'image/jpeg' && /-card-/.test(s.files[0].name),
      `${id}: Share sends the card with the message ${JSON.stringify(s)}`);
    await p.click('#photoSeg button[data-v="photo"]'); await p.waitForTimeout(300);
    await p.click('#photoShare'); await p.waitForTimeout(300);
    s = await p.evaluate(() => ({ ...window.__shared, isCard: document.querySelector('#photoImg').classList.contains('is-card') }));
    ok(s && s.files[0].type === 'image/png' && !s.isCard, `${id}: Photo switch shares the plain photo ${s && s.files[0].name}`);
    await p.click('#photoSeg button[data-v="card"]');
    await p.click('#photoClose'); await p.waitForTimeout(300);
    await p.evaluate(() => window.__charcars.photo.exitPhoto());
    await p.waitForTimeout(800);
  }
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
}
