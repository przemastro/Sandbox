const CACHE='qa-orchestrator-shell-v10';
const SHELL=[
  './',
  './index.html',
  './style.css',
  './orchestrator.css',
  './orchestrator.js',
  './orchestration-core.js',
  './source-loader.js',
  './browser-runner.js',
  './android-bridge-client.js',
  './pwa.js',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  const req=event.request;
  const url=new URL(req.url);
  if(req.method!=='GET'||url.origin!==self.location.origin||url.pathname.includes('/api/')||url.pathname.startsWith('/downloads/'))return;
  event.respondWith(fetch(req).then(response=>{
    if(response.ok)caches.open(CACHE).then(cache=>cache.put(req,response.clone()));
    return response;
  }).catch(async()=>await caches.match(req)||(req.mode==='navigate'?caches.match('./index.html'):Response.error())));
});
