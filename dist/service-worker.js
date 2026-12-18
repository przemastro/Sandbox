const CACHE='qa-orchestrator-shell-v133';
const SHELL=[
  './gherkin.js','./reading.js','./result-view.js',
  './mission-engine.js','./coverage.js','./maintenance-scan.js','./provider-adapter.js',
  './execution-snapshot.js','./replan.js','./contracts.js','./mission-state.js',
  './evidence.js','./finish.css',
  './criteria.js',
  './replay.js','./device-store.js','./device-ai.js',
  './',
  './index.html',
  './model-exploration.js','./application-map.js','./map-pdf.js',
  './style.css',
  './orchestrator.css',
  './orchestrator.js',
  './scenario-run.js', './model-selection.js', './source-config.js', './runtime.js', './workflow.js','./budget.js','./cost-preview.js','./retry.js','./checkpoints.js', './credential-vault.js', './run-display.js','./run-history.js', './ui-icons.js', './history-review.js', './inspection.js', './custom.js', './workflow-catalog.js', './missions.js', './chat-skills.js','./skill-registry.js','./skill-trust.js','./mission-gate.js','./skill-validator.js','./qa-fixtures.js','./quarantine.js','./source-review.js','./skill-memory.js', './qa-context.js', './maintenance.js','./skill-quality.js', './workflow.css',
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
  const shell=SHELL.some(path=>new URL(path,self.location).pathname===url.pathname);
  const returning=req.mode==='navigate'&&shell&&(url.searchParams.has('scenarioResult')||url.searchParams.has('mapResult'));
  const asset=shell&&!url.search&&['script','style'].includes(req.destination);
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    if(returning||asset){
      const hit=await cache.match(returning?'./index.html':req);
      if(hit)return hit;
    }
    try{return await fetch(req)}
    catch{return await cache.match(req)||(req.mode==='navigate'?await cache.match('./index.html'):null)||Response.error()}
  })());
});

// Keys are held only while this worker is alive, scoped to a one-use tab ticket.
const pausedVaults=new Map();
self.addEventListener('message',event=>{
  const msg=event.data;
  if(!msg||typeof msg.id!=='string'||msg.id.length!==36)return;
  const now=Date.now();
  for(const [id,session] of pausedVaults)if(session.expires<=now)pausedVaults.delete(id);
  if(msg.type==='vault-pause'&&msg.key instanceof CryptoKey&&msg.expires>now&&msg.expires<=now+300000){
    pausedVaults.set(msg.id,{key:msg.key,snapshot:msg.snapshot,expires:msg.expires});
    setTimeout(()=>pausedVaults.delete(msg.id),msg.expires-now);
  }else if(msg.type==='vault-resume'){
    const session=pausedVaults.get(msg.id);
    pausedVaults.delete(msg.id);
    event.ports[0]?.postMessage(session||null);
  }else if(msg.type==='vault-forget')pausedVaults.delete(msg.id);
});
