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
