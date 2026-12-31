import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {manager} from './ui/assistant-core.js'
import {listenForRadar} from './ui/radar.js'

function bridge(){
 let receive,execute
 const replies=[],reads=[]
 const state={enabled:true,model:'free',ack:()=>true,read:async()=>'Public report'}
 const host={
  connected:true,
  onRadarCommand(fn){receive=fn},
  async radarReply(...args){
   replies.push(args)
   return args[1]==='running'?state.ack():true
  }
 }
 const jobs=manager({intelligence:(_,signal)=>execute(signal)},()=>false,()=>{})
 listenForRadar(host,{
  get voiceModel(){return state.model},
  capture(selected){
   reads.push([selected,state.model])
   return state.read
  }
 },{
  enabled:()=>state.enabled,
  busy:()=>jobs.running('intelligence'),
  start(fn){
   execute=fn
   return jobs.start('intelligence','ai-research-radar',state.enabled)
  }
 })
 return {host,state,replies,reads,jobs,send:receive}
}

test('only the public report from the acknowledged job reaches Codex',async()=>{
 const {send,replies,reads,jobs}=bridge()
 const runId=randomUUID()
 await send({runId,model:'astra',manual:true,input:'ignored'})
 assert.deepEqual(reads,[['free','free']])
 assert.deepEqual(replies,[[runId,'running'],[runId,'completed','Public report']])
 assert.equal(jobs.history()[0].status,'completed')
 assert.doesNotMatch(JSON.stringify(jobs.history()),/Public report/)
})

test('offline, disabled and unavailable models reject before dispatch',async()=>{
 const {host,state,send,replies,reads}=bridge()
 await send({runId:'invalid'})
 host.connected=false
 await send({runId:randomUUID()})
 host.connected=true
 state.enabled=false
 await send({runId:randomUUID()})
 state.enabled=true
 state.model=null
 await send({runId:randomUUID()})
 assert.deepEqual(replies.map(r=>r.slice(1)),[['unavailable'],['unavailable'],['unavailable']])
 assert.deepEqual(reads,[])
})

test('acknowledgement must be true and the selected model must be unchanged',async()=>{
 const {state,send,replies,reads}=bridge()
 state.ack=()=>false
 await send({runId:randomUUID()})
 state.ack=()=>{throw Error('IPC rejected')}
 await send({runId:randomUUID()})
 state.ack=()=>{state.model='astra';return true}
 await send({runId:randomUUID()})
 assert.deepEqual(replies.map(r=>r[1]),['running','running','running','unavailable'])
 assert.deepEqual(reads,[])
})

test('a local job winning the acknowledgement race cannot supply the voice response',async()=>{
 const {state,send,replies,reads,jobs}=bridge()
 let release
 state.ack=()=>{
  void jobs.routine('intelligence','ai-research-radar',true,()=>new Promise(resolve=>{release=resolve}))
  return true
 }
 const runId=randomUUID()
 await send({runId})
 assert(jobs.running('intelligence'))
 release({state:'completed',text:'Local only'})
 assert.deepEqual(replies,[[runId,'running'],[runId,'busy']])
 assert.deepEqual(reads,[])
})

test('a concurrent request is busy and Stop discards even a late public result',async()=>{
 const {state,send,replies,reads,jobs}=bridge()
 const runId=randomUUID(),other=randomUUID()
 state.read=signal=>new Promise(resolve=>signal.addEventListener('abort',()=>resolve('Late result')))
 const pending=send({runId})
 await new Promise(resolve=>setImmediate(resolve))
 await send({runId})
 await send({runId:other})
 jobs.stop('intelligence')
 await pending
 assert.deepEqual(replies,[[runId,'running'],[other,'busy'],[runId,'cancelled']])
 assert.equal(reads.length,1)
})

test('Astra failure does not retry for free or disclose error details',async()=>{
 const {state,send,replies,reads}=bridge()
 state.model='astra'
 state.read=async()=>{throw Error('Internal details')}
 const runId=randomUUID()
 await send({runId})
 assert.deepEqual(replies,[[runId,'running'],[runId,'failed']])
 assert.deepEqual(reads,[['astra','astra']])
})

import {bundle,revision} from './ui/radar-bundle.js'
import {validateAll,passed} from './ui/skill-validator.js'
import {identity} from './ui/skill-trust.js'
import {runInNewContext} from 'node:vm'
import {installManager} from './ui/assistants.js'

