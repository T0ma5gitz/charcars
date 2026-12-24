// CharCars offline cache. Bump CACHE on every release.
// The version is stamped by tools/stamp.mjs. An update is only the app's own small files (about 2 MB), so
// it installs in seconds. The cars (10 MB each) live in their own cache, CARS, which outlasts updates: the
// page fills it (keepCar in main.js), and each car's address carries its content hash, so a car is fetched
// again only when it has changed.
// Install fetches with cache:'reload' so a new version never copies stale files from the HTTP cache.
const CACHE = 'charcars-v5.1.0';
const CARS = 'charcars-cars';
const CORE = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/main.js', 'js/cars.js', 'js/car.js', 'js/materials.js', 'js/decals.js', 'js/audio.js', 'js/scenes.js', 'js/garage.js', 'js/splash.js', 'js/sheet.js', 'js/sound.js', 'js/photofx.js', 'js/underglow.js', 'js/tops.js', 'js/sharecard.js', 'js/scenekit.js', 'js/scene-fuji.js', 'js/fuji-meet.js', 'js/fuji-life.js', 'js/kanji.js', 'js/scene-whilton.js', 'js/scene-home.js', 'js/home-props.js', 'js/scene-workshop.js', 'js/tour.js', 'js/kitlock.js', 'js/pace.js', 'js/pics.js', 'js/texcare.js', 'js/surface.js', 'js/stickers.js', 'js/version.js',
  'css/play.css', 'js/play.js', 'js/play-ride.js', 'js/play-world.js', 'js/play-damage.js', 'js/play-fx.js', 'js/play-sound.js', 'js/play-ui.js',
  'vendor/three/three.module.min.js',
  'vendor/three/addons/controls/OrbitControls.js', 'vendor/three/addons/loaders/GLTFLoader.js',
  'vendor/three/addons/libs/meshopt_decoder.module.js',
  'vendor/three/addons/environments/RoomEnvironment.js', 'vendor/three/addons/utils/BufferGeometryUtils.js',
  'fonts/unbounded-latin-800-normal.woff2', 'fonts/unbounded-latin-600-normal.woff2',
  'fonts/manrope-latin-500-normal.woff2', 'fonts/manrope-latin-700-normal.woff2', 'fonts/manrope-latin-800-normal.woff2',
  'fonts/yuji-boku-0.woff2', 'fonts/yuji-boku-2.woff2', 'fonts/mochiy-pop-one-0.woff2', 'fonts/mochiy-pop-one-1.woff2', 'fonts/mochiy-pop-one-2.woff2', 'fonts/racing-sans-one-0.woff2', 'fonts/yellowtail-latin-400-normal.woff2', 'fonts/monoton-latin-400-normal.woff2', 'fonts/black-ops-one-latin-400-normal.woff2',
  'assets/scenery/workshop.webp', 'assets/scenery/fuji.webp', 'assets/scenery/whilton.webp', 'assets/scenery/home.webp',
  'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'assets/profile.webp', 'assets/profile-sm.webp',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('charcars-') && k !== CACHE && k !== CARS).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (req.url.includes('/assets/cars/')) {
    // this exact car, else the network, else (offline) whichever version of it we have
    e.respondWith(caches.open(CARS).then(async (c) => (await c.match(req.url)) || fetch(req).catch(async () => (await c.match(req.url, { ignoreSearch: true })) || Response.error())));
    return;
  }
  // the Playground's physics engine: big, never changes (its version is in its name), so it's kept with the cars
  if (req.url.includes('/vendor/rapier/')) {
    e.respondWith(caches.open(CARS).then(async (c) => (await c.match(req.url)) || fetch(req).then((res) => { if (res.ok) e.waitUntil(c.put(req.url, res.clone()).catch(() => {})); return res; })));
    return;
  }
  e.respondWith(caches.open(CACHE).then((c) => c.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => {
    if (res.ok && res.type === 'basic') { const copy = res.clone(); e.waitUntil(c.put(req, copy).catch(() => {})); }
    return res;
  }).catch(() => (req.mode === 'navigate' ? c.match('index.html') : Response.error())))));
});
