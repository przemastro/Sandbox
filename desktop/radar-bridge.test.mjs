import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {spawn} from 'node:child_process'
import {mkdtemp,rm,writeFile,readFile,stat} from 'node:fs/promises'
import {join,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {createInterface} from 'node:readline'
import {setTimeout as delay} from 'node:timers/promises'
import {createBridge} from './radar-bridge.cjs'
import {createClient,registered} from './radar-client.cjs'
import {instancePath} from './radar-channel.cjs'
import {createRadarStore} from './radar-store.cjs'
import {setup} from './radar-setup.cjs'
import {listenForRadar} from './ui/radar.js'
import {manager} from './ui/assistant-core.js'

const base=dirname(fileURLToPath(import.meta.url))
const report='AI Radar · 23–29 Dec 2026 UTC\nPublic evidence\nMarket context\nNo data.\nCoverage and limits\nPublic feeds.'
const unix=process.platform!=='win32'
async function fixture(t){
 const home=await mkdtemp(join(tmpdir(),'asqo-'))
 const directory=join(home,'.asqo-radar')
 const store=createRadarStore(directory)
 const bridges=[]
 t.after(async()=>{
  for(const instance of bridges)await instance.close()
  await rm(home,{recursive:true,force:true})
 })
 const optIn=()=>setup(['--manual'],{store})
 const make=(send,options={})=>{
  const instance=createBridge({directory,send,...options})
  bridges.push(instance)
  return instance
 }
 const call=createClient({directory,open:()=>assert.fail('Unexpected launch')})
 return {home,directory,optIn,store,make,call}
}

test('disabled by default, safe if configuration is revoked or a channel path is occupied',{skip:!unix},async t=>{
 const {call,make,directory,store,optIn}=await fixture(t)
 const hub=make(()=>assert.fail())
 assert.equal(await hub.start(),false)
 assert.equal((await call('run')).status,'unavailable')
 await optIn()
 assert.equal(await registered(directory),true)
 await writeFile(instancePath(directory),'keep')
 await assert.rejects(hub.start())
 assert.equal(await readFile(instancePath(directory),'utf8'),'keep')
 await setup(['--disable'],{store})
 assert.equal(await registered(directory),false)
 assert.equal((await call('result')).status,'unavailable')
})

const radarChecks={connection:'connected',profile:'enabled',emergencyStop:'clear',repository:'configured',revision:'matched',approval:'approved',verification:'passed'}
test('in-flight requests join the same job; cached reports require live permission without relaunching',{skip:!unix},async t=>{
 const {call,make,directory,optIn}=await fixture(t)
 await optIn()
 let count=0
 let approval='approved'
 const hub=make(({runId,assistant})=>{
  if(assistant?.diagnose==='ai-research-radar')return void hub.reply(runId,'diagnostic',{...radarChecks,approval})
  count++;void hub.reply(runId,'running')
 })
 assert.equal(await hub.start(),true)
 assert.equal((await stat(instancePath(directory))).mode&0o777,0o600)
 assert.equal((await call('result')).status,'empty')
 const [a,b]=await Promise.all([call('run'),call('run')])
 assert.equal(count,1)
 assert.equal(a.status,'running')
 assert.equal(a.runId,b.runId)
 assert.equal((await call('result',a.runId)).status,'running')
 assert.equal(await hub.reply(randomUUID(),'completed',report),false)
 assert.equal(await hub.reply(a.runId,'completed',report),true)
 assert.equal((await call('result',a.runId)).report,report)
 approval='held'
 assert.equal((await call('result',a.runId)).status,'unavailable')
 approval='approved'
 const c=await call('run')
 assert.notEqual(a.runId,c.runId)
 assert.deepEqual(await call('result',a.runId),{status:'superseded'})
 assert.equal((await call('result')).report,undefined)
 await hub.reply(c.runId,'completed',report+' New')
 await hub.close()
 assert.equal((await call('result',c.runId)).status,'unavailable')
 assert.equal(count,2)
})

test('preflight denial never starts a job; late replies and failed reports are discarded',{skip:!unix},async t=>{
 const {make,call,optIn}=await fixture(t)
 await optIn()
 let next='busy',id
 const hub=make(({runId})=>{id=runId;if(next)void hub.reply(id,next)},{ackMs:75})
 await hub.start()
 assert.equal((await call('run')).status,'busy')
 next=null
 assert.equal((await call('run')).status,'unavailable')
 assert.equal(await hub.reply(id,'running'),false)
 next='running'
 const a=await call('run')
 assert.equal(a.status,'running')
 assert.equal(await hub.reply(a.runId,'completed','private manual notes'),false)
 assert.equal((await call('result',a.runId)).status,'failed')
 assert.equal((await call('result')).report,undefined)
})

test('a cold start can be cancelled before dispatch and follow-up reads cannot open the app',{skip:!unix},async t=>{
 const {directory,make,optIn}=await fixture(t)
 await optIn()
 const abort=new AbortController()
 let opened=0,commands=0
 const hub=make(()=>{commands++})
 const call=createClient({directory,open:async()=>{opened++;abort.abort();return hub.start()}})
 assert.equal((await call('result')).status,'empty')
 assert.equal(opened,0)
 assert.equal((await call('run',undefined,abort.signal)).status,'unavailable')
 assert.equal(opened,1)
 assert.equal(commands,0)
})

async function stdioSession(t,home){
 const child=spawn(process.execPath,[join(base,'radar-mcp.cjs')],{env:{HOME:home},stdio:['pipe','pipe','pipe']})
 t.after(()=>child.kill())
 const lines=createInterface({input:child.stdout})[Symbol.asyncIterator]()
 let id=0
 async function rpc(method,params){
  child.stdin.write(JSON.stringify({jsonrpc:'2.0',id:++id,method,params})+'\n')
  const response=JSON.parse((await lines.next()).value)
  assert.equal(response.id,id)
  assert.equal(response.error,undefined)
  return response.result
 }
 await rpc('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'asqo-test',version:'1'}})
 child.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n')
 const call=async(name,args={})=>(await rpc('tools/call',{name,arguments:args})).structuredContent
 return {rpc,call,close:()=>child.stdin.end()}
}

test('real stdio server + private mailbox + renderer queue link a command to its specific report',{skip:!unix,timeout:12000},async t=>{
 const {home,make,optIn}=await fixture(t)
 await optIn()
 let incoming,execute,release,invocations=0
 const hub=make(command=>void incoming(command))
 const host={connected:true,onRadarCommand(fn){incoming=fn},radarReply:(...args)=>hub.reply(...args)}
 const jobs=manager({intelligence:(_,signal)=>execute(signal)},()=>false,()=>{})
 const radar={voiceModel:'free',capture:model=>async()=>{
  assert.equal(model,'free')
  invocations++
  await new Promise(resolve=>{release=resolve})
  return report
 }}
 listenForRadar(host,radar,{assistant:({runId},reply)=>reply(runId,'diagnostic',radarChecks),enabled:()=>true,busy:()=>jobs.running('intelligence'),start(fn){
  execute=fn
  return jobs.start('intelligence','ai-research-radar',true)
 }})
 assert.equal(await hub.start(),true)
 const {rpc,call:command,close}=await stdioSession(t,home)
 assert.deepEqual((await rpc('tools/list',{})).tools.map(t=>t.name),['run_ai_radar','get_ai_radar_result','list_assistant_skills','request_assistant','list_assistant_profiles','diagnose_assistant','get_assistant_result','delegate_agent','get_agent_artifact','agent_status','answer_agent','evaluate_assistant'])
 const started=await command('run_ai_radar')
 assert.equal(started.status,'running')
 const args={runId:started.runId}
 assert.equal((await command('get_ai_radar_result',args)).status,'running')
 release()
 let result
 for(let i=0;i<30;i++){
  result=await command('get_ai_radar_result',args)
  if(result.status!=='running')break
  await delay(10)
 }
 assert.equal(result.status,'completed')
 assert.equal(result.report,report)
 assert.equal((await command('get_ai_radar_result',args)).runId,started.runId)
 assert.equal(invocations,1)
 assert.equal(jobs.history().length,1)
 assert.equal(jobs.history()[0].status,'completed')
 close()
})

import {validateAll,passed} from './ui/skill-validator.js'
import {sourceAllowed} from './ui/source-gate.js'

// Validate an isolated synthetic contract in memory. No remote code or model.
async function verifyFixture(meta){
 const name=meta.id.split('/').pop()
 const skill={...meta,input:'context',output:'plan'}
 const files={'SKILL.md':'name: '+name,'run.js':'async function run(input){return "Synthetic QA"}',
  'runtime.json':JSON.stringify({...skill,id:name,entry:'run.js',runtime:'isolated-js-v1',capabilities:[]})}
 await validateAll([skill],async(r,v,path)=>files[path.split('/').pop()],async()=> 'Synthetic QA',null,true)
 assert.equal(passed(skill),true)
}
import {assistantHandler,catalog,resolveRequest} from './ui/assistant-dispatch.js'

// Give diagnostics and execution independent client sessions and mailbox state.
async function assistantSession(t,options={}){
 const {home,make,optIn}=await fixture(t)
 await optIn()
 let receive
 const state={on:true,prepared:0}
 const energy=catalog.find(c=>c.skill==='energy-balance')
 const meta={id:energy.repository+'/'+energy.skill,revision:energy.revision,isolated:true,version:'1.0.0'}
 const storage={getItem:key=>storage[key]||null,setItem:(key,value)=>{storage[key]=value}}
 globalThis.localStorage=storage
 t.after(()=>delete globalThis.localStorage)
 const hub=make(command=>void receive(command))
 const host={connected:true,onRadarCommand(fn){receive=fn},radarReply:(...args)=>hub.reply(...args)}
 const readers={}
 const jobs=manager(readers,()=>false,()=>{})
 const router=assistantHandler({jobs,enabled:()=>state.on,connected:()=>true,storage,
  prepare:async()=>{state.prepared++;return {skill:meta}},
  collect:async({id,name,online})=>{
   assert.deepEqual([id,name,online],['home','energy-balance',false])
   return {state:'completed',text:'Synthetic balance 2 kWh'}
  },...options})
 Object.assign(readers,router.readers)
 listenForRadar(host,null,{assistant:router.handle,enabled:()=>false})
 assert.equal(await hub.start(),true)
 const {call,close}=await stdioSession(t,home)
 return {call,close,jobs,state,storage,router,energy,meta}
}

test('assistant inventory and live diagnostics through stdio and mailbox do not start work',{skip:!unix,timeout:60000},async t=>{
 const {call,close,jobs,state,storage}=await assistantSession(t)
 const {skills}=await call('list_assistant_skills')
 assert.deepEqual(skills,catalog)
 assert.equal(new Set(skills.map(s=>s.profile)).size,12)
 const reviewer=skills.filter(s=>s.profile==='reviewer')
 assert.deepEqual(reviewer.map(s=>s.skill).sort(),['article-review','critical-briefing'])
 for(const item of reviewer){
  assert.equal(item.mode,'approved-input')
  assert.match(item.revision,/^[0-9a-f]{40}$/)
 }
 assert.equal(skills.find(s=>s.skill==='app-inspector').mode,'unsupported')
 // Diagnostics travel through the real stdio server and private mailbox.
 const career=skills.find(c=>c.skill==='qa-market-trends')
 const releases=skills.filter(c=>c.profile==='career')
 assert.equal(releases.length,6)
 for(const item of releases){
  assert.equal(item.revision,'8a846777eb13e68b31bf1ab914da225b36a6ec0a')
  assert.equal((await call('diagnose_assistant',{skill:item.skill})).requiredRevision,item.revision)
 }
 const single=career.supportedRevisions[1]
 assert.match(single,/^[a-f0-9]{40}$/)
 storage['qa-public-sources-v1']=JSON.stringify([{name:career.repository,kind:'skills',ref:single}])
 for(const item of releases){
  const check=await call('diagnose_assistant',{skill:item.skill})
  assert.equal(check.requiredRevision,single)
  assert.equal(check.checks.revision,'matched')
  assert.equal(check.checks.verification,'required')
 }
 delete storage['qa-public-sources-v1']
 const diagnose=()=>call('diagnose_assistant',{skill:career.skill})
 let inputs=0,snapshot={}
 globalThis.desktopHost={assistantInput:async(op,id)=>{
  inputs++
  assert.equal(op,'local')
  assert.equal(id,'career')
  return snapshot
 }}
 t.after(()=>delete globalThis.desktopHost)
 const web={capability:'public-job-counters',enabled:false,connected:true,availability:'ready',jj:'ok'}
 globalThis.desktopHost.adapters=async()=>[web]
 const reportStatus=()=>call('diagnose_assistant',{skill:'qa-it-report'})
 const off=await reportStatus()
 assert.ok(off.blockers.includes('webAdapter'))
 assert.equal(off.checks.lastJustJoin,'ok')
 web.enabled=true
 web.availability='chromium_missing'
 web.jj='private/path'
 const missing=await reportStatus()
 assert.ok(missing.blockers.includes('webInstallation'))
 assert.equal(missing.checks.lastJustJoin,'unknown')
 assert.doesNotMatch(JSON.stringify(missing),/private/)
 const profiles=async()=> (await call('list_assistant_profiles')).profiles
 const readyProfiles=await profiles()
 assert.equal(readyProfiles.career,'Ready')
 assert.equal(readyProfiles.reviewer,'Ready')
 state.on=false
 const disabledProfiles=await profiles()
 assert.equal(disabledProfiles.career,'Disabled')
 assert.equal(disabledProfiles.reviewer,'Disabled')
 state.on=true
 for(const {skill} of reviewer){
  const diagnostic=await call('diagnose_assistant',{skill})
  assert.equal(diagnostic.profile,'reviewer')
  assert.equal(diagnostic.checks.sessionConsent,'not_required')
  assert.equal(diagnostic.checks.input,'unknown')
 }
 const initial=await diagnose()
 assert.equal(initial.checks.connection,'connected')
 assert.deepEqual(initial.blockers,['repository','approval','verification'])
 assert.equal(initial.checks.input,'unknown')
 const source=ref=>JSON.stringify([{name:career.repository,kind:'skills',ref}])
 storage['qa-public-sources-v1']=source('HEAD')
 assert.equal((await diagnose()).checks.revision,'mismatch')
 storage['qa-public-sources-v1']=source(career.revision)
 const key=career.repository+'/'+career.skill
 const decision=status=>JSON.stringify([[key,{status,revision:JSON.stringify([key,career.revision,'0.1.0',true])}]])
 storage['qa.chat.quarantine.v1']=decision('held')
 assert.equal((await diagnose()).checks.approval,'held')
 storage['qa.chat.quarantine.v1']=decision('approved')
 assert.equal((await diagnose()).checks.verification,'required')
 await verifyFixture({id:key,revision:career.revision,version:'0.1.0',isolated:true})
 storage['qa-safety-stop-v1']='stopped'
 const stoppedProfiles=await profiles()
 assert.equal(stoppedProfiles.career,'STOP')
 assert.equal(stoppedProfiles.reviewer,'STOP')
 assert.equal((await diagnose()).checks.emergencyStop,'active')
 delete storage['qa-safety-stop-v1']
 assert.equal(inputs,0)
 assert.equal((await diagnose()).checks.input,'missing_or_invalid')
 const configured=storage['qa-public-sources-v1']
 storage['qa-public-sources-v1']=JSON.stringify([{...JSON.parse(configured)[0],active:false}])
 assert.equal((await diagnose()).checks.repository,'inactive')
 assert.equal(sourceAllowed('career','qa-market-trends'),false)
 storage['qa-public-sources-v1']=configured
 snapshot={before:[{id:'one',title:'Private QA'}],after:[{id:'two',title:'Private QA'}]}
 const ready=await diagnose()
 assert.equal(ready.status,'checks_passed')
 assert.equal(ready.checks.input,'available')
 assert.doesNotMatch(JSON.stringify(ready),/Private QA|one"|two"/)
 assert.equal(inputs,2)
 assert.equal(state.prepared,0)
 assert.equal(jobs.history().length,0)
 assert.equal(jobs.tasks().length,0)
 close()
})

test('Polish requests through stdio, mailbox and renderer enforce consent, scope and result identity',{skip:!unix,timeout:60000},async t=>{
 const {call,close,jobs,state,storage,router,energy,meta}=await assistantSession(t)
 const request=request=>call('request_assistant',{request,shareResult:true})
 const result=runId=>call('get_assistant_result',{runId})
 const query='Podsumuj wyniki testów'
 assert.equal((await call('request_assistant',{request:query})).status,'consent_required')
 for(const q of ['Podsumuj wyniki testów i bilans energii','Nie podsumowuj wyników testów','Sprawdź to','app-inspector','ai-research-radar','../../run.js']){
  assert.equal((await request(q)).status,'clarify')
 }
 assert.equal((await request('Oblicz bilans energii')).status,'unavailable')
 for(const q of ['Sprawdź uprawnienia aplikacji','Porównaj oferty pracy','Znajdź duplikaty skilli','Pokaż notowania Nasdaq']){
  assert.equal((await request(q)).status,'unavailable')
 }
 assert.equal(state.prepared,0)
 assert.equal(jobs.history().length,0)
 const run=await request(query)
 assert.equal(run.status,'running')
 assert.equal(run.skill,'summary')
 const answer=await result(run.runId)
 assert.equal(answer.status,'completed')
 assert.match(answer.report,/Saved runs: 0/)
 assert.equal((await result(randomUUID())).status,'unavailable')
 storage['asqo.native.v1.summary']='held'
 router.revoke()
 assert.equal((await result(run.runId)).status,'unavailable')
 assert.equal((await request(query)).status,'unavailable')
 delete storage['asqo.native.v1.summary']
 state.on=false
 assert.equal((await result(run.runId)).status,'unavailable')
 assert.equal((await request(query)).status,'unavailable')
 assert.equal(jobs.history().length,1)
 state.on=true
 const balance=()=>request('Oblicz bilans energii')
 storage['qa-public-sources-v1']=JSON.stringify([{name:energy.repository,kind:'skills',ref:energy.revision}])
 assert.equal((await balance()).status,'unavailable')
 assert.equal(state.prepared,0)
 storage['qa.chat.quarantine.v1']=JSON.stringify([[meta.id,{status:'approved',revision:JSON.stringify([meta.id,meta.revision,meta.version,true])}]])
 assert.equal((await balance()).status,'unavailable')
 await verifyFixture(meta)
 assert.equal(sourceAllowed('home','energy-balance',meta),true)
 assert.equal(sourceAllowed('career','energy-balance',meta),false)
 const career=catalog.find(c=>c.skill==='qa-market-trends')
 assert.equal(sourceAllowed('home','energy-balance',{...meta,id:career.repository+'/'+career.skill}),false)
 const forged=assistant=>router.handle({runId:randomUUID(),assistant},(_,status)=>status)
 assert.equal(await forged({profile:'career',skill:'energy-balance',shareResult:true}),'unavailable')
 await assert.rejects(router.readers.career('energy-balance',new AbortController().signal))
 assert.equal(state.prepared,0)
 const homeRun=await balance()
 assert.equal(homeRun.status,'running')
 assert.equal((await result(homeRun.runId)).report,'Synthetic balance 2 kWh')
 assert.equal(state.prepared,1)
 assert.equal(await forged({lookup:homeRun.runId,profile:'career'}),'unavailable')
 assert.equal(await forged({lookup:homeRun.runId,skill:'qa-market-trends'}),'unavailable')

 await assert.rejects(router.readers.home('energy-balance',new AbortController().signal))
 const approved=storage['qa.chat.quarantine.v1']
 storage['qa.chat.quarantine.v1']=approved.replace('approved','held')
 router.revoke()
 assert.equal((await result(homeRun.runId)).status,'unavailable')
 assert.equal((await balance()).status,'unavailable')
 storage['qa.chat.quarantine.v1']=approved
 assert.equal((await result(homeRun.runId)).status,'unavailable')
 storage['qa-public-sources-v1']='[]'
 router.revoke()
 assert.equal((await result(homeRun.runId)).status,'unavailable')
 assert.equal((await balance()).status,'unavailable')
 assert.doesNotMatch(JSON.stringify(jobs.history()),/Synthetic/)
 close()
})

const reviewerIntents=[
 ['Misiek, uruchom Recenzenta','article-review'],
 ['Zrób krytyczną prasówkę','critical-briefing']
]

test('Polish reviewer requests send only the assigned skill and profile through the mailbox',{skip:!unix,timeout:12000},async t=>{
 const {home,make,optIn}=await fixture(t)
 await optIn()
 const received=[]
 const hub=make(({runId,assistant})=>{
  received.push(assistant)
  void hub.reply(runId,'unavailable')
 })
 assert.equal(await hub.start(),true)
 const {call,close}=await stdioSession(t,home)
 for(const [request,skill] of reviewerIntents){
  const reply=await call('request_assistant',{request,shareResult:true})
  assert.equal(reply.status,'unavailable')
  assert.deepEqual(received.splice(0),[{profile:'reviewer',skill,shareResult:true}])
 }
 close()
})

test('Polish intents select fixed capabilities across profiles',()=>{
 for(const [text,skill] of [
  ...reviewerIntents,
  ['Pokaż odrzucone działania','denied'],['Podsumuj wyniki testów','summary'],
  ['Porównaj oferty pracy','qa-job-monitor'],['Znajdź duplikaty skilli','skill-duplicate-detector'],
  ['Sprawdź uprawnienia aplikacji','permission-review'],['Oblicz bilans energii','energy-balance'],
  ['Pokaż notowania Nasdaq','market-brief'],['Przypomnij o przerwie za 30 minut','activity-reminder']
 ])assert.equal(resolveRequest(text)?.skill,skill)
 assert.equal(resolveRequest('Przypomnij o przerwie za 1 minutę'),null)
})

import {provider} from './agent-provider.cjs'
import {scenarios} from './ui/delegation.js'
const model='gpt-4.1-mini'
const grants={sendData:true,allowCost:true,shareResult:true}
const goal='Przeanalizuj kierunek zmian ofert QA na Just Join IT za 7 i 14 dni.'
const agentArgs=()=>({profile:'career',goal,context:'Polska, Testing',skills:['qa-it-report'],model,maxCalls:4,requestId:randomUUID(),...grants})
async function modelSession(t){
 const item=catalog.find(c=>c.skill==='qa-it-report')
 const meta={id:item.repository+'/'+item.skill,revision:item.revision,isolated:true,version:'0.2.0'}
 const calls=[],prompts=[],actions=[],held=[],settled=[]
 const runtime={session:()=>true,key:()=> 'synthetic',model:()=>model,webReady:()=>true,
  async reserve(id){held.push(id);return id},async settle(id){settled.push(id)},
  async invoke(params,signal){
   return provider(params,signal,async(url,options)=>{
    calls.push(url)
    assert.equal(options.redirect,'error')
    if(options.method==='GET'){
     assert.equal(url,'https://api.openai.com/v1/models/'+model)
     return Response.json({id:model})
    }
    assert.equal(url,'https://api.openai.com/v1/responses')
    const body=JSON.parse(options.body)
    assert.equal(body.store,false)
    assert.equal(body.model,model)
    assert.equal(body.text.format.strict,true)
    prompts.push(JSON.parse(body.input))
    return Response.json({model,status:'completed',usage:{input_tokens:50,output_tokens:20},
     output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(actions.shift())}]}]})
   })
  },
  async hostInput(op,scope){
   assert.equal(op,'career-read')
   assert.deepEqual(scope,{profile:'career',skill:'qa-it-report',capability:'public-job-counters'})
   return {data:{samples:[{date:'2026-01-01',jj:{qa:99,it:700}},{date:'2026-01-08',jj:{qa:100,it:800}}],archive:[{week:'2026-01-1',qa:101}]}}
  }}
 const session=await assistantSession(t,{agentRuntime:runtime,prepare:async(id,name)=>{
  assert.deepEqual([id,name],['career','qa-it-report'])
  return {skill:meta,run:async data=>JSON.stringify({rows:data.samples})}
 }})
 session.storage['qa-public-sources-v1']=JSON.stringify([{name:item.repository,kind:'skills',ref:item.revision}])
 session.storage['qa.chat.quarantine.v1']=JSON.stringify([[meta.id,{status:'approved',revision:JSON.stringify([meta.id,meta.revision,meta.version,true])}]])
 await verifyFixture(meta)
 const poll=async runId=>{
  for(let i=0;i<5;i++){
   const result=await session.call('agent_status',{runId})
   if(result.status!=='running')return result
   await delay(50)
  }
  throw Error('Timed out')
 }
 return {...session,poll,runtime,calls,actions,prompts,held,settled}
}
test('model delegation via MCP stdio, scoped selection, question and same-run resumption',{skip:!unix,timeout:60000},async t=>{
 const {call,close,poll,actions,prompts,held,settled,storage,jobs}=await modelSession(t)
 actions.push({action:'use',skill:'qa-it-report',text:''},{action:'ask',skill:'',text:'Ile ofert wygaśnie i ile przybędzie?'},{action:'finish',skill:'',text:'Warunkowo spadek po tygodniu i wzrost po dwóch.'})
 const args=agentArgs()
 const start=await call('delegate_agent',args)
 assert.equal(start.status,'running')
 const {runId}=start
 const q=await poll(runId)
 assert.equal(q.status,'question')
 assert.equal(q.runId,runId)
 assert.equal(prompts[0].goal,goal)
 assert.deepEqual(prompts[0].tools.map(t=>t.id),['qa-it-report'])
 assert.equal(prompts[1].events[0].evidence.weekly.length,1)
 assert.equal(prompts[1].scenarios[0].count,null)
 const answer={...grants,runId,questionId:q.questionId,answer:'Użyj tych wartości.',flows:{asOf:'2026-01-08',expires7:5,expires14:10,incoming7:0,incoming14:16}}
 assert.equal((await call('answer_agent',{...answer,allowCost:false})).reason,'consent_required')
 assert.equal((await call('answer_agent',answer)).status,'running')
 const done=await poll(runId)
 assert.equal(done.status,'completed')
 assert.match(done.report,/95.*106/)
 assert.equal(prompts[2].events.at(-1).answer,answer.answer)
 assert.deepEqual(held,[runId,runId,runId])
 assert.deepEqual(held,settled)
 assert.equal((await call('answer_agent',answer)).reason,'invalid_request')
 assert.equal((await call('delegate_agent',args)).reason,'duplicate')
 assert.equal(jobs.history()[0].task,'agent')
 assert.doesNotMatch(JSON.stringify(jobs.history()),/Testing|Polska/)
 storage['qa.chat.quarantine.v1']='[]'
 assert.equal((await poll(runId)).reason,'source_denied')
 close()
})
test('model MCP denies cross-profile tools, silent substitution, absent consent, over-budget and fabricated conclusions',{skip:!unix,timeout:60000},async t=>{
 const {call,close,poll,runtime,calls,actions,prompts}=await modelSession(t)
 const start=extra=>call('delegate_agent',{...agentArgs(),...extra})
 assert.equal((await start({sendData:false})).reason,'consent_required')
 assert.equal((await start({shareResult:false})).reason,'consent_required')
 assert.equal((await start({profile:'home'})).reason,'unsupported_profile')
 assert.equal((await start({model:'gpt-4.1'})).reason,'model_changed')
 runtime.session=()=>false
 assert.equal((await start()).reason,'session_disabled')
 runtime.session=()=>true
 assert.equal(calls.length,0)
 actions.push({action:'use',skill:'energy-balance',text:''})
 assert.equal((await poll((await start()).runId)).reason,'invalid_action')
 actions.push({action:'use',skill:'qa-it-report',text:''},{action:'finish',skill:'',text:'Zmyślony wzrost.'})
 const limited=await poll((await start()).runId)
 assert.equal(limited.status,'limited')
 assert.doesNotMatch(limited.report,/Zmyślony/)
 runtime.reserve=async()=>{throw Error()}
 assert.equal((await poll((await start()).runId)).reason,'budget')
 assert.equal(prompts.length,3)
 runtime.invoke=async()=>({error:'provider_denied'})
 assert.equal((await poll((await start()).runId)).reason,'provider_denied')
 close()
})
test('absent observations, mismatched dates and contradictory expirations never become zero',()=>{
 const row={date:'2026-01-01',jj:{qa:10}}
 for(const f of [undefined,{asOf:'2025-12-31',incoming7:0,expires7:0},{asOf:row.date,expires7:11,incoming7:0}])
  assert.equal(scenarios(row,f)[0].count,null)
})

