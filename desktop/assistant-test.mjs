import test from 'node:test'
import assert from 'node:assert/strict'
import {manager,authorize,auditSummary,qaSummary} from './ui/assistant-core.js'
test('profile allowlists, disabled and emergency',()=>{
 for(const args of [['qa','audit'],['security','map'],['security','custom'],['security','plan'],['missing','watch'],['__proto__','watch']])assert.throws(()=>authorize(...args,true,false))
 assert.throws(()=>authorize('qa','plan',false,false))
 assert.throws(()=>authorize('qa','plan',true,true))
 authorize('security','audit',true,false)
})
test('stop does not cancel the other profile',async()=>{
 const m=manager({security:()=>1,qa:()=>2},()=>false,()=>{})
 try{
 await m.start('security','watch',true);await m.start('qa','watch',true)
 await assert.rejects(m.start('qa','watch',true))
 m.stop('qa');assert(m.running('security'));assert(!m.running('qa'))
 }finally{m.stop('security');m.stop('qa')}
})
test('discard stale response after cancel and restart',async()=>{
 let resolve,events=[]
 const m=manager({security:t=>t==='audit'?new Promise(r=>resolve=r):'fresh'},()=>false,(...e)=>events.push(e))
 const first=m.start('security','audit',true);m.stop('security')
 await assert.rejects(m.start('security','denied',true));resolve('old');await first
 await m.start('security','denied',true)
 assert.equal(events.at(-1)[3],'fresh')
})
test('fail closed when emergency stop changes during read',async()=>{
 let halted=false,result
 const m=manager({qa:()=>{halted=true;return 'discard'}},()=>halted,(_,t,status)=>result=status)
 await m.start('qa','summary',true);assert.equal(result,'Stopped')
})
test('audit exposes counts only',()=>{
 const s=auditSummary([{area:'vault',decision:'DENY',missionId:'hidden'},{area:'network',decision:'ALLOW'}],'denied')
 assert.match(s,/vault: 1/);assert.doesNotMatch(s,/hidden|network/)
})
test('QA summary reads only QA history',()=>{
 const storage={'qa-run-history:1':1,'qa-run-history:2':1,secret:1,getItem(k){assert(k.startsWith('qa-run-history:'));return k.endsWith('1')?'{"status":"Failed"}':'bad'}}
 assert.match(qaSummary(storage),/review: 1 · skipped records: 1/)
})
test('storage failure terminates monitoring',async()=>{
 let status
 const m=manager({security:()=>{throw Error('private')}},()=>false,(_,t,s)=>status=s)
 await m.start('security','watch',true);assert.equal(status,'Error');assert(!m.running('security'))
})
import {roadmap} from './ui/assistant-plan.js'
import {profiles} from './ui/assistant-core.js'
test('Skill catalogue covers all assistants with exclusive skill assignments',()=>{
 assert.equal(new Set(roadmap.map(a=>a.id)).size,10)
 assert.equal(roadmap.flatMap(a=>a.skills).length,48)
 for(const a of roadmap){
  assert.ok(a.owner && a.scope && a.name && a.goal && a.skills.length)
  for(const name of a.skills){
   const task=name==='app-inspector'?'map':name
   authorize(a.id,task,true,false)
   for(const other of roadmap)if(a!==other)assert.throws(()=>authorize(other.id,task,true,false))
   assert.throws(()=>authorize(a.id,task,false,false))
   assert.throws(()=>authorize(a.id,task,true,true))
  }
 }
})
import {skillSource} from './ui/assistant-plan.js'
test('eight repositories for non-QA profiles and no cross-profile lookup',()=>{
 const repos=new Set()
 for(const a of roadmap.slice(1)){
  const refs=a.skills.map(skill=>skillSource(a.id,skill))
  assert.equal(refs.length,a.skills.length)
  for(const [index,ref] of refs.entries()){
   const shared=['agent-permission-reviewer','dependency-report-reviewer','security-checklist-reviewer','skill-gap-detector','skill-duplicate-detector'].includes(a.skills[index])
   assert.equal(ref.repository,shared?'przemastro/asqo-skills':refs[0].repository)
  }
  assert.ok(refs.every(x=>x.pilot&&!x.draft))
  assert.equal(skillSource(a.id,'app-inspector'),null)
  for(const other of roadmap.filter(x=>x.id!==a.id))assert.equal(skillSource(other.id,a.skills[0]),null)
  repos.add(refs[0].repository)
 }
 assert.equal(repos.size,8)
 assert.equal(skillSource('qa','app-inspector').repository,'przemastro/asqo-action-skills')
})
import {bundle,revision} from './ui/radar-bundle.js'
import {validate} from './ui/skill-validator.js'
import vm from 'node:vm'
test('radar can only run on designated active profile',()=>{
 for(const id of ['qa','security','career'])assert.throws(()=>authorize(id,'ai-research-radar',true,false))
 authorize('intelligence','market-brief',true,false)
 assert.throws(()=>authorize('intelligence','energy-balance',true,false))
 assert.throws(()=>authorize('intelligence','ai-research-radar',false,false))
 assert.throws(()=>authorize('intelligence','ai-research-radar',true,true))
 authorize('intelligence','ai-research-radar',true,false)
})
test('bundled radar passes validator and extra permissions fail',async()=>{
 const skill={id:'przemastro/asqo-ai-radar-skills/ai-research-radar',revision,isolated:true,input:'radar-sources',output:'text',version:'0.2.0'}
 const invoke=(src,input,device)=>{assert.equal(device,undefined);return vm.runInNewContext(src+';run',{URL})(input)}
 for(const bad of [false,true]){
  const r=await validate(skill,async(r,v,p)=>bad&&p.endsWith('runtime.json')?bundle[p].replace('[]','["network"]'):bundle[p],invoke)
  assert.equal(r.status,bad?'FAIL':'PASS',r.reason)
 }
})
test('radar cancellation aborts pending reader',async()=>{
 let signal
 const m=manager({intelligence:(_,s)=>new Promise(resolve=>{signal=s;s.addEventListener('abort',resolve)})},()=>false,()=>{})
 const pending=m.start('intelligence','ai-research-radar',true)
 m.stop('intelligence');await pending;assert(signal.aborted)
})

