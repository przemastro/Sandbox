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
 const row={date:today(),jj:{it:120,qa:12,share:10}}
 let runs=0
 const host=careerHost(file,out,()=>{runs++;return row})
 const signal=new AbortController().signal
 const {ticket}=await host('career-refresh','career',signal)
 const output=JSON.stringify({rows:[row],notes:['ok'],history:[],scenario:[]})
 await host('career-save',{ticket,output},signal)
 await assert.rejects(host('career-save',{ticket,output},signal))
 await host('career-refresh','career',signal)
 assert.equal(runs,1)
 assert.equal((await readFile(out,'utf8')).match(/<svg/g).length,3)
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

import {writeFile} from 'node:fs/promises'
import {prepare} from './career/history.mjs'
import {summary,render} from './career/report.mjs'

test('Web reads only the Just Join IT page, even on a successful collection',async()=>{
 const visits=[],states=[]
 const page={
  async goto(url){visits.push(url);return {ok:()=>true}},
  url:()=>visits.at(-1),title:async()=>'1 200 job offers',
  getByText:()=>({first:()=>({waitFor:async()=>{}})}),
  locator:()=>({innerText:async()=>'Testing 24'})
 }
 const chromium={launch:async()=>({newPage:async()=>page,close:async()=>{}})}
 const row=await collect(chromium,new AbortController().signal,(site,state)=>states.push([site,state]))
 assert.deepEqual(visits,['https://justjoin.it/job-offers/all-locations'])
 assert.deepEqual(states,[['jj','ok']])
 assert.deepEqual(row,{date:row.date,jj:{it:1200,qa:24}})
})
test('mixed history is preserved, only JJ measurements reach the worker, HTML and result',async t=>{
 const dir=await adapterDir(t),file=join(dir,'history.json')
 const other={it:88888,qa:77777}
 const data={samples:[{date:'2026-01-01',jj:{it:100,qa:0},legacy:other},
  {date:'2026-01-02',legacy:other},{date:'2026-01-03',legacy:other}],
  forecast:[{date:'2026-01-04',qa:66666}],archive:[{week:'2025-12-1',qa:55555}]}
 await writeFile(file,JSON.stringify(data))
 const signal=new AbortController().signal
 const fail=async()=>{throw Error('offline')}
 const stale=await prepare(file,true,signal,fail,'2026-01-03')
 assert.match(stale.warning,/Just Join IT.*2026-01-01/)
 const next={date:'2026-01-03',jj:{it:120,qa:12}}
 const draft=await prepare(file,true,signal,async()=>next,next.date)
 assert.deepEqual(draft.data,{archive:data.archive,samples:[{date:'2026-01-01',jj:{it:100,qa:0}},next]})
 const rows=draft.data.samples.map(({date,jj})=>({date,jj:{...jj,share:100*jj.qa/jj.it}}))
 const result=summary(rows,draft.data.samples)
 assert.match(result.notes.join(' '),/IT \+20 · QA \+12/)
 const html=render(result)
 assert.equal(html.match(/<svg/g).length,4)
 assert.doesNotMatch(html,/legacy|88888|77777|66666|55555|NaN|Infinity|prognoza/i)
 rows[1].jj.qa=13
 assert.throws(()=>summary(rows,draft.data.samples))
 await draft.commit()
 data.samples[2].jj=next.jj
 assert.deepEqual(JSON.parse(await readFile(file,'utf8')),data)
 const tomorrow={date:'2026-01-04',jj:{it:130,qa:10}}
 const day=await prepare(file,true,signal,async()=>tomorrow,tomorrow.date)
 await day.commit()
 assert.deepEqual(JSON.parse(await readFile(file,'utf8')).samples,[...data.samples,tomorrow])
 await writeFile(file,JSON.stringify({samples:[{date:'2026-01-02',legacy:other}]}))
 await assert.rejects(prepare(file,true,signal,fail,'2026-01-03'),/offline/)
})

import {mergeArchive} from './career/archive.mjs'
import {combined} from './career/report.mjs'
test('weekly import validates, orders, preserves gaps and works without a daily row',async t=>{
 const dir=await adapterDir(t),file=join(dir,'history.json'),out=join(dir,'report.html')
 const a={week:'2026-01-1',qa:0},b={week:'2026-03-4',qa:31}
 for(const row of [{...a,qa:-1},{...a,qa:null},{...a,week:'2026-13-1'},{...a,week:'2026-01-6'}])
  assert.throws(()=>mergeArchive([row]))
 assert.throws(()=>mergeArchive([a],[{...a,qa:2}]))
 await writeFile(file,JSON.stringify({archive:[a]}))
 await writeFile(join(dir,'career-archive-2026.json'),JSON.stringify({archive:[b,a]}))
 const host=careerHost(file,out,async()=>{throw Error('offline')})
 const signal=new AbortController().signal
 const {ticket,data}=await host('career-refresh','career',signal)
 assert.deepEqual(data,{samples:[],archive:[a,b]})
 await host('career-save',{ticket,output:'{}'},signal)
 const html=await readFile(out,'utf8')
 assert.equal(html.match(/<rect /g).length,2)
 assert.doesNotMatch(html,/Pomiary dzienne|NaN|Infinity/)
 assert.deepEqual(JSON.parse(await readFile(file,'utf8')),{archive:[a]})
})
test('daily and weekly values remain separate and the worker cannot change a week',()=>{
 const sample={date:'2026-01-07',jj:{qa:3,it:10}},week={week:'2026-01-1',qa:7}
 const data={samples:[sample],archive:[week]}
 const result={rows:[{...sample,jj:{...sample.jj,share:30}}],history:[week]}
 const html=render(combined(result,data))
 assert.match(html,/sty · I · 7/)
 assert.match(html,/QA 3 ·/)
 assert.throws(()=>combined({...result,history:[{...week,qa:8}]},data))
})

