import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,writeFile,symlink,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {publicFeeds,snapshot,installInputs} from './assistant-inputs.cjs'
import {localInput,jobHistory,approvedInput} from './ui/approved-input.js'
import {schedule,due,collectTask} from './ui/routines.js'
import {manager} from './ui/assistant-core.js'
import {pins} from './ui/skill-pins.js'
import {skillSource,roadmap} from './ui/assistant-plan.js'
const yes=()=>true,no=()=>false
function store(){
 const entries=new Map()
 return {entries,getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,v),removeItem:k=>entries.delete(k)}
}
const signal=new AbortController().signal
const now=new Date('2026-03-10T00:00:00Z')
test('the only remote operations use fixed GET feeds and reject redirects, response limits and cancellation',async()=>{
 const calls=[]
 const read=publicFeeds(async(url,opts)=>{calls.push({url,opts});return new Response('body')})
 for(const name of ['jobs','market','news','papers']){
  assert.equal(await read(name,signal),'body')
  assert.equal(await read(name,signal),'body')
 }
 assert.equal(calls.length,4)
 for(const {url,opts} of calls){
  assert.match(url,/^https:\/\//);assert.equal(opts.credentials,'omit')
  assert.equal(opts.redirect,'error');assert.equal(opts.method,'GET')
  assert.equal(opts.headers.Authorization,undefined);assert.equal(opts.body,undefined)
 }
 for(const field of ['constructor','https://example.invalid','local','__proto__'])await assert.rejects(read(field,signal))
 await assert.rejects(read('jobs',AbortSignal.abort()))
 await assert.rejects(publicFeeds(async()=>new Response('x',{status:503}))('market',signal))
 await assert.rejects(publicFeeds(async()=>new Response('x'.repeat(3200000)))('market',signal))
})
test('input IPC requires the main frame and connected mode for public feeds',async()=>{
 let handler
 const window={webContents:{mainFrame:{url:'ok'}}}
 installInputs({ipcMain:{handle:(_,fn)=>handler=fn},app:{getPath:()=>tmpdir()},resource:()=> 'index.html',connected:false,windowRef:()=>window})
 const frame={sender:window.webContents,senderFrame:window.webContents.mainFrame}
 await assert.rejects(handler({...frame,senderFrame:{}},'feed','news',crypto.randomUUID()),/Denied/)
 await assert.rejects(handler(frame,'feed','news',crypto.randomUUID()),/Unsupported/)
})
test('local connector rejects path traversal, oversize files and symbolic links',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'asqo-'))
 t.after(()=>rm(dir,{recursive:true,force:true}))
 assert.deepEqual(await snapshot(dir,'qa'),{})
 await writeFile(join(dir,'qa.json'),'{"test":1}')
 assert.deepEqual(await snapshot(dir,'qa'),{test:1})
 await symlink(join(dir,'qa.json'),join(dir,'career.json'))
 for(const profile of ['career','health','../qa','__proto__'])await assert.rejects(snapshot(dir,profile))
 await writeFile(join(dir,'qa.json'),' '.repeat(256001))
 await assert.rejects(snapshot(dir,'qa'))
})
test('approval is tied to profile and code, respects opt-outs and queues only one task per profile',()=>{
 const s=store()
 const run=()=>due(s,0,yes,no,no)
 assert.equal(run().length,0)
 assert.throws(()=>schedule(s,'health','activity-reminder',false))
 assert.throws(()=>schedule(s,'privacy','breach-monitor',true))
 assert.throws(()=>schedule(s,'privacy','qa-job-fetcher',false))
 schedule(s,'career','qa-job-fetcher',true)
 schedule(s,'career','cv-job-match',true)
 assert.equal(run().length,1)
 for(const flags of [[yes,no,yes],[no,no,no],[yes,yes,no]])assert.equal(due(s,0,...flags).length,0)
 for(const [k,v] of s.entries)s.setItem(k,JSON.stringify({...JSON.parse(v),token:'outdated'}))
 assert.deepEqual(run(),[])
})
test('revocation during source read discards data, unknown version cannot start',async()=>{
 let allowed=true,called=false
 const id='home',name='cabin-readings'
 const skill={skill:{id:skillSource(id,name).repository+'/'+name,revision:pins[name].revision},run:()=>{called=true}}
 const args={id,name,skill,signal,enabled:()=>allowed,verify:()=>{},readInput:async()=>{allowed=false;return {data:{}}}}
 await assert.rejects(collectTask(args))
 allowed=true
 skill.skill.revision='old'
 await assert.rejects(collectTask(args))
 assert.equal(called,false)
})
test('the queue does not persist health tasks, result text or cancelled material',async()=>{
 const storage=store(),out=[]
 const jobs=manager({health:()=> 'private'},no,(...a)=>out.push(a),20,1,{storage})
 await jobs.start('health','activity-reminder',true)
 assert.equal(storage.entries.size,0)
 assert.throws(()=>jobs.routine('qa','plan',true,()=>{}))
 assert.equal((await jobs.routine('home','cabin-readings',true,()=>({state:'blocked',text:'redacted'}))).status,'blocked')
 let finish
 const p=jobs.routine('home','energy-balance',true,()=>new Promise(r=>finish=r))
 jobs.stop('home');finish({state:'completed',text:'private'})
 assert.equal((await p).status,'cancelled')
 assert.doesNotMatch(JSON.stringify([...storage.entries]),/private|redacted|health/)
 assert.doesNotMatch(JSON.stringify(out.slice(2)),/private/)
})
test('the adapter does not invent a current battery reading or QA evidence',()=>{
 const s={variants:[],readings:[{metric:'soc',value:33,at:'2026-03-01T10:00:00Z'}],fresh:true}
 assert.equal(localInput('home','offgrid-planner',s,now).data.fresh,false)
 s.readings.push({metric:'soc',value:58,at:'2026-03-09T18:00:00Z'})
 const data=localInput('home','offgrid-planner',s,now).data
 assert.equal(data.socPct,58);assert.equal(data.fresh,true)
 assert.ok(localInput('qa','flaky-test-analyzer',{},now,store()).missing)
})
test('remote source approval is separate and private keywords never enter public history',async()=>{
 const storage=store(),events=[]
 const jobs=JSON.stringify({jobs:[{id:3,title:'QA Engineer',category:'QA',tags:['Automation'],url:'https://remotive.com/remote-jobs/demo?private=1',description:'DO_NOT_STORE'}]})
 const read=async(op,id)=>{events.push([op,id]);return op==='local'?{known:['PRIVATE_KEYWORD']}:jobs}
 const run=online=>approvedInput('career','qa-job-fetcher',online,signal,now,storage,read)
 assert.ok((await run(false)).missing)
 assert.equal(events.length,1)
 const out=await run(true)
 assert.equal(out.data.jobs.length,1)
 assert.match(out.warning,/Remotive/)
 const frame={jobs};jobHistory(storage,frame,new Date('2026-03-11T00:00Z'))
 assert.equal(frame.previousDate,'2026-03-10')
 assert.doesNotMatch(JSON.stringify([...storage.entries]),/PRIVATE_KEYWORD|DO_NOT_STORE|private=1/)
})
test('one inactive health profile scope and unique catalogue names',()=>{
 const names=roadmap.flatMap(a=>a.skills)
 assert.equal(new Set(names).size,names.length)
 assert.deepEqual(roadmap.find(a=>a.id==='health').skills,['activity-reminder'])
 assert.equal(skillSource('health','habit-review'),null)
})

