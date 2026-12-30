'use strict'
const fs=require('node:fs')
const {join}=require('node:path')
const {randomUUID}=require('node:crypto')

// Only first-party implementations can be registered. No caller-supplied code or URLs.
const providers=[{
 id:'playwright',capability:'public-job-counters',grants:[['career','qa-it-report']],
 probe(){
  let chromium
  try{chromium=require('playwright').chromium}catch{return 'playwright_missing'}
  try{fs.accessSync(chromium.executablePath(),fs.constants.X_OK);return 'ready'}
  catch{return 'chromium_missing'}
 },
 async run(signal,report,details){
  const {collect}=await import('./web.mjs')
  return collect(require('playwright').chromium,signal,report,details)
 }
}]
function registry(dir,connected,implementations=providers){
 const entries=implementations.map(provider=>{
  const file=join(dir,'adapter-'+provider.id+'.json')
  let enabled=false,epoch=new AbortController(),last={jj:'unknown'}
  try{enabled=JSON.parse(fs.readFileSync(file,'utf8')).enabled===true}catch{}
  const describe=()=>({id:provider.id,capability:provider.capability,enabled,connected,
   availability:provider.probe(),...last})
  function configure(value){
   if(typeof value!=='boolean')throw Error('Invalid setting')
   const tmp=file+'.'+randomUUID()
   fs.writeFileSync(tmp,JSON.stringify({enabled:value}),{flag:'wx',mode:0o600})
   try{fs.renameSync(tmp,file)}finally{fs.rmSync(tmp,{force:true})}
   enabled=value
   epoch.abort()
   epoch=new AbortController()
   return describe()
  }
  function acquire(signal){
   if(!enabled||!connected||provider.probe()!=='ready')throw Error('Adapter unavailable')
   const scope=AbortSignal.any([signal,epoch.signal])
   scope.throwIfAborted()
   return {signal:scope,async run(_signal,details=false){
    scope.throwIfAborted()
    const result={jj:'unknown'}
    last=result
    const data=await provider.run(scope,(site,state)=>{
     if(!scope.aborted&&Object.hasOwn(result,site))result[site]=state
    },details)
    scope.throwIfAborted()
    return data
   }}
  }
  return {provider,describe,configure,acquire}
 })
 return {
  list:()=>entries.map(e=>e.describe()),
  configure(id,value){
   const entry=entries.find(e=>e.provider.id===id)
   if(!entry)throw Error('Unknown adapter')
   return entry.configure(value)
  },
  acquire({profile,skill,capability},signal){
   const entry=entries.find(({provider:p})=>p.capability===capability&&p.grants.some(([a,s])=>a===profile&&s===skill))
   if(!entry)throw Error('Adapter assignment denied')
   return entry.acquire(signal)
  }
 }
}
module.exports={registry}
