import {sourceAllowed} from './source-gate.js'
import {pinFor,pins} from './skill-pins.js'
import {roadmap,skillSource} from './assistant-plan.js'
import {authorize} from './assistant-core.js'
import {requireRunning,stopped} from './safety-stop.js'
import {check} from './quarantine.js'
import {approvedInput,feedsFor,hostInput} from './approved-input.js'

const token=(name)=>pinFor(name).revision+'/'+pinFor(name).digest
const key=(id,name)=>'asqo.routine.v1.'+id+'.'+name
const day=86400000
const tasks=roadmap.flatMap(({id,skills})=>skills.filter(n=>id!=='health'&&Object.hasOwn(pins,n)).map(name=>({id,name})))
function read(storage,id,name){
 try{
  const x=JSON.parse(storage.getItem(key(id,name)))
  return x&&x.token===token(name)&&typeof x.online==='boolean'&&Number.isFinite(x.next)?x:null
 }catch{return null}
}
function valid(id,name){
 if(!tasks.some(t=>t.id===id&&t.name===name))throw Error('Unsupported task')
}
export function schedule(storage,id,name,online){
 valid(id,name)
 if(online&&!feedsFor(id,name).length)throw Error('No online source available')
 const item={token:token(name),online,next:0}
 storage.setItem(key(id,name),JSON.stringify(item))
 return item
}
export function due(storage,now,enabled,busy,halted){
 if(halted())return []
 const selected=new Set()
 const result=[]
 for(const {id,name} of tasks){
  const row=read(storage,id,name)
  if(row&&row.next<=now&&!selected.has(id)&&enabled(id)&&!busy(id)){
   result.push({id,name,...row})
   selected.add(id)
  }
 }
 return result
}
export async function collectTask({id,name,online,signal,enabled,skill,readInput=approvedInput,verify=check}){
 valid(id,name)
 const guard=()=>{
  signal.throwIfAborted()
  requireRunning()
  authorize(id,name,enabled(),false)
  if(skill.skill.id!==skillSource(id,name).repository+'/'+name||skill.skill.revision!==pinFor(name).revision)throw Error('The skill version has changed')
  if(!sourceAllowed(id,name,skill.skill))throw Error('Source unavailable')
  verify([skill.skill])
 }
 guard()
 const result=await readInput(id,name,online,signal)
 guard()
 if(result.missing)return {state:'blocked',text:result.missing}
 if(!result.data||JSON.stringify(result.data).length>100000)throw Error('No valid data')
 // The reviewed worker requires a daily row. For archive-only input the
 // host renders its own validated ticket data without fabricating a sample.
 const archiveOnly=id==='career'&&name==='qa-it-report'&&result.data.samples?.length===0&&result.data.archive?.length
 const output=archiveOnly?'{}':await skill.run(result.data,signal)
 guard()
 if(id==='career'&&name==='qa-it-report'){
  const text=await hostInput('career-save',{profile:id,skill:name,capability:'public-job-counters',ticket:result.ticket,output},signal)
  guard()
  return {state:'completed',text}
 }
 return {state:'completed',text:[result.warning,output].filter(Boolean).join('\n')}
}