test('Reviewer reads only its approved local input and validates each mode before running',async t=>{
 const folder=await mkdtemp(join(tmpdir(),'asqo-'))
 t.after(()=>rm(folder,{recursive:true,force:true}))
 const article={title:'Trial',text:'Sample findings.'}
 const a={...article,date:'2026-03-19',url:'https://example.org/a',source:'Study A'}
 const b={...a,url:'https://example.org/b'}
 const data={'article-review':article,'critical-briefing':{articles:[a,b]}}
 await writeFile(join(folder,'reviewer.json'),JSON.stringify(data))
 const read=(op,id)=>{
  assert.deepEqual([op,id],['local','reviewer'])
  return snapshot(folder,id)
 }
 for(const [name,input] of Object.entries(data)){
  assert.deepEqual((await approvedInput('reviewer',name,false,signal,now,store(),read)).data,input)
  assert.throws(()=>schedule(store(),'reviewer',name,true))
  assert.ok(localInput('reviewer',name,{},now).missing)
 }
 for(const bad of [{}, {text:'Missing title'}, {...article,claims:[{text:'A',evidence:[{}]}]}])
  assert.ok(localInput('reviewer','article-review',{'article-review':bad},now).missing)
 for(const articles of [[a],[a,a],[a,{...b,date:'2026-02-29'}],[a,{...b,url:'https://example.org/b?private'}]])
  assert.ok(localInput('reviewer','critical-briefing',{'critical-briefing':{articles}},now).missing)
})