test('agent session can revoke a waiting question and forbids unapproved refresh',{skip:!unix,timeout:60000},async t=>{
 const {call,close,poll,actions,runtime,prompts,jobs}=await modelSession(t)
 const start=()=>call('delegate_agent',agentArgs())
 actions.push({action:'refresh',skill:'qa-it-report',text:''})
 assert.equal((await poll((await start()).runId)).reason,'invalid_action')
 actions.push({action:'use',skill:'qa-it-report',text:''},{action:'ask',skill:'',text:'Jaka data?'})
 const q=await poll((await start()).runId)
 assert.equal(q.status,'question')
 assert.equal(jobs.running('career'),true)
 assert.equal((await call('agent_status',{runId:q.runId,cancel:true})).reason,'cancelled')
 await delay(25)
 assert.equal(jobs.running('career'),false)
 assert.equal((await call('answer_agent',{...grants,runId:q.runId,questionId:q.questionId,answer:'dzisiaj'})).reason,'invalid_request')
 runtime.key=()=>''
 assert.equal((await start()).reason,'vault_locked')
 assert.equal(prompts.length,3)
 close()
})
test('provider rejects unknown models, API denial and unexpected substitution without a fallback',async()=>{
 const signal=new AbortController().signal
 const params={model,key:'mock',input:{tools:[{id:'qa-it-report'}]}}
 let attempts=0
 const call=async(status,value)=>{attempts++;return Response.json(value,{status})}
 assert.equal((await provider({...params,model:'other'},signal,()=>call(200,{}))).error,'model_unavailable')
 assert.equal(attempts,0)
 for(const [code,reason] of [[401,'provider_denied'],[403,'provider_denied'],[404,'model_unavailable'],[429,'rate_limit'],[500,'provider_http']]){
  assert.equal((await provider(params,signal,()=>call(code,{}))).error,reason)
 }
 assert.equal((await provider(params,signal,()=>call(200,{model:'gpt-4.1'}))).error,'model_unavailable')
 assert.equal(attempts,6)
})

