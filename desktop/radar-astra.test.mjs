import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {allowedRequest} from './policy.cjs'
import {modelRequest,modelEndpoint} from './ui/network-policy.js'
import diagnostics from './assistant-diagnostics.cjs'
const model='gpt-6.3-astra'
const read=p=>readFileSync(p,'utf8')
test('model preferences cannot enable paid or local inference in Manager',()=>{
 for(const root of ['https://api.openai.com/v1/','http://localhost:11434/api/'])
 for(const path of ['responses','chat/completions','models','generate'])
 for(const method of ['GET','POST'])assert.equal(allowedRequest({url:root+path,method,resourceType:'xhr'},true),false)
 assert.equal(modelEndpoint,null)
 assert.throws(()=>modelRequest(),/Codex/)
 assert.doesNotMatch(read('main.cjs'),/api.openai.com|ollama:request/)
 assert.doesNotMatch(read('ui/assistants.js')+read('ui/index.html'),/Review for analysis|Allow Codex requests|installRoutines|Automations|Send to OpenAI/i)
})
test('MCP returns only known preferences for known assistants',()=>{
 const prefs=diagnostics.modelPreferences({career:model,qa:'free',intelligence:'free',other:'secret',privacy:'private'})
 assert.equal(prefs.career,model)
 assert.equal(prefs.intelligence,'free')
 assert.equal(prefs.qa,null)
 assert.equal(prefs.privacy,null)
 assert.equal(Object.keys(prefs).length,roadmap.length)
 assert.equal(prefs.other,undefined)
})
import {preferences,resolve,models} from './ui/models.js'
import {roadmap} from './ui/assistant-plan.js'
test('legacy migration, explicit overrides and session-only Radar opt-in',()=>{
 const state=preferences({getItem:k=>k==='qa-routing-v1'?'{"model":"gpt-4.1"}':null})
 assert.equal(state.base,'gpt-4.1')
 state.choices.career=model
 state.choices.intelligence='inherit'
 state.base='gpt-5.4-mini'
 const next=preferences({getItem:()=>JSON.stringify(state)})
 assert.equal(resolve(next,'career'),model)
 assert.equal(resolve(next,'qa'),'gpt-5.4-mini')
 assert.equal(resolve(next,'intelligence'),'free')
 assert.throws(()=>resolve(next,'unknown'))
})
import {installModels,selected} from './ui/models.js'
test('model controls update QA and Radar independently and restore overrides',t=>{
 const nodes={},saved=new Map()
 class Element extends EventTarget{
  options=[]
  set id(id){nodes[id]=this}
  add(option){this.options.push(option)}
  append(){}
  setAttribute(){}
  insertRow(){return new Element()}
  insertCell(){return new Element()}
 }
 for(const id of ['assistant-models','models-feedback','model-id'])new Element().id=id
 for(const [key,value] of Object.entries({
  window:new EventTarget(),document:{getElementById:id=>nodes[id],createElement:()=>new Element()},
  localStorage:{getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)},
  Option:class{constructor(text,value){this.value=value}}
 })){
  const prev=Object.getOwnPropertyDescriptor(globalThis,key)
  Object.defineProperty(globalThis,key,{value,configurable:true})
  t.after(()=>{if(prev)Object.defineProperty(globalThis,key,prev);else delete globalThis[key]})
 }
 installModels()
 function pick(id,value){
  const node=nodes['choice-'+id]
  assert.ok(node.options.some(o=>o.value===value))
  node.value=value
  node.onchange()
 }
 for(const {id} of roadmap)assert.ok(nodes['choice-'+id].options.some(o=>o.value===model))
 pick('default',model)
 assert.equal(nodes['model-id'].value,model)
 assert.equal(selected('intelligence'),'free')
 pick('intelligence','inherit')
 assert.equal(selected('intelligence'),model)
 pick('career','gpt-4.1-mini')
 pick('intelligence','gpt-5.4-mini')
 assert.equal(selected('intelligence'),'gpt-5.4-mini')
 installModels()
 assert.equal(selected('career'),'gpt-4.1-mini')
 assert.equal(selected('qa'),model)
 assert.equal(selected('intelligence'),'free')
})

import {configuredModel} from './ui/agent-runtime.js'
test('a stale saved model override cannot silently become a billable default',()=>{
 const storage={getItem:()=>JSON.stringify({base:'gpt-4.1-mini',choices:{career:'unavailable',builder:'inherit'}})}
 assert.equal(configuredModel('career',storage,'gpt-4.1-mini'),null)
 assert.equal(configuredModel('builder',storage,'gpt-4.1-mini'),'gpt-4.1-mini')
 assert.equal(configuredModel('builder',storage,'gpt-4.1'),null)
})