test('shared queue respects priority and concurrency',async()=>{
 let release;const order=[]
 const m=manager({qa:()=>new Promise(r=>release=r),security:()=>order.push('security'),intelligence:()=>order.push('intelligence')},()=>false,()=>{},15000,1)
 const a=m.start('qa','summary',true)
 const b=m.start('security','audit',true,1)
 const c=m.start('intelligence','ai-research-radar',true,5)
 assert.equal(m.tasks().filter(t=>t.status==='queued').length,2)
 release();await Promise.all([a,b,c])
 assert.deepEqual(order,['intelligence','security'])
 assert.equal(new Set(m.history().map(t=>t.id)).size,3)
 assert(m.history().every(t=>t.status==='completed'))
})
test('queued cancellation never invokes reader',async()=>{
 let release
 const m=manager({qa:()=>new Promise(r=>release=r),security:()=>assert.fail('cancelled reader invoked')},()=>false,()=>{},15000,1)
 const a=m.start('qa','summary',true),b=m.start('security','audit',true)
 m.stop('security');await b;release();await a
 assert.equal(m.history().find(t=>t.profile==='security').status,'cancelled')
})

test('QA missions share capacity, recheck permissions and cannot use local readers',async()=>{
 let release,enabled=true,calls=0
 const jobs=manager({security:()=>new Promise(r=>release=r)},()=>false,()=>{},15000,1,{enabled:()=>enabled})
 const audit=jobs.start('security','audit',true)
 const pending=jobs.mission('map',true,()=>{calls++;return 'completed'})
 assert.equal(jobs.tasks()[1].status,'queued')
 await assert.rejects(jobs.mission('plan',true,()=>{}))
 enabled=false
 release()
 await audit
 assert.equal((await pending).status,'cancelled')
 assert.equal(calls,0)
 await assert.rejects(jobs.start('qa','map',true))
 await assert.rejects(jobs.mission('summary',true,()=>{}))
 await assert.rejects(jobs.mission('custom',false,()=>{}))
})
test('QA cancellation retains the slot until the adapter finishes and suppresses late success',async()=>{
 let signal,release
 const jobs=manager({},()=>false,()=>{})
 const pending=jobs.mission('custom',true,s=>{signal=s;return new Promise(r=>release=r)})
 jobs.stop('qa')
 assert(signal.aborted)
 assert.equal(jobs.tasks()[0].status,'cancelling')
 await assert.rejects(jobs.mission('map',true,()=>{}))
 release('completed')
 assert.equal((await pending).status,'cancelled')
 assert.equal(jobs.history().length,1)
})
test('reload restores terminal metadata only, never prompts, errors or pending work',async()=>{
 let data='invalid'
 const storage={getItem:()=>data,setItem:(_,v)=>{data=v}}
 const create=()=>manager({security:()=> 'private-result'},()=>false,()=>{},15000,3,{storage})
 const jobs=create()
 await jobs.start('security','audit',true)
 await jobs.mission('map',true,()=> 'partial')
 await jobs.mission('plan',true,()=>{throw Error('private-error')})
 await jobs.mission('custom',true,()=> 'blocked')
 assert.doesNotMatch(data,/private/)
 const restored=create()
 assert.deepEqual(restored.history(),jobs.history())
 assert.deepEqual(restored.history().map(j=>j.status),['completed','partial','failed','blocked'])
 assert.deepEqual(restored.tasks(),[])
})
test('storage quota failures do not strand a mission',async()=>{
 let errors=0
 const jobs=manager({},()=>false,()=>{},15000,1,{storage:{getItem:()=>null,setItem(){throw Error()}},storageError:()=>errors++})
 assert.equal((await jobs.mission('plan',true,()=> 'completed')).status,'completed')
 assert.equal(errors,1)
 assert(!jobs.running('qa'))
})

