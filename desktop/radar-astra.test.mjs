import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {allowedRequest} from './policy.cjs'
import {analyzeRadar,radarCap,radarCharge} from './ui/radar-astra.js'
import {radarRequest} from './ui/network-policy.js'
import {balance} from './ui/device-ai.js'
import {savedModelKey} from './ui/credential-vault.js'

const model='gpt-6.3-astra'
const report={from:'2026-03-15',to:'2026-03-21',coverage:{market:'NASDAQ Composite example.'},
 rows:[{kind:'study',url:'https://arxiv.org/abs/2603.12345',date:'2026-03-20',text:'Agents and software testing'}],
 privateManualInput:'never sent'}
const brief={findings:[{source:1,impact:'An agent can select a similarly named ticket.',limitation:'A single study.'}],
 experiment:'Verify the ID and check the other record after a reload.'}
function response(){
 return {model:model+'-2026-12-01',status:'completed',service_tier:'default',
  usage:{input_tokens:1000,output_tokens:500,total_tokens:1500,input_tokens_details:{cached_tokens:0},output_tokens_details:{reasoning_tokens:250}},
  output:[{type:'reasoning'},{type:'message',role:'assistant',content:[{type:'output_text',text:JSON.stringify(brief)}]}]}
}
function setup(t,hook=()=>{}){
 const prev=globalThis.desktopHost
 globalThis.desktopHost={connected:true}
 t.after(()=>{if(prev)globalThis.desktopHost=prev;else delete globalThis.desktopHost})
 const controller=new AbortController(),ledger={limits:[2500000,10000000,50000000]},calls=[]
 const deps={credential:()=>'synthetic',refresh:()=>{},store:async(name,change)=>{
   assert.equal(name,'ledger')
   return change(ledger)
  },request:async(op,credential,body,signal)=>{
   signal.throwIfAborted()
   assert.equal(credential,'synthetic')
   assert.equal(ledger.usage[0].pending,true)
   calls.push({op,body})
   const result=await hook(op,body)
   return result??Response.json(op==='access'?{id:model}:op==='count'?{input_tokens:1000}:response())
  }}
 return {deps,controller,ledger,calls,run:(input=report)=>analyzeRadar(input,controller.signal,deps)}
}

test('Astra sends only public excerpts and counted inputs, bills standard usage once and grounds source links',async t=>{
 const {run,ledger,calls}=setup(t)
 const text=await run()
 assert.deepEqual(calls.map(x=>x.op),['access','count','analyze'])
 const {max_output_tokens:max,stream,store,service_tier,prompt_cache_options,...counted}=calls[2].body
 assert.deepEqual(counted,calls[1].body)
 assert.equal(counted.model,model)
 assert.ok(max>=1000&&max*400+1000*80<=radarCap*1e7)
 assert.deepEqual([stream,store,service_tier,prompt_cache_options.mode],[false,false,'default','explicit'])
 assert.doesNotMatch(JSON.stringify(calls),/never sent|synthetic|https:|manualInput|previous_response_id/)
 assert.match(text,/Verify the ID/)
 assert.match(text,/https:\/\/arxiv.org\/abs\/2603.12345/)
 assert.match(text,/\$0.028/)
 assert.equal(ledger.usage[0].pending,false)
 assert.equal(ledger.usage[0].amount,280000)
 assert.equal(balance(ledger,ledger.usage[0].mission).scopes[2].spent,0.028)
 assert.doesNotMatch(JSON.stringify(ledger),/synthetic|Agents|arxiv|experiment/)
})

test('offline, locked or changed Vault, missing limits and storage failure block before a paid request',async t=>{
 const {run,ledger,calls,deps}=setup(t)
 assert.equal(savedModelKey(),'')
 globalThis.desktopHost.connected=false
 await assert.rejects(run(),/Connected/)
 globalThis.desktopHost.connected=true
 deps.credential=()=>''
 await assert.rejects(run(),/Unlock Vault/)
 deps.credential=()=>'synthetic'
 ledger.limits[2]=null
 await assert.rejects(run(),/Save positive/)
 deps.store=()=>{throw Error('private storage detail')}
 await assert.rejects(run(),/Could not verify the local budget/)
 assert.equal(calls.length,0)
})

test('a budget cut or Vault lock during preflight blocks the generation, releasing the reservation',async t=>{
 for(const change of ['limit','lock']){
  let unlocked=true
  const {run,ledger,calls,deps}=setup(t,op=>{
   if(op==='count'){
    if(change==='limit')ledger.limits[1]=1000
    else unlocked=false
   }
  })
  deps.credential=()=>unlocked?'synthetic':''
  await assert.rejects(run(),/budget|Vault/)
  assert.equal(ledger.usage[0].amount,0)
  assert.equal(calls.length,2)
 }
})

test('a smaller saved budget reduces the token limit',async t=>{
 const {run,ledger,calls}=setup(t)
 ledger.limits[0]=750000
 await run()
 const max=calls[2].body.max_output_tokens
 assert.ok(max>=1000&&max*400+1000*80<=750000)
})