test('same delegation engine runs the Home skill chosen by the model and blocks after session revocation',{skip:!unix,timeout:60000},async t=>{
 let granted=true
 const seen=[]
 const rt={session:()=>granted,key:()=> 'fixture-key',model:()=>model,
  async reserve(){return {}},async settle(){},
  async invoke({input}){
   if(!input)return {ok:true}
   seen.push(structuredClone(input))
   return {decision:input.events.length?{action:'finish',skill:'',text:'Bilans energii wynosi 2 kWh.'}:{action:'use',skill:'energy-balance',text:''}}
  }}
 const {call,close,storage,energy,meta,state,router}=await assistantSession(t,{agentRuntime:rt})
 storage['qa-public-sources-v1']=JSON.stringify([{name:energy.repository,kind:'skills',ref:energy.revision}])
 storage['qa.chat.quarantine.v1']=JSON.stringify([[meta.id,{status:'approved',revision:JSON.stringify([meta.id,meta.revision,meta.version,true])}]])
 await verifyFixture(meta)
 const {runId}=await call('delegate_agent',{...agentArgs(),goal:'Porównaj produkcję i zużycie energii',context:'Próbka',profile:'home',skills:['energy-balance']})
 const result=await call('agent_status',{runId})
 assert.equal(result.status,'completed')
 assert.equal(state.prepared,1)
 assert.equal(seen[1].events[0].evidence,'Synthetic balance 2 kWh')
 granted=false
 router.revoke()
 assert.equal((await call('agent_status',{runId})).reason,'revoked')
 close()
})
test('model-selected authorized adapter and single seven-day horizon with real zeros',{skip:!unix,timeout:60000},async t=>{
 const {call,close,poll,actions,runtime,prompts}=await modelSession(t)
 const read=runtime.hostInput
 let reads=0
 runtime.hostInput=async(op,scope)=>{
  assert.equal(op,'career-refresh')
  reads++
  const {listings,...grant}=scope;assert.equal(listings,true);return read('career-read',grant)
 }
 actions.push({action:'refresh',skill:'qa-it-report',text:''},{action:'finish',skill:'',text:'Bez zmiany w tym scenariuszu.'})
 const a=await call('delegate_agent',{...agentArgs(),goal:'Policz scenariusz na 7 dni',refresh:true,flows:{asOf:'2026-01-08',expires7:0,incoming7:0}})
 const result=await poll(a.runId)
 assert.equal(result.status,'completed')
 assert.equal(reads,1)
 assert.equal(prompts[1].events[0].evidence.changes[0].change,1)
 assert.equal(prompts[1].events[0].evidence.changes[1].change,null)
 assert.deepEqual(prompts[1].scenarios,[{days:7,expires:0,incoming:0,count:100}])
 close()
})

