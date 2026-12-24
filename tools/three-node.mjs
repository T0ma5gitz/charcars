// lets node import the app's own modules: node --import ./tools/three-node.mjs <script>
import { registerHooks } from 'node:module';
const V = new URL('../web/vendor/three/', import.meta.url).href;
registerHooks({ resolve(s, c, next) { return s === 'three' ? { url: V + 'three.module.min.js', shortCircuit: true, format: 'module' } : s.startsWith('three/addons/') ? { url: V + 'addons/' + s.slice(13), shortCircuit: true, format: 'module' } : next(s, c); },
  load(u, c, next) { return u.endsWith('.js') && u.includes('/web/') ? next(u, { ...c, format: 'module' }) : next(u, c); } });
