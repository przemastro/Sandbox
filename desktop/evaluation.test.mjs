import test from 'node:test'
import assert from 'node:assert/strict'
import {authorize} from './ui/assistant-core.js'
import {resolveRequest,catalog} from './ui/assistant-dispatch.js'
import {approvedInput,localInput} from './ui/approved-input.js'
import {sourceSelection,binding} from './ui/source-gate.js'
import {reviewedOutputs} from './ui/skill-checks.js'

const profile='evaluation'
const repo='przemastro/asqo-agent-evaluation-skills'
const row={expected:'ok',actual:'',baseline:'ok',ms:20,baselineMs:10,tools:[],expectedTools:['read'],private:'discard'}
for(const [skill,phrase,fields] of [
 ['agent-evaluation','Misiek, oceń agenta',['expected','actual']],
 ['agent-workflow','Sprawdź kroki agenta',['expectedTools','tools']],
 ['agent-regression','Sprawdź regresję agenta',['expected','actual','baseline','ms','baselineMs']]
])test(skill+' uses pinned local evidence only',async()=>{
 const item=catalog.find(c=>c.skill===skill)
 assert.equal(item.profile,profile)
 assert.equal(item.mode,'approved-input')
 assert.equal(binding(profile,skill).repository,repo)
 assert.equal(sourceSelection(repo,'','skills').ref,item.revision)
 assert.equal(reviewedOutputs[skill].input,'asqo-json')
 assert.deepEqual(resolveRequest(phrase),{skill})
 assert.equal(resolveRequest('Nie '+phrase),null)
 authorize(profile,skill,true,false)
 for(const args of [['qa',skill,true,false],[profile,skill,false,false],[profile,skill,true,true]])assert.throws(()=>authorize(...args))
 const result=await approvedInput(profile,skill,true,new AbortController().signal,new Date(),{},async(op,id)=>{
  assert.deepEqual([op,id],['local',profile])
  return {cases:[row]}
 })
 assert.deepEqual(Object.keys(result.data.cases[0]),fields)
 for(const cases of [[],[{}],[null],Array(101).fill(row)])assert.ok(localInput(profile,skill,{cases}).missing)
})

import {validProbe,targets} from './ui/evaluation.js'
import {assistantHandler} from './ui/assistant-dispatch.js'
import {createHandler} from './radar-mcp.cjs'
test('synthetic probes cannot trigger native, mail, payment or self-evaluation actions',()=>{
 const probe={revision:'a'.repeat(40),input:{body:'example'}}
 for(const [id,name] of Object.entries(targets))assert.equal(validProbe(id,name,probe),true)
 for(const [id,skill] of [['evaluation','agent-evaluation'],['career','qa-it-report'],['health','activity-reminder'],['google','gmail-draft'],['qa','device-baseline'],['__proto__','x']])
  assert.equal(validProbe(id,skill,probe),false)
 assert.equal(validProbe('google','google-chat-draft',{...probe,input:{text:'a'.repeat(12001)}}),false)
})
test('evaluations require consent and a dedicated MCP call, never regular dispatch',async()=>{
 const calls=[]
 const invoke=createHandler(async(op,arg)=>{calls.push(arg);return {status:'unavailable'}})
 const request=arg=>invoke({id:1,jsonrpc:'2.0',method:'tools/call',params:{
  _meta:{'io.modelcontextprotocol/protocolVersion':'2026-07-28','io.modelcontextprotocol/clientCapabilities':{}},
  name:'evaluate_assistant',arguments:arg}})
 const arg={profile:'home',skill:'energy-balance',input:{days:[]},revision:'a'.repeat(40),shareResult:true}
 await request({...arg,shareResult:false})
 await request({...arg,skill:'qa-it-report'})
 await request({...arg,googleDraft:{}})
 await request(arg)
 assert.deepEqual(calls,[{profile:'home',skill:'energy-balance',shareResult:true,probe:{revision:arg.revision,input:arg.input}}])
})
test('smoke ignores disabled targets and disabled evaluator',async()=>{
 for(const disabled of ['home','evaluation']){
  const handler=assistantHandler({jobs:{running:()=>false,routine:assert.fail},storage:{},connected:()=>true,enabled:id=>id!==disabled})
  assert.equal(await handler.smoke('home','energy-balance',new AbortController().signal),'BLOCKED')
 }
})

import {semanticSummary} from './ui/evaluation.js'
test('semantic preview distinguishes scores from unavailable metrics',()=>{
 const scores={deepeval_relevance:1,ragas_faithfulness:0.5,llm_judge:1}
 const metrics={scores,thresholds:{...scores,ragas_faithfulness:0.95}}
 const item={id:'balance',profile:'home',status:'FAIL',metrics}
 const report={schema:'asqo-semantic-v1',run:'a'.repeat(32),evaluator:{judge:'judge:1',candidate:'skill'},
  cases:[item,{...item,id:'other',status:'ERROR',metrics:null}]}
 const {rows}=semanticSummary(report)
 assert.equal(rows[0][4],'50.0% · below 95.0%')
 assert.equal(rows[1][4],'N/A')
 for(const change of [{status:'PASS'},{id:'<html>'},{metrics:null},{profile:'unknown'}])
  assert.throws(()=>semanticSummary({...report,cases:[{...item,...change}]}))
})