test('JSON pilot validation rejects unrecognized, malformed and incorrect examples',async()=>{
 const check=(name,sample,capabilities=[])=>{
  const skill={id:'example/pilots/'+name,revision:'mock',version:'0.1.0',input:'asqo-json',output:'text',isolated:true}
  const files={
   'SKILL.md':'name: '+name+'\n```json\n'+sample+'\n```',
   'runtime.json':JSON.stringify({...skill,id:name,runtime:'isolated-js-v1',entry:'run.js',capabilities}),
   'run.js':'async function run(input){return "wrong"}'
  }
  return validate(skill,async(r,v,p)=>files[p.split('/').pop()],async()=> 'wrong')
 }
 assert.equal((await check('unknown','{}')).status,'INCOMPLETE')
 assert.equal((await check('energy-balance','{')).status,'INCOMPLETE')
 assert.equal((await check('energy-balance','{}')).status,'FAIL')
 assert.equal((await check('energy-balance','{}',['network'])).status,'FAIL')
})

import {pins} from './ui/skill-pins.js'
import {prepareSkill,titles} from './ui/profile-skills.js'
test('all pinned tools have individual manager actions alongside Radar and App Inspector',()=>{
 const names=roadmap.flatMap(a=>a.skills).filter(n=>!['app-inspector','ai-research-radar','document-draft'].includes(n))
 assert.deepEqual(Object.keys(pins).sort(),names.sort())
 assert.deepEqual(Object.keys(titles).sort(),names)
 for(const {revision,blobs,digest} of Object.values(pins)){
  assert.match(revision,/^[0-9a-f]{40}$/)
  assert.equal(blobs.length,3)
  for(const hash of blobs)assert.match(hash,/^[0-9a-f]{40}$/)
  assert.match(digest,/^[0-9a-f]{64}$/)
 }
})
test('untrusted files, wrong profiles and cancelled loads never enter the worker',async()=>{
 let calls=0
 const signal=new AbortController().signal
 const files=['SKILL.md','runtime.json','run.js'].map(name=>({name,text:async()=> 'unreviewed'}))
 const load=(id,s=signal,on=true)=>prepareSkill(id,'energy-balance',files,s,()=>on,()=>{calls++})
 await assert.rejects(load('health'),/unavailable/)
 await assert.rejects(load('home',signal,false),/disabled/)
 await assert.rejects(load('home',AbortSignal.abort()),{name:'AbortError'})
 await assert.rejects(load('home'),/revision/)
 assert.equal(calls,0)
})
test('all profile readers go through the queue and preserve task ownership',async()=>{
 const calls=[]
 const readers=Object.fromEntries(roadmap.map(a=>[a.id,async name=>calls.push([a.id,name])]))
 const jobs=manager(readers,()=>false,()=>{})
 for(const {id,skills} of roadmap){
  for(const name of skills){
   if(name==='app-inspector')continue
   const row=await jobs.start(id,name,true)
   assert.equal(row.status,'completed')
   assert.deepEqual(calls.at(-1),[id,name])
   assert.equal(row.profile,id)
   await assert.rejects(jobs.start(id,name,false))
  }
 }
 assert.equal(calls.length,47)
 assert.deepEqual(jobs.history().map(j=>[j.profile,j.task]),calls.filter(([id])=>id!=='health'))
})

