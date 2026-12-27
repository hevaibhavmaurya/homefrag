import { readdirSync, writeFileSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const files = [
  './',
  'index.html',
  'manifest.webmanifest',
  ...readdirSync('dist/assets').filter(x => !x.startsWith('pose.worker-')).map((x) => 'assets/' + x),
  ...readdirSync('dist/fonts').map((x) => 'fonts/' + x),
  ...readdirSync('dist/icons').map((x) => 'icons/' + x),
]
const hash = createHash('sha256')
for (const file of files) {
  if (file === 'index.html' || file === 'manifest.webmanifest' || file.startsWith('icons/'))
    hash.update(file).update(readFileSync('dist/' + file))
}
const version = hash.digest('hex').slice(0, 14)
writeFileSync(
  'dist/sw.js',
  `const key='homefrag-${version}', files=${JSON.stringify(files)};
self.oninstall=e=>e.waitUntil(caches.open(key).then(c=>c.addAll(files)).then(()=>self.skipWaiting()));
self.onactivate=e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('homefrag-')&&k!==key).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
self.onfetch=e=>{
  if(e.request.mode==='navigate' && ['/', '/index.html'].includes(new URL(e.request.url).pathname)){
    e.respondWith(fetch(e.request).then(r=>{if(!r.ok)throw Error();return r}).catch(()=>caches.open(key).then(c=>c.match('./'))))
    return
  }
  if(e.request.method==='GET'&&files.some(x=>new URL(x,self.registration.scope).href===e.request.url))e.respondWith(caches.open(key).then(c=>c.match(e.request)).then(hit=>hit||fetch(e.request)))};
`,
)
