import test from 'node:test'
import assert from 'node:assert/strict'
import {ollama} from './ollama.cjs'
import {selectModel} from './ui/model-selection.js'
import {deviceRequest} from './ui/device-ai.js'
import {cost,projectCost} from './ui/cost-preview.js'

const settings={provider:'ollama',mode:'manual',model:'sample:latest'}
const input={...settings,missionId:'sample',task:'load-stories',stories:['Login'],skill:'Summarize'}
const signal=new AbortController().signal
const model={name:settings.model,details:{format:'gguf'},size:100}
const run=()=>deviceRequest('/api/model-task',{method:'POST',body:JSON.stringify(input),headers:{'x-project-openai-key':'must-not-leak'}})
test('manual cloud model and pricing preserve auto defaults',()=>{
 assert.equal(selectModel({provider:'openai',mode:'manual',model:'gpt-5.4-mini'},1,0).model,'gpt-5.4-mini')
 assert.equal(cost('gpt-5.4-mini',1e6,1e6),5.25)
 assert.equal(selectModel({provider:'openai',mode:'auto',stories:[]},1,0).model,'gpt-4.1-mini')
})
test('local requires explicit model and rejects device actions',()=>{
 for(const delta of [{mode:'auto'},{model:''},{task:'execute-android'},{task:'inspect-app'},{model:'foo:cloud'}])assert.ok(selectModel({...settings,...delta},1,0).error)
 assert.equal(projectCost([{task:'load-stories',records:['a']}],settings).peak,0)
})
test('local QA runs with no network key, no ledger and no cloud request',async t=>{
 t.mock.method(globalThis,'fetch',()=>{throw Error('Network attempt')})
 globalThis.desktopHost={connected:false,ollama:async(op,id,data)=>{
  assert.equal(op,'chat')
  assert.equal(data.format.type,'object')
  assert.ok(!JSON.stringify(data).includes('must-not-leak'))
  return '{"items":["ok"]}'
 }}
 t.after(()=>delete globalThis.desktopHost)
 const result=await run()
 assert.deepEqual((await result.json()).items,['ok'])
 desktopHost.ollama=async()=>{throw Error('unavailable')}
 assert.equal((await run()).status,503)
 desktopHost.ollama=async()=>'bad json'
 assert.equal((await run()).status,422)
 assert.equal(fetch.mock.callCount(),0)
})
test('Ollama transport pins loopback and rejects cloud entries and redirects',async()=>{
 const paths=[]
 const transport=async(url,options)=>{
  assert.equal(options.redirect,'error')
  assert.ok(url.startsWith('http://127.0.0.1:11434/api/'))
  assert.ok(!options.headers.Authorization)
  const path=url.split('/').pop()
  paths.push(path)
  if(path==='tags')return Response.json({models:[model,{...model,name:'bad:cloud'},{...model,name:'remote',remote_host:'outside'}]})
  return Response.json({...model,remote_model:'cloud'})
 }
 assert.deepEqual(await ollama('list',null,signal,transport),[model.name])
 await assert.rejects(ollama('chat',{...settings,messages:[{role:'system',content:'x'},{role:'user',content:'test'}],format:{type:'object'}},signal,transport),/weights/)
 assert.deepEqual(paths,['tags','tags','show'])
})
test('loopback chat forwards the JSON schema and returns only model content',async()=>{
 const paths=[]
 const bridge=async(url,options)=>{
  const path=url.split('/').pop()
  paths.push(path)
  if(path==='tags')return Response.json({models:[model]})
  if(path==='show')return Response.json({...model,model_info:{'general.architecture':'sample'}})
  const req=JSON.parse(options.body)
  assert.equal(req.format.type,'object')
  assert.equal(req.stream,false)
  assert.equal(req.tools,undefined)
  return Response.json({done:true,message:{content:'{"items":["draft"]}'}})
 }
 const res=await ollama('chat',{...settings,messages:[{role:'system',content:'x'},{role:'user',content:'test'}],format:{type:'object'}},signal,bridge)
 assert.equal(JSON.parse(res).items[0],'draft')
 assert.deepEqual(paths,['tags','show','chat'])
})
