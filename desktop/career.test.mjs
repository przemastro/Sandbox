import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile,mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {resolveRequest,catalog} from './ui/assistant-dispatch.js'
import {careerHost} from './career/host.mjs'
import {today} from './career/history.mjs'

test('Career report routes to one pinned skill and refuses negative commands',()=>{
 for(const phrase of ['Odpal mi AI Career Asystenta','Odpal Career Asystenta','Misiek, wywołaj Career Assistanta','qa-it-report']){
  assert.deepEqual(resolveRequest(phrase),{skill:'qa-it-report'})
 }
 assert.equal(resolveRequest('Nie odpal Career Asystenta'),null)
 assert.equal(catalog.find(x=>x.skill==='qa-it-report').mode,'approved-input')
})
test('fixed output, one reading daily and single-use report ticket',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'career-'))
 t.after(()=>rm(dir,{recursive:true,force:true}))
 const file=join(dir,'history.json'),out=join(dir,'report.html')
 const row={date:today(),jj:{it:120,qa:12},pracuj:{it:200,qa:10}}
 let runs=0
 const host=careerHost(file,out,()=>{runs++;return row})
 const signal=new AbortController().signal
 const {ticket}=await host('career-refresh','career',signal)
 const output=JSON.stringify({rows:[row],notes:['ok'],history:[],scenario:[]})
 await host('career-save',{ticket,output},signal)
 await assert.rejects(host('career-save',{ticket,output},signal))
 await host('career-refresh','career',signal)
 assert.equal(runs,1)
 assert.equal((await readFile(out,'utf8')).match(/<svg/g).length,4)
})

import {resolveSource,replaceSource} from './ui/source-update.js'
import {binding,sourceSelection,sourceAllowed} from './ui/source-gate.js'
import {saveConfig} from './ui/source-config.js'
import {careerRelease,pins,matchesDigest} from './ui/skill-pins.js'
import {validate} from './ui/skill-validator.js'
import {revisionDecision} from './ui/quarantine.js'
import {skillTree} from './ui/runtime.js'

test('Career resolves HEAD and master once, updates in place and never transfers approval',async t=>{
 const name='przemastro/asqo-career-skills'
 const old={name,ref:'03fcbe70897008c8b3dff27e5b8eaa0eb3d953f1',kind:'skills',id:'existing',active:false}
 const values=new Map()
 globalThis.desktopHost={connected:true}
 globalThis.localStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)}
 t.after(()=>{delete globalThis.desktopHost;delete globalThis.localStorage})
 const calls=[]
 let tip=careerRelease
 t.mock.method(globalThis,'fetch',async url=>{
  const path=url.split(name+'/')[1]
  calls.push(path)
  if(['commits/HEAD','commits/master'].includes(path))return Response.json({sha:tip})
  assert.equal(path,'git/trees/'+careerRelease+'?recursive=1')
  return Response.json({tree:[],truncated:false})
 })
 for(const input of ['','master']){
  calls.length=0
  const proposed={kind:'skills',id:'new',...sourceSelection(name.toUpperCase(),input,'skills')}
  tip=careerRelease
  const next=await resolveSource(proposed)
  assert.equal(next.ref,careerRelease)
  assert.equal(next.requestedRef,input||'HEAD')
  assert.deepEqual(replaceSource([],null,next),[next])
  assert.throws(()=>replaceSource([old],null,next),/Update/)
  assert.throws(()=>replaceSource([],old,next),/changed/)
  const key=name+'/qa-market-trends'
  values.set('qa.chat.quarantine.v1',JSON.stringify([[key,{status:'approved',revision:JSON.stringify([key,old.ref,'0.1.0',true])}]]))
  const [updated]=replaceSource([old],old,next)
  assert.equal(revisionDecision(key,old.ref),'held')
  assert.equal(updated.id,old.id)
  assert.equal(updated.active,false)
  tip='a'.repeat(40)
  assert.equal((await skillTree(updated,true)).sha,careerRelease)
  assert.deepEqual(calls.filter(p=>p.startsWith('commits/')),['commits/'+(input||'HEAD')])
  saveConfig([{...updated,active:true}])
 }
 const requests=['Odpal Career Asystenta','Porównaj oferty pracy','Pokaż luki kompetencyjne','Filtruj oferty QA','Dopasuj CV','Pokaż trendy na rynku pracy QA']
 const names=requests.map(q=>resolveRequest(q)?.skill)
 assert.deepEqual(names,['qa-it-report','qa-job-monitor','skill-gap-review','qa-job-fetcher','cv-job-match','qa-market-trends'])
 for(const skill of names){
  const b=binding('career',skill)
  assert.equal(b.revision,careerRelease)
  assert.equal(b.repository,name)
  assert.equal(binding('home',skill),null)
  values.set('qa.chat.quarantine.v1',JSON.stringify([[b.key,{status:'approved',revision:JSON.stringify([b.key,old.ref,'0.1.0',true])}]]))
  assert.equal(revisionDecision(b.key,b.revision),'mismatch')
  assert.equal(sourceAllowed('career',skill),false)
 }
 tip='invalid'
 await assert.rejects(resolveSource({...old,ref:'master'}),/Invalid GitHub revision/)
})

