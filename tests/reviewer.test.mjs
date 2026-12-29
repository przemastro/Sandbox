import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {runInNewContext} from 'node:vm'
import {manager} from '../desktop/ui/assistant-core.js'
import {assistantHandler,resolveRequest} from '../desktop/ui/assistant-dispatch.js'
import {prepareSkill} from '../desktop/ui/profile-skills.js'
import {decide} from '../desktop/ui/quarantine.js'
import {pins} from '../desktop/ui/skill-pins.js'
import {saveConfig} from '../desktop/ui/source-config.js'
import {sourceSelection,sourceAllowed} from '../desktop/ui/source-gate.js'

// Use the checked-in pilot files and real desktop validation, dispatch and input paths.
// Only the Electron host, browser storage and isolated worker transport are substitutes.
for(const [command,name,heading] of [
 ['Misiek, uruchom Recenzenta','article-review','Article review'],
 ['Zrób krytyczną prasówkę','critical-briefing','Critical briefing']
])test('Reviewer approval, local run and revocation · '+name,async t=>{
 const store=new Map(),reads=[]
 const load=file=>readFile(new URL('../skills/'+name+'/'+file,import.meta.url),'utf8')
 const input=JSON.parse(await load('example.json'))
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  getItem:key=>store.get(key)??null,setItem:(key,value)=>store.set(key,value)
 }})
 globalThis.desktopHost={async assistantInput(op,id){reads.push([op,id]);return {[name]:input}}}
 t.after(()=>{delete globalThis.localStorage;delete globalThis.desktopHost})
 const source=sourceSelection('przemastro/sandbox','','skills')
 assert.deepEqual(source,{name:'przemastro/Sandbox',ref:pins[name].revision})
 assert.equal(sourceSelection(source.name,'main','skills').ref,'main')
 saveConfig([{...source,kind:'skills'}])
 const files=['SKILL.md','runtime.json','run.js'].map(name=>({name,text:()=>load(name)}))
 const prepare=(id,task,_,signal,enabled)=>prepareSkill(id,task,files,signal,enabled,
  (code,data)=>runInNewContext(code+'\nrun(data)',{data},{timeout:2000,codeGeneration:{strings:false,wasm:false}}))
 const record=await prepare('reviewer',name,null,new AbortController().signal,()=>true)
 assert.deepEqual(record.example,input)
 assert.equal(sourceAllowed('reviewer',name,record.skill),false)
 decide(record.skill,'approved')
 assert.equal(sourceAllowed('reviewer',name,record.skill),true)
 assert.equal(sourceAllowed('intelligence',name,record.skill),false)
 let shared=false
 const readers={},jobs=manager(readers,()=>false,()=>{})
 const router=assistantHandler({jobs,prepare,enabled:()=>true,connected:()=>true,shared:()=>shared})
 Object.assign(readers,router.readers)
 async function send(assistant){
  let reply
  await router.handle({runId:crypto.randomUUID(),assistant},(id,status,text)=>{reply={id,status,text};return true})
  return reply
 }
 const task=resolveRequest(command)
 assert.deepEqual(task,{skill:name})
 assert.equal((await send(task)).status,'unavailable')
 assert.deepEqual(reads,[])
 shared=true
 const start=await send(task)
 assert.equal(start.status,'running')
 const result=await send({lookup:start.id})
 assert.equal(result.status,'completed')
 assert.ok(result.text.startsWith(heading))
 assert.deepEqual(reads,[['local','reviewer']])
 shared=false
 router.revoke()
 shared=true
 assert.equal((await send({lookup:start.id})).status,'unavailable')
 decide(record.skill,'held')
 assert.equal((await send(task)).status,'unavailable')
 assert.equal(reads.length,1)
})