test('Career selects refresh and receives distinct listing evidence without user flows',{skip:!unix,timeout:60000},async t=>{
 const {call,close,poll,actions,runtime,prompts}=await modelSession(t)
 const read=runtime.hostInput
 runtime.hostInput=async(op,{listings,...scope})=>{
  assert.equal(op,'career-refresh')
  assert.equal(listings,true)
  return {...await read('career-read',scope),market:{complete:true,total:100,unique:60,asOf:'2026-01-08',activePublications:[6,4],expires7:10,expires14:20,incoming7:5,incoming14:10,range7:[4,6],range14:[8,12],remaining7:50,remaining14:40}}
 }
 actions.push({action:'refresh',skill:'qa-it-report',text:''},{action:'finish',skill:'',text:'Scenariusz spadkowy.'})
 const result=await poll((await call('delegate_agent',{...agentArgs(),refresh:true})).runId)
 assert.equal(result.status,'completed')
 assert.match(result.report,/Unikalne/)
 assert.equal(prompts[1].userFlows,undefined)
 assert.deepEqual(prompts[1].scenarios.map(x=>x.count),[55,50])
 actions.push({action:'refresh',skill:'qa-it-report',text:''},{action:'limited',skill:'',text:'Brakuje IT za poprzedni rok. Możliwa stabilizacja.'})
 const annual=await poll((await call('delegate_agent',{...agentArgs(),goal:'Porównaj lata QA i IT i prognozuj przyszły rok',refresh:true})).runId)
 assert.match(annual.report,/Brakuje IT/)
 assert.equal(prompts[3].events[0].evidence.annual[0].days,2)
 assert.equal(prompts[3].scenarios,undefined)
 close()
})