test('skill titles and the bundled AI Radar draft use English',async()=>{
 assert.equal(titles['energy-balance'],'Calculate the energy balance')
 assert.equal(titles['test-plan-designer'],'Design a test plan')
 const code=bundle['skills/ai-research-radar/run.js']
 const run=vm.runInNewContext(code+';run',{URL},{timeout:1000})
 const output=await run([{date:'2026-01-02',url:'https://example.org/demo',kind:'vendor',text:'Sample claim'}])
 assert.match(output,/^AI Radar · draft for review/)
 assert.match(output,/Vendor claims \(1\)/)
 assert.match(output,/No replication attempts/)
 await assert.rejects(run([]),/Provide 1 to 20 sources/)
})

test('profile text, skill actions and summaries use English',()=>{
 assert.equal(roadmap.length,10)
 assert.equal(qaSummary({}),'Saved runs: 0 · need review: 0 · skipped records: 0')
 assert.equal(auditSummary([],'audit'),'The local ASQO audit log is empty.')
 assert.throws(()=>authorize('qa','watch',false,false),/Task unavailable for this profile/)
 for(const {goal,scope,skills} of roadmap){
  assert.doesNotMatch(goal+scope,/[^\x20-\x7e·]/)
  for(const name of skills){
   if(!Object.hasOwn(pins,name))continue
   assert.match(titles[name],/^[A-Z]/)
   assert.doesNotMatch(titles[name],/[^\x20-\x7e→]/)
  }
 }
})

import {draft} from './ui/document-draft.js'
test('document drafts preserve literal input, reuse values and flag unanswered fields',()=>{
 const values=new Map([['Imię','Łukasz $& {{City}}'],['City',' ']])
 assert.deepEqual(draft('{{ Imię }} / {{Imię}} / {{City}}',values),{
  fields:['Imię','City'],missing:['City'],text:'Łukasz $& {{City}} / Łukasz $& {{City}} / {{City}}'
 })
 assert.equal(skillSource('document','document-draft').repository,'przemastro/Sandbox')
 for(const bad of ['plain','{{ }}','{{broken','{{{a}}}',Array.from({length:101},(_,i)=>'{{'+i+'}}').join('')])assert.throws(()=>draft(bad))
})
