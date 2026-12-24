// CharCars offline cache. Bump CACHE on every release.
// Install fetches with cache:'reload' so a new version never copies stale files from the HTTP cache.
const CACHE = 'charcars-v4.25.0';
const CORE = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/main.js', 'js/cars.js', 'js/car.js', 'js/materials.js', 'js/decals.js', 'js/audio.js', 'js/scenes.js', 'js/garage.js', 'js/splash.js', 'js/sheet.js', 'js/sound.js', 'js/photofx.js', 'js/underglow.js', 'js/tops.js', 'js/sharecard.js', 'js/scenekit.js', 'js/scene-fuji.js', 'js/scene-whilton.js', 'js/scene-home.js', 'js/home-props.js', 'js/scene-workshop.js', 'js/tour.js', 'js/kitlock.js', 'js/pace.js', 'js/pics.js',
  'vendor/three/three.module.min.js',
  'vendor/three/addons/controls/OrbitControls.js', 'vendor/three/addons/loaders/GLTFLoader.js',
  'vendor/three/addons/libs/meshopt_decoder.module.js', 'vendor/three/addons/geometries/DecalGeometry.js',
  'vendor/three/addons/environments/RoomEnvironment.js', 'vendor/three/addons/utils/BufferGeometryUtils.js',
  'fonts/unbounded-latin-800-normal.woff2', 'fonts/unbounded-latin-600-normal.woff2',
  'fonts/manrope-latin-500-normal.woff2', 'fonts/manrope-latin-700-normal.woff2', 'fonts/manrope-latin-800-normal.woff2',
  'fonts/yuji-boku-0.woff2', 'fonts/yuji-boku-2.woff2', 'fonts/mochiy-pop-one-0.woff2', 'fonts/mochiy-pop-one-1.woff2', 'fonts/mochiy-pop-one-2.woff2', 'fonts/racing-sans-one-0.woff2', 'fonts/yellowtail-latin-400-normal.woff2', 'fonts/monoton-latin-400-normal.woff2', 'fonts/black-ops-one-latin-400-normal.woff2',
  'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'assets/cars/hatch.glb', 'assets/cars/saloon.glb', 'assets/cars/coupe.glb', 'assets/cars/muscle.glb', 'assets/cars/razor.glb', 'assets/cars/badger.glb',
  'assets/profile.webp', 'assets/profile-sm.webp',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('charcars-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => {
    if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match('index.html'))));
});