import {validate as decisionRule,options as decisionOptions} from './ui/decision.js'
import {privateText as sensitive,view as agentView} from './ui/agent-contract.js'
test('decision rules and schema options share evidence, scope and limit boundaries',()=>{
 const input={tools:[{id:'a'},{id:'b'},{id:'c'}],events:[],callsRemaining:3,requirement:'history'}
 const check=(action,skill='',text='')=>decisionRule({action,skill,text},input,'private-marker',sensitive)
 assert.equal(decisionRule({},input,'key',sensitive),'shape')
 assert.equal(check('execute'),'unknown_action')
 assert.equal(check('refresh','a'),'refresh_denied')
 assert.equal(check('use','other'),'scope')
 assert.equal(check('use'),'missing_skill')
 assert.equal(check('use','a','comment'),'tool_text')
 assert.equal(check('use','a','private-marker'),'unsafe_text')
 assert.equal(check('ask','','why'),'premature_question')
 assert.equal(check('finish','','done'),'missing_evidence')
 assert.equal(check('limited','a','report'),'unexpected_skill')
 assert.equal(check('limited'),'empty_text')
 assert.equal(check('limited','','x'.repeat(5501)),'long_text')
 assert.deepEqual(decisionOptions(input).actions,['limited','use'])
 input.events.push({skill:'a'},{question:'one'},{question:'two'})
 assert.equal(check('ask','','why'),'question_limit')
 assert.equal(check('use','a'),'repeated_skill')
 input.events.push({skill:'b'},{skill:'c'})
 assert.equal(check('use','a'),'tool_limit')
 input.callsRemaining=1
 assert.equal(check('ask','','why'),'final_call')
 assert.deepEqual(decisionOptions(input),{actions:['limited','finish'],skills:[]})
 for(const decision of [{rule:'scope',call:7},{rule:'__proto__',call:1},{rule:'secret',call:2}]){
  assert.equal(agentView({status:'blocked',reason:'invalid_action',decision}).decision,undefined)
 }
})

