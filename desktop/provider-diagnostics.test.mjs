import test from 'node:test'
import assert from 'node:assert/strict'
import {provider} from './agent-provider.cjs'
import {view} from './ui/agent-contract.js'
const model='gpt-6.3-astra'
const input={tools:[],goal:'Test'}
const onlyError=async promise=>{
 const result=await promise
 assert.doesNotMatch(JSON.stringify(result),/synthetic secret/)
 assert.ok(result.detail.stage)
 return {error:result.error}
}
const run=(request,signal=new AbortController().signal)=>provider({model,key:'synthetic',input},signal,request)
const response=(body,status=200)=>new Response(body,{status})
const valid={model,status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{"action":"limited","skill":"","text":"Test"}'}]}],usage:{input_tokens:1,output_tokens:2}}
for(const [status,error] of [[400,'provider_http'],[401,'provider_denied'],[403,'provider_denied'],[404,'model_unavailable'],[429,'rate_limit'],[500,'provider_http']]){
 test('HTTP '+status,async()=>assert.deepEqual(await onlyError(run(async()=>response('synthetic',status))),{error}))
}
for(const [name,body,error] of [['invalid JSON','{','provider_response_json'],['incomplete',JSON.stringify({...valid,status:'incomplete'}),'provider_incomplete'],['invalid shape',JSON.stringify({...valid,output:[] }),'provider_response_shape'],['invalid decision',JSON.stringify({...valid,output:[{type:'message',content:[{type:'output_text',text:'{'}]}]}),'provider_decision_json'],['oversize','x'.repeat(512001),'provider_response_size']]){
 test(name,async()=>assert.deepEqual(await onlyError(run(async()=>response(body))),{error}))
}
test('connection failure does not leak exception',async()=>assert.deepEqual(await onlyError(run(async()=>{throw Error('synthetic secret')})),{error:'provider_connection'}))
test('cancelled request',async()=>{const c=new AbortController();c.abort();assert.deepEqual(await onlyError(run(async()=>{throw Error('abort')},c.signal)),{error:'cancelled'})})
test('valid response',async()=>assert.deepEqual(await run(async()=>response(JSON.stringify(valid))),{decision:{action:'limited',skill:'',text:'Test'},usage:{prompt_tokens:1,completion_tokens:2}}))
test('diagnostic survives contract',()=>assert.deepEqual(view({status:'blocked',reason:'provider_response_json'}),{status:'blocked',reason:'provider_response_json'}))

import {reserve,resolveHold,balance} from './ui/device-ai.js'
import {manager} from './ui/assistant-core.js'
test('matched responses preserve valid usage without untrusted reason strings',async()=>{
 for(const [status,reason,code] of [['incomplete','max_output_tokens','max_output_tokens'],['incomplete','content_filter','content_filter'],['failed','secret','failed'],['incomplete','secret','incomplete'],[undefined,'secret','provider_response_shape']]){
  const r=await run(async()=>Response.json({...valid,status,incomplete_details:{reason}}))
  assert.equal(r.detail.code,code)
  assert.deepEqual(r.usage,{prompt_tokens:1,completion_tokens:2})
  assert.doesNotMatch(JSON.stringify(r),/secret/)
 }
 const denied=await run(async()=>Response.json({...valid,output:[{type:'message',content:[{type:'refusal',refusal:'private'}]}]}))
 assert.equal(denied.detail.code,'refusal')
 assert.doesNotMatch(JSON.stringify(denied),/private/)
 const invalid=await run(async()=>Response.json({...valid,usage:{input_tokens:2,output_tokens:1,total_tokens:1}}))
 assert.equal(invalid.detail.code,'invalid_usage')
 assert.equal(invalid.usage,undefined)
 const http=await run(async()=>response('private',429))
 assert.equal(http.detail.http,429)
 const c=new AbortController()
 c.abort()
 const cancelled=await run(()=>assert.fail(),c.signal)
 assert.equal(cancelled.detail.attempted,false)
})
test('unsettled costs count against limits and settlement is idempotent',()=>{
 const row={limits:[10000000,10000000,10000000]}
 const h=reserve(row,'job',{model,max_completion_tokens:1600})
 const state=balance(row,'job')
 assert.ok(state.pending>0)
 assert.equal(resolveHold(row,h,null),false)
 assert.deepEqual(balance(row,'job'),state)
 assert.equal(resolveHold(row,h,{prompt_tokens:2,completion_tokens:1}),true)
 assert.equal(resolveHold(row,h,{prompt_tokens:0,completion_tokens:0},true),false)
 assert.equal(row.usage[0].amount,560)
 assert.equal(balance(row,'job').pending,0)
 const second=reserve(row,'job',{model,max_completion_tokens:1600})
 assert.equal(resolveHold(row,second,{prompt_tokens:0,completion_tokens:0},true),true)
 assert.equal(second.accounting,'not_sent')
 assert.equal(second.amount,0)
})
test('agent history restores fixed per-run details and ignores raw fields',async()=>{
 let saved='[]'
 const storage={getItem:()=>saved,setItem:(_,s)=>saved=s}
 const make=()=>manager({},()=>false,()=>{},100,1,{storage})
 const m=make()
 const runId=crypto.randomUUID()
 const api={call:2,stage:'provider_response_shape',code:'content_filter',accounting:'usage_confirmed',http:200,secret:'private'}
 await m.agent('career',async()=>'blocked',()=>({runId,api,reason:'provider_incomplete',answer:'private'}))
 await m.agent('career',async()=>'completed')
 assert.doesNotMatch(saved,/private/)
 const [first,second]=make().history()
 assert.equal(first.api.code,'content_filter')
 assert.equal(first.runId,runId)
 assert.equal(second.api,undefined)
})

import {monthlyUsage} from './ui/device-ai.js'
test('model observability excludes unsent calls and separates holds and legacy billing',()=>{
 const row={limits:[10000000,10000000,10000000]}
 const make=()=>reserve(row,'private-mission',{model,max_completion_tokens:1600})
 const h=make()
 resolveHold(row,h,{prompt_tokens:2,completion_tokens:1,prompt_tokens_details:{cached_tokens:1}})
 h.elapsedMs=45
 const hold=make()
 resolveHold(row,make(),{prompt_tokens:0,completion_tokens:0},true)
 row.usage.push({day:h.day,model,pending:false,amount:44},{day:'2000-01-01',model,pending:false,amount:777})
 const [g]=monthlyUsage(row,h.day)
 assert.equal(g.calls,1)
 assert.equal(g.covered,1)
 assert.deepEqual([g.input,g.output],[2,1])
 assert.equal(g.amount,h.amount/1e7)
 assert.equal(g.pending,hold.amount/1e7)
 assert.equal(g.other,44/1e7)
 assert.deepEqual(g.ranks,[45,45,45])
 assert.equal(JSON.stringify(g).includes('private-mission'),false)
})
