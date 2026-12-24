// node tools/stamp.mjs 4.26.0 : stamps a release. Writes the version (js/version.js, and the cache name in
// sw.js) and each car's content hash (js/cars.js), so a phone downloads only the cars that changed.
// Without a version it only checks that everything matches, and fails if it doesn't.
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { createHash } from 'crypto';
const W = new URL('../web/', import.meta.url), at = (p) => new URL(p, W);
const v = process.argv[2];
let bad = 0;
const put = (p, was, now) => { if (was === now) return; if (v) writeFileSync(at(p), now); else { console.error('out of date: web/' + p); bad = 1; } };
const cars = readFileSync(at('js/cars.js'), 'utf8');
put('js/cars.js', cars, cars.replace(/'(assets\/cars\/\w+\.glb)(\?v=\w+)?'/g, (_, f) => `'${f}?v=${createHash('sha256').update(readFileSync(at(f))).digest('hex').slice(0, 10)}'`));
const sw = readFileSync(at('sw.js'), 'utf8');
const ver = v || sw.match(/charcars-v([\d.]+)'/)[1];
put('sw.js', sw, sw.replace(/charcars-v[\d.]+'/, `charcars-v${ver}'`));
put('js/version.js', existsSync(at('js/version.js')) ? readFileSync(at('js/version.js'), 'utf8') : '', `// written by tools/stamp.mjs\nexport const VERSION = '${ver}';\n`);
console.log(bad ? 'NOT STAMPED' : `stamped ${ver}`);
process.exit(bad);