test('unknown model, failed lookup, bad input counts and unaffordable inputs never trigger inference',async t=>{
 for(const [stage,value] of [['access',{id:'other'}],['access',403],['count',{}],['count',{input_tokens:-3}],['count',{input_tokens:13000}]]){
  const {run,ledger,calls}=setup(t,op=>op===stage?(value===403?new Response('private error',{status:403}):Response.json(value)):undefined)
  await assert.rejects(run(),/unavailable|verify/)
  assert.ok(calls.every(c=>c.op!=='analyze'))
  assert.equal(ledger.usage[0].amount,0)
 }
})

test('unknown delivery, wrong model, missing usage and unexpected tier retain a single hold without retry',async t=>{
 for(const item of ['timeout',{model:'different'},{usage:null},{service_tier:'fast'}]){
  const {run,ledger,calls}=setup(t,op=>{
   if(op==='analyze'){
    if(item==='timeout')throw Error('sensitive upstream message')
    return Response.json({...response(),...item})
   }
  })
  await assert.rejects(run(),e=>/remains reserved/.test(e.message)&&!e.message.includes('sensitive'))
  assert.equal(calls.length,3)
  assert.equal(ledger.usage[0].pending,true)
 }
})

test('a confirmed rejection releases the hold and masks the server body',async t=>{
 const {run,ledger,calls}=setup(t,op=>op==='analyze'?new Response('private project name',{status:429}):undefined)
 await assert.rejects(run(),e=>/quota/.test(e.message)&&!e.message.includes('private'))
 assert.equal(calls.length,3)
 assert.equal(ledger.usage[0].amount,0)
})

test('incomplete, refused or fabricated citations are rejected after recording actual consumption',async t=>{
 for(const patch of [{status:'incomplete'},{output:[]},{output:[{type:'message',role:'assistant',content:[{type:'output_text',
  text:JSON.stringify({...brief,findings:[{...brief.findings[0],source:3}]})}]}]}]){
  const {run,ledger}=setup(t,op=>op==='analyze'?Response.json({...response(),...patch}):undefined)
  await assert.rejects(run(),/No automatic retry/)
  assert.equal(ledger.usage[0].amount,280000)
  assert.equal(ledger.usage[0].pending,false)
 }
})

test('stop before dispatch releases the reservation and stop after dispatch preserves known charges',async t=>{
 for(const stage of ['count','analyze']){
  const {run,controller,ledger}=setup(t,op=>{if(op===stage)controller.abort()})
  await assert.rejects(run(),{name:'AbortError'})
  assert.equal(ledger.usage[0].amount,stage==='count'?0:280000)
 }
})

test('usage accounts once for reasoning tokens, cached text and cache writes',()=>{
 const data=response()
 data.usage.input_tokens_details={cached_tokens:100,cache_write_tokens:100,cache_write_tokens_details:{ttl_12h_tokens:50}}
 assert.equal(radarCharge(data),800*80+100*4+50*100+50*200+500*400)
 data.usage.input_tokens_details.cached_tokens=950
 assert.equal(radarCharge(data),null)
})

test('only the exact Radar endpoints and verbs are reachable in Connected mode',async t=>{
 setup(t)
 const host='https://api.openai.com/v1/'
 for(const [route,method] of [['models/'+model,'GET'],['responses/input_tokens','POST'],['responses','POST']]){
  const req={url:host+route,method,resourceType:'xhr'}
  assert.equal(allowedRequest(req,true),true)
  assert.equal(allowedRequest({...req,method:'OPTIONS'},true),true)
  assert.equal(allowedRequest(req,false),false)
  assert.equal(allowedRequest({...req,method:method==='GET'?'POST':'GET'},true),false)
  for(const suffix of ['?other=1','/other'])assert.equal(allowedRequest({...req,url:req.url+suffix},true),false)
 }
 const prev=globalThis.fetch
 t.after(()=>{globalThis.fetch=prev})
 let called=0
 globalThis.fetch=async (url,options)=>{
  called++
  assert.equal(url,host+'models/'+model)
  assert.equal(options.redirect,'error')
  assert.equal(options.credentials,'omit')
  assert.equal(options.headers.Authorization,'Bearer synthetic')
  return Response.json({})
 }
 const signal=new AbortController().signal
 await radarRequest('access','synthetic',undefined,signal)
 assert.throws(()=>radarRequest('analyze','synthetic',{model:'other'},signal))
 assert.throws(()=>radarRequest('analyze','synthetic',{model,tools:[{}]},signal))
 assert.equal(called,1)
})

test('the only Radar model chooser is in Models and paid mode is opt-in',()=>{
 const html=readFileSync(new URL('./ui/index.html',import.meta.url),'utf8')
 const models=html.split('id="models-panel"')[1].split('</section>')[0]
 assert.equal(html.split('id="radar-model"').length,2)
 assert.match(models,/<select id="radar-model"/)
 assert.match(models,/<option value="free" selected>/)
 assert.match(models,/<option value="astra">GPT-6.3 Astra/)
 assert.doesNotMatch(models.split('id="model-id"')[1].split('</select>')[0],/astra/i)
 const radar=readFileSync(new URL('./ui/radar.js',import.meta.url),'utf8')
 assert.doesNotMatch(radar,/id="radar-model"|<option value="astra"/)
 assert.match(radar,/getElementById\('radar-model'\)/)
 assert.match(radar,/href="#models"/)
 assert.doesNotMatch(radar,/submitManual|Run AI Radar|Create draft|<textarea|<button/)
 assert.match(radar,/model==='astra'\?await runRadar/)
})
