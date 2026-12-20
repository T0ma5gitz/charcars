// node tools/shot.mjs out.png "query" [w h]
import {createRequire} from 'module'; const {chromium}=createRequire(import.meta.url)('playwright');
const [out,qs,w,h]=process.argv.slice(2);
const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p=await b.newPage({viewport:{width:+w||900,height:+h||560}});
p.on('console',m=>{ if(m.type()==='error') console.log('console:',m.text())}); p.on('pageerror',e=>console.log('pageerror',e.message));
await p.goto('http://localhost:8099/tools/preview.html?'+qs); await p.waitForFunction(()=>document.title==='ready',null,{timeout:60000});
await p.screenshot({path:out}); await b.close();
