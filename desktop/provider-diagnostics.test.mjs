import test from 'node:test'
import assert from 'node:assert/strict'
import {provider} from './agent-provider.cjs'
import {view} from './ui/agent-contract.js'
const model='gpt-6.3-astra'
const input={tools:[],goal:'Test'}
const run=(request,signal=new AbortController().signal)=>provider({model,key:'synthetic',input},signal,request)
const response=(body,status=200)=>new Response(body,{status})
const valid={model,status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{"action":"limited","skill":"","text":"Test"}'}]}],usage:{input_tokens:1,output_tokens:2}}
for(const [status,error] of [[400,'provider_http'],[401,'provider_denied'],[403,'provider_denied'],[404,'model_unavailable'],[429,'rate_limit'],[500,'provider_http']]){
 test('HTTP '+status,async()=>assert.deepEqual(await run(async()=>response('synthetic',status)),{error}))
}
for(const [name,body,error] of [['invalid JSON','{','provider_response_json'],['incomplete',JSON.stringify({...valid,status:'incomplete'}),'provider_incomplete'],['invalid shape',JSON.stringify({...valid,output:[] }),'provider_response_shape'],['invalid decision',JSON.stringify({...valid,output:[{type:'message',content:[{type:'output_text',text:'{'}]}]}),'provider_decision_json'],['oversize','x'.repeat(512001),'provider_response_size']]){
 test(name,async()=>assert.deepEqual(await run(async()=>response(body)),{error}))
}
test('connection failure does not leak exception',async()=>assert.deepEqual(await run(async()=>{throw Error('synthetic secret')}),{error:'provider_connection'}))
test('cancelled request',async()=>{const c=new AbortController();c.abort();assert.deepEqual(await run(async()=>{throw Error('abort')},c.signal),{error:'cancelled'})})
test('valid response',async()=>assert.deepEqual(await run(async()=>response(JSON.stringify(valid))),{decision:{action:'limited',skill:'',text:'Test'},usage:{prompt_tokens:1,completion_tokens:2}}))
test('diagnostic survives contract',()=>assert.deepEqual(view({status:'blocked',reason:'provider_response_json'}),{status:'blocked',reason:'provider_response_json'}))