test('voice starts the real free manager queue without opening the Radar tile or billing',async t=>{
 const nodes=new Map(),storage=new Map(),reads=[],replies=[]
 let send
 class Element {
  dataset={}
  children=[]
  classList={toggle(){}}
  set id(id){nodes.set(id,this)}
  set innerHTML(html){
   this.markup=html
   for(const [,id] of html.matchAll(/id="([^"]+)"/g))new Element().id=id
  }
  querySelectorAll(selector){
   if(this.markup?.includes('Personal Google account')&&['button','input,textarea'].includes(selector)){
    const tags=selector==='button'?/<button\b/g:/<(?:input|textarea)\b/g
    return Array.from(this.markup.matchAll(tags),()=>new Element())
   }
   return [new Element(),Object.assign(new Element(),{parentElement:this})]
  }
  querySelector(){return new Element()}
  set textContent(value){this.children=[value]}
  get textContent(){return this.children.map(c=>typeof c==='string'?c:c.textContent).join('')}
  append(...children){this.children.push(...children)}
  replaceChildren(){this.children=[]}
  before(){}
  after(){}
  addEventListener(){}
  setAttribute(){}
 }
 for(const id of ['assistants','qa-stop-all','radar-model','radar-model-note','app-key','agent-session','mission-model-key','assistant-models'])new Element().id=id
 const day=n=>new Date(Date.now()-n*86400000).toISOString().slice(0,10)
 const host={
  connected:true,
  onRadarCommand(fn){send=fn},
  async radarReply(...args){replies.push(args);return true},
  async assistantInput(op,id){
   reads.push([op,id])
   return id==='market'?'observation_date,NASDAQCOM\n'+day(7)+',100\n'+day(0)+',103\n':''
  }
 }
 const globals={
  desktopHost:host,window:new Element(),
  document:{getElementById:id=>nodes.get(id),createElement:()=>new Element()},
  localStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)}
 }
 for(const [key,value] of Object.entries(globals)){
  const old=Object.getOwnPropertyDescriptor(globalThis,key)
  Object.defineProperty(globalThis,key,{configurable:true,value})
  t.after(()=>{if(old)Object.defineProperty(globalThis,key,old);else delete globalThis[key]})
 }
 t.mock.method(globalThis,'setInterval',()=>0)
 const network=t.mock.method(globalThis,'fetch',async()=>{throw Error('Network disabled')})
 installManager()
 await send({runId:randomUUID()})
 assert.equal(replies.pop()[1],'unavailable')
 const repo='przemastro/asqo-ai-radar-skills'
 const skill={id:repo+'/ai-research-radar',revision,version:'0.2.0',input:'radar-sources',output:'text',isolated:true}
 storage.set('qa-public-sources-v1',JSON.stringify([{name:repo,ref:revision,kind:'skills'}]))
 const setState=status=>storage.set('qa.chat.quarantine.v1',JSON.stringify([[skill.id,{status,revision:identity(skill)}]]))
 setState('approved')
 await send({runId:randomUUID()})
 assert.equal(replies.pop()[1],'unavailable')
 await validateAll([skill],async(r,v,path)=>bundle[path],async(code,input)=>runInNewContext(code+';run(input)',{input,URL},{timeout:2000}))
 assert.ok(passed(skill))
 setState('held')
 await send({runId:randomUUID()})
 assert.equal(replies.pop()[1],'unavailable')
 setState('approved')
 assert.deepEqual(reads,[])
 const runId=randomUUID()
 await send({runId,model:'astra',manual:true,input:'injected'})
 assert.deepEqual(replies.map(r=>r[1]),['running','completed'])
 assert.equal(network.mock.callCount(),0)
 assert.deepEqual(reads,[['feed','news'],['feed','papers'],['feed','market']])
 assert.match(replies[1][2],/\+3\.00%/)
 assert.equal(nodes.get('intelligence-card').hidden,true)
 assert.equal(nodes.has('intelligence-result'),false)
 assert.match(nodes.get('intelligence-log').children[0].textContent,/AI Radar · completed/)
 assert.doesNotMatch(storage.get('asqo.task-history.v1'),/NASDAQ|injected|3\.00%/)
 nodes.get('intelligence-switch').onchange({target:{checked:false}})
 await send({runId:randomUUID()})
 assert.equal(replies.at(-1)[1],'unavailable')
 assert.equal(reads.length,3)
})