test('MCP decision correction stays in one run, spends only approved calls and never repeats tools',{skip:!unix,timeout:60000},async t=>{
 const {call,close,poll,actions,runtime,prompts,held,settled}=await modelSession(t)
 const read=runtime.hostInput
 let reads=0
 runtime.hostInput=(...a)=>{reads++;return read(...a)}
 const use={action:'use',skill:'qa-it-report',text:''}
 const finish={action:'finish',skill:'',text:'Porównanie.'}
 const run=async maxCalls=>poll((await call('delegate_agent',{...agentArgs(),goal:'Porównaj lata QA',maxCalls})).runId)
 actions.push(use,use,finish)
 const result=await run(3)
 assert.equal(result.status,'completed')
 assert.equal(result.decision.rule,'repeated_skill')
 assert.equal(result.decision.call,2)
 assert.equal(reads,1)
 assert.equal(new Set(held).size,1)
 assert.equal(held.length,3)
 assert.deepEqual(held,settled)
 assert.deepEqual(prompts[2].correction.allowed,{actions:['limited','finish'],skills:[]})
 actions.push(use,use)
 const exhausted=await run(2)
 assert.equal(exhausted.reason,'invalid_action')
 assert.deepEqual(exhausted.decision,{stage:'limit',rule:'final_call',message:'Last call cannot start a tool or question.',call:2})
 assert.equal(reads,2)
 actions.push({...use,text:'discard-this'},finish)
 const twice=await run(4)
 assert.equal(twice.decision.rule,'missing_evidence')
 assert.equal(twice.decision.call,2)
 assert.doesNotMatch(JSON.stringify([prompts,twice]),/discard-this/)
 actions.push({...finish,text:'synthetic'})
 const denied=await run(4)
 assert.equal(denied.decision.rule,'unsafe_text')
 assert.equal(denied.decision.call,1)
 assert.doesNotMatch(JSON.stringify(denied),/synthetic/)
 let reserves=0
 runtime.reserve=async()=>{if(++reserves>1)throw Error('budget');return 'hold'}
 actions.push(finish)
 assert.equal((await run(4)).reason,'budget')
 assert.equal(prompts.length,9)
 assert.equal(reads,2)
 close()
})

test('MCP distinguishes registration, missing instance, exited process and mailbox timeout',{skip:!unix,timeout:30000},async t=>{
 const {home,directory,optIn}=await fixture(t)
 const {call,close}=await stdioSession(t,home)
 const probe=async()=> (await call('diagnose_assistant',{skill:'qa-it-report'})).issue
 assert.equal(await probe(),'registration_unavailable')
 await optIn()
 assert.equal(await probe(),'no_instance')
 const put=pid=>writeFile(instancePath(directory),JSON.stringify({session:randomUUID(),pid}),{mode:0o600})
 const child=spawn(process.execPath,['-e',''])
 await new Promise(resolve=>child.once('exit',resolve))
 await put(child.pid)
 assert.equal(await probe(),'process_exited')
 await put(process.pid)
 assert.equal(await probe(),'response_timeout')
 close()
})

test('delegation preflight and incomplete usage travel through real local MCP without retry',{skip:!unix,timeout:30000},async t=>{
 const {call,close,poll,runtime,jobs,held}=await modelSession(t)
 let calls=0
 const settlements=[]
 runtime.settle=async(...args)=>{settlements.push(args)}
 runtime.budget=async()=> 'minimum_available'
 runtime.vault=()=> 'locked'
 runtime.hostInput=async op=>{assert.equal(op,'career-check');return 'weekly_only'}
 const probe=()=>call('diagnose_assistant',{skill:'qa-it-report',delegation:true})
 const locked=await probe()
 assert.ok(locked.blockers.includes('vault'))
 assert.equal(locked.checks.savedInput,'weekly_only')
 assert.equal(locked.checks.budget,'minimum_available')
 assert.equal(locked.checks.providerAccess,'unknown')
 assert.equal(locked.checks.agentSession,'granted')
 assert.equal(held.length,0)
 assert.equal(jobs.history().length,0)
 runtime.vault=()=> 'available'
 runtime.invoke=(params,signal)=>provider(params,signal,async(url,o)=>{
  if(o.method==='GET')return Response.json({id:model})
  calls++
  return Response.json({model,status:'incomplete',incomplete_details:{reason:'max_output_tokens'},usage:{input_tokens:10,output_tokens:20},error:'private data'})
 })
 const {runId}=await call('delegate_agent',agentArgs())
 const result=await poll(runId)
 assert.equal(result.reason,'provider_incomplete')
 assert.equal(result.api.code,'max_output_tokens')
 assert.equal(result.api.call,1)
 assert.equal(result.api.accounting,'usage_confirmed')
 assert.equal(calls,1)
 assert.equal(settlements.length,1)
 assert.equal(settlements[0][1].completion_tokens,20)
 assert.deepEqual(jobs.history()[0].api,result.api)
 assert.doesNotMatch(JSON.stringify(result),/private data/)
 runtime.invoke=async({input})=>input?{error:'provider_timeout',detail:{attempted:true,stage:'provider_connection',code:'provider_timeout'}}:{ok:true}
 const timeout=await poll((await call('delegate_agent',agentArgs())).runId)
 assert.equal(timeout.api.accounting,'unknown')
 assert.equal(settlements.length,1)
 runtime.invoke=async({input})=>input?{error:'revoked',detail:{attempted:false,stage:'ipc',code:'revoked'}}:{ok:true}
 const denied=await poll((await call('delegate_agent',agentArgs())).runId)
 assert.equal(denied.api.accounting,'not_sent')
 assert.equal(settlements.length,2)
 assert.equal(settlements[1][2],true)
 close()
})

test('cancel after dispatch accounts for returned usage once and cannot publish a result',{skip:!unix,timeout:30000},async t=>{
 const {call,close,runtime,jobs,settled}=await modelSession(t)
 let finish
 runtime.invoke=async({input})=>input?new Promise(resolve=>{finish=resolve}):{ok:true}
 const {runId}=await call('delegate_agent',agentArgs())
 for(let i=0;i<50&&!finish;i++)await delay(10)
 assert.equal(typeof finish,'function')
 await call('agent_status',{runId,cancel:true})
 finish({usage:{prompt_tokens:2,completion_tokens:3},decision:{action:'limited',skill:'',text:'private'}})
 await delay(50)
 assert.equal(settled.length,1)
 const row=jobs.history()[0]
 assert.equal(row.status,'cancelled')
 assert.equal(row.api.accounting,'usage_confirmed')
 assert.doesNotMatch(JSON.stringify(row),/private/)
 close()
})