test('Career rejects altered bytes before the synthetic executor runs',async()=>{
 const b=binding('career','qa-market-trends')
 let executions=0
 const result=await validate({id:b.key,revision:b.revision},async()=> 'altered',()=>executions++,null,
  files=>matchesDigest(files,pins['qa-market-trends'].digest))
 assert.match(result.reason,/differ/)
 assert.equal(executions,0)
})

import {registry} from './adapters/registry.cjs'
import {collect} from './adapters/web.mjs'
import {installInputs} from './assistant-inputs.cjs'

const scope={profile:'career',skill:'qa-it-report',capability:'public-job-counters'}
async function adapterDir(t){
 const dir=await mkdtemp(join(tmpdir(),'adapter-'))
 t.after(()=>rm(dir,{recursive:true,force:true}))
 return dir
}
test('shared registry persists opt-in, restricts grants and invalidates leases on disable',async t=>{
 const dir=await adapterDir(t)
 let availability='ready',runs=0
 const providers=[{id:'playwright',capability:scope.capability,grants:[[scope.profile,scope.skill]],
  probe:()=>availability,async run(signal){
   runs++
   await new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}))
   return 'stale'
  }}]
 const create=(connected=true)=>registry(dir,connected,providers)
 let r=create()
 const acquire=(args=scope)=>r.acquire(args,new AbortController().signal)
 assert.equal(r.list()[0].enabled,false)
 assert.throws(()=>acquire())
 assert.throws(()=>r.configure('playwright','yes'))
 assert.throws(()=>r.configure('other',true))
 r.configure('playwright',true)
 r=create()
 assert.equal(r.list()[0].enabled,true)
 assert.throws(()=>create(false).acquire(scope,new AbortController().signal))
 for(const fields of [{profile:'home'},{skill:'qa-market-trends'},{capability:'browser'}])
  assert.throws(()=>acquire({...scope,...fields}),/denied/)
 for(availability of ['playwright_missing','chromium_missing'])assert.throws(()=>acquire())
 availability='ready'
 const lease=acquire(),pending=lease.run()
 r.configure('playwright',false)
 assert.equal(lease.signal.aborted,true)
 await assert.rejects(pending)
 assert.equal(create().list()[0].enabled,false)
 r.configure('playwright',true)
 await assert.rejects(lease.run())
 assert.equal(runs,1)
})
test('host rejects old direct calls, wrong frame, profile, skill and disabled adapter',async t=>{
 const dir=await adapterDir(t),handlers={}
 const win={webContents:{mainFrame:{url:'ok'}}}
 installInputs({ipcMain:{handle:(k,v)=>handlers[k]=v},app:{getPath:()=>dir},resource:()=> 'index.html',connected:true,windowRef:()=>win})
 const frame={sender:win.webContents,senderFrame:win.webContents.mainFrame}
 const admin=handlers['assistant:adapters']
 const request=(op,arg)=>handlers['assistant:input'](frame,op,arg,crypto.randomUUID())
 assert.throws(()=>admin({...frame,senderFrame:{}},{id:'playwright',enabled:true}))
 assert.equal(admin(frame)[0].enabled,false)
 for(const op of ['career-read','career-refresh','career-save']){
  await assert.rejects(request(op,'career'),/Denied/)
  await assert.rejects(request(op,scope),/unavailable/)
 }
 admin(frame,{id:'playwright',enabled:true})
 for(const fields of [{profile:'home'},{skill:'cv-job-match'},{capability:'arbitrary'}])
  await assert.rejects(request('career-refresh',{...scope,...fields}),/Denied/)
 admin(frame,{id:'playwright',enabled:false})
 await assert.rejects(request('career-refresh',scope),/unavailable/)
})
test('collector distinguishes HTTP denial from a successful redirect and closes the browser',async()=>{
 for(const [code,reason] of [[403,'http_403'],[200,'unexpected_url']]){
  let closed=false
  const browser={close:async()=>{closed=true},newPage:async()=>({
   goto:async()=>({ok:()=>code===200,status:()=>code}),url:()=> 'https://example.invalid/'
  })}
  const states=[]
  await assert.rejects(collect({launch:async()=>browser},new AbortController().signal,(id,s)=>states.push([id,s])),new RegExp(reason))
  assert.deepEqual(states,[['jj',reason]])
  assert.equal(closed,true)
 }
})