import {projection,forecast,calibration} from './career/forecast.mjs'
import {annual} from './career/archive.mjs'
test('weekly projections respect missing slots, year boundaries and optional private calibration',()=>{
 const rows=Array.from({length:60},(_,i)=>({week:'2026-'+String(1+Math.floor(i/5)).padStart(2,'0')+'-'+(i%5+1),qa:100+i*2}))
 assert.equal(forecast(rows.slice(0,8),1),null)
 assert.equal(projection(rows,2).week,'2027-01-2')
 assert.equal(projection([...rows.slice(0,4),rows.at(-1)],1),null)
 const one=forecast(rows,1)
 assert.equal(one.n,55)
 assert.equal(one.baseline,2)
 assert.equal(one.trend,1)
 assert.equal(one.rolling,(6*2+49)/55)
 assert.equal(one.qa,219)
 const two=forecast(rows,2)
 assert.equal(two.rolling,(7*4+47*2)/54)
 const sparse=rows.filter((_,i)=>i!==15)
 assert.equal(forecast(sparse,1).n,53)
 const base={week:rows.at(-1).week,total:218,unique:99}
 assert.throws(()=>calibration({...base,unique:999},rows))
 assert.throws(()=>calibration({...base,total:217},rows))
 assert.equal(calibration(undefined,rows),undefined)
 assert.doesNotMatch(annual(rows).html,/Szacowana liczba/)
 const html=annual(sparse,calibration(base,rows)).html
 assert.match(html,/Szacowana liczba/)
 assert.match(html,/2027 · sty · II/)
 assert.equal(html.match(/<rect /g).length,61)
 assert.equal(html.match(/stroke-width="4"/g).length,59)
})

import {summarize,listings} from './adapters/testing.mjs'
test('Warsaw calendar horizons, survivor windows, duplicate and coverage gates',()=>{
 const now=Date.parse('2026-03-26T14:00:00Z')
 const a=listings('"publishedAt":"2026-03-25T10:00:00Z","expiredAt":"2026-04-02T21:59:59Z","guid":"abcdefgh","multilocation":[{"slug":"a"},{"slug":"b"}]')[0]
 const b={...a,guid:'other-id',start:now-10*86400000,end:a.end+1000}
 const m=summarize([a,b],4,now,null,true)
 assert.deepEqual([m.unique,m.expires7,m.expires14,m.incoming7,m.incoming14],[2,1,2,1,2])
 for(const rows of [[a],[a,a],[a,{...b,end:NaN}]]){
  assert.equal(summarize(rows,4,now,null,true).expires7,undefined)
 }
 assert.equal(summarize([a],2,now,null,true).incoming7,undefined)
 assert.equal(summarize([a,b],4,now).complete,false)
})

test('multi-year imports keep 43 legacy samples, gaps, calibration and source files',async t=>{
 const dir=await adapterDir(t),file=join(dir,'history.json')
 const legacy=join(dir,'career-archive-2026.json'),next=join(dir,'career-archive-2027.json')
 const rows=Array.from({length:43},(_,i)=>({week:'2026-'+String(1+Math.floor(i/4)).padStart(2,'0')+'-'+(i%4+1),qa:100+i}))
 const uniqueBase={week:rows[0].week,total:100,unique:40}
 const original=JSON.stringify({archive:rows,uniqueBase})
 await writeFile(legacy,original)
 const read=()=>prepare(file,false,new AbortController().signal)
 const old=await read()
 assert.equal(old.data.archive.length,43)
 const late={week:'2027-01-3',qa:0}
 await writeFile(next,JSON.stringify({archive:[late,{week:'2027-01-1',qa:10},late]}))
 await writeFile(join(dir,'career-archive.json'),JSON.stringify({archive:[{week:'2028-01-1',qa:23}]}))
 const draft=await read()
 assert.equal(draft.data.archive.length,46)
 assert.deepEqual(draft.uniqueBase,uniqueBase)
 assert.deepEqual(draft.data.archive.at(-2),late)
 const html=render(combined({},draft.data,draft.uniqueBase))
 assert.match(html,/2026–2028/)
 assert.match(html,/2027 · sty · III/)
 assert.equal(html.match(/<svg/g).length,3)
 await draft.commit()
 assert.equal(await readFile(legacy,'utf8'),original)
 await writeFile(next,JSON.stringify({archive:[{...rows[0],qa:99}]}))
 await assert.rejects(read,/Conflicting/)
})