test('delegated archive-only review uses verified source and separate weekly years',{skip:!unix,timeout:30000},async t=>{
 const {call,close,poll,runtime,actions,prompts}=await modelSession(t)
 runtime.hostInput=async op=>{
  assert.equal(op,'career-read')
  return {data:{samples:[],archive:[{week:'2026-12-5',qa:12},{week:'2027-01-2',qa:0}]}}
 }
 actions.push({action:'use',skill:'qa-it-report',text:''},{action:'limited',skill:'',text:'Brak pomiarów dziennych.'})
 const result=await poll((await call('delegate_agent',{...agentArgs(),goal:'Porównaj lata w archiwum'})).runId)
 assert.equal(result.status,'limited')
 const evidence=prompts[1].events[0].evidence
 assert.deepEqual(evidence.weeklyAnnual,[{year:'2026',observations:1,meanQA:12},{year:'2027',observations:1,meanQA:0}])
 assert.deepEqual(evidence.daily,[])
 close()
})

test('Career inventory through MCP, authorized refresh, restart and consented recall without web',{skip:!unix,timeout:30000},async t=>{
 const {call,close,poll,runtime,prompts,actions,calls,state}=await modelSession(t)
 const {careerHost}=await import('./career/host.mjs')
 const {prepare,today}=await import('./career/history.mjs')
 const dir=await mkdtemp(join(tmpdir(),'career-memory-'))
 t.after(()=>rm(dir,{recursive:true,force:true}))
 const file=join(dir,'history.json'),disk=join(dir,'career-scans-v1.json')
 let network=0,host
 const reset=()=>{host=careerHost(file,join(dir,'unused'),async()=>{
  network++
  return {date:today(),jj:{it:150,qa:75},market:{asOf:today(),total:75,unique:36,complete:true,activePublications:[6,4],observedExpiry7:6,observedExpiry14:10,raw:'private text'}}
 },true)}
 reset()
 runtime.inventory=async signal=>{
  try{
   const {evidence}=await prepare(file,false,signal)
   return {state:'daily',inventory:evidence.inventory}
  }catch{return 'no_history'}
 }
 runtime.hostInput=async(op,scope,signal)=>{
  assert.equal(scope.profile,'career')
  assert.equal(scope.skill,'qa-it-report')
  if(op==='career-check')return runtime.inventory(signal)
  return host(op,op==='career-remember'?scope:'career',signal)
 }
 const probe=()=>call('diagnose_assistant',{skill:'qa-it-report',delegation:true})
 const run=async extra=>poll((await call('delegate_agent',{...agentArgs(),...extra})).runId)
 assert.equal((await probe()).checks.savedInput,'no_history')
 assert.equal(calls.length,0)
 actions.push({action:'refresh',skill:'qa-it-report',text:''})
 assert.equal((await run({refresh:false})).reason,'invalid_action')
 assert.equal(network,0)
 await assert.rejects(readFile(disk),/ENOENT/)
 const plan=action=>actions.push({action,skill:'qa-it-report',text:''},{action:'finish',skill:'',text:'Porównanie.'})
 plan('refresh')
 assert.equal((await run({refresh:true})).status,'completed')
 const from='2020-12-30',to='2021-01-07'
 await writeFile(join(dir,'career-evidence.json'),JSON.stringify({
  observations:[{metric:'unique',date:from,value:50},{metric:'unique',date:to,value:40}],
  forecasts:[{metric:'unique',issued:from,target:to,value:41}],
  lessons:[{metric:'unique',from,to,finding:'decrease',status:'verified'}]
 }))
 reset()
 assert.equal(network,1)
 const before=calls.length
 const report=await probe()
 assert.equal(report.checks.inventory.unique.count,3)
 assert.equal(report.checks.inventory.forecasts,3)
 assert.doesNotMatch(JSON.stringify(report),/private text|activePublications/)
 assert.equal((await call('delegate_agent',{...agentArgs(),sendData:false})).reason,'consent_required')
 assert.equal(calls.length,before)
 plan('use')
 assert.equal((await run({refresh:false})).status,'completed')
 assert.equal(network,1)
 assert.equal(prompts.at(-2).saved.inventory.scans.count,1)
 assert.equal(prompts.at(-1).events[0].evidence.memory.scans[0].unique,36)
 assert.equal(prompts.at(-1).scenarios[0].count,35)
 const memory=prompts.at(-1).events[0].evidence.memory
 assert.equal(memory.lessons[0].finding,'decrease')
 assert.equal(memory.scores[0].horizon,8)
 assert.equal(memory.scores[0].mae,1)
 assert.doesNotMatch(JSON.stringify(prompts),/private text/)
 state.on=false
 assert.equal((await probe()).checks.inventory,undefined)
})

