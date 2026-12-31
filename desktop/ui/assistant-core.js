import {historyDetail} from './agent-contract.js'
import {roadmap} from './assistant-plan.js'
const builtins={qa:['map','plan','custom','summary','watch'],security:['audit','denied','watch']}
export const profiles=Object.freeze(Object.fromEntries(roadmap.map(({id,skills})=>[
 id,Object.freeze([...(builtins[id]||[]),...skills.filter(name=>name!=='app-inspector')])
])))
export function authorize(id,task,enabled,halted){
 if(!Object.hasOwn(profiles,id)||!profiles[id].includes(task)||!enabled||halted)
  throw new Error('Task unavailable for this profile.')
}
export function manager(readers,halted,notify,period=15000,concurrency=3,options={}){
 if(!Number.isInteger(concurrency)||concurrency<1)throw Error('Invalid concurrency')
 const jobs=new Map(), history=[]
 let sequence=0, active=0
 const snapshot=j=>({id:j.id,profile:j.profile,task:j.task,priority:j.priority,status:j.status,createdAt:j.createdAt,startedAt:j.startedAt,finishedAt:j.finishedAt,...(j.task==='agent'?historyDetail(j.details?.()??j):{})})
 const historyKey='asqo.task-history.v1'
 const terminal=['completed','failed','cancelled','blocked','partial']
 try{
  const saved=JSON.parse(options.storage?.getItem(historyKey)||'[]')
  if(Array.isArray(saved))for(const j of saved.slice(-1000)){
   if(j && j.profile!=='health' && typeof j.id==='string' && j.id.length<=64 && Object.hasOwn(profiles,j.profile)
    && (profiles[j.profile].includes(j.task)||j.task==='agent') && terminal.includes(j.status)
    && Number.isFinite(j.priority) && Number.isFinite(j.createdAt)
    && (j.startedAt===null||Number.isFinite(j.startedAt)) && Number.isFinite(j.finishedAt))history.push(snapshot(j))
  }
 }catch{options.storageError?.()}
 function finish(j,status,label,result=''){
  clearTimeout(j.timer)
  j.status=status;j.finishedAt=Date.now()
  jobs.delete(j.profile)
  if(j.profile!=='health'){
   history.push(snapshot(j));if(history.length>1000)history.shift()
   try{options.storage?.setItem(historyKey,JSON.stringify(history))}catch{options.storageError?.()}
  }
  j.resolve(snapshot(j))
  notify(j.profile,j.task,label,result)
 }
 function stop(id){
  const j=jobs.get(id)
  if(!j||j.status==='cancelling')return
  clearTimeout(j.timer)
  if(j.status==='running'){
   j.status='cancelling';j.abort.abort()
   notify(id,j.task,'Stopping','')
  }else{
   j.abort.abort();finish(j,'cancelled','Stopped')
  }
  pump()
 }
 function pump(){
  if(halted()){
   for(const j of [...jobs.values()])if(j.status==='queued'||j.status==='waiting')finish(j,'cancelled','Stopped')
   return
  }
  while(active<concurrency&&!halted()){
   const j=[...jobs.values()].filter(j=>j.status==='queued').sort((a,b)=>b.priority-a.priority||a.order-b.order)[0]
   if(!j)return
   j.status='running';j.startedAt??=Date.now();active++
   void tick(j)
  }
 }
 async function tick(j){
  try{
   if(j.task!=='watch'||!j.polled)notify(j.profile,j.task,'Running','')
   j.polled=true
   if(halted()||j.abort.signal.aborted||options.enabled?.(j.profile)===false)return finish(j,'cancelled','Stopped')
   const result=await (j.execute?j.execute(j.abort.signal):readers[j.profile](j.task,j.abort.signal))
   if(j.abort.signal.aborted||halted())finish(j,'cancelled','Stopped')
   else if(j.routine){
    const ok=result?.state==='completed'
    finish(j,ok?'completed':'blocked',ok?'Completed':'No data',typeof result?.text==='string'?result.text:'')
   }else if(j.execute){
    const status=terminal.includes(result)?result:'failed'
    finish(j,status,{completed:'Completed',failed:'Error',cancelled:'Stopped',blocked:'Blocked',partial:'Partial'}[status])
   }else if(j.task==='watch'){
    j.status='waiting'
    j.timer=setTimeout(()=>{if(jobs.get(j.profile)!==j)return;if(halted())return stop(j.profile);j.order=++sequence;j.status='queued';pump()},period)
    j.resolve()
    notify(j.profile,j.task,'Monitoring',result)
   }else finish(j,'completed','Completed',result)
  }catch{
   if(jobs.get(j.profile)===j){
    if(j.abort.signal.aborted||halted())finish(j,'cancelled','Stopped')
    else finish(j,'failed','Error',j.routine?'Analysis failed.':j.execute?'QA mission failed.':!['watch','summary','audit','denied','ai-research-radar'].includes(j.task)?'Check the input and confirm that the skill is approved.':j.profile==='intelligence'?'AI Radar failed. Check connectivity, Models and Vault before requesting another report.':'Could not read the data. Check local storage.')
   }
  }finally{active--;pump()}
 }
 function start(id,task,enabled,priority=0){return enqueue(id,task,enabled,priority)}
 async function mission(task,enabled,execute,priority=0){
  if(!['map','plan','custom'].includes(task)||typeof execute!=='function')throw Error('Invalid QA mission')
  return enqueue('qa',task,enabled,priority,execute)
 }
 function routine(id,task,enabled,execute){
  if(typeof execute!=='function'||id==='health'||!roadmap.some(a=>a.id===id&&a.skills.includes(task))||task==='app-inspector')throw Error('Unsupported routine')
  return enqueue(id,task,enabled,-1,execute,true)
 }
 function agent(id,execute,details){
  if(typeof execute!=='function'||!Object.hasOwn(profiles,id)||id==='health'||halted())throw Error('Denied')
  return enqueue(id,'agent',true,0,execute,false,true,details)
 }
 async function enqueue(id,task,enabled,priority,execute,routine=false,delegated=false,details){
  if(!delegated)authorize(id,task,enabled,halted())
  if(jobs.has(id)||(!execute&&(['map','plan','custom'].includes(task)||typeof readers[id]!=='function'))||!Number.isFinite(priority))throw Error('Task unavailable.')
  const order=++sequence
  let resolve
  const done=new Promise(r=>{resolve=r})
  const j={id:globalThis.crypto?.randomUUID?.()??Date.now()+'-'+order,profile:id,task,execute,details,routine,priority,order,status:'queued',createdAt:Date.now(),startedAt:null,finishedAt:null,abort:new AbortController(),resolve}
  jobs.set(id,j)
  if(active>=concurrency)notify(id,task,'Queued','')
  pump()
  return done
 }
 return {start,mission,routine,agent,stop,running:id=>jobs.has(id),tasks:()=>[...jobs.values()].map(snapshot),history:()=>history.map(j=>({...j}))}
}
export function auditSummary(rows,task){
 const denied=rows.filter(r=>r.decision==='DENY')
 if(!rows.length)return 'The local ASQO audit log is empty.'
 const selected=task==='denied'?denied:rows
 const counts=new Map()
 for(const {area} of selected)counts.set(area,(counts.get(area)||0)+1)
 return 'Entries: '+rows.length+' · denied: '+denied.length+' · stopped: '+rows.filter(r=>r.decision==='STOP').length+
  '\n'+(selected.length?[...counts].map(([a,n])=>a+': '+n).join('   ·   '):'No denied actions.')+
  '\nA denial means an ASQO rule blocked an action. It does not confirm an attack.'
}
export function qaSummary(storage){
 let count=0,errors=0,skipped=0
 for(const key of Object.keys(storage)){
  if(!key.startsWith('qa-run-history:'))continue
  try{
   const r=JSON.parse(storage.getItem(key))
   if(typeof r?.status!=='string'){skipped++;continue}
   count++
   if(/fail|error|blocked|inconclusive|stopped/i.test(r.status))errors++
  }catch{skipped++}
 }
 return 'Saved runs: '+count+' · need review: '+errors+' · skipped records: '+skipped
}
