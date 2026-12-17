import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
const code=readFileSync(new URL('./ui/device-ai.js',import.meta.url),'utf8')
const at=code.lastIndexOf("if(input.task==='mission-chat')")
const run=Function('stories','payload','reply','meta',code.slice(code.indexOf('const {catalogue',at),code.indexOf("\n    }",at)))
const skill={id:'repo/inspect',description:'Observe Android screens'}
const valid={action:'Inspect',skill:skill.id,quote:skill.description}
const decide=(operations,extra={},catalogue=[skill])=>run([JSON.stringify({catalogue})],{operations,answer:'plan',clarification:'',...extra},x=>x,{})
test('approved catalogue entry with matching evidence',()=>assert.deepEqual(decide([valid]).selected,[skill.id]))
test('unsupported or ambiguous operations suppress the entire plan',()=>{
 for(const r of [decide([]),decide([valid,{...valid,skill:'other'}]),decide([valid,{...valid,quote:'made up quote'}]),decide([valid],{},[skill,skill]),decide([valid],{missingFact:'device'})]){
  assert.equal(r.status,'blocked');assert.deepEqual(r.selected,[]);assert.equal(r.answer,'')
 }
})
test('clarification never authorizes execution',()=>{
 const r=decide([valid],{clarification:'Which device?'})
 assert.equal(r.status,'clarification');assert.deepEqual(r.selected,[])
})