test('illustrated Career through stdio MCP reassembles immutable HTML and checks every read',{skip:!unix,timeout:60000},async t=>{
 const {call,close,poll,runtime,prompts,actions,held}=await modelSession(t)
 const {careerHost}=await import('./career/host.mjs')
 const {artifacts}=await import('./career/illustrated.mjs')
 const {createHash}=await import('node:crypto')
 const dir=await mkdtemp(join(tmpdir(),'asqo-illustrated-'))
 const store=artifacts(dir)
 t.after(async()=>{store.clear();await rm(dir,{recursive:true,force:true})})
 const file=join(dir,'history.json')
 const archive=Array.from({length:60},(_,i)=>({week:'2025-'+String(1+Math.floor(i/5)).padStart(2,'0')+'-'+(i%5+1),qa:Math.round(710+i*6+104*Math.sin(i/6)+36*Math.cos(i/2))})).filter((_,i)=>i%5!==4||i===59).slice(-43)
 const samples=Array.from({length:45},(_,i)=>({date:new Date(Date.UTC(2025,10,17+i)).toISOString().slice(0,10),jj:{it:16000+i*35,qa:810+i*3}}))
 await writeFile(file,JSON.stringify({samples,archive}))
 await writeFile(join(dir,'career-archive.json'),JSON.stringify({archive:[],uniqueBase:{week:archive.at(-1).week,total:archive.at(-1).qa,unique:510}}))
 await writeFile(join(dir,'career-evidence.json'),JSON.stringify({observations:samples.slice(-6).map((s,i)=>({date:s.date,metric:'unique',value:448+i*9})),forecasts:[{metric:'qa',issued:'2025-12-17',target:'2025-12-31',value:919}]}))
 let reads=0
 runtime.hostInput=async(op,scope,signal)=>{
  assert.equal(scope.profile,'career')
  assert.equal(scope.skill,'qa-it-report')
  if(op==='career-read'){
   reads++
   const host=careerHost(file,join(dir,'unused'),()=>assert.fail(),false,draft=>store.bind(scope.runId,draft.ticket,draft))
   return host(op,'career',signal)
  }
  return store.handle(op,scope,signal)
 }
 const args={...agentArgs(),format:'html',goal:'Przygotuj pełny raport graficzny rynku QA na tle IT.'}
 const sections=[
  {basis:'weekly',chart:'timeline',heading:'Pozycje QA w kolejnych tygodniach',finding:'Liczba pozycji wzrosła względem początku serii. Fioletowa linia pokazuje oszacowanie na podstawie jednej kalibracji.'},
  {basis:'daily',chart:'line',heading:'QA na tle całego IT',finding:'Dzienne odczyty obu liczników rosną. Różne lokalizacje tej samej oferty mogą zwiększać licznik.'},
  {basis:'unique',chart:'line',heading:'Odrębne ogłoszenia',finding:'Krótki okres bezpośrednich pomiarów nie wystarcza do ustalenia sezonowości.'}]
 actions.push({action:'use',skill:'qa-it-report',text:''},
  {action:'finish',skill:'',text:'Brak podstaw',sections:[{...sections[0],basis:'absent'}]},
  {action:'finish',skill:'',text:'PRZYKŁAD · DANE SYNTETYCZNE\nPorównanie odczytów tygodniowych i dziennych oraz projekcje dla dwóch kolejnych pozycji w kalendarzu.',sections})
 const {runId}=await call('delegate_agent',args)
 const result=await poll(runId)
 assert.equal(result.status,'completed',JSON.stringify(result))
 assert.equal(result.decision.rule,'report_reference')
 assert.equal(reads,1)
 assert.equal(held.length,3)
 assert.ok(prompts[1].report.refs.includes('weekly'))
 const {id:artifactId,bytes,sha256}=result.artifact
 assert.ok(bytes>24576)
 const get=(offset,extra={})=>call('get_agent_artifact',{runId,artifactId,offset,shareResult:true,...extra})
 assert.equal((await get(0,{shareResult:false})).reason,'consent_required')
 assert.equal((await get(0,{artifactId:randomUUID()})).status,'blocked')
 assert.equal((await get(0,{runId:randomUUID()})).status,'blocked')
 const parts=[]
 let offset=0
 do{
  const chunk=await get(offset)
  assert.equal(chunk.status,'artifact',JSON.stringify(chunk).slice(0,120))
  assert.equal(chunk.offset,offset)
  parts.push(Buffer.from(chunk.data,'base64'))
  offset=chunk.next
 }while(offset!==null)
 const buf=Buffer.concat(parts)
 assert.equal(buf.length,bytes)
 assert.equal(createHash('sha256').update(buf).digest('hex'),sha256)
 const html=buf.toString()
 assert.match(html,/43 pomiarów/)
 assert.match(html,/2026 · sty · II/)
 assert.ok(html.match(/<svg/g).length>=3)
 assert.doesNotMatch(html,/<script|NaN|Infinity|file:\/\//)
 if(process.env.ASQO_TEST_DEMO==='1')await writeFile(join(tmpdir(),'asqo-illustrated-demo.html'),buf,{flag:'wx',mode:0o600})
 runtime.session=()=>false
 assert.equal((await get(0)).status,'blocked')
 runtime.session=()=>true
 assert.equal((await get(0)).status,'blocked')
 close()
})

test('D5 real input IPC, adapter, B persistence, C multipart delivery, revocation and STOP',{skip:!unix,timeout:60000},async t=>{
 const {call,close,poll,runtime,actions,prompts,held,storage}=await modelSession(t)
 const {installInputs}=await import('./assistant-inputs.cjs')
 const {hostInput}=await import('./ui/approved-input.js')
 const {collect}=await import('./adapters/web.mjs')
 const {createHash}=await import('node:crypto')
 const dir=await mkdtemp(join(tmpdir(),'asqo-full-'))
 t.after(async()=>{delete globalThis.desktopHost;await rm(dir,{recursive:true,force:true})})
 const file=join(dir,'history.json')
 const archive=Array.from({length:60},(_,i)=>({week:'2024-'+String(1+Math.floor(i/5)).padStart(2,'0')+'-'+(i%5+1),qa:700+i}))
 await writeFile(file,JSON.stringify({samples:[],archive}))
 const handlers={},ops=[],visits=[]
 const win={webContents:{mainFrame:{url:'ok'}}}
 const frame={sender:win.webContents,senderFrame:win.webContents.mainFrame}
 const iso=n=>new Date(Date.now()+n*86400000).toISOString()
 const html=[2,10].map(n=>JSON.stringify({publishedAt:iso(-n),expiredAt:iso(n),guid:'testing-id-'+n,multilocation:[{slug:'example'}]})).join(',')
 const chromium={launch:async()=>({close:async()=>{},newPage:async()=>({
  async goto(url){visits.push(url);return {ok:()=>true,text:async()=>html}},route:async()=>{},
  url:()=>visits.at(-1),title:async()=>visits.length===1?'100 job offers':'Jobs Testing - 2 job offers',
  getByText:()=>({first:()=>({waitFor:async()=>{}})}),locator:()=>({innerText:async()=>'Testing 2'})
 })})}
 const implementations=[{id:'playwright',capability:'public-job-counters',grants:[['career','qa-it-report']],probe:()=> 'ready',
  run:(signal,report,details)=>collect(chromium,signal,report,details)}]
 installInputs({ipcMain:{handle:(k,v)=>handlers[k]=v},app:{getPath:()=>dir},resource:()=> 'index.html',connected:true,windowRef:()=>win},
  {implementations,historyFile:file,reportFile:join(dir,'unused')})
 handlers['assistant:adapters'](frame,{id:'playwright',enabled:true})
 globalThis.desktopHost={assistantInput:(op,id,key)=>{ops.push(op);return handlers['assistant:input'](frame,op,id,key)}}
 runtime.hostInput=hostInput
 runtime.inventory=signal=>hostInput('career-check',{profile:'career',skill:'qa-it-report',capability:'public-job-counters'},signal)
 const start=async refresh=>{
  actions.push({action:refresh?'refresh':'use',skill:'qa-it-report',text:''},
   {action:'finish',skill:'',text:'Porównanie.',sections:[{basis:'weekly',chart:'timeline',heading:'Archiwum',finding:'Obserwacje.'}]})
  const result=await poll((await call('delegate_agent',{...agentArgs(),format:'html',refresh})).runId)
  assert.equal(result.status,'completed',JSON.stringify(result))
  return offset=>call('get_agent_artifact',{runId:result.runId,artifactId:result.artifact.id,offset,shareResult:true})
 }
 const first=await start(true)
 assert.equal(visits.length,2)
 const saved=await readFile(join(dir,'career-scans-v1.json'),'utf8')
 assert.equal(JSON.parse(saved)[0].unique,2)
 assert.doesNotMatch(saved,/testing-id/)
 const parts=[]
 let offset=0,meta
 do{
  const c=await first(offset)
  assert.equal(c.status,'artifact')
  meta=c.artifact
  parts.push(Buffer.from(c.data,'base64'))
  offset=c.next
 }while(offset!==null)
 const buf=Buffer.concat(parts)
 assert.ok(parts.length>1)
 assert.equal(buf.length,meta.bytes)
 assert.equal(createHash('sha256').update(buf).digest('hex'),meta.sha256)
 assert.match(buf.toString(),/<svg/)
 runtime.session=()=>false
 assert.equal((await first(0)).status,'blocked')
 runtime.session=()=>true
 assert.equal((await first(0)).status,'blocked')
 const next=await start(false)
 const chunk=await next(0)
 assert.ok(chunk.next)
 assert.equal(prompts.at(-1).events[0].evidence.memory.inventory.complete,1)
 storage['qa-safety-stop-v1']='stopped'
 assert.equal((await next(chunk.next)).status,'blocked')
 delete storage['qa-safety-stop-v1']
 assert.equal((await next(chunk.next)).status,'blocked')
 assert.equal(ops.filter(op=>op==='career-remember').length,1)
 assert.equal(ops.filter(op=>op==='career-chunk').length,parts.length+1)
 assert.equal(held.length,4)
 assert.equal(visits.length,2)
 assert.equal(await readFile(join(dir,'career-scans-v1.json'),'utf8'),saved)
 close()
})
