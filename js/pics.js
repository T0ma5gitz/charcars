// Pictures for the livery. A chosen picture is redrawn small (which also drops where and when it was
// taken) and kept in this browser's own IndexedDB: it is never sent anywhere. A build stores only the
// picture's id, so copies of a decal or a build share one picture. The first tap on the button opens a
// splash about the site being public; after that it goes straight to the picker.
const DB = 'charcars-pics', STORE = 'pics', OK_KEY = 'charcars.picsOk';
const MAX = 1024;
const mem = new Map();      // id -> { img, url } once decoded
const loading = new Map();  // id -> promise

let dbp = null;
const db = () => (dbp ||= new Promise((res, rej) => {
  const q = indexedDB.open(DB, 1);
  q.onupgradeneeded = () => q.result.createObjectStore(STORE);
  q.onsuccess = () => res(q.result);
  q.onerror = q.onblocked = () => { dbp = null; rej(q.error); };
}));
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(STORE, mode), q = fn(t.objectStore(STORE));
    t.oncomplete = () => res(q.result);
    t.onerror = t.onabort = () => rej(t.error);
  });
}

function decode(blob) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(blob), img = new Image();
    img.onload = () => res({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('not a picture')); };
    img.src = url;
  });
}

/** The decoded picture, or null while it isn't in memory (loadPic fetches it). */
export const pic = (id) => mem.get(id) || null;
export function loadPic(id) {
  if (mem.has(id)) return Promise.resolve(mem.get(id));
  if (!loading.has(id)) {
    loading.set(id, (async () => {
      try {
        const r = await tx('readonly', (s) => s.get(id));
        if (!r) return null;
        const p = await decode(new Blob([r.buf], { type: r.type }));
        mem.set(id, p);
        return p;
      } catch (e) { console.warn('picture', e); return null; } finally { loading.delete(id); }
    })());
  }
  return loading.get(id);
}
/** Have every picture on a build ready to draw. */
export const loadPics = (b) => Promise.all((b?.decals || []).filter((d) => d.pic).map((d) => loadPic(d.pic)));

/** Take in a file from the picker. Resolves to { id, kept }; kept is false if it couldn't be stored. */
export async function addPic(file) {
  const src = await decode(file);
  const w0 = src.img.naturalWidth, h0 = src.img.naturalHeight;
  if (!w0 || !h0) { URL.revokeObjectURL(src.url); throw new Error('empty picture'); }
  const k = Math.min(1, MAX / Math.max(w0, h0));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w0 * k)); c.height = Math.max(1, Math.round(h0 * k));
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(src.img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(src.url); src.img.src = '';     // a full-size photo is 50 to 200 MB decoded: let it go now
  // see-through pictures (stickers, logos) stay PNG; photos are far smaller as JPEG
  let clear = false;
  if (!/jpe?g|hei[cf]/i.test(file.type)) {
    const px = g.getImageData(0, 0, c.width, c.height).data;
    for (let i = 3; i < px.length; i += 4) if (px[i] < 250) { clear = true; break; }
  }
  const blob = await new Promise((r) => c.toBlob(r, clear ? 'image/png' : 'image/jpeg', 0.88));
  if (!blob) throw new Error('could not draw the picture');
  c.width = c.height = 0;
  const id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  mem.set(id, await decode(blob));
  let kept = true;
  try { const buf = await blob.arrayBuffer(); await tx('readwrite', (s) => s.put({ buf, type: blob.type }, id)); } catch (e) { console.warn('picture', e); kept = false; }
  return { id, kept };
}

/** Forget pictures that no saved build uses any more (run once, at launch, so Undo and copies are safe). */
export async function tidyPics(builds) {
  try {
    const used = new Set(builds.flatMap((b) => (b.decals || []).map((d) => d.pic).filter(Boolean)));
    const gone = (await tx('readonly', (s) => s.getAllKeys())).filter((id) => !used.has(id) && !mem.has(id));
    if (gone.length) await tx('readwrite', (s) => { let q; for (const id of gone) q = s.delete(id); return q; });
  } catch (e) { /* no storage: nothing to tidy */ }
}

const seen = () => { try { return localStorage.getItem(OK_KEY) === '1'; } catch { return false; } };

/** Ask for a picture: the splash the first time, then the phone's own picker. onFile(file) gets it. */
export function choosePic({ sfx, onFile }) {
  const open = () => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*'; inp.id = 'picFile'; inp.hidden = true;
    document.querySelector('#picFile')?.remove();
    document.body.append(inp);        // (iOS drops the choice if the input isn't in the page, so it stays until next time)
    inp.addEventListener('change', () => { const f = inp.files[0]; if (f) onFile(f); });
    inp.click();
  };
  if (seen()) { open(); return; }
  picSplash({ sfx, onGo: () => { try { localStorage.setItem(OK_KEY, '1'); } catch { /* private mode */ } open(); } });
}

function picSplash({ sfx, onGo }) {
  const el = document.createElement('div');
  el.id = 'picSplash'; el.className = 'ks';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'psTitle');
  el.innerHTML = `
    <div class="ks-bg"><i class="ks-stripe a"></i><i class="ks-stripe b"></i><i class="ks-stripe c"></i></div>
    <div class="ks-card">
      <div class="ks-kick"><span>YOUR PICTURES</span></div>
      <h1 id="psTitle" class="ks-title"><span class="l1">HEADS</span><span class="l2">UP</span></h1>
      <div class="ks-pts">
        <div class="ks-pt warn" style="--i:0"><i class="ks-ic">${ICON.globe}</i><div><b>This is a public website</b><p>Anyone can open CharCars. Only put pictures on your car that you'd be happy for anyone to see.</p></div></div>
        <div class="ks-pt" style="--i:1"><i class="ks-ic">${ICON.phone}</i><div><b>Your picture stays on this phone</b><p>It's saved here only, so other people who open CharCars won't see it.</p></div></div>
        <div class="ks-pt" style="--i:2"><i class="ks-ic">${ICON.share}</i><div><b>Sharing shows it</b><p>If you share a photo of your car, the picture on it goes too.</p></div></div>
      </div>
      <div class="ks-acts"><button class="btn ghost ks-later" type="button">Not now</button><button class="btn primary ks-go" type="button">Choose a picture</button></div>
    </div>`;
  document.body.append(el);
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('on')));
  const close = () => { el.classList.add('off'); setTimeout(() => el.remove(), 520); };
  // (the picker has to open inside the tap itself)
  el.querySelector('.ks-go').addEventListener('click', () => { if (el.classList.contains('off')) return; sfx.click?.(); close(); onGo(); });
  el.querySelector('.ks-later').addEventListener('click', () => { if (el.classList.contains('off')) return; sfx.click?.(); close(); });
}

const ICON = {
  globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3.8 6 3.8 9s-.8 6-3.8 9c-3-3-3.8-6-3.8-9s.8-6 3.8-9z"/></svg>',
  phone: '<svg viewBox="0 0 24 24"><rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18.5h3"/></svg>',
  share: '<svg viewBox="0 0 24 24"><path d="M12 14.5V3.5M8 7l4-4 4 4"/><path d="M6.5 11H5v9.5h14V11h-1.5"/></svg>',
};
